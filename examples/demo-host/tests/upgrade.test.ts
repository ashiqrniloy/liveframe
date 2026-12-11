import { afterAll, beforeAll, expect, test } from "bun:test";
import { startHost } from "../server.ts";
import { cleanup, client, type Host, hello, tempDir } from "./host.ts";

// The upgrade loop (spec §7.3, §7.4): the host classifies a new widget version, checks the placement and the
// placements bound to it, and writes the next record with compare-and-set only when the operator approves.
let dir: string;
let host: Host;
let api: ReturnType<typeof client>;
const upgrade = (id: string, body: unknown) =>
  fetch(new URL(`/placements/${id}/upgrade`, host.url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const version = async (version: string, maxLength = 40) => {
  const draft = await hello();
  const params = { ...draft.manifest.params, properties: { name: { type: "string", maxLength } } };
  return api.install({ ...draft, manifest: { ...draft.manifest, version, params } });
};

beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  api = client(host);
  expect((await api.install(await hello())).status).toBe(201);
  expect((await version("1.1.0", 5)).status).toBe(201);
  expect((await version("1.2.0")).status).toBe(201);
  expect((await api.place("counter", { name: "Ada Lovelace" })).status).toBe(200);
});
afterAll(async () => {
  await host.stop();
  await cleanup(dir);
});

test("an_upgrade_that_misses_the_placement_needs_review", async () => {
  const response = await upgrade("counter", { version: "1.1.0", approve: true });
  expect(response.status).toBe(409);
  const report = await response.json();
  expect(report.change.contract.params.level).toBe("breaking");
  expect(report.review.map(({ pointer }: { pointer: string }) => pointer)).toEqual(["/params/name"]);
  expect((await api.surface("counter")).tree).toBeDefined();
});

test("an_upgrade_that_fits_is_written_only_when_approved", async () => {
  const checked = await upgrade("counter", { version: "1.2.0" });
  expect(checked.status).toBe(200);
  expect((await checked.json()).fits).toBe(true);
  const written = await upgrade("counter", { version: "1.2.0", approve: true });
  expect(written.status).toBe(200);
  const body = await written.json();
  expect(body.written).toBe(true);
  expect(body.placement.widget).toMatchObject({ id: "hello", version: "1.2.0" });
  expect(body.placement.widget.hash).toMatch(/^sha256-/);
  // The record moved, and the surface renders from the new version.
  const again = await upgrade("counter", { version: "1.2.0" });
  expect((await again.json()).placement.revision).toBe(1);
  expect((await api.surface("counter")).tree.root).toBeDefined();
});
