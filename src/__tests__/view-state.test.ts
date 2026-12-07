/** Plan 051 Task 5: view state a definition declares, the surface validates and the app persists (spec §5, §11, V.1–V.8). */
import { expect, test } from "bun:test";
import {
  type Catalog,
  classifyCatalogChange,
  compileValidator,
  type Json,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "@arnilo/liveframe";
import {
  createSurfaceCore,
  type NodeContext,
  type SurfaceCoreOptions,
  type SurfaceEvent,
} from "@arnilo/liveframe/surface";
import { generateDigest } from "../sdk/gen.ts";
import {
  catalog,
  conformanceCapabilities,
  manifest,
  rowsHandle,
  savedWidth,
  widened,
} from "./fixtures/conformance-intents.ts";

const validator = compileValidator({ catalog, capabilities: conformanceCapabilities, manifest });
const listId = "root/rows";
const list: UiNode = { id: listId, kind: "pagedList", props: { label: "Tasks", rows: rowsHandle } };
const title: UiNode = { id: "root/title", kind: "text", props: { text: "Tasks" } };
const save: UiNode = {
  id: "root/save",
  kind: "button",
  props: { label: "Save" },
  events: { onPress: { type: "setState", key: "reason", value: "saved" } },
};
const tree = (children: UiNode[] = [title, list, save], revision = 1): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision,
  root: { id: "root", kind: "stack", props: {}, children },
});

function setup(options: Partial<SurfaceCoreOptions> = {}, initial: UiTree = tree()) {
  const events: SurfaceEvent[] = [];
  const intents: unknown[] = [];
  const saved: { next: Readonly<Record<string, Json>>; nodeId: string }[] = [];
  const base: SurfaceCoreOptions = {
    catalog,
    validator,
    onIntent: (intent, origin) => void intents.push({ intent, origin }),
    onEvent: (event) => void events.push(event),
    onViewState: (next, { nodeId }) => void saved.push({ next, nodeId }),
  };
  // Accessors stay accessors, as an adapter passes them.
  const core = createSurfaceCore(Object.defineProperties(base, Object.getOwnPropertyDescriptors(options)));
  const accepted = core.accept(initial);
  if (!accepted.ok) throw new Error(JSON.stringify(accepted.errors));
  const node = (id = listId): NodeContext | undefined => core.snapshot().root?.items.find((item) => item.id === id);
  return { core, events, intents, saved, node };
}

test("view_write_is_validated_and_redraws_one_node", () => {
  const { core, node, events, saved } = setup();
  let notified = 0;
  core.subscribe(() => notified++);
  const before = core.snapshot().root;
  expect(node()?.view?.value).toBeUndefined();
  // Below the schema's minimum: nothing changes.
  expect(node()?.view?.set({ width: 10 })).toBe(false);
  expect(node()?.view?.set({ width: 240, extra: 1 } as never)).toBe(false);
  expect(events).toEqual([
    { type: "view-rejected", nodeId: listId },
    { type: "view-rejected", nodeId: listId },
  ]);
  expect(core.snapshot().root).toBe(before);
  expect(notified).toBe(0);
  expect(saved).toEqual([]);
  // A valid write redraws the node and its ancestors only, and hands the whole map to the app.
  expect(node()?.view?.set(widened)).toBe(true);
  expect(notified).toBe(1);
  expect(node()?.view?.value).toEqual(widened);
  expect(Object.isFrozen(node()?.view?.value)).toBe(true);
  expect(core.snapshot().root).not.toBe(before);
  expect(core.snapshot().root?.items[0]).toBe(before?.items[0] as NodeContext);
  expect(core.snapshot().root?.items[2]).toBe(before?.items[2] as NodeContext);
  expect(saved).toEqual([{ next: { [listId]: widened }, nodeId: listId }]);
  expect(Object.isFrozen(saved[0]?.next)).toBe(true);
  // An equal write changes nothing.
  expect(node()?.view?.set({ width: 240 })).toBe(true);
  expect(notified).toBe(1);
  expect(saved).toHaveLength(1);
  // A kind without `viewState` has no view.
  expect(node(title.id)?.view).toBeUndefined();
});

test("stored_view_state_is_restored_on_mount", () => {
  const options: { viewState: Readonly<Record<string, Json>> } = { viewState: { [listId]: savedWidth } };
  const { core, node, events } = setup({
    get viewState() {
      return options.viewState;
    },
  });
  expect(node()?.view?.value).toEqual(savedWidth);
  expect(events).toEqual([]);
  // A new map is read on `readViewState`; the same map is not read again.
  let notified = 0;
  core.subscribe(() => notified++);
  core.readViewState();
  expect(notified).toBe(0);
  const sibling = node(title.id);
  options.viewState = { [listId]: widened };
  core.readViewState();
  expect(notified).toBe(1);
  expect(node()?.view?.value).toEqual(widened);
  expect(node(title.id)).toBe(sibling as NodeContext);
  // The map handed to `onViewState` is the one the app echoes back: reading it changes nothing.
  const echoed: Readonly<Record<string, Json>>[] = [];
  const echo = setup({
    get viewState() {
      return echoed.at(-1);
    },
    onViewState: (next) => void echoed.push(next),
  });
  echo.node()?.view?.set(widened);
  let redrawn = 0;
  echo.core.subscribe(() => redrawn++);
  echo.core.readViewState();
  expect(redrawn).toBe(0);
});

test("invalid_stored_view_state_is_dropped_with_an_event", () => {
  const stored = { [listId]: { width: 5 }, "root/elsewhere": { anything: true } };
  const { node, events, saved } = setup({ viewState: stored });
  expect(node()?.view?.value).toBeUndefined();
  expect(events).toEqual([
    { type: "view-dropped", nodeId: listId, errors: [expect.objectContaining({ pointer: "/width" })] },
  ]);
  // The event never carries the value, and the node keeps drawing.
  expect(JSON.stringify(events)).not.toContain('"width":5');
  expect(node()?.fault).toBeUndefined();
  // An entry whose node is not in the tree is kept, so a later write hands it back to the app.
  node()?.view?.set(widened);
  expect(saved.at(-1)?.next).toEqual({ "root/elsewhere": { anything: true }, [listId]: widened });
});

test("view_state_of_a_changed_kind_is_dropped", () => {
  const { core, node, events } = setup({ viewState: { [listId]: savedWidth } });
  expect(node()?.view?.value).toEqual(savedWidth);
  core.accept(tree([title, { id: listId, kind: "text", props: { text: "Rows" } }, save], 2));
  expect(node()?.view).toBeUndefined();
  expect(events).toEqual([
    { type: "view-dropped", nodeId: listId, errors: [expect.objectContaining({ kind: "unknown-name" })] },
  ]);
  // Back to a pagedList: the value was dropped, so nothing is restored.
  core.accept(tree([title, list, save], 3));
  expect(node()?.view?.value).toBeUndefined();
});

test("view_state_never_reaches_an_intent_or_origin", async () => {
  const { node, intents, events } = setup({ viewState: { [listId]: savedWidth } });
  node()?.view?.set(widened);
  await node(save.id)?.emit("onPress");
  expect(intents).toHaveLength(1);
  const sent = JSON.stringify([intents, events]);
  expect(sent).not.toContain("width");
  expect(sent).not.toContain("240");
});

test("view_state_map_over_its_bound_is_dropped", () => {
  const many = Object.fromEntries(Array.from({ length: 257 }, (_, i) => [`n${i}`, { width: 100 }]));
  const count = setup({ viewState: many });
  expect(count.events).toEqual([
    { type: "view-dropped", nodeId: "n256", errors: [expect.objectContaining({ kind: "limit-exceeded" })] },
  ]);
  // One entry over 64 KiB is dropped, and the others still fit.
  const large = setup({ viewState: { big: { text: "x".repeat(70_000) }, [listId]: savedWidth } });
  expect(large.events).toEqual([
    { type: "view-dropped", nodeId: "big", errors: [expect.objectContaining({ kind: "limit-exceeded" })] },
  ]);
  expect(large.node()?.view?.value).toEqual(savedWidth);
  // A write that would cross the bound is rejected.
  const full = setup({ viewState: Object.fromEntries(Array.from({ length: 256 }, (_, i) => [`n${i}`, 1])) });
  expect(full.node()?.view?.set(widened)).toBe(false);
  expect(full.events.at(-1)).toEqual({ type: "view-rejected", nodeId: listId });
});

const pagedList = catalog.definitions.find((d) => d.kind === "pagedList");
const withView = (viewState: unknown): unknown => ({
  ...catalog,
  definitions: catalog.definitions.map((d) => (d.kind === "pagedList" ? { ...d, viewState } : d)),
});
const at = `/definitions/${catalog.definitions.findIndex((d) => d.kind === "pagedList")}/viewState`;

test("view_state_schema_with_a_handle_or_nested_object_is_invalid_document", () => {
  const closed = (properties: Record<string, unknown>) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  for (const [name, schema] of [
    ["rows", { type: "handle", resource: "collection" }],
    ["panel", closed({ open: { type: "boolean" } })],
    ["link", { type: "string", maxLength: 80, url: { schemes: ["https"] } }],
  ] as const)
    expect(validateCatalog(withView(closed({ [name]: schema })))).toMatchObject({
      ok: false,
      errors: [
        expect.objectContaining({
          kind: "invalid-document",
          pointer: expect.stringMatching(new RegExp(`^${at}/properties/${name}(/url)?$`)),
        }),
      ],
    });
  // Arrays may repeat members, unlike `local` arrays.
  const widths = { type: "array", items: { type: "integer", minimum: 40, maximum: 2000 }, maxItems: 64 };
  expect(validateCatalog(withView(closed({ widths }))).ok).toBe(true);
  expect(validateCatalog(withView(closed({ widths: { ...widths, maxItems: 300 } })))).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "limit-exceeded", pointer: `${at}/properties/widths/maxItems` })],
  });
});

test("view_state_change_is_classified", () => {
  const without = withView(undefined) as Catalog;
  expect(classifyCatalogChange(without, catalog).level).toBe("minor");
  expect(classifyCatalogChange(catalog, without).level).toBe("major");
  const narrowed = withView({
    ...pagedList?.viewState,
    properties: { width: { type: "integer", minimum: 100, maximum: 2000 } },
  }) as Catalog;
  expect(classifyCatalogChange(catalog, narrowed)).toMatchObject({
    level: "major",
    reasons: [expect.stringContaining("viewState")],
  });
  expect(classifyCatalogChange(narrowed, catalog).level).toBe("minor");
});

test("digest_shows_each_kinds_view_state", () => {
  expect(generateDigest(catalog)).toContain("- view state (per viewer; not a prop): {width: integer");
});
