import { afterAll, beforeAll, expect, test } from "bun:test";
import { startHost } from "../server.ts";
import { cleanup, client, find, type Host, hello, last, offeredIntent, tempDir } from "./host.ts";

let dir: string;
beforeAll(async () => {
  dir = await tempDir();
});
afterAll(() => cleanup(dir));

const strip = (tree: { revision: number }) => ({ ...tree, revision: 0 });

test("state_survives_restart", async () => {
  const first = await startHost({ dataDir: dir, port: 0 });
  const api = client(first);
  expect((await api.install(await hello())).status).toBe(201);
  expect((await api.place("home", { name: "Ada" })).status).toBe(200);
  const initial = await api.surface("home");
  expect(find(initial.tree.root, "root/heading")?.props).toMatchObject({ text: "Hello, Ada" });
  const pressed = await api.intent("home", offeredIntent(initial, "root/press", "onPress"), {
    surfaceId: initial.tree.surfaceId,
    revision: initial.tree.revision,
    nodeId: "root/press",
    event: "onPress",
  });
  expect(pressed.status).toBe(200);
  const before = await last(pressed);
  expect(find(before.tree.root, "root/text")?.props).toMatchObject({ text: "Pressed 1 times" });
  await first.stop();

  const second = await startHost({ dataDir: dir, port: 0 });
  try {
    const after = await client(second).surface("home");
    expect(strip(after.tree)).toEqual(strip(before.tree));
    expect(find(after.tree.root, "root/text")?.props).toMatchObject({ text: "Pressed 1 times" });
  } finally {
    await second.stop();
  }
});

/**
 * Intent claims live in the `fileStore` with the revision they were made at, so served revisions must outlive a
 * restart too: a host that restarted its revisions at 1 refused every new intent as a `duplicate`.
 */
test("intents_after_restart_are_not_refused_as_duplicates", async () => {
  const data = await tempDir();
  const press = async (host: Host) => {
    const api = client(host);
    const shown = await api.surface("home");
    const origin = {
      surfaceId: shown.tree.surfaceId,
      revision: shown.tree.revision,
      nodeId: "root/press",
      event: "onPress",
    };
    const answer = await api.intent("home", offeredIntent(shown, "root/press", "onPress"), origin);
    expect(answer.status).toBe(200);
    return find((await last(answer)).tree.root, "root/text")?.props;
  };
  const first = await startHost({ dataDir: data, port: 0 });
  try {
    await client(first).install(await hello());
    await client(first).place("home", { name: "Ada" });
    expect(await press(first)).toMatchObject({ text: "Pressed 1 times" });
    expect(await press(first)).toMatchObject({ text: "Pressed 2 times" });
  } finally {
    await first.stop();
  }
  const second = await startHost({ dataDir: data, port: 0 });
  try {
    expect(await press(second)).toMatchObject({ text: "Pressed 3 times" });
    expect(second.events.filter((event) => event.type === "intent-refused")).toEqual([]);
    // Placed again: its old frame is dropped, but its next revisions still count on from it, across a restart too.
    await client(second).place("home", { name: "Ada" });
  } finally {
    await second.stop();
  }
  const third = await startHost({ dataDir: data, port: 0 });
  try {
    expect(await press(third)).toMatchObject({ text: "Pressed 4 times" });
    expect(third.events.filter((event) => event.type === "intent-refused")).toEqual([]);
  } finally {
    await third.stop();
    await cleanup(data);
  }
});

test("a_version_cannot_change_content", async () => {
  const host = await startHost({ dataDir: dir, port: 0 });
  try {
    const api = client(host);
    const changed = await hello();
    changed.files["entry.tsx"] = `${changed.files["entry.tsx"]}\n// changed`;
    expect((await api.install(changed)).status).toBe(409);
    expect((await api.install(await hello())).status).toBe(201);
  } finally {
    await host.stop();
  }
});

test("a_placement_needs_an_installed_widget_and_valid_params", async () => {
  const host = await startHost({ dataDir: await tempDir(), port: 0 });
  try {
    const api = client(host);
    expect((await api.place("home", { name: "Ada" })).status).toBe(404);
    await api.install(await hello());
    expect((await api.place("home", { name: 3 })).status).toBe(422);
    expect((await api.place("home", { name: "Ada" })).status).toBe(200);
  } finally {
    await host.stop();
  }
});
