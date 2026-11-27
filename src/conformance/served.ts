import { LiveframeFailure } from "../errors.ts";
import type { ServedRecord, SessionRecord } from "../formats/served.ts";
import type { ServedStore } from "../host/served-store.ts";
import { type ConformanceCase, ConformanceFailure, check } from "./case.ts";

// Compare JSON records independent of the backend's object-key order.
function json(value: unknown): string | undefined {
  return JSON.stringify(value, (_, entry) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.keys(entry)
            .sort()
            .map((key) => [key, entry[key]]),
        )
      : entry,
  );
}

function session(version: number, text = "Hello"): SessionRecord {
  const served: ServedRecord = {
    format: "liveframe-served/1",
    placementId: "home",
    scope: "viewer:42",
    key: "0".repeat(64),
    revision: version,
    package: { id: "home", version: "1.0.0", hash: `sha256-${"a".repeat(64)}` },
    state: { filter: "open" },
    bound: {},
    tree: {
      format: "liveframe/1",
      catalogId: "proof.ui@1",
      surfaceId: "home",
      revision: version,
      root: { id: "root", kind: "text", props: { text } },
    },
  };
  return { version, served, actions: { "tasks.claim": { status: "ok" } } };
}

/** Each create call must open a fresh, empty store. */
export function servedSuite({ create }: { create(): ServedStore | Promise<ServedStore> }): ConformanceCase[] {
  const cases: ConformanceCase[] = [];
  function add(
    suffix: string,
    run: (store: ServedStore, equal: (actual: unknown, expected: unknown, detail: string) => void) => Promise<void>,
  ) {
    const name = `served_${suffix}`;
    cases.push({
      name,
      async run() {
        try {
          await run(await create(), (actual, expected, detail) =>
            check(json(actual) === json(expected), name, "§7.7", [detail]),
          );
        } catch (error) {
          if (error instanceof ConformanceFailure) throw error;
          throw new ConformanceFailure(name, "§7.7", [
            error instanceof Error ? error.message : "Served store operation rejected",
          ]);
        }
      },
    });
  }
  add("missing_key_is_undefined", async (store, equal) => {
    equal(await store.get("viewer:42/home"), undefined, "A key never written must read undefined");
  });
  add("first_put_needs_no_expected_version", async (store, equal) => {
    equal(await store.put("k", 1, session(1)), false, "A first put with an expected version must write nothing");
    equal(await store.get("k"), undefined, "A failed compare must write nothing");
    equal(await store.put("k", undefined, session(1)), true, "A first put with expected undefined must write");
    equal(await store.get("k"), session(1), "A written record must read back equal");
    equal(await store.put("k", undefined, session(9)), false, "expected undefined must not match a stored record");
    equal(await store.get("k"), session(1), "A failed compare must keep the stored record");
  });
  add("stale_expected_writes_nothing", async (store, equal) => {
    await store.put("k", undefined, session(1));
    equal(await store.put("k", 1, session(2)), true, "The stored version must match");
    for (const stale of [1, 3, 0])
      equal(await store.put("k", stale, session(stale + 1, "stale")), false, "A stale version must not match");
    equal(await store.get("k"), session(2), "A failed compare must never overwrite");
  });
  add("concurrent_puts_write_once", async (store, equal) => {
    await store.put("k", undefined, session(1));
    const writes = await Promise.all(
      Array.from({ length: 8 }, (_, index) => store.put("k", 1, session(2, `writer ${index}`))),
    );
    equal(writes.filter(Boolean).length, 1, "Concurrent puts with one expected version must write once");
    const winner = writes.indexOf(true);
    equal(await store.get("k"), session(2, `writer ${winner}`), "The winning put must be the stored record");
  });
  add("keys_are_isolated", async (store, equal) => {
    const keys = ["a", "A", "a/b", "a\\b", "任".repeat(512), "😀".repeat(512), JSON.stringify(["s1", "home", ""])];
    for (const [index, key] of keys.entries())
      equal(await store.put(key, undefined, session(1, `record ${index}`)), true, "A new key must start empty");
    for (const [index, key] of keys.entries())
      equal(await store.get(key), session(1, `record ${index}`), "Each key must read its own record");
    await store.delete("a");
    equal(await store.get("A"), session(1, "record 1"), "Deleting one key must keep the others");
    for (const key of ["", "k".repeat(513)]) {
      let failure: unknown;
      try {
        await store.get(key);
      } catch (error) {
        failure = error;
      }
      check(failure instanceof LiveframeFailure, "served_keys_are_isolated", "§7.7", [
        "A key outside 1 to 512 code points must reject, never fall back to a shared record",
      ]);
      equal(failure.errors[0]?.pointer, "/key", "Key failure must identify /key");
    }
  });
  add("values_are_copied", async (store, equal) => {
    const next = session(1) as { served: { state: { filter: string } } } & SessionRecord;
    await store.put("k", undefined, next);
    next.served.state.filter = "mutated";
    equal(await store.get("k"), session(1), "put must store a copy");
    const read = (await store.get("k")) as typeof next;
    read.served.state.filter = "mutated";
    equal(await store.get("k"), session(1), "get must return a copy");
  });
  add("delete_removes_the_record", async (store, equal) => {
    await store.put("k", undefined, session(1));
    await store.delete("k");
    equal(await store.get("k"), undefined, "A deleted key must read undefined");
    equal(await store.put("k", undefined, session(1)), true, "A deleted key must accept a first put again");
    await store.delete("never-written");
  });
  return cases;
}
