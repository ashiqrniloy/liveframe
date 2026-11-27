import { expect, test } from "bun:test";
import { ConformanceFailure, servedSuite } from "@arnilo/liveframe/conformance";
import { memoryServedStore, type ServedStore, type SessionRecord } from "@arnilo/liveframe/host";
import { Ajv2020 } from "ajv/dist/2020.js";
import { schemaDocument } from "../formats/registry.ts";
import { validateSessionRecord } from "../formats/served.ts";
import { treeSchema } from "../formats/tree.ts";

async function failures(create: () => ServedStore): Promise<string[]> {
  const failed: string[] = [];
  for (const c of servedSuite({ create }))
    try {
      await c.run();
    } catch (error) {
      expect(error).toBeInstanceOf(ConformanceFailure);
      expect(error).toMatchObject({ rule: c.name, spec: "§7.7" });
      failed.push(c.name);
    }
  return failed;
}

/** The memory store with one method broken. */
function mutant(change: Partial<ServedStore>): () => ServedStore {
  return () => ({ ...memoryServedStore(), ...change });
}

test("memory_served_store_passes_the_suite", async () => {
  const cases = servedSuite({ create: () => memoryServedStore() });
  expect(cases.map((c) => c.name)).toEqual([
    "served_missing_key_is_undefined",
    "served_first_put_needs_no_expected_version",
    "served_stale_expected_writes_nothing",
    "served_concurrent_puts_write_once",
    "served_keys_are_isolated",
    "served_values_are_copied",
    "served_delete_removes_the_record",
  ]);
  expect(await failures(() => memoryServedStore())).toEqual([]);
});

test("served_suite_fails_a_store_that_overwrites_on_a_stale_expected", async () => {
  const create = (): ServedStore => {
    const store = memoryServedStore();
    return {
      ...store,
      async put(key, _expected, next) {
        await store.delete(key);
        return store.put(key, undefined, next);
      },
    };
  };
  expect(await failures(create)).toEqual([
    "served_first_put_needs_no_expected_version",
    "served_stale_expected_writes_nothing",
  ]);
});

test("served_suite_fails_a_store_that_is_not_atomic", async () => {
  const create = (): ServedStore => {
    const store = memoryServedStore();
    return {
      ...store,
      async put(key, expected, next) {
        if ((await store.get(key))?.version !== expected) return false;
        await new Promise((resolve) => setTimeout(resolve, 1));
        await store.delete(key);
        return store.put(key, undefined, next);
      },
    };
  };
  expect(await failures(create)).toEqual(["served_concurrent_puts_write_once"]);
});

test("served_suite_fails_a_store_that_shares_keys", async () => {
  const create = (): ServedStore => {
    const store = memoryServedStore();
    const shared = (key: string) => (key.length > 512 || key === "" ? key : key.toLowerCase().slice(0, 1));
    return {
      get: (key) => store.get(shared(key)),
      put: (key, expected, next) => store.put(shared(key), expected, next),
      delete: (key) => store.delete(shared(key)),
    };
  };
  expect(await failures(create)).toEqual(["served_keys_are_isolated"]);
});

test("served_suite_fails_a_store_that_accepts_an_invalid_key", async () => {
  const create = (): ServedStore => {
    const store = memoryServedStore();
    const safe = (key: string) => `#${key}`.slice(0, 512);
    return {
      get: (key) => store.get(safe(key)),
      put: (key, expected, next) => store.put(safe(key), expected, next),
      delete: (key) => store.delete(safe(key)),
    };
  };
  expect(await failures(create)).toEqual(["served_keys_are_isolated"]);
});

test("served_suite_fails_a_store_that_returns_its_own_reference", async () => {
  const create = (): ServedStore => {
    const records = new Map<string, SessionRecord>();
    return {
      get: async (key) => records.get(key),
      async put(key, expected, next) {
        if (records.get(key)?.version !== expected) return false;
        records.set(key, next);
        return true;
      },
      delete: async (key) => void records.delete(key),
    };
  };
  // It also skips the key check, which the suite reports separately.
  expect(await failures(create)).toEqual(["served_keys_are_isolated", "served_values_are_copied"]);
});

test("served_suite_fails_a_store_whose_delete_keeps_the_record", async () => {
  expect(await failures(mutant({ delete: async () => {} }))).toEqual(["served_delete_removes_the_record"]);
});

test("session_schema_and_checker_agree", async () => {
  const served = await Bun.file(new URL("../../conformance/corpus/served/docs/valid.json", import.meta.url)).json();
  const ajv = new Ajv2020({ strict: false });
  ajv.addSchema({ $id: "urn:liveframe:ui-tree:1", ...treeSchema });
  ajv.addSchema(schemaDocument("served"));
  const schema = ajv.getSchema("urn:liveframe:served:1#/$defs/session");
  if (!schema) throw new Error("Missing $defs/session");
  const cases: [unknown, boolean][] = [
    [{ version: 1, served, actions: {} }, true],
    [{ version: 4, served, actions: { "claim:42": { status: "ok", action: "tasks.claim", value: { id: 1 } } } }, true],
    [{ version: 0, served, actions: {} }, false],
    [{ version: 1.5, served, actions: {} }, false],
    [{ version: 1, served: { ...served, format: "liveframe-served/2" }, actions: {} }, false],
    [{ version: 1, served: { ...served, tree: { ...served.tree, root: 1 } }, actions: {} }, false],
    [{ version: 1, served, actions: [] }, false],
    [{ version: 1, served }, false],
    [{ version: 1, served, actions: {}, extra: true }, false],
  ];
  for (const [doc, valid] of cases) {
    expect(schema(doc)).toBe(valid);
    expect(validateSessionRecord(doc).ok).toBe(valid);
  }
});
