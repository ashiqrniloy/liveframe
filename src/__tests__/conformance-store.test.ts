import { expect, test } from "bun:test";
import { type ConformanceCase, ConformanceFailure, storeSuite } from "@arnilo/liveframe/conformance";
import { memoryStore, type Placement, type Store } from "@arnilo/liveframe/store";

const rule = (suffix: string) => `store_${suffix}`;
type Options = Omit<Parameters<typeof storeSuite>[0], "create">;
async function fails(create: () => Store, suffix: string, options: Options = {}) {
  const name = rule(suffix);
  const c = storeSuite({ create, ...options }).find((c) => c.name === name);
  expect(c).toBeDefined();
  if (!c) throw new Error("Missing conformance case");
  try {
    await c.run();
    throw new Error("Mutant passed");
  } catch (error) {
    expect(error).toBeInstanceOf(ConformanceFailure);
    expect(error).toMatchObject({ rule: name, spec: "§7.4" });
    expect((error as ConformanceFailure).details.length).toBeGreaterThan(0);
  }
}

test("store_suite_catches_broken_stores", async () => {
  await fails(() => {
    const store = memoryStore();
    let saved: Parameters<Store["putState"]>[2];
    return {
      ...store,
      putState: async (_, _scope, state) => {
        saved = state;
      },
      getState: async () => saved,
    };
  }, "copies_every_record_on_put_and_get");
  await fails(() => {
    let saved: Parameters<Store["putPackage"]>[0];
    return {
      ...memoryStore(),
      putPackage: async (pkg) => {
        saved = pkg;
      },
      getPackage: async () => saved,
    };
  }, "rejects_a_second_hash_for_an_existing_version");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      async deletePlacement(id) {
        const state = await store.getState(id, "");
        await store.deletePlacement(id);
        if (state !== undefined) await store.putState(id, "", state);
      },
    };
  }, "deletes_state_with_its_placement");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPlacements: async (query) => {
        const listed = await store.listPlacements(query);
        return { ...listed, items: [...listed.items].reverse() };
      },
    };
  }, "lists_placements_sorted_and_replaces_by_id");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPlacements: async (query) => {
        const listed = await store.listPlacements(query);
        return { ...listed, items: [...listed.items, null as never] };
      },
    };
  }, "lists_only_placement_records");
  await fails(memoryStore, "records_survive_reopen", { reopen: () => memoryStore() });
});

test("store_suite_cases_are_independent_and_runner_agnostic", async () => {
  const cases: ConformanceCase[] = storeSuite({ create: async () => memoryStore() });
  expect(cases).toHaveLength(30);
  expect(new Set(cases.map((c) => c.name)).size).toBe(30);
  await Promise.all(cases.map((c) => c.run()));
  const reopened = storeSuite({ create: memoryStore, reopen: async (store) => store });
  expect(reopened).toHaveLength(31);
  await Promise.all(reopened.map((c) => c.run()));
});

test("store_suite_catches_scope_leaks_and_incomplete_deletion", async () => {
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      putState: (id, _scope, state) => store.putState(id, "", state),
      getState: (id, _scope) => store.getState(id, ""),
    };
  }, "scoped_state_is_isolated");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      async deletePlacement(id) {
        const saved = await store.getState(id, "viewer:42");
        await store.deletePlacement(id);
        if (saved !== undefined) await store.putState(id, "viewer:42", saved);
      },
    };
  }, "delete_placement_removes_all_scopes");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      getState: (id, scope) => store.getState(id, typeof scope === "string" ? scope.slice(0, 128) : ""),
    };
  }, "scope_bound_enforced");
});

test("store_suite_wraps_adapter_errors_and_bounds_details", async () => {
  await fails(() => {
    throw new Error("offline");
  }, "opens_empty_and_returns_undefined_for_missing_records");
  const failure = new ConformanceFailure("rule", "§7.4", Array(30).fill("x".repeat(3000)));
  expect(failure.name).toBe("ConformanceFailure");
  expect(failure.details).toHaveLength(20);
  expect((failure.details[0] as string).length).toBeLessThanOrEqual(2000);
});

test("store_suite_catches_missing_values_style_collisions_and_corrupt_loads", async () => {
  await fails(
    () => ({ ...memoryStore(), getPackage: async () => null as never }),
    "opens_empty_and_returns_undefined_for_missing_records",
  );
  await fails(
    () => ({ ...memoryStore(), getState: async () => undefined }),
    "keeps_null_and_false_state_distinct_from_missing",
  );
  await fails(() => {
    let saved: Parameters<Store["putStyle"]>[0];
    return {
      ...memoryStore(),
      putStyle: async (style) => {
        saved = style;
      },
      getStyle: async () => saved,
    };
  }, "keys_styles_by_kind_id_and_version");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      async getPackage(id, version) {
        const pkg = await store.getPackage(id, version);
        return pkg && { ...pkg, code: `${pkg.code}// corrupted` };
      },
    };
  }, "records_load_through_load_placement");
  await fails(() => {
    let saved: Parameters<Store["putPackage"]>[0];
    return {
      ...memoryStore(),
      putPackage: async (pkg) => {
        saved = pkg;
      },
      getPackage: async () => saved,
    };
  }, "ignores_a_same_hash_put");
});

test("store_suite_checks_compare_and_set_when_present", async () => {
  // Ignores `expected`: every compare matches.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      putStateIf: async (id, scope, _expected, next) => {
        await store.putState(id, scope, next);
        return true;
      },
    };
  }, "put_state_if_compares_by_canonical_json");
  // Compares across scopes.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      putStateIf: async (id, _scope, expected, next) => (await store.putStateIf?.(id, "", expected, next)) === true,
    };
  }, "put_state_if_is_scoped");
  // A store without the method passes both cases.
  const { putStateIf: _, ...plain } = memoryStore();
  for (const c of storeSuite({ create: () => plain }).filter((c) => c.name.startsWith("store_put_state_if")))
    await c.run();
});

test("store_suite_catches_a_claim_that_is_not_scoped", async () => {
  // Always answers true: nothing is ever a duplicate.
  await fails(() => ({ ...memoryStore(), claimIntent: async () => true }), "claim_intent_claims_once");
  // Claims across scopes and placements.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      claimIntent: (_id, _scope, intentId, revision) => store.claimIntent!("all", "", intentId, revision),
    };
  }, "claim_intent_is_scoped");
  // A store without the method passes both cases.
  const { claimIntent: _, ...plain } = memoryStore();
  for (const c of storeSuite({ create: () => plain }).filter((c) => c.name.startsWith("store_claim_intent")))
    await c.run();
});

test("store_suite_round_trips_a_pinned_placement", async () => {
  const strip = (placement: Placement): Placement => ({
    ...placement,
    widget: { id: placement.widget.id, version: placement.widget.version },
  });
  await fails(() => {
    const store = memoryStore();
    return { ...store, putPlacement: (placement) => store.putPlacement(strip(placement)) };
  }, "round_trips_a_pinned_placement");
  for (const c of storeSuite({ create: memoryStore }).filter((c) => c.name === rule("round_trips_a_pinned_placement")))
    await c.run();
});

test("store_suite_checks_load_only_when_present", async () => {
  // Drops every pinned library from its answers.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      load: async (requests) =>
        (await (store.load as NonNullable<Store["load"]>)(requests)).map(
          (answer) => answer && { ...answer, libraries: [] },
        ),
    };
  }, "load_answers_like_separate_reads");
  // Answers the shared scope's state for every request.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      load: (requests) =>
        (store.load as NonNullable<Store["load"]>)(requests.map((request) => ({ ...request, scope: "" }))),
    };
  }, "load_answers_like_separate_reads");
  // A store without the method passes the case.
  const { load: _, ...plain } = memoryStore();
  for (const c of storeSuite({ create: () => plain }).filter(
    (c) => c.name === rule("load_answers_like_separate_reads"),
  ))
    await c.run();
});

test("store_suite_checks_listings_and_their_bounds", async () => {
  // Skips the last page: a resumed listing answers nothing.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPlacements: async (query) => (query?.cursor ? { items: [] } : store.listPlacements(query)),
    };
  }, "lists_placements_in_pages");
  // Offset paging: the cursor counts placements, so a deletion between pages skips one.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPlacements: async (query) => {
        const all = (await store.listPlacements()).items;
        const start = Number(query?.cursor ?? 0);
        const end = query?.limit === undefined ? all.length : start + query.limit;
        return end < all.length ? { items: all.slice(start, end), next: String(end) } : { items: all.slice(start) };
      },
    };
  }, "lists_placements_in_pages");
  // Says more remain on the last page.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPlacements: async (query) => ({ ...(await store.listPlacements(query)), next: "more" }),
    };
  }, "lists_placements_in_pages");
  // Ignores the slot filter, or matches it by prefix.
  await fails(() => {
    const store = memoryStore();
    return { ...store, listPlacements: ({ slot: _, ...query } = {}) => store.listPlacements(query) };
  }, "filters_placements_by_slot");
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPlacements: async ({ slot, ...query } = {}) => {
        const listed = await store.listPlacements(query);
        return { items: listed.items.filter((p) => slot === undefined || p.slot.startsWith(slot)) };
      },
    };
  }, "filters_placements_by_slot");
  // Accepts any limit, or any cursor.
  await fails(() => {
    const store = memoryStore();
    return { ...store, listPlacements: ({ limit: _, ...query } = {}) => store.listPlacements(query) };
  }, "rejects_a_bad_limit_or_cursor");
  await fails(() => {
    const store = memoryStore();
    return { ...store, listPlacements: ({ cursor: _, ...query } = {}) => store.listPlacements(query) };
  }, "rejects_a_bad_limit_or_cursor");
});

test("store_suite_checks_each_optional_method_only_when_present", async () => {
  const listPackages = (store: Store) => store.listPackages as NonNullable<Store["listPackages"]>;
  // A package listing that skips the last page.
  await fails(() => {
    const store = memoryStore();
    return { ...store, listPackages: async (query) => (query?.cursor ? { items: [] } : listPackages(store)(query)) };
  }, "lists_packages_and_versions_when_present");
  // A package listing that answers bodies.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listPackages: async (query) => {
        const listed = await listPackages(store)(query);
        return { ...listed, items: listed.items.map((entry) => ({ ...entry, manifest: {} })) };
      },
    };
  }, "lists_packages_and_versions_when_present");
  // A version listing in numeric order.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      listVersions: async (id) =>
        [...(await store.listVersions!(id))].sort((a, b) => Number(a.version) - Number(b.version)),
    };
  }, "lists_packages_and_versions_when_present");
  // A deletion that also removes a sibling version.
  await fails(() => {
    const store = memoryStore();
    return {
      ...store,
      deletePackage: async (id, version) => {
        await store.deletePackage!(id, version);
        await store.deletePackage!(id, "2");
      },
    };
  }, "delete_package_keeps_a_tombstone_when_present");
  // A deletion that frees the version: no tombstone.
  await fails(() => {
    const deleted = new Set<string>();
    // Without listings, so only the tombstone rule can fail.
    const { listPackages: _l, listVersions: _v, ...store } = memoryStore();
    return {
      ...store,
      getPackage: async (id, version) => (deleted.has(`${id}@${version}`) ? undefined : store.getPackage(id, version)),
      putPackage: async (pkg) => {
        if (!deleted.delete(`${pkg.manifest.id}@${pkg.manifest.version}`)) await store.putPackage(pkg);
      },
      deletePackage: async (id, version) => {
        deleted.add(`${id}@${version}`);
      },
    };
  }, "delete_package_keeps_a_tombstone_when_present");
  // A store without the optional methods passes their cases.
  const { listPackages: _l, listVersions: _v, deletePackage: _d, ...plain } = memoryStore();
  for (const c of storeSuite({ create: () => plain }).filter(
    (c) =>
      c.name === rule("lists_packages_and_versions_when_present") ||
      c.name === rule("delete_package_keeps_a_tombstone_when_present") ||
      c.name === rule("rejects_a_bad_limit_or_cursor"),
  ))
    await c.run();
});

// A tenant factory over memory stores: one store per name, as a database bound per request would be.
function tenantsOf(open: (tenant: string, shared: Store) => Store) {
  const shared = memoryStore();
  const stores = new Map<string, Store>();
  return (tenant: string) => {
    const store = stores.get(tenant) ?? open(tenant, shared);
    stores.set(tenant, store);
    return store;
  };
}

test("tenants_cannot_read_each_others_records", async () => {
  const cases = storeSuite({ create: memoryStore, tenants: tenantsOf(() => memoryStore()) });
  const c = cases.find((c) => c.name === rule("tenants_cannot_read_each_others_records"));
  expect(c).toBeDefined();
  await c?.run();
});

test("store_suite_fails_a_factory_that_ignores_the_tenant", async () => {
  await fails(memoryStore, "tenants_cannot_read_each_others_records", { tenants: tenantsOf((_, shared) => shared) });
  // Each record kind shared on its own: packages, placements, state, styles and load.
  const leaks: ((own: Store, shared: Store) => Partial<Store>)[] = [
    (_, shared) => ({ putPackage: (pkg) => shared.putPackage(pkg), getPackage: (id, v) => shared.getPackage(id, v) }),
    (_, shared) => ({
      putPlacement: (placement) => shared.putPlacement(placement),
      getPlacement: (id) => shared.getPlacement(id),
    }),
    (own, shared) => ({
      putPlacement: async (placement) => {
        await own.putPlacement(placement);
        await shared.putPlacement(placement);
      },
      listPlacements: () => shared.listPlacements(),
    }),
    (_, shared) => ({
      putState: (id, scope, state) => shared.putState(id, scope, state),
      getState: (id, scope) => shared.getState(id, scope),
    }),
    (own, shared) => ({
      putState: async (id, scope, state) => {
        await own.putState(id, scope, state);
        if (scope !== "") await shared.putState(id, scope, state);
      },
      getState: (id, scope) => (scope === "" ? own.getState(id, scope) : shared.getState(id, scope)),
    }),
    (_, shared) => ({ putStyle: (style) => shared.putStyle(style), getStyle: (k, id, v) => shared.getStyle(k, id, v) }),
    (own, shared) => ({
      putPlacement: async (placement) => {
        await own.putPlacement(placement);
        await shared.putPlacement(placement);
      },
      load: (requests) => (shared.load as NonNullable<Store["load"]>).call(shared, requests),
    }),
  ];
  for (const leak of leaks)
    await fails(memoryStore, "tenants_cannot_read_each_others_records", {
      tenants: tenantsOf((_, shared) => {
        const own = memoryStore();
        return { ...own, ...leak(own, shared) };
      }),
    });
});

test("store_suite_without_tenants_runs_the_same_cases_as_before", async () => {
  const plain = storeSuite({ create: memoryStore }).map((c) => c.name);
  const tenanted = storeSuite({ create: memoryStore, tenants: tenantsOf(() => memoryStore()) }).map((c) => c.name);
  expect(plain).not.toContain(rule("tenants_cannot_read_each_others_records"));
  expect(tenanted).toEqual([...plain, rule("tenants_cannot_read_each_others_records")]);
});
