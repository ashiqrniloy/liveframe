import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { applyPatch, diffTrees, type TreePatch, type UiTree, validatePatched } from "../index.ts";
import { GuideSurface, tree, validator } from "./fixtures/renderer-guide.tsx";

const patchSnippet = `import { type TreePatch, type UiTree, validatePatched } from "@arnilo/liveframe";

function receivePatch(current: UiTree, patch: TreePatch) {
  // \`validator\` is the one passed to <Surface>, so the accepted tree is not walked again.
  const result = validatePatched(current, patch, validator);
  if (!result.ok) return requestWholeTree();
  setTree(result.value); // host state passed to <Surface tree={...} />
}`;

test("renderer_guide_example_runs", async () => {
  const example = await Bun.file(new URL("./fixtures/renderer-guide.tsx", import.meta.url)).text();
  const guide = await Bun.file(new URL("../../docs/renderer.md", import.meta.url)).text();
  expect(guide).toContain(`\`\`\`tsx\n${example}\`\`\``);
  expect(guide).toContain(["```ts", patchSnippet, "```"].join("\n"));
  expect(validator.validateTree(tree).ok).toBe(true);
  expect(renderToString(<GuideSurface tree={tree} onIntent={() => {}} />)).toBe(
    '<div data-lf-theme="acme@1.0.0" data-lf-ds="acme@1.0.0" class="lf_surface" tabindex="-1">' +
      '<button type="button" class="lf_button_default_root"><span class="lf_button_default_label">Claim</span></button>' +
      '</div><div data-lf-theme="acme@1.0.0" data-lf-ds="acme@1.0.0" class="lf_surface" data-lf-portal=""></div>',
  );
  const next = { ...tree, revision: 2, root: { ...tree.root, props: { label: "Claimed" } } };
  const patch = diffTrees(tree, next);
  expect(patch.ok).toBe(true);
  if (!patch.ok) return;
  const applied = applyPatch(tree, patch.value);
  expect(applied.ok && validator.validateTree(applied.value).ok).toBe(true);
  if (!applied.ok) return;
  expect(renderToString(<GuideSurface tree={applied.value} onIntent={() => {}} />)).toContain(">Claimed<");

  const invalid = { ...tree, catalogId: "other.ui@1" };
  const html = renderToString(<GuideSurface tree={invalid} onIntent={() => {}} />);
  expect(html).toContain("<p>Unavailable</p>");
  expect(html).not.toContain("<button");
});

test("renderer_guide_patch_example_runs", () => {
  const body = new Bun.Transpiler({ loader: "ts" }).transformSync(patchSnippet.replace(/^import .*\n/, ""));
  const set: UiTree[] = [];
  let asked = 0;
  const receivePatch = new Function(
    "validatePatched",
    "validator",
    "requestWholeTree",
    "setTree",
    `${body}\nreturn receivePatch;`,
  )(
    validatePatched,
    validator,
    () => asked++,
    (next: UiTree) => set.push(next),
  ) as (current: UiTree, patch: TreePatch) => void;
  expect(validator.validateTree(tree).ok).toBe(true);
  const next = { ...tree, revision: 2, root: { ...tree.root, props: { label: "Claimed" } } };
  const patch = diffTrees(tree, next);
  if (!patch.ok) throw new Error("diff failed");
  receivePatch(tree, patch.value);
  expect(set).toHaveLength(1);
  expect(set[0]).toEqual(next);
  expect(renderToString(<GuideSurface tree={set[0] as UiTree} onIntent={() => {}} />)).toContain(">Claimed<");
  // A patch whose tree is invalid asks for the whole tree and sets nothing.
  const bad = diffTrees(tree, { ...next, root: { ...tree.root, props: { label: 42 } } } as unknown as UiTree);
  if (!bad.ok) throw new Error("diff failed");
  receivePatch(tree, bad.value);
  expect(asked).toBe(1);
  expect(set).toHaveLength(1);
});

test("renderer_guide_names_the_cost_table", async () => {
  const guide = await Bun.file(new URL("../../docs/renderer.md", import.meta.url)).text();
  const model = await Bun.file(new URL("../../docs/model.md", import.meta.url)).text();
  const section = guide.split("\n## What a surface costs\n")[1]?.split("\n## ")[0] ?? "";
  expect(section).toContain("(model.md#what-a-surface-costs-in-the-browser)");
  expect(model).toContain("\n### What a surface costs in the browser\n");
});
