/** @jsxImportSource @arnilo/liveframe/sdk */
// A node's `drag` and `drop` fields (spec §5, §9, §10, §11): the catalog's `draggable` and drop role, the per-node and
// tree-level rejections, the host's offered-payload check, the core's refusal of an unoffered drop, and the fields
// carried unchanged through `render()`, element JSON, templates, patches and the patched walk.
import { expect, spyOn, test } from "bun:test";
import {
  applyPatch,
  checkOffered,
  classifyCatalogChange,
  compileValidator,
  diffTrees,
  type Intent,
  type IntentOrigin,
  type LiveframeError,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
  validateManifest,
  validatePatched,
} from "@arnilo/liveframe";
import { type Drag, type Drop, primitive, render, renderElements, type WidgetInputs } from "@arnilo/liveframe/sdk";
import { createSurfaceCore, type NodeContext, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { renderTemplate, type Template, validateTemplate } from "../template/index.ts";
import { acceptedBy } from "../validate/accepted.ts";
import { factsOf } from "../validate/compile.ts";
import * as drag from "../validate/drag.ts";
import proofCatalog from "./fixtures/proof/catalog.json" with { type: "json" };
import capabilities from "../../conformance/corpus/common/capabilities.json" with { type: "json" };
import manifest from "../../conformance/corpus/common/local-manifest.json" with { type: "json" };

type Raw = Record<string, unknown> & { definitions: Record<string, unknown>[] };
const kindOf = (doc: Raw, kind: string) => doc.definitions.find((d) => d.kind === kind) as Record<string, unknown>;
const drop = (carries: string) => ({ carries, description: "A payload was dropped here.", role: "drop" });

/** The proof catalog with `text` draggable, `box` taking a string drop and `stack` an integer drop. */
function dragCatalog(): Raw {
  const doc = structuredClone(proofCatalog) as unknown as Raw;
  kindOf(doc, "text").draggable = true;
  kindOf(doc, "box").events = { onDrop: drop("string") };
  kindOf(doc, "stack").events = { onDrop: drop("integer") };
  return doc;
}
const catalogJson = dragCatalog();
const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
const catalog = checked.value;
const validator = compileValidator({ catalog: catalogJson, capabilities, manifest });
const options = { validator, surfaceId: "drag", revision: 1 };
const checkedCapabilities = (() => {
  const result = validateCapabilities(capabilities);
  if (!result.ok) throw new Error("capabilities");
  return result.value;
})();
const checkedManifest = (() => {
  const result = validateManifest(manifest, { catalog, capabilities: checkedCapabilities });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
})();
const inputs: WidgetInputs = {
  params: { canAct: true, canEscalate: false, canViewAlerts: true },
  state: manifest.initialState,
  data: {},
  context: { size: "small" },
};

const claim = { type: "action", name: "tasks.claim", args: {}, bind: "id" } as const;
const card = (key: string, payload: Drag | undefined, extra: Partial<UiNode> = {}): UiNode => ({
  id: `root/${key}`,
  kind: "text",
  props: { text: key },
  ...(payload ? { drag: payload } : {}),
  ...extra,
});
const target = (accepts: readonly string[] = ["task"], extra: Partial<UiNode> = {}): UiNode => ({
  id: "root/done",
  kind: "box",
  props: {},
  events: { onDrop: claim },
  drop: { event: "onDrop", accepts },
  ...extra,
});
const tree = (children: readonly UiNode[], revision = 1): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "drag",
  revision,
  root: { id: "root", kind: "stack", props: {}, children },
});
const task = (value: Drag["value"]): Drag => ({ type: "task", value });
const board = tree([card("a", task("a")), card("b", task("b")), card("n", { type: "note", value: "n" }), target()]);

const failure = (result: { ok: boolean; errors?: readonly LiveframeError[] }) => {
  expect(result.ok).toBe(false);
  return (result.errors ?? []).map(({ kind, pointer }) => ({ kind, pointer }));
};
const origin = (served: UiTree, nodeId = "root/done", event = "onDrop"): IntentOrigin => ({
  surfaceId: served.surfaceId,
  revision: served.revision,
  nodeId,
  event,
});
const claimed = (id: string): Intent => ({ type: "action", name: "tasks.claim", args: { id } });

test("drag_on_a_kind_that_is_not_draggable_is_invalid_prop", () => {
  const onButton = tree([{ id: "root/b", kind: "button", props: { label: "b" }, drag: task("b") }]);
  expect(failure(validator.validateTree(onButton))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/drag" },
  ]);
  // A draggable kind still checks the payload: a type outside the token grammar, an object value, a long string.
  for (const bad of [{ type: "Task", value: "a" }, { type: "task", value: { id: "a" } }, task("x".repeat(257))])
    expect(failure(validator.validateTree(tree([card("a", bad as Drag)])))).toEqual([
      { kind: "invalid-prop", pointer: "/root/children/0/drag" },
    ]);
  expect(validator.validateTree(tree([card("a", task("x".repeat(256)))])).ok).toBe(true);
});

test("drop_event_must_be_offered_and_have_the_drop_role", () => {
  // Not offered: the box declares onDrop but this node offers no event.
  expect(failure(validator.validateTree(tree([target(["task"], { events: {} })])))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/drop/event" },
  ]);
  // Offered but not a drop event.
  const button: UiNode = {
    id: "root/b",
    kind: "button",
    props: { label: "b" },
    events: { onPress: { type: "action", name: "queue.retry", args: {} } },
    drop: { event: "onPress", accepts: ["task"] },
  };
  expect(failure(validator.validateTree(tree([button])))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/drop/event" },
  ]);
  // `accepts` is 1 to 8 distinct types.
  for (const accepts of [[], ["task", "task"], Array.from({ length: 9 }, (_, i) => `t${i}`)])
    expect(validator.validateTree(tree([target(accepts)])).ok).toBe(false);
  // The catalog: a drop event carries one scalar.
  const objectDrop = dragCatalog();
  kindOf(objectDrop, "box").events = {
    onDrop: {
      ...drop("string"),
      carries: { object: { type: "object", properties: {}, required: [], additionalProperties: false } },
    },
  };
  expect(failure(validateCatalog(objectDrop))).toEqual([
    {
      kind: "invalid-document",
      pointer: `/definitions/${objectDrop.definitions.indexOf(kindOf(objectDrop, "box"))}/events/onDrop/carries`,
    },
  ]);
});

test("accepted_drag_value_must_fit_the_drop_events_carries", () => {
  // The stack's drop carries an integer; a task source offering a string does not fit it.
  const misfit = tree([card("a", task("a"))]);
  const retry = { type: "action", name: "queue.retry", args: {} } as const;
  const root = { ...misfit.root, events: { onDrop: retry }, drop: { event: "onDrop", accepts: ["task"] } };
  expect(failure(validator.validateTree({ ...misfit, root }))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/drag/value" },
  ]);
  // An integer source fits, and a source of a type no drop accepts is never checked against one.
  const fits = { ...tree([card("a", task(3)), card("n", { type: "note", value: "n" })]), root: { ...root } };
  fits.root = { ...root, children: [card("a", task(3)), card("n", { type: "note", value: "n" })] };
  expect(validator.validateTree(fits).ok).toBe(true);
  // render() applies the same rule.
  const Stack = primitive<{ children?: unknown; onDrop?: unknown; drop?: Drop<"onDrop"> }>("stack");
  const Text = primitive<{ text: string; drag?: Drag }>("text");
  const built = render(
    () => (
      <Stack onDrop={retry} drop={{ event: "onDrop", accepts: ["task"] }}>
        <Text key="a" text="a" drag={task("a")} />
      </Stack>
    ),
    inputs,
    options,
  );
  // At the element's source pointer, as every `render()` error is.
  expect(failure(built)).toEqual([{ kind: "invalid-prop", pointer: "/root/a/drag/value" }]);
});

test("drag_sources_over_the_tree_limit_are_limit_exceeded", () => {
  const many = tree(Array.from({ length: 513 }, (_, i) => card(`c${i}`, task(i))));
  expect(failure(validator.validateTree(many))).toContainEqual({
    kind: "limit-exceeded",
    pointer: "/root/children/512/drag",
  });
  expect(validator.validateTree(tree(many.root.children?.slice(0, 512) ?? [])).ok).toBe(true);
});

test("check_offered_accepts_a_payload_the_tree_offered", () => {
  expect(validator.validateTree(board).ok).toBe(true);
  expect(checkOffered(board, origin(board), claimed("a"), validator)).toEqual({ ok: true, value: undefined });
  expect(checkOffered(board, origin(board), claimed("b"), validator).ok).toBe(true);
  // A gated source counts: the host cannot evaluate `when`.
  const gated = tree([card("a", task("a"), { when: { $path: "local.expanded" } }), target()]);
  expect(checkOffered(gated, origin(gated), claimed("a"), validator).ok).toBe(true);
});

test("check_offered_refuses_a_payload_no_source_offered", () => {
  expect(failure(checkOffered(board, origin(board), claimed("zzz"), validator))).toEqual([
    { kind: "invalid-prop", pointer: "/args/id" },
  ]);
  // A tree with no source refuses every drop.
  const empty = tree([target()]);
  expect(failure(checkOffered(empty, origin(empty), claimed("a"), validator))).toEqual([
    { kind: "invalid-prop", pointer: "/args/id" },
  ]);
});

test("check_offered_refuses_a_payload_of_a_type_the_target_does_not_accept", () => {
  // `n` is offered, but as a note, and the target accepts only tasks.
  expect(failure(checkOffered(board, origin(board), claimed("n"), validator))).toEqual([
    { kind: "invalid-prop", pointer: "/args/id" },
  ]);
  const both = tree([card("n", { type: "note", value: "n" }), target(["task", "note"])]);
  expect(checkOffered(both, origin(both), claimed("n"), validator).ok).toBe(true);
});

const find = (context: NodeContext | undefined, id: string): NodeContext | undefined =>
  context?.id === id ? context : context?.items.map((item) => find(item, id)).find(Boolean);

function open() {
  const sent: Intent[] = [];
  const events: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    emitQueue: 0,
    onIntent: (intent) => void sent.push(intent),
    onEvent: (event) => void events.push(event),
  });
  return { core, sent, events };
}

test("emit_on_a_drop_event_with_an_unoffered_value_is_rejected", () => {
  const { core, sent, events } = open();
  const opener: UiNode = {
    id: "root/open",
    kind: "button",
    props: { label: "Open" },
    events: { onPress: { type: "setLocal", key: "expanded", value: true } },
  };
  core.accept(
    tree([card("a", task("a")), card("g", task("g"), { when: { $path: "local.expanded" } }), opener, target()]),
  );
  const done = () => find(core.snapshot().root, "root/done");
  expect(done()?.drop).toMatchObject({ event: "onDrop", accepts: ["task"], offers: ["a"] });
  expect(find(core.snapshot().root, "root/a")?.drag).toEqual(task("a"));
  void done()?.emit("onDrop", "a");
  expect(sent).toEqual([claimed("a")]);
  // The gated source is not rendered, so the core refuses its payload, as it refuses one no source offers.
  for (const value of ["g", "zzz"]) {
    expect(() => done()?.emit("onDrop", value)).toThrow();
    expect(events.at(-1)).toEqual({
      type: "emit-rejected",
      nodeId: "root/done",
      event: "onDrop",
      reason: "invalid-value",
    });
  }
  expect(sent).toHaveLength(1);
  // Once the source renders, its payload is offered; the drop context reads the drawn sources when asked.
  void find(core.snapshot().root, "root/open")?.emit("onPress");
  expect(done()?.drop?.offers).toEqual(["a", "g"]);
  void done()?.emit("onDrop", "g");
  expect(sent).toEqual([claimed("a"), claimed("g")]);
});

test("tree_without_drag_builds_no_payload_index", () => {
  const index = spyOn(drag, "offeredPayloads");
  try {
    const plain = tree([
      card("a", undefined),
      { id: "root/b", kind: "button", props: { label: "b" }, events: { onPress: claimed("b") as never } },
    ]);
    const pressed = {
      ...plain,
      root: {
        ...plain.root,
        children: [
          card("a", undefined),
          {
            id: "root/b",
            kind: "button",
            props: { label: "b" },
            events: { onPress: { type: "action", name: "tasks.claim", args: { id: "b" } } },
          },
        ],
      },
    } as UiTree;
    expect(validator.validateTree(pressed).ok).toBe(true);
    expect(checkOffered(pressed, origin(pressed, "root/b", "onPress"), claimed("b"), validator).ok).toBe(true);
    const { core, sent } = open();
    core.accept(pressed);
    void find(core.snapshot().root, "root/b")?.emit("onPress");
    expect(sent).toHaveLength(1);
    // A drop target with no source in the tree builds nothing at validation either.
    expect(validator.validateTree(tree([target()])).ok).toBe(true);
    expect(index).not.toHaveBeenCalled();
    // The first drop the host checks builds the index once per served tree; later ones reuse it.
    expect(validator.validateTree(board).ok).toBe(true);
    index.mockClear();
    checkOffered(board, origin(board), claimed("a"), validator);
    checkOffered(board, origin(board), claimed("b"), validator);
    expect(index).toHaveBeenCalledTimes(1);
  } finally {
    index.mockRestore();
  }
});

test("drag_and_drop_reach_every_authoring_path_unchanged", () => {
  const Stack = primitive<{ children?: unknown }>("stack");
  const Box = primitive<{ onDrop?: unknown; drop?: Drop<"onDrop"> }>("box");
  const Text = primitive<{ text: string; drag?: Drag }>("text");
  const built = render(
    () => (
      <Stack>
        <Text key="a" text="a" drag={task("a")} />
        <Text key="b" text="b" drag={task("b")} />
        <Text key="n" text="n" drag={{ type: "note", value: "n" }} />
        <Box key="done" onDrop={claim} drop={{ event: "onDrop", accepts: ["task"] }} />
      </Stack>
    ),
    inputs,
    options,
  );
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  expect(built.value).toEqual(board);
  // render()'s record is the walk's.
  const facts = factsOf(validator) as object;
  const sealed = acceptedBy(built.value, facts);
  const copy = structuredClone(board);
  expect(validator.validateTree(copy).ok).toBe(true);
  expect(sealed?.drags).toEqual(acceptedBy(copy, facts)?.drags as never);
  expect(sealed?.drops).toEqual(acceptedBy(copy, facts)?.drops as never);

  // Element JSON.
  const elements = renderElements(
    {
      kind: "stack",
      children: [
        { kind: "text", key: "a", props: { text: "a" }, drag: task("a") },
        { kind: "text", key: "b", props: { text: "b" }, drag: task("b") },
        { kind: "text", key: "n", props: { text: "n" }, drag: { type: "note", value: "n" } },
        { kind: "box", key: "done", events: { onDrop: claim }, drop: { event: "onDrop", accepts: ["task"] } },
      ],
    },
    options,
  );
  expect(elements).toEqual({ ok: true, value: board });

  // A template: each row offers its own payload.
  const template = {
    format: "liveframe-template/1",
    root: {
      kind: "stack",
      children: [
        {
          $each: { in: { $lit: ["a", "b"] }, as: "row", key: { $path: "row" } },
          kind: "text",
          props: { text: { $path: "row" } },
          drag: { type: "task", value: { $path: "row" } },
        },
        { kind: "text", key: "n", props: { text: "n" }, drag: { type: "note", value: "n" } },
        { kind: "box", key: "done", events: { onDrop: claim }, drop: { event: "onDrop", accepts: ["task"] } },
      ],
    },
  } as unknown as Template;
  const templated = renderTemplate(template, inputs, options);
  expect(templated).toEqual({ ok: true, value: board });
  const badTemplate = structuredClone(template) as unknown as { root: { children: Record<string, unknown>[] } };
  (badTemplate.root.children[1] as Record<string, unknown>).kind = "button";
  const context = { catalog, capabilities: checkedCapabilities, manifest: checkedManifest };
  expect(validateTemplate(template, context).ok).toBe(true);
  expect(failure(validateTemplate(badTemplate as unknown as Template, context))).toContainEqual({
    kind: "invalid-prop",
    pointer: "/root/children/1/drag",
  });

  // A patch carries the fields, and the patched walk checks the payload fit without a re-walk.
  const next = structuredClone(board) as { root: { children: UiNode[] } } & UiTree;
  (next as { revision: number }).revision = 2;
  next.root.children[0] = card("a", task("c"));
  const served = structuredClone(board);
  expect(validator.validateTree(served).ok).toBe(true);
  const patch = diffTrees(served, next);
  if (!patch.ok) throw new Error("diff");
  expect(applyPatch(served, patch.value)).toEqual({ ok: true, value: next });
  const patched = validatePatched(served, patch.value, validator);
  expect(patched.ok).toBe(true);
  if (patched.ok)
    expect(
      acceptedBy(patched.value, factsOf(validator) as object)
        ?.drags.map((d) => d.value)
        .sort(),
    ).toEqual(["b", "c", "n"]);
  const misfit = structuredClone(next) as typeof next;
  (misfit.root as unknown as UiNode & { events: unknown; drop: unknown }).events = {
    onDrop: { type: "action", name: "queue.retry", args: {} },
  };
  (misfit.root as unknown as { drop: unknown }).drop = { event: "onDrop", accepts: ["task"] };
  const misfitPatch = diffTrees(served, misfit);
  if (!misfitPatch.ok) throw new Error("diff");
  expect(validatePatched(served, misfitPatch.value, validator).ok).toBe(false);
});

test("catalog_changes_to_draggable_and_the_drop_role_are_classified", () => {
  const without = validateCatalog(proofCatalog);
  if (!without.ok) throw new Error("catalog");
  const added = classifyCatalogChange(without.value, catalog);
  expect(added.reasons).toContain("kind text draggable added");
  expect(classifyCatalogChange(catalog, without.value)).toMatchObject({ level: "major" });
  expect(classifyCatalogChange(catalog, without.value).reasons).toContain("kind text draggable removed");
  const roleless = dragCatalog();
  kindOf(roleless, "box").events = { onDrop: { ...drop("string"), role: undefined } };
  delete (kindOf(roleless, "box").events as { onDrop: Record<string, unknown> }).onDrop.role;
  const lost = validateCatalog(roleless);
  if (!lost.ok) throw new Error("catalog");
  expect(classifyCatalogChange(catalog, lost.value)).toMatchObject({ level: "major" });
  expect(classifyCatalogChange(catalog, lost.value).reasons).toContain("kind box event onDrop role removed");
  expect(classifyCatalogChange(lost.value, catalog).level).toBe("minor");
});
