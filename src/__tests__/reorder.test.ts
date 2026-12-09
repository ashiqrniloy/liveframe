// A reorder event (spec §5, §8, §11): the catalog's fixed `{ moved, before }` carry, the host's check that both keys
// name different children of the origin node, and the core's same check against the rendered children.
import { expect, test } from "bun:test";
import {
  checkOffered,
  classifyCatalogChange,
  compileValidator,
  type Intent,
  type IntentOrigin,
  type LiveframeError,
  obj,
  str,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "@arnilo/liveframe";
import { childKey } from "@arnilo/liveframe/dom";
import { createSurfaceCore, type NodeContext, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { reorderCarries } from "../formats/drag.ts";
import proofCatalog from "./fixtures/proof/catalog.json" with { type: "json" };
import capabilities from "../../conformance/corpus/common/capabilities.json" with { type: "json" };
import manifest from "../../conformance/corpus/common/local-manifest.json" with { type: "json" };

type Raw = Record<string, unknown> & { definitions: Record<string, unknown>[] };
const kindOf = (doc: Raw, kind: string) => doc.definitions.find((d) => d.kind === kind) as Record<string, unknown>;
const reorder = (carries: unknown = reorderCarries) => ({
  carries,
  description: "The children moved.",
  role: "reorder",
});

/** The proof catalog with `stack` offering a reorder event. */
function reorderCatalog(carries?: unknown): Raw {
  const doc = structuredClone(proofCatalog) as unknown as Raw;
  kindOf(doc, "stack").events = { onReorder: reorder(carries) };
  return doc;
}
const catalogJson = reorderCatalog();
const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
const catalog = checked.value;
const key = str({ maxLength: 128 });
const validator = compileValidator({
  catalog: catalogJson,
  capabilities: {
    ...capabilities,
    actions: {
      ...capabilities.actions,
      "tasks.reorder": { description: "Move a task.", args: obj({ moved: key, before: key }) },
    },
  },
  manifest: { ...manifest, actions: [...manifest.actions, "tasks.reorder"] },
});

const move = { type: "action", name: "tasks.reorder", args: {}, bindAll: true } as const;
const row = (key: string, extra: Partial<UiNode> = {}): UiNode => ({
  id: `root/list/${encodeURIComponent(key)}`,
  kind: "text",
  props: { text: key },
  ...extra,
});
const tree = (rows: readonly UiNode[], other: readonly UiNode[] = []): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "reorder",
  revision: 1,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [{ id: "root/list", kind: "stack", props: {}, events: { onReorder: move }, children: rows }, ...other],
  },
});
const list = tree([row("a"), row("b"), row("c d")], [{ id: "root/x", kind: "text", props: { text: "x" } }]);
const origin = (served: UiTree): IntentOrigin => ({
  surfaceId: served.surfaceId,
  revision: served.revision,
  nodeId: "root/list",
  event: "onReorder",
});
const moved = (moved: string, before: string): Intent => ({
  type: "action",
  name: "tasks.reorder",
  args: { moved, before },
});
const failure = (result: { ok: boolean; errors?: readonly LiveframeError[] }) => {
  expect(result.ok).toBe(false);
  return (result.errors ?? []).map(({ kind, pointer }) => ({ kind, pointer }));
};

test("reorder_carries_must_be_the_fixed_shape", () => {
  expect(checked.ok).toBe(true);
  // `required` may list the two names in either order.
  const swapped = { object: { ...reorderCarries.object, required: ["before", "moved"] } };
  expect(validateCatalog(reorderCatalog(swapped)).ok).toBe(true);
  const at = `/definitions/${catalogJson.definitions.indexOf(kindOf(catalogJson, "stack"))}/events/onReorder/carries`;
  const { properties } = reorderCarries.object;
  for (const carries of [
    "string",
    "none",
    { object: { ...reorderCarries.object, required: ["moved"] } },
    { object: { ...reorderCarries.object, properties: { ...properties, at: { type: "integer" } } } },
    { object: { ...reorderCarries.object, properties: { ...properties, before: { type: "string", maxLength: 64 } } } },
    { object: { ...reorderCarries.object, properties: { moved: properties.moved, after: properties.before } } },
  ])
    expect(failure(validateCatalog(reorderCatalog(carries)))).toContainEqual({ kind: "invalid-document", pointer: at });
  // Adding the role admits more trees (minor); removing it breaks the trees that bind it (major).
  const plain = reorderCatalog();
  kindOf(plain, "stack").events = { onReorder: { carries: reorderCarries, description: "The children moved." } };
  const plainCatalog = validateCatalog(plain);
  if (!plainCatalog.ok) throw new Error(JSON.stringify(plainCatalog.errors));
  expect(classifyCatalogChange(plainCatalog.value, catalog).level).toBe("minor");
  expect(classifyCatalogChange(catalog, plainCatalog.value).level).toBe("major");
});

test("check_offered_accepts_a_reorder_of_the_origins_children", () => {
  expect(validator.validateTree(list).ok).toBe(true);
  expect(checkOffered(list, origin(list), moved("c d", "a"), validator)).toEqual({ ok: true, value: undefined });
  // An empty `before` moves the child to the end; keys are decoded from the ids.
  expect(checkOffered(list, origin(list), moved("a", ""), validator).ok).toBe(true);
  // A gated child counts: the host cannot evaluate `when`.
  const gated = tree([row("a"), row("b", { when: { $path: "local.expanded" } })]);
  expect(checkOffered(gated, origin(gated), moved("b", "a"), validator).ok).toBe(true);
});

test("check_offered_refuses_a_reorder_naming_a_child_of_another_node", () => {
  // `x` is the root's child, not the list's; `root` is no child at all; `zzz` is nobody.
  for (const [from, before] of [
    ["x", "a"],
    ["a", "x"],
    ["zzz", ""],
    ["list", "a"],
    ["c%20d", "a"],
  ] as const)
    expect(failure(checkOffered(list, origin(list), moved(from, before), validator))).toEqual([
      { kind: "invalid-prop", pointer: "/args" },
    ]);
});

test("check_offered_refuses_a_reorder_naming_the_same_child_twice", () => {
  expect(failure(checkOffered(list, origin(list), moved("a", "a"), validator))).toEqual([
    { kind: "invalid-prop", pointer: "/args" },
  ]);
  // Nothing moves with an empty `moved`.
  expect(checkOffered(list, origin(list), moved("", ""), validator).ok).toBe(false);
});

const find = (context: NodeContext | undefined, id: string): NodeContext | undefined =>
  context?.id === id ? context : context?.items.map((item) => find(item, id)).find(Boolean);

test("emit_on_a_reorder_event_names_two_rendered_children", () => {
  const sent: Intent[] = [];
  const events: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    emitQueue: 0,
    onIntent: (intent) => void sent.push(intent),
    onEvent: (event) => void events.push(event),
  });
  core.accept(tree([row("a"), row("b"), row("g", { when: { $path: "local.expanded" } })]));
  const node = () => find(core.snapshot().root, "root/list");
  void node()?.emit("onReorder", { moved: "b", before: "a" });
  expect(sent).toEqual([moved("b", "a")]);
  // The gated child is not rendered, so the core refuses it, as it refuses a key no child holds.
  for (const value of [
    { moved: "g", before: "" },
    { moved: "a", before: "g" },
    { moved: "a", before: "a" },
    { moved: "x", before: "" },
  ]) {
    expect(() => node()?.emit("onReorder", value)).toThrow();
    expect(events.at(-1)).toEqual({
      type: "emit-rejected",
      nodeId: "root/list",
      event: "onReorder",
      reason: "invalid-value",
    });
  }
  expect(sent).toHaveLength(1);
});

test("child_key_is_the_last_id_segment_decoded", () => {
  expect(childKey("root/list/a")).toBe("a");
  expect(childKey("root/list/c%20d")).toBe("c d");
  expect(childKey("root/list/row:4812")).toBe("row:4812");
  expect(childKey("root")).toBeUndefined();
  expect(childKey("root/%E0%A4%A")).toBeUndefined();
});
