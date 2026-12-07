/** Plan 051 Task 4: the page fetcher and the validated read (spec §11, design P.1–P.9). */
import { describe, expect, test } from "bun:test";
import { compileValidator, type Json, type UiNode, type UiTree } from "@arnilo/liveframe";
import {
  createSurfaceCore,
  type NodeContext,
  type ResourceFetcher,
  type ResourcePage,
  type SurfaceCoreOptions,
  type SurfaceEvent,
} from "@arnilo/liveframe/surface";
import { checkPage } from "../surface/page.ts";
import { compileSchema } from "../validate/schema.ts";
import {
  catalog,
  conformanceCapabilities,
  firstPage,
  manifest,
  rowsHandle,
  rowsResource,
} from "./fixtures/conformance-intents.ts";

const validator = compileValidator({ catalog, capabilities: conformanceCapabilities, manifest });
const maxPage = 50;

const list = (handle: Json = rowsHandle): UiNode => ({
  id: "root/rows",
  kind: "pagedList",
  props: { label: "Tasks", rows: handle },
});
const title: UiNode = { id: "root/title", kind: "text", props: { text: "Tasks" } };
const tree = (children: UiNode[] = [title, list()], extra: Partial<UiTree> = {}): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children },
  ...extra,
});

function setup(options: Partial<SurfaceCoreOptions> = {}, initial: UiTree = tree()) {
  const events: SurfaceEvent[] = [];
  const intents: unknown[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    onEvent: (event) => void events.push(event),
    ...options,
  });
  const accepted = core.accept(initial);
  if (!accepted.ok) throw new Error(JSON.stringify(accepted.errors));
  const node = (id = "root/rows"): NodeContext | undefined =>
    core.snapshot().root?.items.find((item) => item.id === id);
  return { core, events, intents, node };
}
const answering =
  (answer: unknown, seen: unknown[] = []): ResourceFetcher =>
  async (request) => {
    seen.push(request);
    return answer as ResourcePage;
  };
const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `t${i}`, title: `Row ${i}` }));

test("page_is_validated_before_the_implementation_reads_it", async () => {
  const seen: unknown[] = [];
  const { node } = setup({ resources: answering(firstPage, seen) });
  const page = await node()?.resource("rows").read({ limit: 20 });
  expect(page).toEqual(firstPage as ResourcePage);
  // The implementation reads a frozen copy, so nothing the fetcher keeps can change what was checked.
  expect(Object.isFrozen(page)).toBe(true);
  expect(Object.isFrozen(page?.rows[0])).toBe(true);
  expect(page).not.toBe(firstPage as never);
  expect(seen).toEqual([{ handle: rowsHandle, limit: 20 }]);
  const bad = setup({ resources: answering({ rows: [{ id: "t1", title: 7 }] }) });
  await expect(bad.node()?.resource("rows").read({ limit: 20 })).rejects.toMatchObject({
    name: "RendererError",
    errors: [expect.objectContaining({ kind: "invalid-prop", pointer: "/rows/0/title" })],
  });
});

test("limit_is_clamped_to_max_page_and_the_cursor_is_passed", async () => {
  const seen: { limit: number; cursor?: string }[] = [];
  const { node } = setup({ resources: answering({ rows: [] }, seen) });
  const reader = node()?.resource("rows");
  await reader?.read({ limit: 5000 });
  await reader?.read({ limit: 0, cursor: "c2" });
  expect(seen.map(({ limit, cursor }) => ({ limit, cursor }))).toEqual([
    { limit: maxPage, cursor: undefined },
    { limit: 1, cursor: "c2" },
  ]);
  await expect(reader?.read({ limit: 1.5 })).rejects.toMatchObject({ errors: [{ pointer: "/limit" }] });
  expect(seen).toHaveLength(2);
});

test("failing_page_draws_the_node_fallback_and_raises_resource_rejected", async () => {
  const { core, node, events, intents } = setup({ resources: answering({ rows: rows(1), extra: true }) });
  const before = core.snapshot().root;
  const sibling = before?.items[0];
  let notified = 0;
  core.subscribe(() => notified++);
  await expect(node()?.resource("rows").read({ limit: 20 })).rejects.toMatchObject({ name: "RendererError" });
  expect(notified).toBe(1);
  expect(node()?.fault).toEqual([expect.objectContaining({ pointer: "/extra" })]);
  // Only the faulted node and its ancestors are rebuilt.
  expect(core.snapshot().root).not.toBe(before);
  expect(core.snapshot().root?.items[0]).toBe(sibling);
  expect(events).toEqual([
    {
      type: "resource-rejected",
      nodeId: "root/rows",
      prop: "rows",
      errors: [expect.objectContaining({ pointer: "/extra" })],
    },
  ]);
  expect(intents).toEqual([]);
  // A revision with the same handle keeps the fault; one with another handle clears it.
  core.accept(tree([title, list()], { revision: 2 }));
  expect(node()?.fault).toBeDefined();
  core.accept(tree([title, list({ $handle: "v2.other", of: rowsResource })], { revision: 3 }));
  expect(node()?.fault).toBeUndefined();
});

test("oversized_page_and_overlong_cursor_are_rejected", async () => {
  const long = "x".repeat(600);
  const oversized = setup({ resources: answering({ rows: rows(maxPage) }), pageBytes: 1024 });
  await expect(oversized.node()?.resource("rows").read({ limit: maxPage })).rejects.toMatchObject({
    errors: [{ kind: "limit-exceeded" }],
  });
  const tooMany = setup({ resources: answering({ rows: rows(3) }) });
  await expect(tooMany.node()?.resource("rows").read({ limit: 2 })).rejects.toMatchObject({
    errors: [{ kind: "limit-exceeded", pointer: "/rows" }],
  });
  const next = setup({ resources: answering({ rows: [], next: long }) });
  await expect(next.node()?.resource("rows").read({ limit: 2 })).rejects.toMatchObject({
    errors: [{ pointer: "/next" }],
  });
  const seen: unknown[] = [];
  const cursor = setup({ resources: answering({ rows: [] }, seen) });
  await expect(cursor.node()?.resource("rows").read({ limit: 2, cursor: long })).rejects.toMatchObject({
    errors: [{ pointer: "/cursor" }],
  });
  expect(seen).toEqual([]);
  for (const total of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const counted = setup({ resources: answering({ rows: [], total }) });
    await expect(counted.node()?.resource("rows").read({ limit: 2 })).rejects.toMatchObject({
      errors: [{ pointer: "/total" }],
    });
  }
  for (const pageBytes of [1023, 16 * 1024 * 1024 + 1, 2048.5]) {
    const bad = setup({ resources: answering({ rows: [] }), pageBytes });
    await expect(bad.node()?.resource("rows").read({ limit: 2 })).rejects.toMatchObject({
      errors: [{ pointer: "/pageBytes" }],
    });
  }
});

test("page_bytes_count_the_json_text", () => {
  const declared = conformanceCapabilities.resources?.[rowsResource];
  if (declared?.resource !== "collection") throw new Error("fixture");
  const row = compileSchema(declared.row);
  const page = { rows: [{ id: "é", title: '"q"' }], next: "c", total: 1 };
  const bytes = new TextEncoder().encode(JSON.stringify(page)).length;
  expect(checkPage(page, row, 10, bytes).ok).toBe(true);
  expect(checkPage(page, row, 10, bytes - 1)).toMatchObject({ ok: false, errors: [{ kind: "limit-exceeded" }] });
  const cyclic: Record<string, unknown> = { rows: [] };
  (cyclic.rows as unknown[]).push(cyclic);
  expect(checkPage(cyclic, row, 10, 1 << 20).ok).toBe(false);
  for (const odd of [{ rows: [undefined] }, { rows: [new Date()] }, { rows: [{ id: "a", title: Number.NaN }] }])
    expect(checkPage(odd, row, 10, 1 << 20).ok).toBe(false);
});

test("throwing_fetcher_raises_resource_failed_without_its_text", async () => {
  for (const fetcher of [
    () => {
      throw new Error("secret-text");
    },
    async () => Promise.reject(new Error("secret-text")),
  ]) {
    const { node, events } = setup({ resources: fetcher as never });
    const failure = await node()
      ?.resource("rows")
      .read({ limit: 2 })
      .catch((error: unknown) => error);
    expect(JSON.stringify(failure)).not.toContain("secret-text");
    expect(String((failure as Error).message)).not.toContain("secret-text");
    expect(events).toEqual([{ type: "resource-failed", nodeId: "root/rows", prop: "rows" }]);
    // A failed fetch is the primitive's to show: the node keeps drawing.
    expect(node()?.fault).toBeUndefined();
  }
  const none = setup();
  await expect(none.node()?.resource("rows").read({ limit: 2 })).rejects.toMatchObject({ name: "RendererError" });
  expect(none.events).toEqual([{ type: "resource-failed", nodeId: "root/rows", prop: "rows" }]);
});

test("page_reads_raise_no_intent", async () => {
  const { node, intents } = setup({ resources: answering(firstPage) });
  for (let i = 0; i < 5; i++) await node()?.resource("rows").read({ limit: 20 });
  expect(intents).toEqual([]);
});

test("unchanged_handle_keeps_its_reader_across_a_revision", () => {
  const { core, node } = setup({ resources: answering(firstPage) });
  const reader = node()?.resource("rows");
  core.accept(tree([list(), title], { revision: 2 }));
  expect(node()?.resource("rows")).toBe(reader as never);
  core.accept(tree([title, list({ $handle: "v2.other", of: rowsResource })], { revision: 3 }));
  expect(node()?.resource("rows")).not.toBe(reader as never);
});

test("a_read_whose_node_left_or_whose_surface_ended_rejects_without_an_event", async () => {
  for (const end of [
    (core: ReturnType<typeof setup>["core"]) => core.accept(tree([title], { revision: 2 })),
    (core: ReturnType<typeof setup>["core"]) => core.accept(tree(undefined, { surfaceId: "other" })),
    (core: ReturnType<typeof setup>["core"]) => core.attach()(),
    (core: ReturnType<typeof setup>["core"]) =>
      core.accept(tree([title, list({ $handle: "v2.other", of: rowsResource })], { revision: 2 })),
  ]) {
    let answer: (page: unknown) => void = () => {};
    const { core, node, events } = setup({
      resources: () => new Promise((resolve) => (answer = resolve as never)),
    });
    const read = node()?.resource("rows").read({ limit: 2 });
    end(core);
    // The late answer is discarded unvalidated: an invalid one raises nothing and faults nothing.
    answer({ rows: "not rows" });
    await expect(read).rejects.toMatchObject({ errors: [{ kind: "not-found" }] });
    expect(events).toEqual([]);
  }
});

test("resource_of_a_prop_that_is_not_a_handle_throws", () => {
  const { core } = setup();
  const text = core.snapshot().root?.items[0];
  expect(() => text?.resource("text")).toThrow(expect.objectContaining({ name: "RendererError" }));
  const { node } = setup();
  expect(() => node()?.resource("label")).toThrow(expect.objectContaining({ name: "RendererError" }));
});

describe("a surface without handle props", () => {
  test("builds no reader state", () => {
    const { core } = setup({}, tree([title]));
    expect(core.snapshot().root?.items).toHaveLength(1);
  });
});
