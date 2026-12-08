import { afterAll, beforeAll, expect, test } from "bun:test";
import { checkValue, type Json } from "@arnilo/liveframe";
import { capabilities } from "../app.ts";
import { startHost } from "../server.ts";
import { readTemplateDraft } from "../widgets/draft.ts";
import { cleanup, client, find, type Host, last, offeredIntent, tempDir } from "./host.ts";

// The `log` widget: a table over a million-entry collection the host hands out as a handle. Pages come from the app's
// own endpoint as the viewer, never through an intent, and the export action checks the handle with `verifyHandle`.
let dir: string;
let host: Host;
let api: ReturnType<typeof client>;
beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  api = client(host);
  const installed = await api.install(await readTemplateDraft(new URL("../widgets/log/", import.meta.url).pathname));
  expect(installed.status).toBe(201);
  expect((await api.place("log", {}, { id: "log", version: "1.0.0" })).status).toBe(200);
});
afterAll(async () => {
  await host.stop();
  await cleanup(dir);
});

const page = (body: unknown) =>
  fetch(new URL("/resources", host.url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const row = capabilities.resources?.["tasks.log"];

test("demo_log_reads_pages_of_a_handle_without_an_intent", async () => {
  const first = await api.surface("log");
  const rows = find(first.tree.root, "root/rows")?.props.rows as { $handle: string; of: string };
  // The tree holds a token the host issued for this viewer, never a row.
  expect(rows).toEqual({ $handle: expect.stringMatching(/^log\./), of: "tasks.log" });
  expect(JSON.stringify(first.tree)).not.toContain("Log entry");
  // The same viewer gets the same token, so an unchanged render is still skipped.
  expect((await api.surface("log")).tree).toEqual(first.tree);

  const before = host.dispatched();
  const answer = (await (await page({ handle: rows, limit: 50 })).json()) as { rows: Json[]; next: string };
  expect(answer.rows).toHaveLength(50);
  expect(answer.next).toBe("50");
  if (row?.resource !== "collection") throw new Error("Missing tasks.log");
  for (const entry of answer.rows) expect(checkValue(row.row, entry).ok).toBe(true);
  // A far page: the last of a million rows.
  const far = (await (await page({ handle: rows, cursor: "999990", limit: 50 })).json()) as {
    rows: { title: string }[];
    next?: string;
  };
  expect(far.rows.at(-1)?.title).toBe("Log entry 999999");
  expect(far.next).toBeUndefined();
  expect(host.dispatched()).toBe(before);

  // The endpoint reads as the viewer: a token it did not issue, or a page past the bound, is refused.
  expect((await page({ handle: { $handle: "log.forged", of: "tasks.log" }, limit: 50 })).status).toBe(403);
  expect((await page({ handle: rows, limit: 500 })).status).toBe(400);
  expect((await page({ handle: rows, cursor: "x", limit: 50 })).status).toBe(400);
});

test("demo_log_export_passes_verify_handle", async () => {
  const snapshot = await api.surface("log");
  const intent = offeredIntent(snapshot, "root/export", "onPress");
  const origin = {
    surfaceId: snapshot.tree.surfaceId,
    revision: snapshot.tree.revision,
    nodeId: "root/export",
    event: "onPress",
  };
  const response = await api.intent("log", intent, origin);
  expect(response.status).toBe(200);
  await last(response);
  const rows = find(snapshot.tree.root, "root/rows")?.props.rows;
  expect(host.actions.at(-1)).toMatchObject({ placement: "log", name: "tasks.export", args: { rows } });
  expect(host.events.some((event) => event.type === "intent-refused")).toBe(false);

  // Another token in the arguments is not what the tree offered: refused before any host callback.
  const forged = { ...intent, args: { rows: { $handle: "log.forged", of: "tasks.log" } } };
  const refused = await api.intent("log", forged, origin);
  expect(refused.status).not.toBe(200);
  expect(host.actions.filter((action) => action.name === "tasks.export")).toHaveLength(1);
});
