// Plan 045 T7: a page of placements renders with one round of reads and one `resolve` call (LF-30).
import { expect, test } from "bun:test";
import {
  type Json,
  type LiveframeError,
  obj,
  type Result,
  str,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import {
  type HostEvent,
  type PageRequest,
  type Rendered,
  renderPlacement,
  renderPlacements,
  type Served,
  type SourceCall,
  type SourceResult,
} from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore, type Store } from "@arnilo/liveframe/store";
import type { Template } from "@arnilo/liveframe/template";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const errorsOf = (result: Result<unknown>): readonly LiveframeError[] => {
  if (result.ok) throw new Error("Expected a failure");
  return result.errors;
};

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: {},
    sources: { "notes.read": { description: "A note", params: obj({}), result: str({ maxLength: 20 }) } },
  }),
);
const installs = { "proof.ui@1": { catalog, capabilities } };
const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const template: Template = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { kind: "text", key: "label", props: { text: { $path: "state.label" } } },
      { kind: "text", key: "note", props: { text: { $path: "data.note" } } },
    ],
  },
};
const pkg = value(
  pack(
    {
      template,
      manifest: {
        format: "liveframe-manifest/1",
        id: "notes",
        version: "1.0.0",
        catalogId: "proof.ui@1",
        params: schema({}),
        state: schema({ label: { type: "string", maxLength: 40 } }),
        context: schema({}),
        initialState: { label: "first" },
        sources: { note: { source: "notes.read", params: {} } },
        actions: [],
      },
      scenarios: [{ name: "default", params: {}, state: { label: "first" }, context: {}, data: { note: "n" } }],
    } as never,
    installs["proof.ui@1"],
  ),
);

const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);

/** A memory store holding the twelve placements, each with its own state. */
async function installed() {
  const store = memoryStore();
  await store.putPackage(pkg);
  for (const id of ids) {
    await store.putPlacement({ id, slot: "main", widget: { id: "notes", version: "1.0.0" }, params: {} });
    await store.putState(id, "alice", { label: `label ${id}` });
  }
  return store;
}

/** `store` behind a spy: counts `load` calls and every read made outside them. */
function spied(store: Store, withLoad: boolean) {
  const seen = { loads: [] as unknown[], reads: 0 };
  const counted =
    <A extends unknown[], R>(read: (...args: A) => R) =>
    (...args: A): R => {
      seen.reads++;
      return read(...args);
    };
  const spy: Store = {
    ...store,
    getPlacement: counted((id) => store.getPlacement(id)),
    getPackage: counted((id, version) => store.getPackage(id, version)),
    getState: counted((id, scope) => store.getState(id, scope)),
  };
  if (withLoad)
    spy.load = async (requests) => {
      seen.loads.push(requests);
      return (store.load as NonNullable<Store["load"]>).call(store, requests);
    };
  else delete (spy as { load?: unknown }).load;
  return { store: spy, seen };
}

/** A resolver that answers each call under its `id` with a note naming its placement, recording every call. */
function noting() {
  const calls: (readonly SourceCall[])[] = [];
  const resolve = async (batch: readonly SourceCall[]) => {
    calls.push(batch);
    return Object.fromEntries(
      batch.map((call) => [call.id, { ok: true, value: `note ${call.placementId}` } satisfies SourceResult]),
    );
  };
  return { calls, resolve };
}

type Resolve = (calls: readonly SourceCall[], viewer: unknown) => Promise<Record<string, SourceResult>>;
const wiring = (store: Store, resolve: Resolve, extra = {}) => ({
  store,
  runner: templateRunner(),
  installs,
  resolve,
  viewer: "alice",
  ...extra,
});
const request = (placementId: string, extra: Partial<PageRequest> = {}): PageRequest => ({
  placementId,
  catalogId: "proof.ui@1",
  scope: "alice",
  context: {},
  ...extra,
});
/** What a host compares: everything but the process-local validator. */
const comparable = (result: Result<Rendered>) => {
  if (!result.ok) return result;
  const { served, ...rest } = result.value;
  const { validator: _validator, ...data } = served;
  return { ...rest, served: data };
};
const texts = (served: Served) => (served.tree.root.children ?? []).map((node) => node.props?.text);

test("twelve_placements_are_read_in_one_round_and_resolved_once", async () => {
  const { store, seen } = spied(await installed(), true);
  const { calls, resolve } = noting();
  const page = await renderPlacements(
    wiring(store, resolve),
    ids.map((id) => request(id)),
  );
  expect(page.map((entry) => entry.ok)).toEqual(ids.map(() => true));
  // One `load` call with every placement, and no read outside it.
  expect(seen.loads).toEqual([ids.map((placementId) => ({ placementId, scope: "alice" }))]);
  expect(seen.reads).toBe(0);
  // One `resolve` call with every source call of the page, each named by its placement.
  expect(calls).toHaveLength(1);
  expect(calls[0]).toEqual(
    ids.map((placementId, i) => ({
      id: JSON.stringify([i, "note"]),
      placementId,
      alias: "note",
      source: "notes.read",
      params: {},
    })),
  );
  expect(page.map((entry) => texts(value(entry).served))).toEqual(ids.map((id) => [`label ${id}`, `note ${id}`]));
});

test("a_page_without_store_load_reads_every_placement_together", async () => {
  const { store, seen } = spied(await installed(), false);
  const { calls, resolve } = noting();
  // Hold every read until all twelve placements have asked: a page that loaded in turn would never finish.
  const gate = Promise.withResolvers<void>();
  let arrived = 0;
  const held: Store = {
    ...store,
    getPlacement: async (id) => {
      if (++arrived === ids.length) gate.resolve();
      await gate.promise;
      return store.getPlacement(id);
    },
  };
  const page = await renderPlacements(
    wiring(held, resolve),
    ids.map((id) => request(id)),
  );
  expect(page.every((entry) => entry.ok)).toBe(true);
  expect(seen.reads).toBe(ids.length * 3);
  expect(calls).toHaveLength(1);
});

test("a_page_equals_twelve_separate_renders", async () => {
  for (const withLoad of [true, false]) {
    const { store } = spied(await installed(), withLoad);
    const { resolve } = noting();
    const pageEvents: HostEvent[] = [];
    const aloneEvents: HostEvent[] = [];
    const host = wiring(store, resolve);
    const first = await renderPlacements(
      { ...host, onEvent: (e: HostEvent) => pageEvents.push(e) },
      ids.map((id) => request(id)),
    );
    const alone = await Promise.all(
      ids.map((id) => renderPlacement({ ...host, ...request(id), onEvent: (e: HostEvent) => aloneEvents.push(e) })),
    );
    expect(first.map(comparable)).toEqual(alone.map(comparable));

    // A second page against `previous`: half the placements changed, so patches and skips both appear.
    for (const id of ids.slice(0, 6)) await store.putState(id, "alice", { label: `next ${id}` });
    const previous = (i: number) => value(first[i] as Result<Rendered>).served;
    const second = await renderPlacements(
      { ...host, onEvent: (e: HostEvent) => pageEvents.push(e) },
      ids.map((id, i) => request(id, { previous: previous(i) })),
    );
    const secondAlone = await Promise.all(
      ids.map((id, i) =>
        renderPlacement({
          ...host,
          ...request(id, { previous: previous(i) }),
          onEvent: (e: HostEvent) => aloneEvents.push(e),
        }),
      ),
    );
    expect(second.map(comparable)).toEqual(secondAlone.map(comparable));
    expect(second.map((entry) => value(entry).skipped)).toEqual(ids.map((_, i) => i >= 6));
    expect(second.slice(0, 6).every((entry) => !value(entry).skipped && "patch" in value(entry))).toBe(true);
    const byPlacement = (events: HostEvent[]) => ids.map((id) => events.filter((e) => e.placementId === id));
    expect(byPlacement(pageEvents)).toEqual(byPlacement(aloneEvents));
  }
});

test("two_placements_with_the_same_alias_get_their_own_data", async () => {
  const { store } = spied(await installed(), true);
  const { calls, resolve } = noting();
  // The same placement twice, as a page may hold it: the request index keeps the ids apart.
  const page = await renderPlacements(wiring(store, resolve), [request("p0"), request("p1"), request("p0")]);
  expect(calls[0]?.map((call) => call.id)).toEqual(['[0,"note"]', '[1,"note"]', '[2,"note"]']);
  expect(page.map((entry) => texts(value(entry).served)[1])).toEqual(["note p0", "note p1", "note p0"]);
});

test("a_resolver_that_answers_by_alias_fails_every_call_of_the_page", async () => {
  const { store } = spied(await installed(), true);
  const events: HostEvent[] = [];
  const byAlias = async (calls: readonly SourceCall[]) =>
    Object.fromEntries(calls.map((call) => [call.alias, { ok: true, value: "x" } satisfies SourceResult]));
  const page = await renderPlacements(wiring(store, byAlias, { onEvent: (e: HostEvent) => events.push(e) }), [
    request("p0"),
    request("p1"),
  ]);
  for (const entry of page)
    expect(errorsOf(entry)).toEqual([{ kind: "render-failed", pointer: "/data/note", message: "Source failed" }]);
  expect(events.filter((e) => e.type === "source-failed").map((e) => e.placementId)).toEqual(["p0", "p1"]);
});

test("one_failed_placement_does_not_fail_the_page", async () => {
  const { store } = spied(await installed(), true);
  await store.putState("p2", "alice", { label: "x".repeat(41) }); // reset, not a failure
  const { resolve } = noting();
  // A bad value for p1 only: it misses the result schema and fails its own placement.
  const resolveBadOne = async (calls: readonly SourceCall[]) => {
    const answers = await resolve(calls);
    return { ...answers, [JSON.stringify([1, "note"])]: { ok: true, value: "y".repeat(21) } satisfies SourceResult };
  };
  const page = await renderPlacements(wiring(store, resolveBadOne), [
    request("p0"),
    request("p1"),
    request("p2"),
    request("missing"),
    request("p3", { catalogId: "other@1" }),
    request("p4", { scope: "a".repeat(600) }),
  ]);
  expect(texts(value(page[0] as Result<Rendered>).served)).toEqual(["label p0", "note p0"]);
  expect(errorsOf(page[1] as Result<Rendered>)[0]?.pointer).toBe("/data/note");
  const reset = value(page[2] as Result<Rendered>);
  expect(!reset.skipped && reset.reset?.length).toBe(1);
  expect(errorsOf(page[3] as Result<Rendered>)).toEqual([
    { kind: "not-found", pointer: "", message: "Placement missing not found" },
  ]);
  expect(errorsOf(page[4] as Result<Rendered>)[0]?.kind).toBe("catalog-mismatch");
  expect(errorsOf(page[5] as Result<Rendered>)[0]?.pointer).toBe("/scope");
});

test("a_resolve_rejection_fails_every_call_with_the_fixed_message", async () => {
  const { store } = spied(await installed(), true);
  const events: HostEvent[] = [];
  const rejecting = async (): Promise<Record<string, SourceResult>> => {
    throw new Error("db password in here");
  };
  const page = await renderPlacements(wiring(store, rejecting, { onEvent: (e: HostEvent) => events.push(e) }), [
    request("p0"),
    request("p1"),
  ]);
  for (const entry of page)
    expect(errorsOf(entry)).toEqual([{ kind: "render-failed", pointer: "/data/note", message: "Source failed" }]);
  expect(JSON.stringify(events)).not.toContain("password");
  expect(events.filter((e) => e.type === "source-failed")).toEqual([
    { type: "source-failed", placementId: "p0", alias: "note", source: "notes.read", reason: "failed" },
    { type: "source-failed", placementId: "p1", alias: "note", source: "notes.read", reason: "failed" },
  ]);
});

test("page_answers_are_checked_per_placement", async () => {
  const { store } = spied(await installed(), true);
  // An answer for a call the page did not make is ignored; a missing one is `failed` for its placement only.
  const answers = async () => ({
    [JSON.stringify([0, "note"])]: { ok: true, value: "mine" } satisfies SourceResult,
    [JSON.stringify([7, "note"])]: { ok: true, value: "nobody's" } satisfies SourceResult,
    note: { ok: true, value: "by alias" } satisfies SourceResult,
  });
  const page = await renderPlacements(wiring(store, answers), [request("p0"), request("p1")]);
  expect(texts(value(page[0] as Result<Rendered>).served)[1]).toBe("mine");
  expect(errorsOf(page[1] as Result<Rendered>)).toEqual([
    { kind: "render-failed", pointer: "/data/note", message: "Source failed" },
  ]);
});

test("a_store_load_answer_fails_only_its_own_placement", async () => {
  const base = await installed();
  const store: Store = {
    ...base,
    load: async (requests) => {
      const answers = await (base.load as NonNullable<Store["load"]>).call(base, requests);
      // The second answer is another placement's record.
      return answers.map((answer, i) => (i === 1 ? answers[0] : answer));
    },
  };
  const page = await renderPlacements(wiring(store, noting().resolve), [request("p0"), request("p1"), request("p2")]);
  expect(page.map((entry) => entry.ok)).toEqual([true, false, true]);
  expect(errorsOf(page[1] as Result<Rendered>)[0]?.pointer).toBe("/id");

  const short: Store = { ...base, load: async () => [] };
  for (const entry of await renderPlacements(wiring(short, noting().resolve), [request("p0"), request("p1")]))
    expect(errorsOf(entry)).toEqual([
      { kind: "invalid-document", pointer: "/load", message: "Expected one answer per request" },
    ]);
});

test("a_page_with_its_own_state_reads_that_placement_separately", async () => {
  const { store, seen } = spied(await installed(), true);
  const page = await renderPlacements(wiring(store, noting().resolve), [
    request("p0"),
    request("p1", { state: { label: "given" } }),
  ]);
  expect(seen.loads).toEqual([[{ placementId: "p0", scope: "alice" }]]);
  expect(seen.reads).toBe(2); // p1's placement and package, never its state
  expect(texts(value(page[1] as Result<Rendered>).served)[0]).toBe("given");
});

test("more_than_64_requests_fail_every_entry", async () => {
  const { store, seen } = spied(await installed(), true);
  const { calls, resolve } = noting();
  const page = await renderPlacements(
    wiring(store, resolve),
    Array.from({ length: 65 }, () => request("p0")),
  );
  expect(page).toHaveLength(65);
  for (const entry of page)
    expect(errorsOf(entry)).toEqual([
      { kind: "limit-exceeded", pointer: "/requests", message: "Expected at most 64 requests" },
    ]);
  expect(seen.loads).toHaveLength(0);
  expect(calls).toHaveLength(0);
  expect(await renderPlacements(wiring(store, resolve), [])).toEqual([]);
});

test("the_viewer_reaches_resolve_unread", async () => {
  const { store } = spied(await installed(), true);
  const viewer = Object.freeze({ id: "alice" }) as unknown as Json;
  const seenViewers: unknown[] = [];
  const resolve = async (calls: readonly SourceCall[], who: unknown) => {
    seenViewers.push(who);
    return noting().resolve(calls);
  };
  await renderPlacements({ ...wiring(store, resolve), viewer }, [request("p0"), request("p1")]);
  expect(seenViewers).toHaveLength(1);
  expect(seenViewers[0]).toBe(viewer);
});
