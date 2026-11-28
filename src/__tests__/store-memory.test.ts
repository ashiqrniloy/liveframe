import { expect, test } from "bun:test";
import { storeSuite } from "@arnilo/liveframe/conformance";
import { memoryStore } from "@arnilo/liveframe/store";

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
