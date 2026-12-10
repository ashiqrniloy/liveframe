import type { Manifest, UiTree } from "@arnilo/liveframe";
import { createTransport } from "@arnilo/liveframe/surface";
import { createRoot } from "react-dom/client";
import { validatorFor } from "./app.ts";
import { DemoSurface } from "./view.tsx";

const app = document.getElementById("app");
const status = document.getElementById("status");
const log = document.getElementById("actions");
if (!app) throw new Error("Missing #app");
// `?layout=page` draws the layout placement `page` and fills each of its slot nodes: the slot named `main` holds the
// placements whose slot is `home.main`, in `(order ?? 0, id)` order. The layout widget names slots, never placements.
const query = new URLSearchParams(location.search);
const layoutId = query.get("layout");
type Listed = { readonly id: string; readonly slot: string; readonly order?: number };
const byOrder = (a: Listed, b: Listed) => (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const slotted: Listed[] = layoutId
  ? ((await (await fetch("/placements")).json()) as Listed[])
      .filter((placement) => placement.slot.startsWith("home."))
      .sort(byOrder)
  : [];
// `?placement=list&placement=detail` shows several placements on one page. One draws straight into #app.
const names = query.getAll("placement");
const ids = layoutId ? [layoutId, ...slotted.map((placement) => placement.id)] : names.length ? names : ["hello"];
const layoutRoot = layoutId ? createRoot(app) : undefined;
const roots = new Map(
  (layoutId ? [] : ids).map((id) => {
    let container = app;
    if (ids.length > 1) {
      app.classList.add("multi");
      container = app.appendChild(document.createElement("div"));
    }
    return [id, createRoot(container)];
  }),
);

const say = (message: string) => {
  if (status) status.textContent = message;
};

/** This demo's router: a widget's `navigate` is a relative URL the server's rule allowed; open it as a page. */
const navigateTo = (to: string) => location.assign(new URL(to, location.href));

/**
 * Keep the page URL in step with a placement's URL-bound state: the server sends the bound keys' query pairs after a
 * state write, and the router (here, `history`) writes them. Back and forward reload the placements from the URL.
 */
function followQuery(id: string, pairs: readonly [string, string][]) {
  const query = new URLSearchParams(location.search);
  for (const name of [...query.keys()]) if (name.startsWith(`${id}.`)) query.delete(name);
  for (const [name, text] of pairs) query.append(name, text);
  const search = query.size ? `?${query}` : "";
  if (search !== location.search) history.pushState(null, "", `${location.pathname}${search}`);
}
addEventListener("popstate", () => {
  for (const id of ids) void load(id);
});

const drawn = new Set<string>();
/** A layout page's latest tree per placement: the whole page draws again when any of them changes. */
const held = new Map<string, { readonly tree: UiTree; readonly manifest: Manifest }>();

function surfaceOf(id: string) {
  const shown = held.get(id);
  return shown ? (
    <DemoSurface
      key={id}
      tree={shown.tree}
      manifest={shown.manifest}
      onIntent={transport.onIntent(id)}
      onNavigate={navigateTo}
    />
  ) : null;
}

/** Draws the layout with each slotted placement's own surface: its own tree, validator and intents. */
function drawLayout(id: string) {
  const layout = held.get(id);
  if (!layout) return;
  layoutRoot?.render(
    <DemoSurface
      tree={layout.tree}
      manifest={layout.manifest}
      onIntent={transport.onIntent(id)}
      onNavigate={navigateTo}
      fill={({ name }) =>
        slotted.filter((placement) => placement.slot === `home.${name}`).map((placement) => surfaceOf(placement.id))
      }
    />,
  );
}
/**
 * The transport keeps revision order and asks for a whole tree after a gap. It accepts a patch by checking what it
 * touched with the surface's own validator; <Surface> validates every other tree (law 2).
 */
const transport = createTransport({
  placements: ids,
  // Intents are requests: the server re-checks each one before it changes state or runs an action. Its answer is a
  // stream of frames, so a claim shows `pending` first and the result when it settles.
  send: async (id, post) => {
    const response = await fetch(`/placements/${encodeURIComponent(id)}/intents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(post),
    });
    if (!response.ok || !response.body) {
      const message = (await response.json()).error ?? "Intent rejected";
      say(message);
      throw new Error(message);
    }
    await receiveAll(response);
  },
  request: (id) => load(id),
  validator: ({ manifest }) => validatorFor(manifest),
  draw: ({ placementId, tree, manifest }) => {
    if (layoutId) {
      held.set(placementId, { tree, manifest });
      drawLayout(layoutId);
    } else
      roots
        .get(placementId)
        ?.render(
          <DemoSurface
            tree={tree}
            manifest={manifest}
            onIntent={transport.onIntent(placementId)}
            onNavigate={navigateTo}
          />,
        );
    drawn.add(placementId);
    if (drawn.size === ids.length) document.documentElement.dataset.ready = "true";
  },
});

/** Take every line of a streamed answer as it arrives: a frame, with this demo's action log, or an error. */
async function receiveAll(response: Response) {
  if (!response.body) return;
  const lines = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (let chunk = await lines.read(); !chunk.done; chunk = await lines.read()) {
    const parts = (buffered + chunk.value).split("\n");
    buffered = parts.pop() ?? "";
    for (const line of parts) {
      const frame = JSON.parse(line);
      if (frame.error) say(frame.error);
      else {
        if (frame.actions && log) log.textContent = JSON.stringify(frame.actions, null, 2);
        if (frame.query) followQuery(frame.placementId, frame.query);
        say("");
        transport.receive(frame);
      }
    }
  }
}

/** The surface's frame, then a frame for each placement whose `pending` source has since been read. */
async function load(id: string) {
  // The page's query goes along, so a linked view renders on the first load.
  const response = await fetch(`/surfaces/${encodeURIComponent(id)}?url=${encodeURIComponent(location.search)}`);
  if (response.ok) await receiveAll(response);
  else say((await response.json()).error ?? "Surface unavailable");
}

await Promise.all(ids.map(load));
