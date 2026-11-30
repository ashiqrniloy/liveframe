// Plan 047 Task 3: add, remove and toggle one member of a local array (spec §8; design M.1–M.5).
import { describe, expect, test } from "bun:test";
import {
  arr,
  bool,
  checkOffered,
  compileValidator,
  type Intent,
  type LiveframeError,
  obj,
  str,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "@arnilo/liveframe";
import { action, local, renderElements, state } from "@arnilo/liveframe/sdk";
import { createSurfaceCore, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { generateDigest } from "../sdk/gen.ts";
import { renderTemplate, type Template, validateTemplate } from "../template/index.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import type { Button } from "./fixtures/widgets/ui.gen.ts";

const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error("catalog");
const catalog = checked.value;

const ids = arr(str({ maxLength: 64 }), { maxItems: 3, uniqueItems: true });
const capabilities = {
  format: "liveframe-capabilities/1",
  actions: { "tasks.claim": { description: "Claim.", args: obj({ id: str({ maxLength: 64 }) }) } },
  sources: {},
} as const;
const localSchema = obj({ expanded: ids, q: str({ maxLength: 8 }), open: bool() });
const manifest = {
  format: "liveframe-manifest/1",
  id: "w",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({ done: bool() }),
  context: obj({}),
  initialState: { done: false },
  sources: {},
  actions: ["tasks.claim"],
  local: localSchema,
  initialLocal: { expanded: [], q: "", open: false },
};
const validator = compileValidator({ catalog: catalogJson, capabilities, manifest });

const wrap = (children: UiNode[], extra: Partial<UiTree> = {}): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children },
  ...extra,
});
const button = (name: string, onPress: unknown): UiNode =>
  ({ id: `root/${name}`, kind: "button", props: { label: name }, events: { onPress } }) as UiNode;
const field = (name: string, onChange: unknown): UiNode =>
  ({ id: `root/${name}`, kind: "textField", props: { label: name }, events: { onChange } }) as UiNode;
const errorsOf = (...children: UiNode[]): readonly LiveframeError[] => {
  const result = validator.validateTree(wrap(children));
  return result.ok ? [] : result.errors;
};
const at = "/root/children/0/events/onPress";

/** A core over `children`, with the intents it sends and the events it reports. */
function mount(...children: UiNode[]) {
  const intents: Intent[] = [];
  const events: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    onEvent: (event) => void events.push(event),
  });
  core.accept(wrap(children));
  const emit = (index: number, event: string, value?: unknown) =>
    core.snapshot().root?.items[index]?.emit(event, value as never);
  return { core, intents, events, emit, expanded: () => core.snapshot().local.expanded };
}

describe("membership writes in the surface core", () => {
  test("toggle_adds_then_removes_a_member", () => {
    const { emit, expanded, intents } = mount(
      button("a", local.toggle("expanded", "a")),
      field("f", local.toggle("expanded")),
    );
    emit(0, "onPress");
    expect(expanded()).toEqual(["a"]);
    emit(1, "onChange", "b");
    expect(expanded()).toEqual(["a", "b"]);
    emit(0, "onPress");
    expect(expanded()).toEqual(["b"]);
    emit(1, "onChange", "b");
    expect(expanded()).toEqual([]);
    expect(intents).toEqual([]);
  });

  test("add_is_idempotent_and_remove_of_absent_is_a_no_op", () => {
    const { core, emit, expanded } = mount(
      button("add", local.add("expanded", "a")),
      button("rm", local.remove("expanded", "z")),
    );
    let notified = 0;
    core.subscribe(() => notified++);
    emit(0, "onPress");
    const once = core.snapshot();
    expect(notified).toBe(1);
    emit(0, "onPress");
    emit(1, "onPress");
    expect(expanded()).toEqual(["a"]);
    expect(notified).toBe(1);
    expect(core.snapshot()).toBe(once);
  });

  test("add_at_max_items_changes_nothing_and_reports", () => {
    const { core, emit, events, intents, expanded } = mount(
      button("fill", local.set("expanded", ["a", "b", "c"])),
      field("f", action("tasks.claim", {}, { bind: "id", local: [local.add("expanded")] })),
    );
    emit(0, "onPress");
    const full = core.snapshot();
    expect(() => emit(1, "onChange", "d")).toThrow();
    expect(expanded()).toEqual(["a", "b", "c"]);
    expect(core.snapshot()).toBe(full);
    expect(intents).toEqual([]);
    expect(events).toContainEqual({
      type: "emit-rejected",
      nodeId: "root/f",
      event: "onChange",
      reason: "invalid-local",
    });
    // A present member is still a no-op at the limit, so the host intent goes out.
    emit(1, "onChange", "a");
    expect(intents).toEqual([{ type: "action", name: "tasks.claim", args: { id: "a" } }]);
  });

  test("membership_write_until_revision_reverts_the_array", () => {
    const busy = state.set("done", true, { local: [local.add("expanded", "x", { until: "revision" })] });
    const { core, emit, expanded } = mount(button("fill", local.set("expanded", ["a", "b"])), button("go", busy));
    emit(0, "onPress");
    emit(1, "onPress");
    expect(expanded()).toEqual(["a", "b", "x"]);
    core.accept(wrap([button("fill", local.set("expanded", ["a", "b"])), button("go", busy)], { revision: 2 }));
    expect(expanded()).toEqual(["a", "b"]);
  });

  test("writes_in_one_list_compose", () => {
    const both = action(
      "tasks.claim",
      { id: "t" },
      { local: [local.add("expanded", "a"), local.toggle("expanded", "a")] },
    );
    const { emit, expanded } = mount(button("go", both));
    emit(0, "onPress");
    expect(expanded()).toEqual([]);
  });
});

describe("membership writes and the host", () => {
  test("membership_write_never_reaches_on_intent", () => {
    const { emit, intents } = mount(
      button("t", local.toggle("expanded", "a")),
      button(
        "c",
        action("tasks.claim", { id: "t" }, { local: [local.toggle("expanded", "a", { until: "revision" })] }),
      ),
    );
    emit(0, "onPress");
    emit(1, "onPress");
    expect(intents).toEqual([{ type: "action", name: "tasks.claim", args: { id: "t" } }]);
  });

  test("posted_membership_write_is_refused", () => {
    const tree = wrap([button("t", local.toggle("expanded", "a"))]);
    const origin = { surfaceId: "s", revision: 1, nodeId: "root/t", event: "onPress" };
    const posted = checkOffered(tree, origin, local.toggle("expanded", "a") as unknown as Intent, validator);
    expect(posted.ok).toBe(false);
  });
});

describe("membership write validation", () => {
  test("membership_write_on_scalar_key_is_invalid_prop", () => {
    const invalid = (onPress: unknown, pointer: string) =>
      expect(errorsOf(button("b", onPress))).toContainEqual(expect.objectContaining({ kind: "invalid-prop", pointer }));
    invalid({ type: "setLocal", key: "q", op: "add", value: "a" }, `${at}/op`);
    invalid({ type: "setLocal", key: "expanded", op: "clear", value: "a" }, `${at}/op`);
    invalid({ type: "setLocal", key: "expanded", op: "add", value: 1 }, `${at}/value`);
    invalid({ type: "setLocal", key: "expanded", op: "add", value: ["a"] }, `${at}/value`);
    // A button carries nothing, so a member needs a value; an oversized member does not fit the items.
    invalid({ type: "setLocal", key: "expanded", op: "toggle" }, `${at}/value`);
    invalid({ type: "setLocal", key: "expanded", op: "add", value: "x".repeat(65) }, `${at}/value`);
    // The same rules hold for a write attached to a host intent.
    invalid(
      state.set("done", true, { local: [{ key: "open", op: "toggle", value: true } as never] }),
      `${at}/local/0/op`,
    );
    invalid(state.set("done", true, { local: [{ key: "expanded", op: "add" }] as never }), `${at}/local/0/value`);
    // `set`, explicit or absent, keeps today's meaning, and a string carry fills a member.
    expect(errorsOf(button("b", { type: "setLocal", key: "q", op: "set", value: "a" }))).toEqual([]);
    expect(errorsOf(field("f", local.remove("expanded")))).toEqual([]);
    // A boolean carry does not fit string members.
    expect(
      errorsOf({
        id: "root/c",
        kind: "checkbox",
        props: { label: "c" },
        events: { onChange: local.add("expanded") },
      } as UiNode),
    ).toContainEqual(expect.objectContaining({ pointer: "/root/children/0/events/onChange/value" }));
  });

  test("sdk_template_and_element_json_agree_on_membership_writes", () => {
    const sdk = [
      local.toggle("expanded", "a"),
      action("tasks.claim", { id: "t" }, { local: [local.remove("expanded", "a", { until: "revision" })] }),
    ];
    const wire = [
      { type: "setLocal", key: "expanded", value: "a", op: "toggle" },
      {
        type: "action",
        name: "tasks.claim",
        args: { id: "t" },
        local: [{ key: "expanded", value: "a", op: "remove", until: "revision" }],
      },
    ];
    expect(sdk).toEqual(wire as never);
    const options = { validator, surfaceId: "s", revision: 1 };
    const elements = renderElements(
      {
        kind: "stack",
        children: wire.map((onPress, i) => ({ kind: "button", key: i, props: { label: "b" }, events: { onPress } })),
      },
      options,
    );
    const template: Template = {
      format: "liveframe-template/1",
      root: {
        kind: "stack",
        children: wire.map((onPress, i) => ({
          kind: "button",
          key: i,
          props: { label: "b" },
          events: { onPress },
        })) as never,
      },
    };
    const templated = renderTemplate(
      template,
      { params: {}, state: { done: false }, context: {}, data: {} } as never,
      options,
    );
    if (!elements.ok) throw new Error(JSON.stringify(elements.errors));
    if (!templated.ok) throw new Error(JSON.stringify(templated.errors));
    const events = (tree: UiTree) => tree.root.children?.map((child) => child.events?.onPress);
    expect(events(elements.value)).toEqual(wire as never);
    expect(events(templated.value)).toEqual(wire as never);
    // The template checker refuses a membership write on a scalar key at its own pointer.
    const scalar: Template = {
      format: "liveframe-template/1",
      root: {
        kind: "button",
        props: { label: "b" },
        events: { onPress: { type: "setLocal", key: "q", op: "add", value: "a" } },
      } as never,
    };
    const context = { catalog, capabilities, manifest };
    expect(validateTemplate(scalar, context as never)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-prop", pointer: "/root/events/onPress/op" }],
    });
    // The digest names the operations when a local array exists.
    expect(generateDigest(catalog, { capabilities, local: localSchema })).toContain(
      '"op": "add" | "remove" | "toggle"',
    );
  });
});

describe("generated explicit intents", () => {
  test("generated_explicit_intent_takes_a_membership_write", () => {
    // A literal intent on a generated event prop may name the membership operation, as `local.toggle` does.
    type Press = NonNullable<Parameters<typeof Button>[0]["onPress"]>;
    const toggle: Press = { type: "setLocal", key: "expanded", value: "a", op: "toggle" };
    expect(toggle).toMatchObject({ op: "toggle" });
    // @ts-expect-error an operation outside set, add, remove and toggle is refused
    const unknown: Press = { type: "setLocal", key: "expanded", value: "a", op: "flip" };
    expect(unknown).toBeDefined();
  });
});
