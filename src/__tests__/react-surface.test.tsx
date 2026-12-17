import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import validTree from "../../conformance/corpus/ui-tree/docs/valid.json" with { type: "json" };
import { slotClass, styleDeclarations, surfaceAttributes } from "../css/index.ts";
import { applyPatch, type UiNode, type UiTree, validatePatched } from "../index.ts";
import type { ImplementationProps, Item } from "../react/index.ts";
import type { SurfaceEvent } from "../surface/index.ts";
import { shareNodes } from "../surface/share.ts";
import { catalog, identity, renderer, surfaceProps, tree, validator, withRoot } from "./fixtures/react-surface.tsx";

test("reused_tree_deep_equals_the_arrival", () => {
  const base = tree(1);
  const corpus = validTree as UiTree;
  const children = base.root.children ?? [];
  const pairs: [UiTree, UiTree][] = [
    [corpus, structuredClone(corpus)],
    [base, base],
    [base, tree(2)],
    [base, { ...base, revision: 9 }],
    [base, { ...base, root: { ...base.root, children: [...children].reverse() } }],
    [base, { ...base, root: { ...base.root, children: children.slice(0, 1) } }],
    [
      base,
      withRoot({ ...base.root, children: [...children, { id: "root/third", kind: "text", props: { text: "Third" } }] }),
    ],
    [base, { ...base, root: { ...base.root, children: [children[0]!, { ...children[1]!, variant: "primary" }] } }],
  ];
  for (const [previous, next] of pairs) expect(shareNodes(previous, next, new Set())).toEqual(next);

  const shared = shareNodes(base, tree(2), new Set());
  expect(shared.root.children?.[1]).toBe(base.root.children?.[1]);
  expect(shared.root.children?.[0]).not.toBe(base.root.children?.[0]);

  const first = tree(1);
  const second = tree(1);
  const blocked = shareNodes(first, second, new Set([first.root.children![1]!]));
  expect(blocked).toEqual(second);
  expect(blocked.root.children?.[1]).not.toBe(first.root.children?.[1]);
  expect(blocked.root.children?.[0]).toBe(first.root.children?.[0]);
  expect(blocked.root).not.toBe(first.root);
});

const row = (index: number): UiNode => ({ id: `root/row-${index}`, kind: "text", props: { text: `Row ${index}` } });
const rows = (indexes: number[]): UiTree =>
  withRoot({ id: "root", kind: "stack", props: {}, children: indexes.map(row) });

test("head_insert_reuses_every_existing_row", () => {
  const base = rows(Array.from({ length: 50 }, (_, index) => index + 1));
  const next = rows(Array.from({ length: 51 }, (_, index) => index));
  const shared = shareNodes(base, next, new Set());
  expect(shared).toEqual(next);
  expect(shared.root.children?.[0]).not.toBe(base.root.children?.[0]);
  for (let index = 1; index <= 50; index++) expect(shared.root.children?.[index]).toBe(base.root.children?.[index - 1]);
});

test("reorder_reuses_children_but_not_the_parent", () => {
  const base = rows([1, 2, 3]);
  const next = rows([3, 1, 2]);
  const shared = shareNodes(base, next, new Set());
  expect(shared).toEqual(next);
  expect(shared.root).not.toBe(base.root);
  expect(shared.root.children?.[0]).toBe(base.root.children?.[2]);
  expect(shared.root.children?.[1]).toBe(base.root.children?.[0]);
  expect(shared.root.children?.[2]).toBe(base.root.children?.[1]);
});

test("failed_child_still_blocks_its_ancestors_after_a_move", () => {
  const base = rows([1, 2, 3]);
  const failed = base.root.children![2]!;
  const shared = shareNodes(base, rows([3, 1, 2]), new Set([failed]));
  expect(shared.root.children?.[0]).not.toBe(failed);
  expect(shared.root.children?.[1]).toBe(base.root.children?.[0]);
  // Same order, so the parent would be equal; the failed child must still keep it from being reused.
  const same = shareNodes(base, rows([1, 2, 3]), new Set([failed]));
  expect(same.root).not.toBe(base.root);
  expect(same.root.children?.[2]).not.toBe(failed);
  expect(same.root.children?.[0]).toBe(base.root.children?.[0]);
});

test("surface_renders_slot_classes_styles_and_scope", () => {
  const { Surface } = renderer();
  const input = tree();
  const styled = { ...input, root: { ...input.root, style: { gap: "space.2" } } };
  const html = renderToString(<Surface {...surfaceProps} tree={styled} />);
  const scope = surfaceAttributes({ theme: identity, designSystem: identity, tree: styled });
  expect(html.match(new RegExp(`class="${scope.class}"`, "g"))).toHaveLength(2);
  expect(html.match(/data-lf-theme="certified@1.0.0"/g)).toHaveLength(2);
  expect(html.match(/data-lf-ds="certified@1.0.0"/g)).toHaveLength(2);
  expect(html).toContain(`class="${slotClass("button", "primary", "label")}"`);
  expect(html).toContain(`class="${slotClass("stack", "default", "root")}"`);
  expect(html).toContain(`gap:${styleDeclarations(styled.root.style, catalog).style.gap}`);
  expect(html).toContain('data-lf-portal=""');
});

test("responsive_tree_gains_container_on_wrapper_only", () => {
  let received: ImplementationProps | undefined;
  const { Surface } = renderer((kind, props) => {
    if (kind === "text") received = props;
  });
  const style = { position: { base: "static", "bp.md": "sticky" }, tone: "muted" };
  const html = renderToString(
    <Surface {...surfaceProps} tree={withRoot({ id: "root", kind: "text", props: { text: "Responsive" }, style })} />,
  );
  // The wrapper is the query container; the portal never is: its content reads `data-lf-bp` (spec §6.4).
  expect(html.match(/lf_container/g)).toHaveLength(1);
  expect(html).toContain('class="lf_surface" data-lf-portal=""');
  const projected = styleDeclarations(style, catalog);
  expect(received?.style).toEqual(projected.style);
  expect(received?.slot("root")).toBe([slotClass("text", "default", "root"), ...projected.classes].join(" "));
});

test("an_equal_copy_of_a_tree_gets_its_own_answer", () => {
  const responsive = withRoot({
    id: "root",
    kind: "text",
    props: { text: "Responsive" },
    style: { position: { base: "static", "bp.md": "sticky" } },
  });
  const plain = withRoot({ ...responsive.root, style: { position: "static" } });
  const classOf = (input: UiTree) => surfaceAttributes({ theme: identity, designSystem: identity, tree: input }).class;
  expect(classOf(responsive)).toBe("lf_surface lf_container");
  expect(classOf(plain)).toBe("lf_surface");
  // A copy is its own tree: it is walked, never answered from the original's entry.
  expect(classOf(structuredClone(responsive))).toBe("lf_surface lf_container");
  expect(classOf(structuredClone(plain))).toBe("lf_surface");
});

test("host_class_appended_scope_survives", () => {
  const { Surface } = renderer();
  const input = withRoot({
    id: "root",
    kind: "text",
    props: { text: "Host hooks" },
    style: { position: { base: "static", "bp.md": "sticky" } },
  });
  const host = {
    className: "host-scope",
    style: { minHeight: 0 },
    "data-lf-theme": "forged",
    "data-lf-portal": "forged",
    children: "forged",
  };
  const html = renderToString(<Surface {...surfaceProps} tree={input} wrapperProps={host} portalProps={host} />);
  expect(html.match(/class="lf_surface lf_container host-scope"/g)).toHaveLength(1);
  expect(html.match(/class="lf_surface host-scope"/g)).toHaveLength(1);
  expect(html.match(/style="min-height:0"/g)).toHaveLength(2);
  expect(html.match(/data-lf-theme="certified@1.0.0"/g)).toHaveLength(2);
  expect(html.match(/data-lf-ds="certified@1.0.0"/g)).toHaveLength(2);
  expect(html.match(/data-lf-portal=""/g)).toHaveLength(1);
  expect(html).not.toContain("forged");
});

test("tree_cannot_supply_host_props", () => {
  const { Surface } = renderer();
  for (const key of ["wrapperProps", "portalProps"]) {
    const html = renderToString(<Surface {...surfaceProps} tree={{ ...tree(), [key]: { className: "forged" } }} />);
    expect(html).toContain("Unavailable");
    expect(html).not.toContain("forged");
  }
});

test("invalid_tree_renders_only_the_fallback", () => {
  let calls = 0;
  const { Surface } = renderer(() => {
    calls++;
  });
  const input = tree();
  const invalid = [
    null,
    { ...input, catalogId: "other.ui@1" },
    ...[
      { id: "root/bad", kind: "unknown", props: {} },
      { id: "root/bad", kind: "text", props: { text: 42 } },
      { id: "root/bad", kind: "div", props: {} },
      {
        id: "root/bad",
        kind: "button",
        props: { label: "Bad" },
        events: { undeclared: { type: "setState", key: "filter", value: "all" } },
      },
    ].map((bad) => ({ ...input, root: { ...input.root, children: [...(input.root.children ?? []), bad] } })),
  ];
  for (const value of invalid) {
    const html = renderToString(<Surface {...surfaceProps} tree={value} />);
    expect(html).toContain("<p>Unavailable</p>");
    expect(html).not.toContain("Revision");
    expect(html).not.toContain("lf_stack");
  }
  expect(calls).toBe(0);
});

test("patched_tree_with_an_invalid_row_draws_the_fallback", () => {
  let calls = 0;
  const { Surface } = renderer(() => {
    calls++;
  });
  const base = tree();
  expect(validator.validateTree(base).ok).toBe(true);
  const patch = {
    format: "liveframe/tree-patch/1",
    catalogId: base.catalogId,
    surfaceId: base.surfaceId,
    base: base.revision,
    revision: base.revision + 1,
    ops: [{ op: "set", id: "root/first", kind: "text", props: { text: 42 } }],
  };
  // The base is known, but the touched row fails, so `validatePatched` rejects the patch with the walk's error.
  const next = validatePatched(base, patch, validator);
  expect(next.ok).toBe(false);
  // The applied tree reaches the surface unknown to its validator, which walks it and draws only the fallback.
  const applied = applyPatch(base, patch);
  if (!applied.ok) throw new Error("the patch applies");
  const html = renderToString(<Surface {...surfaceProps} tree={applied.value} />);
  expect(html).toContain("<p>Unavailable</p>");
  expect(html).not.toContain("Counter");
  expect(calls).toBe(0);
});

test("undeclared_slot_throws", () => {
  const { Surface } = renderer();
  expect(() =>
    renderToString(
      <Surface {...surfaceProps} tree={withRoot({ id: "root", kind: "text", props: { text: "bad-slot" } })} />,
    ),
  ).toThrow("Undeclared slot");
});

test("items_expose_child_node_contexts", () => {
  let item: Item | undefined;
  let child: ImplementationProps | undefined;
  const { Surface } = renderer((kind, props) => {
    if (kind === "menu") item = props.items[0];
    if (kind === "menuItem") child = props;
  });
  const node = {
    id: "root/item",
    kind: "menuItem",
    variant: "danger",
    props: { label: "Delete" },
    style: { padding: "space.2" },
  };
  renderToString(
    <Surface
      {...surfaceProps}
      tree={withRoot({ id: "root", kind: "menu", props: { label: "Menu" }, children: [node] })}
    />,
  );
  expect(item).toMatchObject({ id: node.id, kind: node.kind, variant: node.variant, props: node.props });
  expect(item?.slot("label")).toBe(slotClass("menuItem", "danger", "label"));
  expect(item?.slot).toBe(child?.slot);
  expect(item?.style).toBe(child?.style);
  expect(item?.children).toBe(child?.children);
  expect(item?.emit).toBe(child?.emit);
});

test("an_implementation_mounts_directly_under_its_boundary", () => {
  let item: Item | undefined;
  const { Surface } = renderer((kind, props) => {
    if (kind === "menu") item = props.items[0];
  });
  const child = { id: "root/item", kind: "menuItem", props: { label: "Delete" } };
  renderToString(
    <Surface
      {...surfaceProps}
      tree={withRoot({ id: "root", kind: "menu", props: { label: "Menu" }, children: [child] })}
    />,
  );
  // The node's element is its boundary; the boundary's only child is the implementation itself.
  const boundary = item?.render() as { props: { children: { type: { name: string }; props: unknown } } };
  expect(boundary.props.children.type.name).toBe("Primitive");
  expect(boundary.props.children.props).toMatchObject({ id: child.id, kind: child.kind, props: child.props });
  // Its props are the item, not a copy of it.
  expect(boundary.props.children.props).toBe(item);
});

test("an_implementation_receives_the_same_props_as_before", () => {
  const seen = new Map<string, string[]>();
  const { Surface } = renderer((kind, props) => {
    seen.set(kind, Object.keys(props).sort());
  });
  const dialog = { id: "root/dialog", kind: "dialog", props: { label: "Dialog" } };
  renderToString(
    <Surface
      {...surfaceProps}
      tree={withRoot({ ...tree().root, children: [...(tree().root.children ?? []), dialog] })}
    />,
  );
  const common = [
    "announce",
    "children",
    "domId",
    "drag",
    "drop",
    "emit",
    "events",
    "id",
    "items",
    "keys",
    "kind",
    "props",
    "render",
    "resource",
    "slot",
    "style",
    "upload",
    "variant",
    "view",
  ];
  for (const kind of ["stack", "text", "button"]) expect(seen.get(kind)).toEqual(common);
  // Only the kind declared with `{ portal: true }` receives `portal`; on the server it is undefined.
  expect(seen.get("dialog")).toEqual([...common, "portal"].sort());
});

test("surface_limits_prop_reaches_the_core", () => {
  const { Surface } = renderer();
  const large = rows(Array.from({ length: 5999 }, (_, index) => index));
  expect(renderToString(<Surface {...surfaceProps} tree={large} />)).toContain("<p>Unavailable</p>");
  const html = renderToString(<Surface {...surfaceProps} tree={large} limits={{ nodes: 10_000 }} />);
  expect(html).not.toContain("<p>Unavailable</p>");
  expect(html).toContain("Row 5998");
  expect(renderToString(<Surface {...surfaceProps} tree={tree()} limits={{ nodes: -1 }} />)).toContain(
    "<p>Unavailable</p>",
  );
});

test("unreadable_validator_draws_the_fallback_in_surface", () => {
  const { Surface } = renderer();
  const events: SurfaceEvent[] = [];
  const wrapper = { checkNode: validator.checkNode, validateTree: validator.validateTree };
  const html = renderToString(
    <Surface {...surfaceProps} validator={wrapper} tree={tree()} onEvent={(event) => void events.push(event)} />,
  );
  expect(html).toContain("<p>Unavailable</p>");
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    type: "arrival-rejected",
    errors: [{ kind: "catalog-mismatch", pointer: "/validator" }],
  });
});

test("surface_density_validates_and_sets_attribute_for_non_default", async () => {
  const { compileValidator } = await import("../index.ts");
  const { createRenderer, implement, RendererError } = await import("../react/index.ts");
  const { catalog: proofCatalog } = await import("./fixtures/react-surface.tsx");
  const capabilities = await Bun.file(new URL("./fixtures/proof/capabilities.json", import.meta.url)).json();
  const manifest = await Bun.file(new URL("./fixtures/proof/agent-home.manifest.json", import.meta.url)).json();
  const denseCatalog = {
    ...proofCatalog,
    vocabulary: { ...proofCatalog.vocabulary, densities: ["comfortable", "compact", "dense"] },
  };
  const denseValidator = compileValidator({ catalog: denseCatalog, capabilities, manifest });
  const { Surface } = createRenderer({
    catalog: denseCatalog,
    implementations: denseCatalog.definitions.map((definition) =>
      implement(definition, ({ slot, children }) => <div className={slot("root")}>{children}</div>),
    ),
  });
  const baseProps = { ...surfaceProps, validator: denseValidator };
  // Absent or default density omits `data-lf-density`.
  expect(renderToString(<Surface {...baseProps} tree={tree()} />)).not.toContain("data-lf-density");
  expect(renderToString(<Surface {...baseProps} tree={tree()} density="comfortable" />)).not.toContain(
    "data-lf-density",
  );
  // Non-default density writes `data-lf-density` on both wrapper and portal.
  const compactHtml = renderToString(<Surface {...baseProps} tree={tree()} density="compact" />);
  expect(compactHtml.match(/data-lf-density="compact"/g)).toHaveLength(2);
  // Undeclared density throws `RendererError`.
  expect(() => renderToString(<Surface {...baseProps} tree={tree()} density="tiny" />)).toThrow(RendererError);
});
