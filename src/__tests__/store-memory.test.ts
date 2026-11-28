import { expect, test } from "bun:test";
import { storeSuite } from "@arnilo/liveframe/conformance";
import { memoryStore } from "@arnilo/liveframe/store";
import { storeFixture } from "../conformance/fixture.ts";

// One store per tenant name: the per-request pattern of spec §7.4 rule 2.
const tenants = new Map<string, ReturnType<typeof memoryStore>>();
for (const c of storeSuite({
  create: memoryStore,
  tenants: (tenant) => tenants.get(tenant) ?? tenants.set(tenant, memoryStore()).get(tenant)!,
}))
  test(c.name, c.run, c.timeout);

test("claims_keep_the_newest_revision_and_at_most_1024", async () => {
  const store = memoryStore();
  const claim = (id: number, revision: number) => store.claimIntent?.("home", "", `intent-${id}`, revision);
  for (let id = 0; id <= 1024; id++) expect(await claim(id, 1)).toBe(true);
  expect(await claim(1024, 1)).toBe(false);
  expect(await claim(1, 1)).toBe(false);
  // The oldest claim made room; a store may forget it.
  expect(await claim(0, 1)).toBe(true);
  // A newer revision forgets the older claims; an older revision can no longer claim.
  expect(await claim(5, 2)).toBe(true);
  expect(await claim(6, 1)).toBe(false);
  expect(await claim(1, 2)).toBe(true);
  await store.deletePlacement("home");
  expect(await claim(5, 2)).toBe(true);
});

// The reference cursor: base64url of `{ after, slot }`, bound to the slot it was issued for (spec §7.4).
const cursor = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

test("a_forged_cursor_is_rejected", async () => {
  const store = memoryStore();
  const { placement } = storeFixture();
  for (const id of ["a", "b", "c"]) await store.putPlacement({ ...placement, id, slot: "main" });
  const first = await store.listPlacements({ slot: "main", limit: 1 });
  expect(first.next).toBe(cursor({ after: ["a"], slot: "main" }));
  for (const forged of [
    String(first.next),
    cursor({ after: ["a"] }),
    cursor({ after: "a", slot: "main" }),
    cursor({ after: ["a", "b"], slot: "main" }),
    cursor({ after: ["a"], slot: "main", extra: 1 }),
    `${first.next}=`,
  ])
    await expect(store.listPlacements({ slot: "other", cursor: forged })).rejects.toMatchObject({
      errors: [{ kind: "invalid-document", pointer: "/cursor" }],
    });
  // A well-formed cursor only moves where a listing starts.
  expect((await store.listPlacements({ cursor: cursor({ after: ["b"] }) })).items.map((p) => p.id)).toEqual(["c"]);
  expect((await store.listPlacements({ cursor: cursor({ after: [""] }) })).items).toHaveLength(3);
});

test("a_deleted_version_refuses_another_hash_and_restores_the_same_one", async () => {
  const store = memoryStore();
  const { pkg } = storeFixture();
  const { id, version } = pkg.manifest;
  await store.putPackage(pkg);
  await store.deletePackage?.(id, version);
  expect(await store.listPackages?.()).toEqual({ items: [] });
  await expect(store.putPackage({ ...pkg, hash: `sha256-${"9".repeat(64)}` })).rejects.toMatchObject({
    errors: [{ kind: "version-conflict" }],
  });
  await store.putPackage(pkg);
  expect(await store.getPackage(id, version)).toEqual(pkg);
  expect(await store.listVersions?.(id)).toEqual([{ version, hash: pkg.hash }]);
});
