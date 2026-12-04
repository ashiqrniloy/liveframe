import { afterAll, beforeAll, expect, test } from "bun:test";
import { startHost } from "../server.ts";
import { cleanup, client, find, type Host, hello, last, offeredIntent, tempDir } from "./host.ts";

let dir: string;
let host: Host;
let api: ReturnType<typeof client>;
beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  api = client(host);
  await api.install(await hello());
  await api.place("home", { name: "Ada" });
});
afterAll(async () => {
  await host.stop();
  await cleanup(dir);
});

test("intents_are_rechecked_before_dispatch", async () => {
  const snapshot = await api.surface("home");
  const refused: unknown[] = [
    // An action the widget never declared, even though the host has an operation for another name.
    { type: "action", name: "demo.delete", args: {} },
    // A declared action with arguments the tree did not offer.
    { type: "action", name: "demo.notify", args: { message: "something else" } },
    // A state value the tree did not offer.
    { type: "setState", key: "count", value: 99 },
    // A state key the manifest does not declare.
    { type: "setState", key: "admin", value: true },
    { type: "other" },
  ];
  for (const intent of refused)
    expect(
      (
        await api.intent("home", intent, {
          surfaceId: snapshot.tree.surfaceId,
          revision: snapshot.tree.revision,
          nodeId: "root/press",
          event: "onPress",
        })
      ).status,
    ).toBe(400);
  expect(host.actions).toEqual([]);

  const allowed = await api.intent("home", offeredIntent(snapshot, "root/notify", "onPress"), {
    surfaceId: snapshot.tree.surfaceId,
    revision: snapshot.tree.revision,
    nodeId: "root/notify",
    event: "onPress",
  });
  expect(allowed.status).toBe(200);
  expect(host.actions).toEqual([{ placement: "home", name: "demo.notify", args: { message: "Hello from Ada" } }]);
  const body = await last(allowed);
  expect(body.actions).toHaveLength(1);
});

test("no_draft_code_reaches_the_page", async () => {
  const snapshot = await api.surface("home");
  const bundle = await (await fetch(new URL("/client.js", host.url))).text();
  // Widget strings exist only in the widget's source and in the tree it renders on the server.
  expect(bundle).not.toContain("Notify asks the host");
  expect(bundle).not.toContain("Hello from");
  expect(JSON.stringify(snapshot)).not.toMatch(/export default|jsxDEV|=>/);
  expect(find(snapshot.tree.root, "root/heading")).toBeDefined();
});

test("stale_and_wrong_node_origins_are_rejected", async () => {
  const snapshot = await api.surface("home");
  const intent = offeredIntent(snapshot, "root/notify", "onPress");
  const origin = {
    surfaceId: snapshot.tree.surfaceId,
    revision: snapshot.tree.revision,
    nodeId: "root/notify",
    event: "onPress",
  };
  const before = host.actions.length;
  expect((await api.intent("home", intent, { ...origin, revision: origin.revision - 1 })).status).toBe(409);
  expect((await api.intent("home", intent, { ...origin, nodeId: "root/press" })).status).toBe(400);
  expect(host.actions).toHaveLength(before);
});

/**
 * Intent claims hold within one revision only, so an emit's origin posted again at a newer revision is claimed afresh
 * and dispatched. The operation still runs once: `dispatch` keeps its result by `idempotencyKey`, which leaves the
 * revision out.
 */
test("one_emit_runs_its_operation_once_across_revisions", async () => {
  const data = await tempDir();
  const fresh = await startHost({ dataDir: data, port: 0 });
  try {
    const api = client(fresh);
    await api.install(await hello());
    await api.place("home", { name: "Ada" });
    const notify = async (intentId: string) => {
      const shown = await api.surface("home");
      const origin = { surfaceId: shown.tree.surfaceId, revision: shown.tree.revision, nodeId: "root/notify" };
      const sent = await api.intent("home", offeredIntent(shown, "root/notify", "onPress"), {
        ...origin,
        event: "onPress",
        intentId,
      });
      expect(sent.status).toBe(200);
      return { revision: shown.tree.revision, answer: await last(sent) };
    };
    const first = await notify("demo-same-emit-0000001");
    const press = await api.surface("home");
    await api.intent("home", offeredIntent(press, "root/press", "onPress"), {
      surfaceId: press.tree.surfaceId,
      revision: press.tree.revision,
      nodeId: "root/press",
      event: "onPress",
    });
    const again = await notify("demo-same-emit-0000001");
    expect(again.revision).toBeGreaterThan(first.revision);
    expect(fresh.events.filter((event) => event.type === "intent-refused")).toEqual([]);
    expect(again.answer.actions).toEqual(first.answer.actions);
    expect(fresh.actions).toEqual([{ placement: "home", name: "demo.notify", args: { message: "Hello from Ada" } }]);
    expect(fresh.dispatched()).toBe(1);

    await notify("demo-next-emit-0000001");
    expect(fresh.actions).toHaveLength(2);
  } finally {
    await fresh.stop();
    await cleanup(data);
  }
});
