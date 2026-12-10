// Filling slots on the server (spec §11; plan 053 Task 4): each slot node draws what the app's filler returns, and
// each slotted surface validates its own tree with its own validator.
import { expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { createRenderer, implement } from "../react/index.ts";
import {
  catalog,
  identity,
  layoutTree,
  layoutValidator,
  Page,
  SLOTS,
  Surface,
  slottedTree,
} from "./fixtures/slot-layout.tsx";

const all = () => Object.fromEntries(SLOTS.map((name) => [name, slottedTree(name)]));
/** The markup inside the slot node named `name`, up to the next slot node. */
const inSlot = (html: string, name: string) => html.split(`data-slot="${name}"`)[1]?.split("data-slot=")[0] ?? "";

test("layout_with_three_slots_draws_three_independent_surfaces", () => {
  // The layout's validator refuses a slotted tree, so drawing them needs each surface's own validator.
  expect(layoutValidator.validateTree(slottedTree("main")).ok).toBe(false);
  const html = renderToString(<Page layout={layoutTree()} slots={all()} record={() => {}} />);
  expect(html.match(/data-lf-portal=""/g)?.length).toBe(4);
  for (const name of SLOTS) {
    const slot = inSlot(html, name);
    expect(slot).toContain(`Slot ${name}`);
    expect(slot).toContain(`Press ${name}`);
    // The slotted surface's own wrapper and portal sit inside the slot node.
    expect(slot).toMatch(/^[^>]*><div [^>]*data-lf-ds="certified@1.0.0"/);
  }
  expect(html).not.toContain("data-fallback");
});

test("invalid_slotted_tree_draws_only_its_own_fallback", () => {
  const slots = { ...all(), main: { ...slottedTree("main"), catalogId: "bad.ui@1" } };
  const html = renderToString(<Page layout={layoutTree()} slots={slots} record={() => {}} />);
  expect(inSlot(html, "main")).toContain('data-fallback="main"');
  expect(inSlot(html, "main")).not.toContain("Press main");
  expect(html).not.toContain('data-fallback="layout"');
  expect(inSlot(html, "header")).toContain("Press header");
  expect(inSlot(html, "aside")).toContain("Press aside");
});

test("slot_without_a_filler_draws_an_empty_box_and_a_nested_surface_never_sees_the_outer_filler", () => {
  const bare = renderToString(
    <Surface
      tree={layoutTree()}
      validator={layoutValidator}
      theme={identity}
      designSystem={identity}
      fallback={null}
      onIntent={() => {}}
    />,
  );
  for (const name of SLOTS) expect(bare).toContain(`data-slot="${name}"></div>`);
  // A slotted tree that holds a slot node of its own: the outer filler must not fill it.
  const main = {
    ...slottedTree("main"),
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: [{ id: "root/inner", kind: "region", props: { name: "inner" } }],
    },
  };
  const html = renderToString(<Page layout={layoutTree(1, { order: ["main"] })} slots={{ main }} record={() => {}} />);
  expect(html).toContain('data-slot="inner"></div>');
});

test("only_the_slot_kind_is_given_fill", () => {
  const seen = new Map<string, boolean>();
  const { Surface: Observed } = createRenderer({
    catalog,
    implementations: catalog.definitions.map((definition) =>
      implement(definition, (input) => {
        seen.set(definition.kind, input.fill !== undefined);
        return <div>{input.children}</div>;
      }),
    ),
  });
  renderToString(
    <Observed
      tree={layoutTree(1, { button: true })}
      validator={layoutValidator}
      theme={identity}
      designSystem={identity}
      fallback={null}
      onIntent={() => {}}
      fill={() => null}
    />,
  );
  expect(Object.fromEntries(seen)).toEqual({ stack: false, button: false, region: true });
});
