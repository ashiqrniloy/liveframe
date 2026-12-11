import { LiveframeFailure } from "../errors.ts";
import type { Json } from "../formats/tree.ts";
import {
  loadPlacement,
  type Placement,
  type PlacementOverride,
  type Store,
  validatePlacementHistory,
} from "../store/index.ts";
import { type ConformanceCase, ConformanceFailure, check } from "./case.ts";
import { boundFixture, libraryFixture, storeFixture } from "./fixture.ts";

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

/** The failure an operation rejects with, or `undefined` when it resolves or rejects with anything else. */
async function rejection(operation: () => Promise<unknown> | undefined): Promise<LiveframeFailure | undefined> {
  try {
    await operation();
  } catch (error) {
    if (error instanceof LiveframeFailure) return error;
  }
  return undefined;
}

/**
 * Each create call must open a fresh, empty scope; reopen opens that same scope again. tenants opens
 * the store bound to one tenant (spec §7.4 rule 2): two calls with one name share records, and two
 * names share nothing.
 */
export function storeSuite({
  create,
  reopen,
  tenants,
}: {
  create(): Store | Promise<Store>;
  reopen?(store: Store): Store | Promise<Store>;
  tenants?(tenant: string): Store | Promise<Store>;
}): ConformanceCase[] {
  const cases: ConformanceCase[] = [];
  function add(
    suffix: string,
    run: (store: Store, equal: (actual: unknown, expected: unknown, detail: string) => void) => Promise<void>,
  ) {
    const name = `store_${suffix}`;
    cases.push({
      name,
      async run() {
        try {
          await run(await create(), (actual, expected, detail) =>
            check(json(actual) === json(expected), name, "§7.4", [detail]),
          );
        } catch (error) {
          if (error instanceof ConformanceFailure) throw error;
          throw new ConformanceFailure(name, "§7.4", [
            error instanceof Error ? error.message : "Store operation rejected",
          ]);
        }
      },
    });
  }
  add("scoped_state_is_isolated", async (store, equal) => {
    const scopes = [
      "",
      "viewer:42",
      "viewer:43",
      "../escape",
      "任".repeat(128),
      "😀".repeat(128),
      "Queue",
      "queue",
      "a/b",
      "a\\b",
    ];
    for (const [index, scope] of scopes.entries()) {
      equal(await store.getState("home", scope), undefined, "A new scope must start empty");
      await store.putState("home", scope, { index });
      await store.putState("other", scope, false);
    }
    for (const [index, scope] of scopes.entries()) {
      equal(await store.getState("home", scope), { index }, "State must be keyed by placement and scope");
      equal(await store.getState("other", scope), false, "Placements must remain independent");
    }
  });
  add("delete_placement_removes_all_scopes", async (store, equal) => {
    const { placement } = storeFixture();
    await store.putPlacement(placement);
    for (const id of [placement.id, "orphan", "other"])
      for (const scope of ["", "viewer:42", "../escape", "任".repeat(128)]) await store.putState(id, scope, { scope });
    for (const id of [placement.id, "orphan"]) {
      await store.deletePlacement(id);
      await store.deletePlacement(id);
      for (const scope of ["", "viewer:42", "../escape", "任".repeat(128)]) {
        equal(await store.getState(id, scope), undefined, "Deletion must remove every scope, including orphan state");
        equal(await store.getState("other", scope), { scope }, "Deletion must preserve other placements");
      }
    }
  });
  add("scope_bound_enforced", async (store, equal) => {
    await store.putState("home", "", false);
    for (const scope of ["a".repeat(129), "😀".repeat(129), undefined, null, 42]) {
      for (const operation of [
        () => store.getState("home", scope as string),
        () => store.putState("home", scope as string, true),
      ]) {
        let failure: unknown;
        try {
          await operation();
        } catch (error) {
          failure = error;
        }
        check(failure instanceof LiveframeFailure, "store_scope_bound_enforced", "§7.4", [
          "Invalid scopes must reject, never fall back to shared state",
        ]);
        equal(failure.errors[0]?.kind, "invalid-document", "Scope failure must be typed");
        equal(failure.errors[0]?.pointer, "/scope", "Scope failure must identify /scope");
      }
    }
    equal(await store.getState("home", ""), false, "Invalid scopes must not overwrite shared state");
  });
  // Optional method (spec §7.4): a store without `putStateIf` passes these cases unchanged.
  add("put_state_if_compares_by_canonical_json", async (store, equal) => {
    if (!store.putStateIf) return;
    equal(await store.putStateIf("home", "", { a: 1 }, { a: 2 }), false, "Absent state must not match a value");
    equal(await store.getState("home", ""), undefined, "A failed compare must write nothing");
    equal(await store.putStateIf("home", "", undefined, { a: 1, b: [1, 2] }), true, "undefined must match no state");
    equal(await store.putStateIf("home", "", undefined, { a: 9 }), false, "undefined must not match stored state");
    equal(
      await store.putStateIf("home", "", { b: [1, 2], a: 1 }, { a: 2 }),
      true,
      "Equal JSON must match regardless of key order",
    );
    equal(await store.getState("home", ""), { a: 2 }, "A matched compare must write the next state");
    for (const stale of [{ a: 1, b: [1, 2] }, { a: "2" }, { a: 2, b: null }, 2, null])
      equal(await store.putStateIf("home", "", stale, { a: 3 }), false, "A different stored state must not match");
    equal(await store.getState("home", ""), { a: 2 }, "A failed compare must keep the stored state");
    const next = { a: { deep: 1 } };
    await store.putStateIf("home", "", { a: 2 }, next);
    next.a.deep = 2;
    equal(await store.getState("home", ""), { a: { deep: 1 } }, "putStateIf must store a copy");
  });
  add("put_state_if_is_scoped", async (store, equal) => {
    if (!store.putStateIf) return;
    await store.putState("home", "viewer:42", { n: 1 });
    equal(await store.putStateIf("home", "", { n: 1 }, { n: 2 }), false, "Another scope's state must not match");
    equal(await store.putStateIf("other", "viewer:42", { n: 1 }, { n: 2 }), false, "Another placement must not match");
    equal(await store.putStateIf("home", "viewer:43", undefined, { n: 3 }), true, "A new scope must start empty");
    equal(await store.getState("home", "viewer:42"), { n: 1 }, "Writes must stay within their scope");
    let failure: unknown;
    try {
      await store.putStateIf("home", "a".repeat(129), undefined, true);
    } catch (error) {
      failure = error;
    }
    check(failure instanceof LiveframeFailure, "store_put_state_if_is_scoped", "§7.4", [
      "An invalid scope must reject, never fall back to shared state",
    ]);
    equal(failure.errors[0]?.pointer, "/scope", "Scope failure must identify /scope");
  });
  // Optional method (spec §7.4): a store without `claimIntent` passes these cases unchanged.
  add("claim_intent_claims_once", async (store, equal) => {
    if (!store.claimIntent) return;
    equal(await store.claimIntent("home", "", "intent-0000000001", 1), true, "A first claim must succeed");
    equal(await store.claimIntent("home", "", "intent-0000000001", 1), false, "A repeated claim must fail");
    equal(await store.claimIntent("home", "", "intent-0000000002", 1), true, "Another id must be claimable");
    const claims = await Promise.all(
      Array.from({ length: 8 }, () => store.claimIntent?.("home", "", "intent-0000000003", 1)),
    );
    equal(claims.filter(Boolean).length, 1, "Concurrent claims of one id must succeed exactly once");
  });
  add("claim_intent_is_scoped", async (store, equal) => {
    if (!store.claimIntent) return;
    const id = "intent-0000000001";
    equal(await store.claimIntent("home", "viewer:42", id, 1), true, "A first claim must succeed");
    equal(await store.claimIntent("home", "viewer:43", id, 1), true, "Another scope's claim must not block");
    equal(await store.claimIntent("home", "", id, 1), true, "The shared scope must not see a viewer's claim");
    equal(await store.claimIntent("other", "viewer:42", id, 1), true, "Another placement's claim must not block");
    equal(await store.claimIntent("home", "viewer:42", id, 1), false, "The claim must hold within its scope");
    let failure: unknown;
    try {
      await store.claimIntent("home", "a".repeat(129), id, 1);
    } catch (error) {
      failure = error;
    }
    check(failure instanceof LiveframeFailure, "store_claim_intent_is_scoped", "§7.4", [
      "An invalid scope must reject, never fall back to shared claims",
    ]);
    equal(failure.errors[0]?.pointer, "/scope", "Scope failure must identify /scope");
  });
  // Optional methods (spec §7.4): a store without `putPlacementIf` or `placementHistory` passes these unchanged.
  const revised = (revision: number, params: Json = { n: revision }): Placement => ({
    ...storeFixture().placement,
    params,
    revision,
  });
  add("put_placement_if_writes_only_at_the_expected_revision", async (store, equal) => {
    if (!store.putPlacementIf) return;
    const { id } = storeFixture().placement;
    equal(await store.putPlacementIf(revised(1), 0), false, "Revision 0 must not match an absent placement");
    equal(await store.getPlacement(id), undefined, "A failed compare must write nothing");
    equal(await store.putPlacementIf(revised(1), undefined), true, "undefined must match no stored placement");
    equal(await store.putPlacementIf(revised(1), undefined), false, "undefined must not match a stored placement");
    equal(await store.putPlacementIf(revised(2), 1), true, "The stored revision must match");
    equal(await store.putPlacementIf(revised(2, { n: 9 }), 1), false, "A stale revision must not match");
    equal(await store.getPlacement(id), revised(2), "A failed compare must keep the stored placement");
    const failure = await rejection(() => store.putPlacementIf?.(revised(4), 2));
    const { kind, pointer } = failure?.errors[0] ?? {};
    equal({ kind, pointer }, { kind: "invalid-document", pointer: "/revision" }, "A skipped revision must reject");
    const unrevised = { ...storeFixture().placement, id: "legacy" };
    await store.putPlacement(unrevised);
    equal(await store.putPlacementIf({ ...unrevised, revision: 1 }, 0), true, "No revision must read as 0");
    const writes = await Promise.all([
      store.putPlacementIf(revised(3, { n: "a" }), 2),
      store.putPlacementIf(revised(3, { n: "b" }), 2),
    ]);
    equal(writes.filter(Boolean).length, 1, "Concurrent writes at one revision must succeed exactly once");
    equal(await store.getPlacement(id), revised(3, writes[0] ? { n: "a" } : { n: "b" }), "The winner must be stored");
  });
  add("placement_history_is_newest_first_and_paged", async (store, equal) => {
    if (!store.putPlacementIf || !store.placementHistory) return;
    const { id } = storeFixture().placement;
    equal(await store.placementHistory(id), { items: [] }, "A new placement must have no history");
    const unrevised = { ...storeFixture().placement, params: { n: 0 } };
    await store.putPlacement(unrevised);
    for (const revision of [1, 2, 3]) await store.putPlacementIf(revised(revision), revision - 1);
    await store.putPlacement(revised(3, { n: "unconditional" }));
    const all = await store.placementHistory(id);
    equal(all, { items: [revised(2), revised(1), unrevised] }, "History must be newest first");
    equal(validatePlacementHistory(id, all).ok, true, "History must hold valid revisions of the placement");
    const first = await store.placementHistory(id, { limit: 2 });
    equal(first.items, [revised(2), revised(1)], "A limit must bound the page");
    const rest = await store.placementHistory(id, { limit: 2, ...(first.next && { cursor: first.next }) });
    equal(rest, { items: [unrevised] }, "next must resume after the last revision returned");
    equal(await store.placementHistory("other"), { items: [] }, "History must be kept per placement");
    for (const limit of [0, 101, 1.5])
      equal(
        (await rejection(() => store.placementHistory?.(id, { limit })))?.errors[0]?.pointer,
        "/limit",
        "A limit outside 1 to 100 must reject at /limit",
      );
  });
  add("delete_placement_removes_its_history", async (store, equal) => {
    if (!store.putPlacementIf || !store.placementHistory) return;
    const { id } = storeFixture().placement;
    await store.putPlacementIf(revised(1), undefined);
    await store.putPlacementIf(revised(2), 1);
    await store.deletePlacement(id);
    equal(await store.placementHistory(id), { items: [] }, "Deleting a placement must remove its history");
    equal(await store.putPlacementIf(revised(1), undefined), true, "A deleted placement must start again");
    equal(await store.placementHistory(id), { items: [] }, "A new first revision must replace nothing");
  });
  const scoped = (scope: string, revision: number, placementId = storeFixture().placement.id): PlacementOverride => ({
    placementId,
    scope,
    revision,
    set: { params: { n: revision }, order: revision },
  });
  add("put_override_if_writes_only_at_the_expected_revision", async (store, equal) => {
    if (!store.putOverrideIf || !store.getOverrides || !store.deleteOverride) return;
    const { id } = storeFixture().placement;
    const scopes = ["org:acme", "任".repeat(128), "../escape"];
    equal(await store.getOverrides(id, scopes), [], "A new placement must have no overrides");
    equal(await store.putOverrideIf(scoped("org:acme", 1), 0), false, "Revision 0 must not match an absent override");
    equal(await store.putOverrideIf(scoped("org:acme", 1), undefined), true, "undefined must match no override");
    equal(await store.putOverrideIf(scoped("org:acme", 1), undefined), false, "undefined must not match a stored one");
    equal(await store.putOverrideIf(scoped("org:acme", 2), 1), true, "The stored revision must match");
    equal(await store.putOverrideIf(scoped("../escape", 1), undefined), true, "Overrides must be keyed by scope");
    equal(await store.putOverrideIf(scoped("org:acme", 1, "other"), undefined), true, "and by placement");
    const failure = await rejection(() => store.putOverrideIf?.(scoped("org:acme", 4), 2));
    const { kind, pointer } = failure?.errors[0] ?? {};
    equal({ kind, pointer }, { kind: "invalid-document", pointer: "/revision" }, "A skipped revision must reject");
    equal(
      (await rejection(() => store.putOverrideIf?.(scoped("", 1), undefined)))?.errors[0]?.pointer,
      "/scope",
      "An empty scope must reject at /scope",
    );
    equal(
      await store.getOverrides(id, [...scopes].reverse()),
      [scoped("../escape", 1), scoped("org:acme", 2)],
      "getOverrides must answer in the requested scope order, skipping a scope with none",
    );
    equal(
      (await rejection(() => store.getOverrides?.(id, ["org:acme", "org:acme"])))?.errors[0]?.pointer,
      "/scopes/1",
      "A repeated scope must reject at /scopes/<i>",
    );
    await store.deleteOverride(id, "org:acme");
    await store.deleteOverride(id, "org:acme");
    equal(await store.getOverrides(id, scopes), [scoped("../escape", 1)], "deleteOverride must remove one override");
    equal(await store.getOverrides("other", ["org:acme"]), [scoped("org:acme", 1, "other")], "Others must remain");
  });
  add("delete_placement_removes_its_overrides", async (store, equal) => {
    if (!store.putOverrideIf || !store.getOverrides) return;
    const { placement } = storeFixture();
    await store.putPlacement(placement);
    await store.putOverrideIf(scoped("org:acme", 1), undefined);
    await store.putOverrideIf(scoped("org:acme", 1, "other"), undefined);
    await store.deletePlacement(placement.id);
    equal(await store.getOverrides(placement.id, ["org:acme"]), [], "Deleting a placement must remove its overrides");
    equal(await store.getOverrides("other", ["org:acme"]), [scoped("org:acme", 1, "other")], "Others must remain");
  });
  add("opens_empty_and_returns_undefined_for_missing_records", async (store, equal) => {
    equal(await store.listPlacements(), { items: [] }, "A new scope must have no placements");
    equal(await store.getPackage("missing", "1"), undefined, "Missing package must be undefined");
    equal(await store.getState("missing", ""), undefined, "Missing state must be undefined");
    for (const kind of ["theme", "designSystem"] as const)
      equal(await store.getStyle(kind, "missing", "1"), undefined, "Missing style must be undefined");
    await store.putPlacement(storeFixture().placement);
    equal(await (await create()).listPlacements(), { items: [] }, "create must open an independent empty scope");
  });
  add("gets_a_placement_by_id", async (store, equal) => {
    const { placement } = storeFixture();
    equal(await store.getPlacement(placement.id), undefined, "Missing placement must be undefined");
    await store.putPlacement({ ...placement, id: "other" });
    await store.putPlacement(placement);
    equal(await store.getPlacement(placement.id), placement, "Placement must round trip by id");
    equal(await store.getPlacement("other"), { ...placement, id: "other" }, "Reads must be keyed, not positional");
    await store.putPlacement({ ...placement, slot: "other" });
    equal(await store.getPlacement(placement.id), { ...placement, slot: "other" }, "A put must replace by id");
    await store.deletePlacement(placement.id);
    equal(await store.getPlacement(placement.id), undefined, "Deletion must remove the placement");
  });
  add("round_trips_a_pinned_placement", async (store, equal) => {
    const { options, pkg, placement } = storeFixture();
    const pinned = { ...placement, widget: { ...placement.widget, hash: pkg.hash } };
    await store.putPackage(pkg);
    await store.putPlacement(pinned);
    equal(await store.getPlacement(pinned.id), pinned, "A placement's widget.hash pin must round trip");
    const loaded = await loadPlacement(store, pinned.id, options);
    equal(loaded.ok ? loaded.value.package.hash : loaded.errors[0]?.kind, pkg.hash, "A pinned placement must load");
    await store.putPlacement({ ...pinned, widget: { ...pinned.widget, hash: `sha256-${"0".repeat(64)}` } });
    const swapped = await loadPlacement(store, pinned.id, options);
    const refused = swapped.ok ? undefined : swapped.errors[0];
    equal(
      [refused?.kind, refused?.pointer],
      ["hash-mismatch", "/widget/hash"],
      "A pin that names other content must refuse the load",
    );
  });
  add("rejects_a_second_hash_with_a_typed_failure", async (store) => {
    const { pkg } = storeFixture();
    await store.putPackage(pkg);
    let failure: unknown;
    try {
      await store.putPackage({ ...pkg, hash: `sha256-${"1".repeat(64)}` });
    } catch (error) {
      failure = error;
    }
    const name = "store_rejects_a_second_hash_with_a_typed_failure";
    check(failure instanceof LiveframeFailure, name, "§7.4", ["putPackage must reject a conflicting hash"]);
    check(failure.errors[0]?.kind === "version-conflict", name, "§7.4", [
      `Expected version-conflict, received ${failure.errors[0]?.kind ?? "no error"}`,
    ]);
  });
  add("loads_the_libraries_a_package_pins", async (store, equal) => {
    const { options, library, dependent, placement } = libraryFixture();
    await store.putPackage(library);
    await store.putPackage(dependent);
    await store.putPlacement(placement);
    const loaded = await loadPlacement(store, placement.id, options);
    check(loaded.ok, "store_loads_the_libraries_a_package_pins", "§7.4", [
      `Expected the placement to load, received ${loaded.ok ? "" : loaded.errors[0]?.kind}`,
    ]);
    equal(loaded.value.libraries, [library], "loadPlacement must return the pinned library packages");
    equal(loaded.value.package.hash, dependent.hash, "loadPlacement must return the dependent package");
  });
  add("loads_a_bound_param_from_the_source_state_in_scope", async (store, equal) => {
    const { options, pkg, source, reader } = boundFixture();
    await store.putPackage(pkg);
    await store.putPlacement(reader);
    equal(await store.getPlacement(reader.id), reader, "A placement's bind must round trip");
    await store.putState(source.id, "viewer:42", { count: 5 });
    const params = async (scope: string) => {
      const loaded = await loadPlacement(store, reader.id, options, { scope });
      return loaded.ok ? loaded.value.params : loaded.errors[0]?.kind;
    };
    equal(await params("viewer:42"), { count: 5 }, "A bound param must read the source's state in the reader's scope");
    equal(await params(""), { count: 0 }, "A bound param must take its default when the source has no state");
  });
  add("reports_a_missing_library_as_not_found", async (store, equal) => {
    const { options, dependent, placement } = libraryFixture();
    await store.putPackage(dependent);
    await store.putPlacement(placement);
    const loaded = await loadPlacement(store, placement.id, options);
    equal(loaded.ok ? undefined : loaded.errors[0]?.kind, "not-found", "A pinned library the store lacks is not-found");
  });
  // Optional method (spec §7.4): a store without `load` passes this case unchanged.
  add("load_answers_like_separate_reads", async (store, equal) => {
    if (!store.load) return;
    const { options, library, dependent, placement } = libraryFixture();
    await store.putPackage(library);
    await store.putPackage(dependent);
    await store.putPlacement(placement);
    await store.putState(placement.id, "viewer:42", { count: 4 });
    const answers = await store.load([
      { placementId: placement.id, scope: "viewer:42" },
      { placementId: "missing", scope: "" },
      { placementId: placement.id, scope: "" },
    ]);
    equal(answers.length, 3, "load must answer once per request, in order");
    equal(answers[0]?.placement, placement, "load must answer the stored placement");
    equal(answers[0]?.package, dependent, "load must answer the placement's package");
    equal(answers[0]?.libraries, [library], "load must answer every library the package pins");
    equal(answers[0]?.state, { count: 4 }, "load must answer the state in the requested scope");
    equal(answers[1], undefined, "load must answer undefined for a missing placement");
    equal(answers[2]?.state, undefined, "load must not answer another scope's state");
    const loaded = await loadPlacement(store, placement.id, options, { scope: "viewer:42" });
    equal(loaded.ok ? loaded.value.libraries : loaded.errors[0]?.kind, [library], "A placement must load through load");
  });
  add("keeps_every_valid_id", async (store, equal) => {
    const { placement } = storeFixture();
    // 128 code points is the longest record id the formats allow; the rest cover
    // traversal, non-ASCII and case-only differences.
    const ids = ["任".repeat(128), "é😀", "../escape", "Queue", "queue"];
    for (const id of ids) {
      await store.putPlacement({ ...placement, id });
      await store.putState(id, "", { id });
    }
    for (const id of ids) {
      equal(await store.getPlacement(id), { ...placement, id }, "Every valid id must round trip");
      equal(await store.getState(id, ""), { id }, "Every valid id must key state too");
    }
    equal((await store.listPlacements()).items.length, ids.length, "Every valid id must be listable");
    await store.deletePlacement("../escape");
    equal(await store.getPlacement("../escape"), undefined, "Escaped ids must delete by id");
    equal(await store.getState("../escape", ""), undefined, "Deletion must take state with it");
    equal((await store.listPlacements()).items.length, ids.length - 1, "Deletion must remove exactly one placement");
  });
  add("rejects_a_second_hash_for_an_existing_version", async (store, equal) => {
    const { pkg } = storeFixture();
    await store.putPackage(pkg);
    let kind: unknown;
    try {
      await store.putPackage({ ...pkg, hash: `sha256-${"0".repeat(64)}` });
    } catch (error) {
      if (!(error instanceof LiveframeFailure)) throw error;
      kind = error.errors[0]?.kind;
    }
    equal(kind, "version-conflict", "Changed hashes must reject with version-conflict");
    equal(await store.getPackage(pkg.manifest.id, pkg.manifest.version), pkg, "Conflict must preserve the original");
    const next = { ...pkg, manifest: { ...pkg.manifest, version: "2" } };
    await store.putPackage(next);
    equal(await store.getPackage(next.manifest.id, "2"), next, "Different versions must coexist");
    equal(await store.getPackage(pkg.manifest.id, pkg.manifest.version), pkg, "New versions must preserve old ones");
  });
  add("ignores_a_same_hash_put", async (store, equal) => {
    const { pkg } = storeFixture();
    await store.putPackage(pkg);
    await store.putPackage({ ...pkg, code: "ignored same-hash content" });
    equal(
      await store.getPackage(pkg.manifest.id, pkg.manifest.version),
      pkg,
      "Same-hash puts must preserve the original",
    );
  });
  add("copies_every_record_on_put_and_get", async (store, equal) => {
    const { pkg, placement, style } = storeFixture();
    const input = JSON.parse(JSON.stringify(pkg));
    await store.putPackage(input);
    input.manifest.id = "changed";
    const read = await store.getPackage(pkg.manifest.id, pkg.manifest.version);
    equal(read, pkg, "Package put must copy nested records");
    if (read) (read.scenarios[0] as { name: string }).name = "changed";
    equal(await store.getPackage(pkg.manifest.id, pkg.manifest.version), pkg, "Package get must copy nested records");
    const placed = { ...placement, params: { nested: [1] } };
    await store.putPlacement(placed);
    placed.params.nested.push(2);
    const listed = (await store.listPlacements()).items;
    equal(listed[0]?.params, { nested: [1] }, "Placement put must copy nested params");
    if (listed[0]) (listed[0].params as { nested: number[] }).nested.push(3);
    equal((await store.listPlacements()).items[0]?.params, { nested: [1] }, "Placement list must copy nested params");
    const state = { nested: [1] };
    await store.putState(placement.id, "", state);
    state.nested.push(2);
    const saved = await store.getState(placement.id, "");
    equal(saved, { nested: [1] }, "State put must copy nested values");
    (saved as typeof state).nested.push(3);
    equal(await store.getState(placement.id, ""), { nested: [1] }, "State get must copy nested values");
    await store.putStyle(style);
    style.body.nested.push(2);
    const styled = await store.getStyle(style.kind, style.id, style.version);
    equal(styled?.body, { nested: [1] }, "Style put must copy nested values");
    if (styled) (styled.body as typeof state).nested.push(3);
    equal(
      (await store.getStyle(style.kind, style.id, style.version))?.body,
      { nested: [1] },
      "Style get must copy nested values",
    );
  });
  add("lists_placements_sorted_and_replaces_by_id", async (store, equal) => {
    const { placement } = storeFixture();
    await store.putPlacement(placement);
    await store.putPlacement({ ...placement, id: "a" });
    await store.putPlacement({ ...placement, slot: "other" });
    equal(
      await store.listPlacements(),
      {
        items: [
          { ...placement, id: "a" },
          { ...placement, slot: "other" },
        ],
      },
      "Placements must sort by id and replace rather than duplicate",
    );
  });
  add("lists_only_placement_records", async (store, equal) => {
    const { placement } = storeFixture();
    await store.putPlacement(placement);
    await store.putPlacement({ ...placement, id: "a" });
    const listed: readonly unknown[] = (await store.listPlacements()).items;
    equal(
      listed.map((entry) =>
        typeof entry === "object" && entry !== null && !Array.isArray(entry)
          ? typeof (entry as { id?: unknown }).id
          : typeof entry,
      ),
      ["string", "string"],
      "Placement list must hold only records with a string id",
    );
  });
  add("lists_placements_in_pages", async (store, equal) => {
    const { placement } = storeFixture();
    const ids = Array.from({ length: 25 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    for (const id of [...ids].reverse()) await store.putPlacement({ ...placement, id });
    equal((await store.listPlacements()).items.length, 25, "Without limit every placement must be one page");
    equal((await store.listPlacements({ limit: 25 })).next, undefined, "next must be absent when nothing remains");
    const seen: string[] = [];
    let next: string | undefined;
    for (let pages = 0; pages === 0 || (next !== undefined && pages < 30); pages++) {
      const listed = await store.listPlacements(next === undefined ? { limit: 10 } : { limit: 10, cursor: next });
      equal(listed.items.length <= 10, true, "A page must hold at most limit placements");
      seen.push(...listed.items.map((entry) => entry.id));
      next = listed.next;
      // A cursor resumes after a key, not an offset: deleting a listed placement must not skip the next one.
      if (pages === 0) await store.deletePlacement("p00");
    }
    equal(next, undefined, "A paged listing must end");
    equal(seen, ids, "Pages must cover every placement once, in id order");
  });
  add("filters_placements_by_slot", async (store, equal) => {
    const { placement } = storeFixture();
    const slots = { a: "home.main", b: "home.main2", c: "home", d: "home.main", e: "Home.main" };
    for (const [id, slot] of Object.entries(slots)) await store.putPlacement({ ...placement, id, slot });
    const main = (id: string) => ({ ...placement, id, slot: "home.main" });
    equal(await store.listPlacements({ slot: "home.main" }), { items: [main("a"), main("d")] }, "slot is exact");
    const first = await store.listPlacements({ slot: "home.main", limit: 1 });
    equal(first.items, [main("a")], "A slot page must start at the slot's first placement");
    equal(typeof first.next, "string", "A slot page must say when more remain");
    equal(
      await store.listPlacements({ slot: "home.main", limit: 1, ...(first.next ? { cursor: first.next } : {}) }),
      { items: [main("d")] },
      "A cursor must resume within its slot",
    );
    equal(await store.listPlacements({ slot: "missing" }), { items: [] }, "An unused slot must list nothing");
  });
  // A listing's typed refusal as [kind, pointer]; a resolved listing is undefined.
  async function refusal(operation: () => Promise<unknown>): Promise<unknown> {
    try {
      await operation();
    } catch (error) {
      if (!(error instanceof LiveframeFailure)) throw error;
      return [error.errors[0]?.kind, error.errors[0]?.pointer];
    }
    return undefined;
  }
  add("rejects_a_bad_limit_or_cursor", async (store, equal) => {
    await store.putPlacement(storeFixture().placement);
    const { listPackages } = store;
    const listings: ((query: object) => Promise<unknown>)[] = [(query) => store.listPlacements(query)];
    if (listPackages) listings.push((query) => listPackages.call(store, query));
    for (const list of listings) {
      for (const limit of [0, -1, 1.5, 1001, Number.NaN, Number.POSITIVE_INFINITY, "10"])
        equal(await refusal(() => list({ limit })), ["invalid-document", "/limit"], "A bad limit must reject");
      for (const cursor of ["", "!", "not a cursor", "%%", 7])
        equal(await refusal(() => list({ cursor })), ["invalid-document", "/cursor"], "A forged cursor must reject");
      equal(await refusal(() => list({ limit: 1000 })), undefined, "A limit of 1,000 must be accepted");
    }
  });
  add("lists_packages_and_versions_when_present", async (store, equal) => {
    if (!store.listPackages && !store.listVersions) return;
    const { pkg } = storeFixture();
    const at = (id: string, version: string, digit: string) => ({
      ...pkg,
      manifest: { ...pkg.manifest, id, version },
      hash: `sha256-${digit.repeat(64)}`,
    });
    // "10" sorts before "2": versions sort by code unit, not as numbers.
    for (const stored of [at("b.widget", "2", "3"), at("a.widget", "1", "4"), at("b.widget", "10", "5")])
      await store.putPackage(stored);
    const identities = [
      { id: "a.widget", version: "1", hash: `sha256-${"4".repeat(64)}` },
      { id: "b.widget", version: "10", hash: `sha256-${"5".repeat(64)}` },
      { id: "b.widget", version: "2", hash: `sha256-${"3".repeat(64)}` },
    ];
    if (store.listPackages) {
      equal(await store.listPackages(), { items: identities }, "listPackages must answer identities, sorted");
      const seen: unknown[] = [];
      let next: string | undefined;
      for (let pages = 0; pages === 0 || (next !== undefined && pages < 10); pages++) {
        const listed = await store.listPackages(next === undefined ? { limit: 1 } : { limit: 1, cursor: next });
        seen.push(...listed.items);
        next = listed.next;
      }
      equal(seen, identities, "Package pages must cover every package once, in order");
    }
    if (store.listVersions) {
      equal(
        await store.listVersions("b.widget"),
        identities.slice(1).map(({ version, hash }) => ({ version, hash })),
        "listVersions must answer one id's versions, sorted",
      );
      equal(await store.listVersions("missing"), [], "An unknown id must have no versions");
    }
  });
  add("delete_package_keeps_a_tombstone_when_present", async (store, equal) => {
    if (!store.deletePackage) return;
    const { pkg, placement, options } = storeFixture();
    const { id, version } = pkg.manifest;
    const sibling = { ...pkg, manifest: { ...pkg.manifest, version: "2" }, hash: `sha256-${"6".repeat(64)}` };
    await store.putPackage(pkg);
    await store.putPackage(sibling);
    await store.putPlacement(placement);
    await store.deletePackage(id, version);
    await store.deletePackage(id, version);
    await store.deletePackage("missing", "1");
    equal(await store.getPackage(id, version), undefined, "A deleted package must read as absent");
    equal(await store.getPackage(id, "2"), sibling, "Deletion must remove only the named version");
    equal(await store.getPlacement(placement.id), placement, "Deletion must keep placements");
    if (store.listPackages)
      equal(
        await store.listPackages(),
        { items: [{ id, version: "2", hash: sibling.hash }] },
        "A deleted package must not be listed",
      );
    if (store.listVersions)
      equal(await store.listVersions(id), [{ version: "2", hash: sibling.hash }], "A tombstone must not be listed");
    const missing = await loadPlacement(store, placement.id, options);
    equal(
      missing.ok ? "loaded" : [missing.errors[0]?.kind, missing.errors[0]?.pointer],
      ["not-found", "/widget"],
      "A placement whose package was deleted must be not-found",
    );
    equal(
      await refusal(() => store.putPackage({ ...pkg, hash: `sha256-${"7".repeat(64)}` })),
      ["version-conflict", ""],
      "A deleted version must still refuse another hash",
    );
    await store.putPackage(pkg);
    equal(await store.getPackage(id, version), pkg, "The same hash must restore a deleted package");
    const restored = await loadPlacement(store, placement.id, options);
    equal(restored.ok, true, "A restored package must load");
  });
  add("keeps_null_and_false_state_distinct_from_missing", async (store, equal) => {
    for (const state of [null, false]) {
      await store.putState("home", "", state);
      equal(await store.getState("home", ""), state, "Null and false are stored values");
      equal(await store.getState("missing", ""), undefined, "Missing state must remain undefined");
    }
  });
  add("keys_styles_by_kind_id_and_version", async (store, equal) => {
    const { style } = storeFixture();
    const styles = [
      style,
      { ...style, version: "2" },
      { ...style, id: "other" },
      { ...style, kind: "designSystem" as const },
    ];
    for (const record of styles) await store.putStyle(record);
    for (const record of styles)
      equal(
        await store.getStyle(record.kind, record.id, record.version),
        record,
        "Style keys must include kind, id and version",
      );
  });
  add("deletes_state_with_its_placement", async (store, equal) => {
    const { pkg, placement } = storeFixture();
    await store.putPackage(pkg);
    await store.putPlacement(placement);
    await store.putPlacement({ ...placement, id: "other" });
    await store.putState("other", "", false);
    for (const id of [placement.id, "orphan"]) {
      await store.putState(id, "", 1);
      await store.deletePlacement(id);
      equal(await store.getState(id, ""), undefined, "Deletion must remove state including orphan state");
    }
    await store.deletePlacement(placement.id);
    equal(
      await store.listPlacements(),
      { items: [{ ...placement, id: "other" }] },
      "Deletion must remove only the named placement",
    );
    equal(await store.getState("other", ""), false, "Deletion must preserve unrelated state");
    equal(await store.getPackage(pkg.manifest.id, pkg.manifest.version), pkg, "Deletion must preserve packages");
  });
  add("records_load_through_load_placement", async (store, equal) => {
    const { pkg, placement, options } = storeFixture();
    await store.putPackage(pkg);
    await store.putPlacement(placement);
    const expected = { package: pkg, params: placement.params, state: pkg.manifest.initialState };
    equal(
      await loadPlacement(store, placement.id, options),
      { ok: true, value: expected },
      "Stored records must verify and load",
    );
    await store.putState(placement.id, "", { count: 4 });
    equal(
      await loadPlacement(store, placement.id, options),
      { ok: true, value: { ...expected, state: { count: 4 } } },
      "Valid stored state must load",
    );
    await store.putState(placement.id, "", { count: "outdated" });
    const reset = await loadPlacement(store, placement.id, options);
    check(reset.ok, "store_records_load_through_load_placement", "§7.4", reset.ok ? [] : reset.errors);
    equal({ ...reset.value, reset: undefined }, expected, "Invalid state must reset to initial state");
    check(
      reset.value.reset?.some((error) => error.pointer === "/state/count"),
      "store_records_load_through_load_placement",
      "§7.4",
      ["State reset must report the invalid field"],
    );
    equal(await store.getState(placement.id, ""), { count: "outdated" }, "Loading must not persist the reset");
  });
  add("a_malformed_sibling_does_not_block_a_load", async (store, equal) => {
    const { pkg, placement, options } = storeFixture();
    await store.putPackage(pkg);
    await store.putPlacement(placement);
    // A store holds whatever a previous launch wrote, including records this release rejects.
    await store.putPlacement({ id: "broken", slot: 1 } as unknown as typeof placement);
    equal(
      await loadPlacement(store, placement.id, options),
      { ok: true, value: { package: pkg, params: placement.params, state: pkg.manifest.initialState } },
      "A malformed sibling record must not block a load",
    );
    equal(await store.getPlacement("broken"), { id: "broken", slot: 1 }, "Reads must not hide the sibling");
    const broken = await loadPlacement(store, "broken", options);
    equal(broken.ok, false, "Loading the malformed record itself must fail");
    check(
      !broken.ok && broken.errors[0]?.kind === "invalid-document",
      "store_a_malformed_sibling_does_not_block_a_load",
      "§7.4",
      ["A malformed record must report invalid-document when it is the one loaded"],
    );
  });
  if (reopen)
    add("records_survive_reopen", async (store, equal) => {
      const { pkg, placement, style } = storeFixture();
      await store.putPackage(pkg);
      await store.putPlacement(placement);
      await store.putState(placement.id, "", { count: 3 });
      await store.putState(placement.id, "viewer:42", { count: 42 });
      await store.putStyle(style);
      const opened = await reopen(store);
      equal(await opened.getPackage(pkg.manifest.id, pkg.manifest.version), pkg, "Package must survive reopen");
      equal(await opened.listPlacements(), { items: [placement] }, "Placement must survive reopen");
      equal(await opened.getState(placement.id, ""), { count: 3 }, "State must survive reopen");
      equal(await opened.getState(placement.id, "viewer:42"), { count: 42 }, "Scoped state must survive reopen");
      equal(await opened.getStyle(style.kind, style.id, style.version), style, "Style must survive reopen");
    });
  if (tenants)
    add("tenants_cannot_read_each_others_records", async (_store, equal) => {
      // Each run names its own tenants, so a database kept across runs starts them empty.
      const run = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
      const a = await tenants(`lftenant-${run}-a`);
      const b = await tenants(`lftenant-${run}-b`);
      const { pkg, placement, style } = storeFixture();
      const { id, version } = pkg.manifest;
      await a.putPackage(pkg);
      await a.putPlacement(placement);
      await a.putState(placement.id, "", { count: 1 });
      await a.putState(placement.id, "viewer:42", { count: 42 });
      await a.putStyle(style);
      equal(await a.getPlacement(placement.id), placement, "A tenant must read its own records");
      equal(await b.getPackage(id, version), undefined, "A tenant must not read another tenant's package");
      equal(await b.getPlacement(placement.id), undefined, "A tenant must not read another tenant's placement");
      equal(await b.listPlacements(), { items: [] }, "A tenant must not list another tenant's placements");
      if (b.listPackages)
        equal(await b.listPackages(), { items: [] }, "A tenant must not list another tenant's packages");
      if (b.listVersions) equal(await b.listVersions(id), [], "A tenant must not list another tenant's versions");
      for (const scope of ["", "viewer:42"])
        equal(await b.getState(placement.id, scope), undefined, "A tenant must not read another tenant's state");
      equal(await b.getStyle(style.kind, style.id, style.version), undefined, "Styles must be per tenant");
      if (b.load)
        equal(await b.load([{ placementId: placement.id, scope: "" }]), [undefined], "load must be per tenant");
      const other = { ...pkg, hash: `sha256-${"2".repeat(64)}` };
      await b.putPackage(other);
      equal(await b.getPackage(id, version), other, "A tenant's package versions must be its own");
      equal(await a.getPackage(id, version), pkg, "Another tenant's put must not change a package");
      equal(
        await (await tenants(`lftenant-${run}-a`)).getState(placement.id, ""),
        { count: 1 },
        "One name, one tenant",
      );
    });
  return cases;
}
