import { describe, expect, test } from "bun:test";
import { renderElements } from "@arnilo/liveframe/sdk";
import capabilities from "../../conformance/corpus/common/capabilities.json" with { type: "json" };
import manifest from "../../conformance/corpus/common/local-manifest.json" with { type: "json" };
import proofCatalog from "../../conformance/corpus/common/proof-catalog.json" with { type: "json" };
import {
  applyPatch,
  type Catalog,
  classifyCatalogChange,
  compileValidator,
  type UiTree,
  validateCatalog,
  validatePatched,
} from "../index.ts";
import { generateDefinitions, generateDigest } from "../sdk/gen.ts";
import { renderTemplate, type Template, validateTemplate } from "../template/index.ts";

/**
 * Spec §5: a definition may name the kinds it may be a direct child of. The proof catalog with
 * `menuItem` allowed only directly inside a `menu`.
 */
function withParents(parents: Readonly<Record<string, readonly string[]>>): Catalog {
  const definitions = proofCatalog.definitions.map((d) => (parents[d.kind] ? { ...d, parents: parents[d.kind] } : d));
  return { ...proofCatalog, definitions } as unknown as Catalog;
}
const catalog = withParents({ menuItem: ["menu"] });
const validator = compileValidator({ catalog, capabilities, manifest });
const item = (id: string, extra: object = {}) => ({ id, kind: "menuItem", props: { label: "Item" }, ...extra });
const tree = (root: unknown, revision = 1): UiTree =>
  ({ format: "liveframe/1", catalogId: catalog.catalogId, surfaceId: "s", revision, root }) as UiTree;
const menuTree = tree({
  id: "root",
  kind: "stack",
  props: {},
  children: [{ id: "root/menu", kind: "menu", props: { label: "Menu" }, children: [item("root/menu/a")] }],
});
const stray = { kind: "invalid-children", expected: "a child of menu" } as const;

describe("parent kinds", () => {
  test("a_catalog_with_parents_is_valid_and_its_tree_under_the_parent_passes", () => {
    expect(validateCatalog(catalog).ok).toBe(true);
    expect(validator.validateTree(menuTree).ok).toBe(true);
  });

  test("stray_child_is_invalid_children_at_its_own_pointer", () => {
    const root = {
      id: "root",
      kind: "stack",
      props: {},
      children: [{ id: "root/t", kind: "text", props: { text: "x" } }, item("root/m")],
    };
    expect(validator.validateTree(tree(root))).toEqual({
      ok: false,
      errors: [{ ...stray, nodeId: "root/m", pointer: "/root/children/1", message: "Expected a child of menu" }],
    });
    // The SDK build pass names the same node.
    const built = renderElements(
      { kind: "stack", children: [{ kind: "menuItem", key: "m", props: { label: "Item" } }] },
      { validator, surfaceId: "s", revision: 1 },
    );
    expect(built).toMatchObject({ ok: false, errors: [{ ...stray, nodeId: "root/m", pointer: "/children/0" }] });
  });

  test("a_when_gated_node_is_checked_against_its_tree_parent", () => {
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
    const gated = compileValidator({ catalog, capabilities, manifest: local });
    const root = {
      id: "root",
      kind: "stack",
      props: {},
      children: [item("root/m", { when: { $path: "local.open" } })],
    };
    expect(gated.validateTree(tree(root))).toMatchObject({ ok: false, errors: [{ ...stray, nodeId: "root/m" }] });
  });

  test("root_of_a_parented_kind_is_rejected", () => {
    expect(validator.validateTree(tree(item("root")))).toMatchObject({
      ok: false,
      errors: [{ ...stray, nodeId: "root", pointer: "/root" }],
    });
    const built = renderElements(
      { kind: "menuItem", props: { label: "Item" } },
      { validator, surfaceId: "s", revision: 1 },
    );
    expect(built).toMatchObject({ ok: false, errors: [{ ...stray, nodeId: "root", pointer: "" }] });
  });

  test("a_catalog_without_parents_takes_the_same_trees_as_before", () => {
    const plain = compileValidator({ catalog: proofCatalog, capabilities, manifest });
    expect(plain.validateTree(tree({ id: "root", kind: "stack", props: {}, children: [item("root/m")] })).ok).toBe(
      true,
    );
  });

  test("catalog_rejects_unknown_duplicate_and_impossible_parents", () => {
    const rows: [Record<string, readonly string[]>, { kind: string; pointer: string }][] = [
      [{ menuItem: ["carousel"] }, { kind: "unknown-name", pointer: "/parents/0" }],
      [{ menuItem: ["menu", "menu"] }, { kind: "invalid-document", pointer: "/parents/1" }],
      // `text` forbids children; `tabs` declares child rules that do not name `menuItem`.
      [{ menuItem: ["text"] }, { kind: "invalid-document", pointer: "/parents/0" }],
      [{ menuItem: ["menu", "tabs"] }, { kind: "invalid-document", pointer: "/parents/1" }],
      [{ menuItem: [] }, { kind: "invalid-document", pointer: "/parents" }],
    ];
    const index = proofCatalog.definitions.findIndex((d) => d.kind === "menuItem");
    for (const [parents, error] of rows) {
      const result = validateCatalog(withParents(parents));
      expect({ parents, result }).toMatchObject({
        parents,
        result: { ok: false, errors: [{ kind: error.kind, pointer: `/definitions/${index}${error.pointer}` }] },
      });
    }
  });

  test("patch_inserting_under_a_wrong_parent_is_rejected", () => {
    const patch = (ops: unknown[]) => ({
      format: "liveframe/tree-patch/1",
      catalogId: catalog.catalogId,
      surfaceId: "s",
      base: 1,
      revision: 2,
      ops,
    });
    const cases = [
      // An inserted node under the wrong parent.
      patch([{ op: "insert", parent: "root", index: 0, node: item("root/b") }]),
      // A kept node whose parent's kind changed under it.
      patch([{ op: "set", id: "root/menu", kind: "box", props: {} }]),
    ];
    for (const ops of cases) {
      const applied = applyPatch(menuTree, ops);
      if (!applied.ok) throw new Error(JSON.stringify(applied.errors));
      const walked = validator.validateTree(applied.value);
      expect(walked).toMatchObject({ ok: false, errors: [stray] });
      expect(validatePatched(menuTree, ops, validator)).toEqual(walked);
    }
  });

  test("a_template_places_its_nodes_under_the_parent_rule", () => {
    const context = { catalog, capabilities, manifest } as never;
    const doc = (root: object): Template => ({ format: "liveframe-template/1", root }) as Template;
    const strayRoot = doc({ kind: "stack", children: [{ kind: "menuItem", props: { label: "x" } }] });
    expect(validateTemplate(strayRoot, context)).toMatchObject({
      ok: false,
      errors: [{ ...stray, pointer: "/root/children/0" }],
    });
    expect(validateTemplate(doc({ kind: "menuItem", props: { label: "x" } }), context)).toMatchObject({
      ok: false,
      errors: [{ ...stray, pointer: "/root" }],
    });
    const inputs = {
      params: { canAct: true, canEscalate: true, canViewAlerts: true },
      state: manifest.initialState,
      data: {},
      context: { size: "medium" },
    } as never;
    const rendered = renderTemplate(strayRoot, inputs, { validator, surfaceId: "s", revision: 0 });
    expect(rendered).toMatchObject({ ok: false, errors: [{ ...stray, pointer: "/root/children/0" }] });
    const placed = doc({
      kind: "stack",
      children: [{ kind: "menu", props: { label: "M" }, children: [{ kind: "menuItem", props: { label: "x" } }] }],
    });
    expect(renderTemplate(placed, inputs, { validator, surfaceId: "s", revision: 0 }).ok).toBe(true);
  });

  test("adding_parents_is_a_major_catalog_change", () => {
    const wide = withParents({ menuItem: ["menu", "stack"] });
    const narrow = withParents({ menuItem: ["menu"] });
    const plain = proofCatalog as unknown as Catalog;
    expect(classifyCatalogChange(plain, narrow)).toEqual({ level: "major", reasons: ["kind menuItem parents added"] });
    expect(classifyCatalogChange(wide, narrow)).toEqual({
      level: "major",
      reasons: ["kind menuItem parent stack removed"],
    });
    expect(classifyCatalogChange(narrow, plain)).toEqual({
      level: "minor",
      reasons: ["kind menuItem parents removed"],
    });
    expect(classifyCatalogChange(narrow, wide)).toEqual({
      level: "minor",
      reasons: ["kind menuItem parent stack added"],
    });
  });

  test("digest_names_allowed_parents", () => {
    const digest = generateDigest(catalog);
    const section = digest.slice(digest.indexOf("### menuItem"));
    expect(section.slice(0, section.indexOf("\n### "))).toContain(
      "- parents: only directly inside menu; never the root",
    );
    expect(generateDigest(proofCatalog as unknown as Catalog)).not.toContain("- parents:");
    expect(generateDefinitions(catalog)).toContain('parents: ["menu"]');
  });

  test("the_digest_example_never_uses_a_parented_kind_out_of_place", () => {
    // Every text-bearing leaf and every container declares parents: the example must stay valid or be left out.
    const parented = withParents(
      Object.fromEntries(
        proofCatalog.definitions.filter((d) => d.kind !== "menu").map((d) => [d.kind, ["menu"]] as const),
      ),
    );
    expect(generateDigest(parented)).not.toContain("Example:");
  });
});
