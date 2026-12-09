// The drag cases of the shared renderer suite (spec §11): a collection reorders by pointer and by keyboard with one
// intent at the drop, Escape sends nothing, and a drag source dropped on a target, by pointer or by keyboard, raises
// the target's drop event once with a payload the served tree offered. Focus stays on the moved item.
import type { Locator, Page } from "playwright";
import { checkOffered, compileValidator, type UiNode, type UiTree, validateCatalog } from "../../index.ts";
import { check } from "../case.ts";
import type { Styles, SuiteOptions } from "./page.ts";

type Target = (page: Page) => Locator;
export type DragFixtures = {
  /**
   * `tree` holds a node whose reorder event (role `reorder`) raises a host intent, with at least three children.
   * `items` locates the elements its implementation drew for them, in drawn order, each focusable. Needed when the
   * catalog declares a reorder event.
   */
  reorder?: { tree: UiTree; items: Target };
  /**
   * `tree` holds one drag source and a drop target that accepts its type and whose drop event raises a host intent.
   * `source` and `target` locate their elements; `source` is focusable. Needed when the catalog declares a drop event.
   */
  drop?: { tree: UiTree; source: Target; target: Target };
};

export type DragHarness = {
  mount(page: Page, tree: unknown, styles: Styles): Promise<void>;
  settle(page: Page): Promise<void>;
};

const emissions = (page: Page) => page.evaluate(() => window.liveframeConformance.emissions());

/** The first node, in tree order, that offers an event whose definition has `role`. */
function offering(tree: UiTree, roles: ReadonlyMap<string, ReadonlySet<string>>): UiNode | undefined {
  const pending: UiNode[] = [tree.root];
  for (const node of pending) {
    const events = roles.get(node.kind);
    if (events && Object.keys(node.events ?? {}).some((event) => events.has(event))) return node;
    pending.push(...(node.children ?? []));
  }
  return undefined;
}

/** A pointer drag from the centre of `from` to `to`, past the 4-pixel threshold in small steps. */
async function drag(page: Page, from: Locator, to: (box: { x: number; y: number }) => { x: number; y: number }) {
  const box = await from.boundingBox();
  if (!box) throw new Error("The dragged element has no box");
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const end = to(start);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 8, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
}

export function dragCases(options: SuiteOptions & { fixtures: DragFixtures }, { mount, settle }: DragHarness) {
  const validator = () => compileValidator(options);
  /** Each kind's events with `role`. */
  function roles(role: "reorder" | "drop"): Map<string, Set<string>> {
    const catalog = validateCatalog(options.catalog);
    const found = new Map<string, Set<string>>();
    if (!catalog.ok) return found;
    for (const definition of catalog.value.definitions)
      for (const [name, event] of Object.entries(definition.events))
        if (event.role === role) found.set(definition.kind, (found.get(definition.kind) ?? new Set()).add(name));
    return found;
  }
  /** The fixture and its node, or undefined when the catalog declares no event of the role and every case passes. */
  function fixtureFor<K extends "reorder" | "drop">(key: K, rule: string) {
    const kinds = roles(key);
    if (!kinds.size) return undefined;
    const fixture = options.fixtures[key] as NonNullable<DragFixtures[K]> | undefined;
    check(fixture, rule, "§13", [`Missing ${key} fixture: the catalog declares a ${key} event`]);
    check(validator().validateTree(fixture.tree).ok, rule, "§13", [`The ${key} fixture's tree must be valid`]);
    const node = offering(fixture.tree, kinds);
    check(node, rule, "§13", [`The ${key} fixture's tree needs a node that offers a ${key} event`]);
    return { fixture, node };
  }
  /** Runs `act` and checks that exactly one offered intent of `tree`, from `nodeId`, reached the host. */
  async function sendsOne(page: Page, tree: UiTree, nodeId: string, act: () => Promise<void>, rule: string) {
    const before = (await emissions(page)).length;
    await act();
    await settle(page);
    const sent = (await emissions(page)).slice(before);
    check(sent.length === 1 && sent[0]?.origin.nodeId === nodeId, rule, "§11", [
      `Expected one intent from ${nodeId} at the drop; received ${JSON.stringify(sent)}`,
    ]);
    const [{ intent, origin }] = sent as [(typeof sent)[number]];
    const offered = checkOffered(tree, origin, intent, validator());
    check(offered.ok, rule, "§8", offered.ok ? [] : offered.errors);
  }
  async function reorderFixture(page: Page, styles: Styles, rule: string) {
    const found = fixtureFor("reorder", rule);
    if (!found) return undefined;
    check((found.node.children?.length ?? 0) >= 3, rule, "§13", ["The reorder fixture's node needs three children"]);
    await mount(page, found.fixture.tree, styles);
    return found;
  }
  async function dropFixture(page: Page, styles: Styles, rule: string) {
    const found = fixtureFor("drop", rule);
    if (!found) return undefined;
    await mount(page, found.fixture.tree, styles);
    return found;
  }
  async function keys(page: Page, ...pressed: string[]) {
    for (const key of pressed) await page.keyboard.press(key);
  }

  return {
    async reorder_by_pointer_sends_one_intent(page: Page, styles: Styles, rule: string) {
      const found = await reorderFixture(page, styles, rule);
      if (!found) return;
      const items = found.fixture.items(page);
      const last = await items.last().boundingBox();
      check(last, rule, "§13", ["The reorder fixture's last item has no box"]);
      // Past the last item's centre: the first item moves to the end.
      await sendsOne(
        page,
        found.fixture.tree,
        found.node.id,
        () => drag(page, items.first(), () => ({ x: last.x + last.width / 2, y: last.y + last.height * 0.9 })),
        rule,
      );
    },
    async reorder_by_keyboard_sends_one_intent(page: Page, styles: Styles, rule: string) {
      const found = await reorderFixture(page, styles, rule);
      if (!found) return;
      const { tree } = found.fixture;
      const items = found.fixture.items(page);
      await items.first().focus();
      await sendsOne(page, tree, found.node.id, () => keys(page, "Space", "ArrowDown", "Space"), rule);
      // The host applies the move; the moved item keeps focus in the next revision.
      const [first, second, ...rest] = found.node.children ?? [];
      const moved = (node: UiNode): UiNode =>
        node.id === found.node.id
          ? { ...node, children: [second, first, ...rest] as UiNode[] }
          : { ...node, ...(node.children ? { children: node.children.map(moved) } : {}) };
      await mount(page, { ...tree, revision: tree.revision + 1, root: moved(tree.root) }, styles);
      const focused = await items
        .nth(1)
        .evaluate((element) => element === (element.getRootNode() as Document | ShadowRoot).activeElement);
      check(focused, rule, "§11", ["The moved item lost focus when the next revision was drawn"]);
    },
    async reorder_cancelled_with_escape_sends_nothing(page: Page, styles: Styles, rule: string) {
      const found = await reorderFixture(page, styles, rule);
      if (!found) return;
      const before = (await emissions(page)).length;
      await found.fixture.items(page).first().focus();
      await keys(page, "Space", "ArrowDown", "ArrowDown", "Escape");
      await settle(page);
      const sent = (await emissions(page)).slice(before);
      check(sent.length === 0, rule, "§11", [`A cancelled reorder sent ${JSON.stringify(sent)}`]);
    },
    async drop_by_pointer_carries_the_source_payload(page: Page, styles: Styles, rule: string) {
      const found = await dropFixture(page, styles, rule);
      if (!found) return;
      const target = await found.fixture.target(page).boundingBox();
      check(target, rule, "§13", ["The drop fixture's target has no box"]);
      await sendsOne(
        page,
        found.fixture.tree,
        found.node.id,
        () =>
          drag(page, found.fixture.source(page), () => ({
            x: target.x + target.width / 2,
            y: target.y + target.height / 2,
          })),
        rule,
      );
    },
    async drop_by_keyboard_carries_the_source_payload(page: Page, styles: Styles, rule: string) {
      const found = await dropFixture(page, styles, rule);
      if (!found) return;
      await found.fixture.source(page).focus();
      await sendsOne(page, found.fixture.tree, found.node.id, () => keys(page, "Space", "ArrowDown", "Space"), rule);
    },
  };
}
