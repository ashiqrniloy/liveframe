import { afterAll, beforeAll, expect, test } from "bun:test";
import type { UiNode } from "@arnilo/liveframe";
import { startHost } from "../server.ts";
import { readWidget } from "../widgets/draft.ts";
import { cleanup, client, frames, type Host, hello, offeredIntent, settled, tempDir } from "./host.ts";

// A placement binds a param to another placement's state (spec §7.4). The host reads the state, checks it against
// the reader's params schema, and renders the readers `linked` names after a state write. The browser links nothing.
let dir: string;
let host: Host;
let api: ReturnType<typeof client>;
const dirOf = (name: string) => new URL(`../widgets/${name}/`, import.meta.url).pathname;
const put = (id: string, body: unknown) =>
  fetch(new URL(`/placements/${id}`, host.url), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
/** Every text and heading of a tree, in order. */
const shown = (root: UiNode): string[] => [
  ...(root.kind === "text" || root.kind === "heading" ? [String(root.props.text)] : []),
  ...(root.children ?? []).flatMap(shown),
];

beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  api = client(host);
  expect((await api.install(await hello())).status).toBe(201);
  for (const name of ["cards", "summary"]) expect((await api.install(await readWidget(dirOf(name)))).status).toBe(201);
  expect((await api.place("counter", { name: "Ada" })).status).toBe(200);
  const bind = { open: { placement: "counter", state: "count", default: 0 } };
  const tally = { slot: "home.side", widget: { id: "summary", version: "1.0.0" }, params: {}, bind };
  expect((await put("tally", tally)).status).toBe(200);
});
afterAll(async () => {
  await host.stop();
  await cleanup(dir);
});

test("selection_in_one_surface_drives_another_through_the_host", async () => {
  expect(shown((await api.surface("tally")).tree.root)).toContain("0 open tasks");
  const counter = await api.surface("counter");
  const origin = { surfaceId: counter.tree.surfaceId, revision: counter.tree.revision, nodeId: "root/press" };
  const sent = settled(
    await frames(
      await api.intent("counter", offeredIntent(counter, "root/press", "onPress"), { ...origin, event: "onPress" }),
    ),
  );
  // The press answers the counter's own frame, then the host renders the placement that binds its state.
  expect(sent.map((frame) => frame.placementId)).toEqual(["counter", "tally"]);
  expect(shown(sent.at(-1)?.tree.root as UiNode)).toContain("1 open tasks");
  expect(shown((await api.surface("tally")).tree.root)).toContain("1 open tasks");
});

test("a_self_bound_placement_is_refused", async () => {
  const self = { slot: "home.side", widget: { id: "summary", version: "1.0.0" }, params: {} };
  const response = await put("loop", { ...self, bind: { open: { placement: "loop", state: "count" } } });
  expect(response.status).toBe(422);
});
