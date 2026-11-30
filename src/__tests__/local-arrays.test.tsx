// Plan 047 Task 2: bounded arrays of distinct scalars in `local` (spec §7.1, §8; design A.1–A.6).
import { describe, expect, test } from "bun:test";
import {
  arr,
  bool,
  checkOffered,
  compileValidator,
  type Infer,
  type Intent,
  int,
  type LiveframeError,
  LiveframeFailure,
  obj,
  str,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "@arnilo/liveframe";
import { ex, local, state } from "@arnilo/liveframe/sdk";
import { createSurfaceCore } from "@arnilo/liveframe/surface";
import { validateLocal } from "../formats/manifest.ts";
import { generate, generateDigest } from "../sdk/gen.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };

const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error("catalog");
const catalog = checked.value;

const ids = arr(str({ maxLength: 64 }), { maxItems: 4, uniqueItems: true });
const capabilities = {
  format: "liveframe-capabilities/1",
  actions: {
    "tasks.archive": { description: "Archive.", args: obj({ ids }) },
    "tasks.tag": { description: "Tag.", args: obj({ tags: arr(int(), { maxItems: 4 }) }) },
    "tasks.rename": { description: "Rename.", args: obj({ title: str({ maxLength: 64 }) }) },
  },
  sources: {},
} as const;
const localSchema = obj({ expanded: ids, q: str({ maxLength: 8 }), open: bool() });
const manifest = {
  format: "liveframe-manifest/1",
  id: "w",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({ picked: ids }),
  context: obj({}),
  initialState: { picked: [] },
  sources: {},
  actions: ["tasks.archive", "tasks.tag", "tasks.rename"],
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
const text = (name: string, extra: Partial<UiNode> = {}): UiNode => ({
  id: `root/${name}`,
  kind: "text",
  props: { text: name },
  ...extra,
});
const button = (name: string, onPress: unknown): UiNode =>
  ({ id: `root/${name}`, kind: "button", props: { label: name }, events: { onPress } }) as UiNode;
const errorsOf = (...children: UiNode[]): readonly LiveframeError[] => {
  const result = validator.validateTree(wrap(children));
  return result.ok ? [] : result.errors;
};
const rejected = (errors: readonly LiveframeError[], pointer: string, kind?: LiveframeError["kind"]) =>
  expect(errors).toContainEqual(expect.objectContaining({ pointer, ...(kind ? { kind } : {}) }));

/** The install errors for a manifest whose `local` is `local` with `initialLocal`. */
function installErrors(local: unknown, initialLocal: unknown): readonly LiveframeError[] {
  try {
    compileValidator({ catalog: catalogJson, capabilities, manifest: { ...manifest, local, initialLocal } });
  } catch (error) {
    if (error instanceof LiveframeFailure) return error.errors;
    throw error;
  }
  return [];
}
const withArray = (schema: unknown, initial: unknown = []) =>
  installErrors(
    { type: "object", properties: { rows: schema }, required: ["rows"], additionalProperties: false },
    { rows: initial },
  );
const strings = (extra: Record<string, unknown> = {}) => ({
  type: "array",
  items: { type: "string", maxLength: 16 },
  maxItems: 8,
  uniqueItems: true,
  ...extra,
});

describe("local arrays at install", () => {
  test("local_array_of_scalars_is_accepted_with_bounds", () => {
    expect(withArray(strings())).toEqual([]);
    for (const items of [
      { type: "integer" },
      { type: "number", minimum: 0 },
      { type: "boolean" },
      { type: "string", maxLength: 300, enum: ["a", "b"] },
      { type: "string", maxLength: 256 },
    ])
      expect(withArray(strings({ items }))).toEqual([]);
    expect(withArray(strings({ maxItems: 256 }))).toEqual([]);
    expect(withArray(strings(), ["a", "b"])).toEqual([]);
    // Element JSON callers check `local` with the same rule.
    expect(validateLocal(localSchema).ok).toBe(true);
    expect(validateLocal(obj({ rows: arr(str({ maxLength: 8 }), { maxItems: 4 }) }))).toMatchObject({
      ok: false,
      errors: [{ pointer: "/local/properties/rows" }],
    });
  });

  test("local_array_rejects_nested_unbounded_and_oversized_forms", () => {
    const at = "/local/properties/rows";
    const rows: readonly [unknown, string, LiveframeError["kind"]][] = [
      // The language refuses uniqueItems on non-scalar items; without it, the local rule refuses the items.
      [strings({ items: strings() }), `${at}/uniqueItems`, "invalid-document"],
      [strings({ items: strings(), uniqueItems: undefined }), `${at}/items`, "invalid-document"],
      [
        strings({ items: obj({ id: str({ maxLength: 4 }) }), uniqueItems: undefined }),
        `${at}/items`,
        "invalid-document",
      ],
      [strings({ items: { discriminator: "k", mapping: { a: obj({}) } } }), `${at}/uniqueItems`, "invalid-document"],
      [
        strings({ items: { type: "string", maxLength: 8, nullable: true } }),
        `${at}/items/nullable`,
        "invalid-document",
      ],
      [strings({ items: { type: "string", maxLength: 257 } }), `${at}/items/maxLength`, "limit-exceeded"],
      [strings({ items: { type: "string" } }), `${at}/items/maxLength`, "invalid-document"],
      [
        strings({ items: { type: "string", maxLength: 64, url: { schemes: ["https"] } } }),
        `${at}/items/url`,
        "invalid-document",
      ],
      [strings({ maxItems: 257 }), `${at}/maxItems`, "limit-exceeded"],
      [strings({ maxItems: 0 }), `${at}/maxItems`, "invalid-document"],
      [
        { type: "array", items: { type: "string", maxLength: 8 }, uniqueItems: true },
        `${at}/maxItems`,
        "invalid-document",
      ],
      [strings({ uniqueItems: undefined }), at, "invalid-document"],
      [strings({ uniqueItems: false }), `${at}/uniqueItems`, "invalid-document"],
      [strings({ nullable: true }), `${at}/nullable`, "invalid-document"],
    ];
    for (const [schema, pointer, kind] of rows) {
      const errors = withArray(JSON.parse(JSON.stringify(schema)));
      expect({ schema, errors }).toMatchObject({
        schema,
        errors: expect.arrayContaining([expect.objectContaining({ pointer, kind })]),
      });
    }
    // Every local key is required, arrays included.
    expect(
      installErrors({ type: "object", properties: { rows: strings() }, required: [], additionalProperties: false }, {}),
    ).toContainEqual(expect.objectContaining({ pointer: "/local/required" }));
    // `initialLocal` is checked against the array's bounds and uniqueness.
    rejected(withArray(strings({ maxItems: 1 }), ["a", "b"]), "/initialLocal/rows");
    rejected(withArray(strings(), ["a", "a"]), "/initialLocal/rows/1");
  });

  test("local_total_size_is_bounded", () => {
    const wide = { type: "array", items: { type: "string", maxLength: 256 }, maxItems: 256, uniqueItems: true };
    const properties = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, wide]));
    const local = (count: number) => ({
      type: "object",
      properties: properties(count),
      required: Object.keys(properties(count)),
      additionalProperties: false,
    });
    const initial = (count: number) => Object.fromEntries(Object.keys(properties(count)).map((key) => [key, []]));
    // One array at the ceiling is exactly the capacity.
    expect(installErrors(local(1), initial(1))).toEqual([]);
    const over = installErrors(local(32), initial(32));
    expect(over).toContainEqual(expect.objectContaining({ pointer: "/local", kind: "limit-exceeded" }));
    // A scalar beside a full array tips it over: a scalar weighs its string length, or 16.
    const tipped = {
      type: "object",
      properties: { k0: wide, flag: { type: "boolean" } },
      required: ["k0", "flag"],
      additionalProperties: false,
    };
    expect(installErrors(tipped, { k0: [], flag: false })).toContainEqual(
      expect.objectContaining({ pointer: "/local", kind: "limit-exceeded" }),
    );
  });

  test("unique_items_holds_in_capabilities_state_and_local", () => {
    // State: an explicit setState value is checked against the state schema in the tree.
    rejected(errorsOf(button("b", state.set("picked", ["a", "a"]))), "/root/children/0/events/onPress/value/1");
    // Local: an explicit setLocal value is checked against the local schema.
    rejected(errorsOf(button("b", local.set("expanded", ["a", "a"]))), "/root/children/0/events/onPress/value/1");
    expect(errorsOf(button("b", local.set("expanded", ["a", "b"])))).toEqual([]);
    // Capabilities: a posted action is re-checked against the argument schema.
    const tree = wrap([
      button("b", { type: "action", name: "tasks.archive", args: {}, fromLocal: { ids: "expanded" } }),
    ]);
    const origin = { surfaceId: "s", revision: 1, nodeId: "root/b", event: "onPress" };
    const archive = (value: unknown) =>
      checkOffered(tree, origin, { type: "action", name: "tasks.archive", args: { ids: value } } as Intent, validator);
    expect(archive(["a", "b"])).toEqual({ ok: true, value: undefined });
    expect(archive(["a", "a"])).toMatchObject({ ok: false, errors: [{ pointer: "/args/ids/1" }] });
  });
});

describe("local arrays in expressions", () => {
  test("when_reads_local_array_membership", () => {
    const has = (id: string) => ex.contains(local("expanded"), id);
    expect(errorsOf(text("a", { when: has("a") }))).toEqual([]);
    expect(errorsOf(text("n", { when: ex.gt(ex.len(local("expanded")), 0) }))).toEqual([]);
    expect(errorsOf(text("f", { when: ex.eq(ex.at(local("expanded"), 0), "a") }))).toEqual([]);
    // An array where a scalar is required is a type error at the expression.
    rejected(errorsOf(text("w", { when: local("expanded") })), "/root/children/0/when", "invalid-prop");
    rejected(errorsOf(text("t", { bind: { text: local("expanded") } })), "/root/children/0/bind/text", "invalid-prop");

    // The renderer evaluates membership over the array in local state.
    const core = createSurfaceCore({ catalog, validator, onIntent: () => undefined });
    core.accept(
      wrap([
        button("open", local.set("expanded", ["a"])),
        button("clear", local.set("expanded", [])),
        text("a", { when: has("a") }),
        text("b", { when: has("b") }),
      ]),
    );
    const shown = () => (core.snapshot().root?.items ?? []).map((item) => item.id);
    expect(shown()).toEqual(["root/open", "root/clear"]);
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(core.snapshot().local.expanded).toEqual(["a"]);
    expect(shown()).toEqual(["root/open", "root/clear", "root/a"]);
    core.snapshot().root?.items[1]?.emit("onPress");
    expect(shown()).toEqual(["root/open", "root/clear"]);
  });

  test("local_array_never_binds_style_or_variant", () => {
    rejected(errorsOf(text("v", { bind: { variant: local("expanded") } })), "/root/children/0/bind/variant");
    rejected(errorsOf(text("s", { bind: { gap: local("expanded") } } as never)), "/root/children/0/bind/gap");
  });

  test("local_array_resets_on_a_new_surface", () => {
    const core = createSurfaceCore({ catalog, validator, onIntent: () => undefined });
    const tree = (extra: Partial<UiTree> = {}) => wrap([button("open", local.set("expanded", ["a", "b"]))], extra);
    core.accept(tree());
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(core.snapshot().local.expanded).toEqual(["a", "b"]);
    core.accept(tree({ revision: 2 }));
    expect(core.snapshot().local.expanded).toEqual(["a", "b"]);
    core.accept(tree({ surfaceId: "t" }));
    expect(core.snapshot().local.expanded).toEqual([]);
  });
});

describe("local arrays read by fromLocal", () => {
  const press = (onPress: unknown) => button("b", onPress);
  const at = "/root/children/0/events/onPress/fromLocal";

  test("from_local_fills_an_array_argument_and_host_rechecks", () => {
    const archive = { type: "action", name: "tasks.archive", args: {}, fromLocal: { ids: "expanded" } };
    expect(errorsOf(press(archive))).toEqual([]);
    expect(errorsOf(press({ type: "setState", key: "picked", fromLocal: "expanded" }))).toEqual([]);
    // Items must fit: strings do not fill integers, an array does not fill a scalar, and a scalar does not fill an array.
    rejected(
      errorsOf(press({ type: "action", name: "tasks.tag", args: {}, fromLocal: { tags: "expanded" } })),
      `${at}/tags`,
      "invalid-prop",
    );
    rejected(
      errorsOf(press({ type: "action", name: "tasks.rename", args: {}, fromLocal: { title: "expanded" } })),
      `${at}/title`,
      "invalid-prop",
    );
    rejected(
      errorsOf(press({ type: "action", name: "tasks.archive", args: {}, fromLocal: { ids: "q" } })),
      `${at}/ids`,
      "invalid-prop",
    );

    // The renderer completes the argument from local state at emit.
    const intents: Intent[] = [];
    const core = createSurfaceCore({ catalog, validator, onIntent: (intent) => void intents.push(intent) });
    const tree = wrap([button("pick", local.set("expanded", ["a", "b"])), press(archive)]);
    core.accept(tree);
    core.snapshot().root?.items[0]?.emit("onPress");
    core.snapshot().root?.items[1]?.emit("onPress");
    expect(intents).toEqual([{ type: "action", name: "tasks.archive", args: { ids: ["a", "b"] } }]);

    // The host re-checks the completed value against the capability schema.
    const origin = { surfaceId: "s", revision: 1, nodeId: "root/b", event: "onPress" };
    const posted = (value: unknown) =>
      checkOffered(tree, origin, { type: "action", name: "tasks.archive", args: { ids: value } } as Intent, validator);
    expect(posted(["a", "b"])).toEqual({ ok: true, value: undefined });
    expect(posted(["a", "b", "c", "d", "e"])).toMatchObject({ ok: false, errors: [{ pointer: "/args/ids" }] });
    expect(posted(["a", 1])).toMatchObject({ ok: false, errors: [{ pointer: "/args/ids/1" }] });
  });
});

describe("local array types", () => {
  test("generated_local_types_infer_array_keys", () => {
    type Local = Infer<typeof localSchema>;
    const good = state.set<Local>("picked", undefined, { local: [{ key: "expanded", value: ["a"] }] });
    expect(good.local).toEqual([{ key: "expanded", value: ["a"] }]);
    // @ts-expect-error an array key takes an array value, not one member
    state.set<Local>("picked", undefined, { local: [{ key: "expanded", value: "x" }] });
    // The generated module types the key as a readonly array.
    const source = generate(catalog, { manifest: manifest as never });
    expect(source).toContain('readonly key: "expanded"; readonly value?: ReadonlyArray<string>; readonly op?: "set" }');
    // The digest names the array's bound and uniqueness, so an agent reads both.
    expect(generateDigest(catalog, { capabilities, local: localSchema })).toContain(
      "local.expanded: string≤64[≤4 unique]",
    );
  });
});
