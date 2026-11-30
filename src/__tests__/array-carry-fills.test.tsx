// Plan 047 Task 4: array carries fill local arrays, and an object carry's array members fill `bindAll` (spec §5, §8;
// design C.1–C.5).
import { describe, expect, test } from "bun:test";
import {
  arr,
  bool,
  type Capabilities,
  type Catalog,
  checkOffered,
  classifyCatalogChange,
  compileValidator,
  type Intent,
  int,
  type LiveframeError,
  obj,
  str,
  type UiTree,
  validateCatalog,
} from "@arnilo/liveframe";
import { createSurfaceCore, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { validateTemplate } from "../template/index.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };

const carry = { items: str({ maxLength: 64 }), maxItems: 3 } as const;
const fields = obj({ title: str({ maxLength: 120 }), tags: arr(str({ maxLength: 32 }), { maxItems: 16 }) });

/** The proof catalog, with a stack that raises an array (`onSelect`) and an object with an array member. */
function catalogWith(events: Record<string, unknown> = {}): Catalog {
  const catalog = structuredClone(catalogJson);
  const stack = catalog.definitions.find((d) => d.kind === "stack");
  if (!stack) throw new Error("Missing stack");
  Object.assign(stack, {
    events: {
      onSelect: { carries: { array: carry }, description: "The selected ids." },
      onSubmit: { carries: { object: fields }, description: "The form." },
      ...events,
    },
  });
  return catalog as unknown as Catalog;
}
const catalogDoc = catalogWith();
const checked = validateCatalog(catalogDoc);
if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
const catalog = checked.value;

const createArgs = obj({
  list: str({ maxLength: 80 }),
  title: str({ maxLength: 120 }),
  tags: arr(str({ maxLength: 32 }), { maxItems: 4 }),
});
function capabilitiesWith(args: Capabilities["actions"][string]["args"] = createArgs): Capabilities {
  return {
    format: "liveframe-capabilities/1",
    actions: { "tasks.create": { description: "Create.", args } },
    sources: {},
  };
}
const capabilities = capabilitiesWith();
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
  actions: ["tasks.create"],
  local: obj({ expanded: arr(str({ maxLength: 64 }), { maxItems: 3, uniqueItems: true }), q: str({ maxLength: 8 }) }),
  initialLocal: { expanded: [], q: "" },
} as const;
const validator = compileValidator({ catalog: catalogDoc, capabilities, manifest });

const tree = (events: Record<string, unknown>): UiTree =>
  ({
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "s",
    revision: 1,
    root: { id: "root", kind: "stack", props: {}, events },
  }) as UiTree;
const errorsOf = (events: Record<string, unknown>, v = validator): readonly LiveframeError[] => {
  const result = v.validateTree(tree(events));
  return result.ok ? [] : result.errors;
};
const create: Intent = { type: "action", name: "tasks.create", args: { list: "l1" }, bindAll: true };

/** A core over a root stack with `events`, with the intents it sends and the events it reports. */
function mount(events: Record<string, unknown>) {
  const intents: Intent[] = [];
  const reported: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    onEvent: (event) => void reported.push(event),
  });
  core.accept(tree(events));
  const emit = (event: string, value?: unknown) => core.snapshot().root?.emit(event, value as never);
  return { core, intents, reported, emit };
}

describe("array carries into local arrays (C.1)", () => {
  test("array_carry_sets_a_local_array", () => {
    for (const events of [
      { onSelect: { type: "setLocal", key: "expanded" } },
      { onSelect: { type: "setLocal", key: "expanded", op: "set" } },
      {
        onSelect: {
          type: "action",
          name: "tasks.create",
          args: { list: "l1", title: "t" },
          bind: "tags",
          local: [{ key: "expanded" }],
        },
      },
    ])
      expect(errorsOf(events)).toEqual([]);
    const { core, intents, emit } = mount({ onSelect: { type: "setLocal", key: "expanded" } });
    const picked = ["a", "b"];
    emit("onSelect", picked);
    expect(core.snapshot().local.expanded).toEqual(["a", "b"]);
    // The primitive's array is copied: changing it later changes no local state.
    picked.push("c");
    expect(core.snapshot().local.expanded).toEqual(["a", "b"]);
    expect(intents).toEqual([]);
  });

  test("array_carry_written_to_local_is_checked_against_the_local_schema", () => {
    const { core, reported, emit } = mount({ onSelect: { type: "setLocal", key: "expanded" } });
    // The carry allows a repeated id; the local key's `uniqueItems` does not.
    expect(() => emit("onSelect", ["a", "a"])).toThrow("Invalid event value");
    expect(reported).toContainEqual({
      type: "emit-rejected",
      nodeId: "root",
      event: "onSelect",
      reason: "invalid-local",
    });
    expect(core.snapshot().local.expanded).toEqual([]);
  });

  test("array_carry_to_scalar_local_is_invalid_prop", () => {
    for (const [events, pointer] of [
      [{ onSelect: { type: "setLocal", key: "q" } }, "/root/events/onSelect/value"],
      [{ onSelect: { type: "setLocal", key: "expanded", op: "toggle" } }, "/root/events/onSelect/value"],
      [{ onSubmit: { ...create, local: [{ key: "q" }] } }, "/root/events/onSubmit/local/0/value"],
      [{ onSubmit: { type: "setLocal", key: "expanded" } }, "/root/events/onSubmit/value"],
    ] as const)
      expect(errorsOf(events)[0]).toMatchObject({ kind: "invalid-prop", pointer });
  });

  test("templates_apply_the_local_array_fit_rule", () => {
    const problems = (onSelect: Record<string, unknown>) => {
      const result = validateTemplate(
        { format: "liveframe-template/1", root: { kind: "stack", props: {}, events: { onSelect } } },
        { catalog, capabilities, manifest } as never,
      );
      return result.ok ? [] : result.errors.map((error) => `${error.kind} ${error.pointer}`);
    };
    expect(problems({ type: "setLocal", key: "expanded" })).toEqual([]);
    expect(problems({ type: "setLocal", key: "q" })).toEqual(["invalid-prop /root/events/onSelect/value"]);
  });
});

describe("array members of an object carry (C.2–C.4)", () => {
  test("bind_all_spreads_an_array_member_into_an_array_argument", () => {
    expect(errorsOf({ onSubmit: create })).toEqual([]);
    const { intents, emit } = mount({ onSubmit: create });
    const tags = ["x", "y"];
    emit("onSubmit", { title: "t", tags });
    tags.push("z");
    expect(intents).toEqual([
      { type: "action", name: "tasks.create", args: { list: "l1", title: "t", tags: ["x", "y"] } },
    ]);
    // Item types must fit; bounds are checked on the value.
    for (const args of [
      obj({ list: str({ maxLength: 80 }), title: str({ maxLength: 120 }), tags: arr(int(), { maxItems: 4 }) }),
      obj({ list: str({ maxLength: 80 }), title: str({ maxLength: 120 }), tags: str({ maxLength: 32 }) }),
    ]) {
      const v = compileValidator({ catalog: catalogDoc, capabilities: capabilitiesWith(args), manifest });
      expect(errorsOf({ onSubmit: create }, v)[0]).toMatchObject({
        kind: "invalid-prop",
        pointer: "/root/events/onSubmit/bindAll",
      });
    }
    const template = validateTemplate(
      { format: "liveframe-template/1", root: { kind: "stack", props: {}, events: { onSubmit: create } } },
      { catalog, capabilities, manifest } as never,
    );
    expect(template.ok).toBe(true);
  });

  test("bind_all_on_an_array_carry_stays_invalid", () => {
    expect(errorsOf({ onSelect: create })[0]).toMatchObject({
      kind: "invalid-prop",
      pointer: "/root/events/onSelect/bindAll",
    });
  });

  test("emit_rejects_an_object_carry_whose_array_member_exceeds_max_items", () => {
    const { intents, reported, emit } = mount({ onSubmit: create });
    for (const invalid of [
      { title: "t", tags: Array.from({ length: 17 }, (_, i) => `t${i}`) },
      { title: "t", tags: [1] },
      { title: "t", tags: ["x".repeat(33)] },
      { title: "t", tags: "x" },
    ])
      expect(() => emit("onSubmit", invalid)).toThrow("Invalid event value");
    expect(reported.filter((event) => event.type === "emit-rejected")).toHaveLength(4);
    expect(reported).toContainEqual({
      type: "emit-rejected",
      nodeId: "root",
      event: "onSubmit",
      reason: "invalid-value",
    });
    expect(intents).toEqual([]);
  });

  test("host_rechecks_array_members_against_the_capability", () => {
    const offered = tree({ onSubmit: create });
    const origin = { surfaceId: "s", revision: 1, nodeId: "root", event: "onSubmit" };
    const posted = (tags: unknown): Intent =>
      ({ type: "action", name: "tasks.create", args: { list: "l1", title: "t", tags } }) as Intent;
    expect(checkOffered(offered, origin, posted(["a", "b"]), validator).ok).toBe(true);
    // Within the carry's 16, over the capability's 4: the host's schema is the authority.
    for (const [tags, pointer] of [
      [["a", "b", "c", "d", "e"], "/args/tags"],
      [[1], "/args/tags/0"],
      ["a", "/args/tags"],
    ] as const) {
      const result = checkOffered(offered, origin, posted(tags), validator);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0]).toMatchObject({ kind: "invalid-prop", pointer });
    }
  });

  test("object_carry_member_change_is_a_major_catalog_change", () => {
    expect(classifyCatalogChange(catalogDoc, catalogWith()).level).toBe("none");
    for (const tags of [
      arr(str({ maxLength: 32 }), { maxItems: 8 }),
      arr(str({ maxLength: 32 }), { maxItems: 32 }),
      arr(str({ maxLength: 16 }), { maxItems: 16 }),
      arr(int(), { maxItems: 16 }),
      str({ maxLength: 32 }),
    ]) {
      const changed = catalogWith({
        onSubmit: { carries: { object: obj({ ...fields.properties, tags }) }, description: "The form." },
      });
      expect(classifyCatalogChange(catalogDoc, changed).level).toBe("major");
    }
    const added = catalogWith({
      onPick: { carries: { object: obj({ ids: arr(str({ maxLength: 8 }), { maxItems: 2 }) }) }, description: "Pick." },
    });
    expect(validateCatalog(added).ok).toBe(true);
    expect(classifyCatalogChange(catalogDoc, added).level).toBe("minor");
  });
});
