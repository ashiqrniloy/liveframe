import { createDomRenderer } from "@arnilo/liveframe/dom";
import { defineSurfaceElement, type SurfaceElement } from "@arnilo/liveframe/dom/element";
import { createTransport } from "@arnilo/liveframe/surface";
import { catalog, designSystem, designSystems, theme, themes, validatorFor } from "./app.ts";
import { domImplementations } from "./primitives/dom.ts";
import { sheets } from "./styles.ts";

const surface = document.getElementById("surface") as SurfaceElement | null;
const status = document.getElementById("status");
const log = document.getElementById("actions");
if (!surface) throw new Error("Missing #surface");

const id = new URLSearchParams(location.search).get("placement") || "hello";
const say = (message: string) => {
  if (status) status.textContent = message;
};

defineSurfaceElement(createDomRenderer({ catalog, implementations: domImplementations }));

const fallback = () => Object.assign(document.createElement("p"), { textContent: "Surface unavailable" });
const sheetList = Object.values(sheets);
let configured = false;

const transport = createTransport({
  placements: [id],
  send: async (placementId, post) => {
    const response = await fetch(`/placements/${encodeURIComponent(placementId)}/intents`, {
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
  request: (placementId) => load(placementId),
  validator: ({ manifest }) => validatorFor(manifest),
  draw: ({ placementId, tree, manifest }) => {
    if (!configured) {
      configured = true;
      surface.options = {
        validator: validatorFor(manifest),
        theme,
        designSystem,
        themes,
        designSystems,
        sheets: sheetList,
        onIntent: transport.onIntent(placementId),
        onNavigate: (to) => location.assign(new URL(to, location.href)),
        fallback,
      };
    }
    surface.tree = tree;
    document.documentElement.dataset.ready = "true";
  },
});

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
        say("");
        transport.receive(frame);
      }
    }
  }
}

async function load(placementId: string) {
  const response = await fetch(`/surfaces/${encodeURIComponent(placementId)}`);
  if (response.ok) await receiveAll(response);
  else say((await response.json()).error ?? "Surface unavailable");
}

await load(id);
