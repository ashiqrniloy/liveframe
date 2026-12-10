/** @jsxImportSource @arnilo/liveframe/sdk */
// Slot kinds (spec §5, §9, §10; plan 053 Task 2): a catalog may declare one kind whose nodes name a place the host
// fills, and nothing else. The definition rules, the tree rule (unique names, at most 32) in every walk, `render()`
// and templates, the element JSON refusal, `slotNames`, the catalog change level and the generated component.
import { describe, expect, test } from "bun:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  applyPatch,
  type Catalog,
  classifyCatalogChange,
  compileValidator,
  type LiveframeError,
  type Result,
  slotNames,
  type UiNode,
  type UiTree,
  validateCatalog,
  validatePatched,
} from "@arnilo/liveframe";
import { primitive, render, renderElements, streamElements, type WidgetInputs } from "@arnilo/liveframe/sdk";
import capabilities from "../../conformance/corpus/common/capabilities.json" with { type: "json" };
import manifest from "../../conformance/corpus/common/local-manifest.json" with { type: "json" };
import { schemaDocument } from "../formats/registry.ts";
import { generate, generateDigest, generateElementsSchema } from "../sdk/gen.ts";
import { renderTemplate, type Template, validateTemplate } from "../template/index.ts";
import proofCatalog from "./fixtures/proof/catalog.json" with { type: "json" };

type Raw = Record<string, unknown> & { definitions: Record<string, unknown>[] };

/** A slot kind as an app would declare it: a name, a box's style props, nothing else. */
const region = (extra: Record<string, unknown> = {}): Record<string, unknown> =>
  json({
    kind: "region",
    description: "A place the host fills with other surfaces.",
    variants: ["default"],
    defaultVariant: "default",
    slots: ["root"],
    styleProps: ["padding", "grow"],
    a11y: { role: "generic" },
    slot: true,
    children: "none",
    events: {},
    props: {
      type: "object",
      properties: { name: { type: "string", minLength: 1, maxLength: 64 } },
      required: ["name"],
      additionalProperties: false,
    },
    ...extra,
  });
/** A JSON copy: an `undefined` member in a case leaves the member out. */
function json<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}
const withSlot = (...extra: Record<string, unknown>[]): Raw => {
  const doc = structuredClone(proofCatalog) as unknown as Raw;
  doc.definitions.push(...(extra.length ? extra : [region()]));
  return doc;
};
const catalogJson = withSlot();
const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
const catalog = checked.value;
const validator = compileValidator({ catalog: catalogJson, capabilities, manifest });
const options = { validator, surfaceId: "layout", revision: 1 };
const inputs: WidgetInputs = {
  params: { canAct: true, canEscalate: false, canViewAlerts: true },
  state: manifest.initialState,
  data: {},
  context: { size: "small" },
};

const slot = (key: string, name = key, extra: Partial<UiNode> = {}): UiNode =>
  ({ id: `root/${key}`, kind: "region", props: { name }, ...extra }) as UiNode;
const tree = (children: readonly UiNode[], revision = 1): UiTree =>
  ({
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "layout",
    revision,
    root: { id: "root", kind: "stack", props: {}, children },
  }) as UiTree;
const failure = (result: Result<unknown>) =>
  result.ok ? [] : result.errors.map(({ kind, pointer }: LiveframeError) => ({ kind, pointer }));
const definitionErrors = (doc: Raw) => failure(validateCatalog(doc));

describe("the slot kind definition", () => {
  test("slot_kind_with_children_or_events_is_rejected", () => {
    const at = "/definitions/25";
    expect(definitionErrors(withSlot(region({ children: "any" })))).toEqual([
      { kind: "invalid-document", pointer: `${at}/children` },
    ]);
    const onPress = { carries: "none", description: "Pressed." };
    expect(definitionErrors(withSlot(region({ events: { onPress } })))).toEqual([
      { kind: "invalid-document", pointer: `${at}/events` },
    ]);
    for (const key of ["draggable", "refProps", "viewState"]) {
      const value =
        key === "draggable"
          ? true
          : key === "refProps"
            ? ["name"]
            : { type: "object", properties: {}, required: [], additionalProperties: false };
      expect(definitionErrors(withSlot(region({ [key]: value })))).toContainEqual({
        kind: "invalid-document",
        pointer: `${at}/${key}`,
      });
    }
  });

  test("slot_kind_props_are_exactly_a_required_bounded_name", () => {
    const at = "/definitions/25";
    const props = (properties: Record<string, unknown>, required: string[] = ["name"]) =>
      region({ props: { type: "object", properties, required, additionalProperties: false } });
    const name = (extra: Record<string, unknown> = {}) =>
      json({ type: "string", minLength: 1, maxLength: 64, ...extra });
    // Another prop, an optional name, or a name that is not a string.
    for (const bad of [
      props({ name: name(), label: { type: "string", maxLength: 8 } }),
      props({ name: name() }, []),
      props({ name: { type: "integer" } }),
    ])
      expect(definitionErrors(withSlot(bad))).toEqual([{ kind: "invalid-document", pointer: `${at}/props` }]);
    // An empty name would not be a placement's `slot`; a longer one would not fit it.
    for (const bad of [{ minLength: 0 }, { maxLength: 129 }, { nullable: true }, { minLength: undefined }])
      expect(definitionErrors(withSlot(props({ name: name(bad) })))).toEqual([
        { kind: "invalid-document", pointer: `${at}/props/properties/name` },
      ]);
    // An enum of names is allowed, and so are a kind's parents.
    expect(validateCatalog(withSlot(props({ name: name({ maxLength: 6, enum: ["header", "main"] }) }))).ok).toBe(true);
    expect(validateCatalog(withSlot(region({ parents: ["stack"] }))).ok).toBe(true);
  });

  test("second_slot_kind_in_a_catalog_is_rejected", () => {
    expect(definitionErrors(withSlot(region(), region({ kind: "area" })))).toEqual([
      { kind: "invalid-document", pointer: "/definitions/26/slot" },
    ]);
  });

  test("catalog_schema_and_type_agree_on_slot", () => {
    const ajv = new Ajv2020({ strict: true });
    ajv.addFormat("regex", { type: "string", validate: () => true });
    const validate = ajv.compile(schemaDocument("catalog"));
    expect(validate(catalogJson)).toBe(true);
    // The schema checks the flag's type; the install validator agrees and adds the cross-field rules.
    const wrong = withSlot(region({ slot: "yes" }));
    expect(validate(wrong)).toBe(false);
    expect(definitionErrors(wrong)).toEqual([{ kind: "invalid-document", pointer: "/definitions/25/slot" }]);
    const flag: Catalog["definitions"][number]["slot"] = true;
    expect(catalog.definitions.find((d) => d.kind === "region")?.slot).toBe(flag);
  });

  test("adding_a_slot_kind_is_minor_and_removing_or_flipping_one_is_major", () => {
    const without = validateCatalog(proofCatalog);
    if (!without.ok) throw new Error("proof catalog");
    expect(classifyCatalogChange(without.value, catalog)).toMatchObject({ level: "minor" });
    expect(classifyCatalogChange(catalog, without.value)).toMatchObject({ level: "major" });
    const plain = validateCatalog(withSlot(region({ slot: undefined })));
    if (!plain.ok) throw new Error(JSON.stringify(plain.errors));
    expect(classifyCatalogChange(plain.value, catalog)).toEqual({
      level: "major",
      reasons: ["kind region slot added"],
    });
    expect(classifyCatalogChange(catalog, plain.value)).toEqual({
      level: "major",
      reasons: ["kind region slot removed"],
    });
  });
});

describe("slot nodes in a tree", () => {
  const three = tree([slot("header"), slot("main"), slot("inspector")]);

  test("a_tree_with_distinct_slot_names_is_valid", () => {
    expect(validator.validateTree(three).ok).toBe(true);
  });

  test("duplicate_slot_name_is_invalid_prop", () => {
    const twice = tree([slot("a", "main"), slot("b", "main")]);
    expect(validator.validateTree(twice)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-prop", nodeId: "root/b", pointer: "/root/children/1/props/name" }],
    });
    // A gated slot node counts: the host lists the layout's slots without evaluating `when`.
    const local = {
      ...manifest,
      local: {
        type: "object",
        properties: { open: { type: "boolean" } },
        required: ["open"],
        additionalProperties: false,
      },
      initialLocal: { open: false },
    };
    const gated = compileValidator({ catalog: catalogJson, capabilities, manifest: local });
    const hidden = tree([slot("a", "main"), slot("b", "main", { when: { $path: "local.open" } } as Partial<UiNode>)]);
    expect(failure(gated.validateTree(hidden))).toEqual([
      { kind: "invalid-prop", pointer: "/root/children/1/props/name" },
    ]);
  });

  test("too_many_slot_nodes_is_limit_exceeded", () => {
    const many = (count: number) => tree(Array.from({ length: count }, (_, i) => slot(`s${i}`)));
    expect(validator.validateTree(many(32)).ok).toBe(true);
    expect(failure(validator.validateTree(many(33)))).toEqual([
      { kind: "limit-exceeded", pointer: "/root/children/32" },
    ]);
  });

  test("patch_that_duplicates_a_slot_name_is_rejected", () => {
    if (!validator.validateTree(three).ok) throw new Error("base");
    const patch = (ops: unknown[]) => ({
      format: "liveframe/tree-patch/1",
      catalogId: catalog.catalogId,
      surfaceId: "layout",
      base: 1,
      revision: 2,
      ops,
    });
    const cases = [
      patch([{ op: "insert", parent: "root", index: 3, node: slot("more", "main") }]),
      patch([{ op: "set", id: "root/header", kind: "region", props: { name: "inspector" } }]),
    ];
    for (const ops of cases) {
      const applied = applyPatch(three, ops);
      if (!applied.ok) throw new Error(JSON.stringify(applied.errors));
      const walked = validator.validateTree(applied.value);
      expect(walked).toMatchObject({ ok: false, errors: [{ kind: "invalid-prop" }] });
      expect(validatePatched(three, ops, validator).ok).toBe(false);
    }
    // Renaming one slot to a free name, and removing one, stay valid.
    for (const ops of [
      patch([{ op: "set", id: "root/header", kind: "region", props: { name: "top" } }]),
      patch([{ op: "remove", id: "root/main" }]),
    ])
      expect(validatePatched(three, ops, validator).ok).toBe(true);
  });

  test("render_applies_the_same_rule", () => {
    const Stack = primitive<{ children?: unknown }>("stack");
    const Region = primitive<{ name: string }>("region");
    const built = render(
      () => (
        <Stack>
          <Region key="a" name="main" />
          <Region key="b" name="main" />
        </Stack>
      ),
      inputs,
      options,
    );
    expect(failure(built)).toEqual([{ kind: "invalid-prop", pointer: "/root/b/props/name" }]);
    const good = render(
      () => (
        <Stack>
          <Region key="a" name="header" />
          <Region key="b" name="main" />
        </Stack>
      ),
      inputs,
      options,
    );
    if (!good.ok) throw new Error(JSON.stringify(good.errors));
    // The record render() keeps holds the slots, so a patch checks a new name against them without a walk.
    const ops = {
      format: "liveframe/tree-patch/1",
      catalogId: catalog.catalogId,
      surfaceId: "layout",
      base: 1,
      revision: 2,
      ops: [
        { op: "insert", parent: "root", index: 2, node: { id: "root/c", kind: "region", props: { name: "main" } } },
      ],
    };
    expect(validatePatched(good.value, ops, validator)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-prop" }],
    });
  });

  test("a_template_may_place_slot_nodes_and_keeps_the_rule", () => {
    const document = (names: string[]): Template => ({
      format: "liveframe-template/1",
      root: { kind: "stack", children: names.map((name, i) => ({ kind: "region", key: `k${i}`, props: { name } })) },
    });
    const templateOptions = { catalog, capabilities, manifest } as unknown as Parameters<typeof validateTemplate>[1];
    expect(validateTemplate(document(["a", "b"]), templateOptions).ok).toBe(true);
    const drawn = renderTemplate(document(["a", "b"]), inputs, options);
    if (!drawn.ok) throw new Error(JSON.stringify(drawn.errors));
    expect(slotNames(drawn.value, catalog)).toEqual(["a", "b"]);
    expect(renderTemplate(document(["a", "a"]), inputs, options)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-prop" }],
    });
  });

  test("slot_names_are_listed_in_document_order", () => {
    const nested = tree([
      slot("header"),
      {
        id: "root/body",
        kind: "stack",
        props: {},
        children: [slot("body/main", "main") as UiNode, { ...slot("body/side", "side"), id: "root/body/side" }],
      } as UiNode,
      slot("footer"),
    ]);
    const fixed = {
      ...nested,
      root: {
        ...nested.root,
        children: nested.root.children?.map((child) =>
          child.id === "root/body"
            ? {
                ...child,
                children: [
                  { id: "root/body/main", kind: "region", props: { name: "main" } },
                  { id: "root/body/side", kind: "region", props: { name: "side" } },
                ],
              }
            : child,
        ),
      },
    } as UiTree;
    expect(validator.validateTree(fixed).ok).toBe(true);
    expect(slotNames(fixed, catalog)).toEqual(["header", "main", "side", "footer"]);
    const without = validateCatalog(proofCatalog);
    if (!without.ok) throw new Error("proof catalog");
    expect(slotNames(tree([]), without.value)).toEqual([]);
  });

  test("a_catalog_without_a_slot_kind_takes_the_same_trees_as_before", () => {
    const plain = compileValidator({ catalog: proofCatalog, capabilities, manifest });
    const texts = tree(
      Array.from({ length: 40 }, (_, i) => ({ id: `root/t${i}`, kind: "text", props: { text: "same" } }) as UiNode),
    );
    expect(plain.validateTree(texts).ok).toBe(true);
    expect(validator.validateTree(texts).ok).toBe(true);
  });
});

describe("element JSON", () => {
  test("element_json_rejects_a_slot_kind", () => {
    const elements = { kind: "stack", children: [{ kind: "region", key: "main", props: { name: "main" } }] };
    const refused = [{ kind: "unknown-component", pointer: "/children/0" }] as const;
    expect(failure(renderElements(elements, options))).toEqual([...refused]);
    const stream = streamElements(options);
    stream.push(JSON.stringify(elements));
    expect(failure(stream.end())).toEqual([...refused]);
  });

  test("the_element_schema_and_digest_leave_the_slot_kind_out", () => {
    expect(generateElementsSchema(catalog)).not.toContain('"region"');
    expect(generateDigest(catalog)).not.toContain("region");
  });

  test("generated_slot_component_takes_no_children_and_no_events", () => {
    const code = generate(catalog);
    const start = code.indexOf("export const Region = primitive<{");
    const members = code.slice(start, code.indexOf('}>("region")', start));
    expect(members).toContain("readonly name: string;");
    expect(members).not.toContain("children");
    expect(members).not.toMatch(/readonly on[A-Z]/);
  });
});
