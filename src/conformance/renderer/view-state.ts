// The view-state cases of the shared renderer suite (spec §11): a primitive's write is validated and handed to the
// app, a stored value is restored, and a stored value that does not fit the node's kind is dropped with an event.
// View state never reaches the host (law 4) and is validated before an implementation reads it (law 2).
import type { Page } from "playwright";
import { compileValidator, type Json, type UiNode, type UiTree, validateCatalog } from "../../index.ts";
import type { SurfaceEvent } from "../../surface/index.ts";
import { check } from "../case.ts";
import type { PageSettings, Styles, SuiteOptions } from "./page.ts";
import type { ResourceHarness } from "./resources.ts";

export type ViewFixtures = {
  /**
   * `tree` holds a node of a kind that declares `viewState`; `write` makes its implementation store a value through
   * `view.set`. `stored` is a value that kind's `viewState` admits, and `shows(page, value)` tells whether the
   * primitive draws as `value` says. `changed` is a later revision of `tree` in which that node's id has a kind whose
   * `viewState` `stored` does not fit, or that declares none. Needed when the catalog declares `viewState`.
   */
  view?: {
    tree: UiTree;
    write(page: Page): Promise<unknown>;
    stored: Json;
    shows(page: Page, value: Json): Promise<boolean>;
    changed: UiTree;
  };
};

type Fixture = NonNullable<ViewFixtures["view"]>;

/** A value no `viewState` admits, since each is an object; no error pointer can echo it. */
const UNFIT: Json = "lf-conformance-unfit";

/** The first node of `tree` whose kind declares `viewState`. */
function viewNode(tree: UiTree, kinds: ReadonlySet<string>): UiNode | undefined {
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) {
    if (kinds.has(node.kind)) return node;
    nodes.push(...(node.children ?? []));
  }
  return undefined;
}

const configure = (page: Page, settings: PageSettings) =>
  page.evaluate((next) => window.liveframeConformance.configure(next), settings as never);
const events = (page: Page): Promise<SurfaceEvent[]> => page.evaluate(() => window.liveframeConformance.events());
const saved = (page: Page) => page.evaluate(() => window.liveframeConformance.views());
const emissions = (page: Page) => page.evaluate(() => window.liveframeConformance.emissions());
const wrapperHtml = (page: Page) => page.locator("[data-lf-conformance]").innerHTML();
const dropped = (all: readonly SurfaceEvent[], nodeId: string) =>
  all.filter((event) => event.type === "view-dropped" && event.nodeId === nodeId);

export function viewCases(
  options: SuiteOptions & { fixtures: ViewFixtures },
  harness: Omit<ResourceHarness, "interact">,
) {
  const { mount, settle, fallbackMarkup } = harness;
  /** The fixture and its node, or undefined when no kind declares `viewState` and every case passes. */
  function fixtureFor(rule: string): { fixture: Fixture; nodeId: string } | undefined {
    const catalog = validateCatalog(options.catalog);
    const kinds = new Set(catalog.ok ? catalog.value.definitions.flatMap((d) => (d.viewState ? [d.kind] : [])) : []);
    if (!kinds.size) return undefined;
    const fixture = options.fixtures.view;
    check(fixture, rule, "§13", ["Missing view fixture: the catalog declares viewState"]);
    const validator = compileValidator(options);
    check(validator.validateTree(fixture.tree).ok && validator.validateTree(fixture.changed).ok, rule, "§13", [
      "The view fixture's trees must be valid",
    ]);
    const node = viewNode(fixture.tree, kinds);
    check(node, rule, "§13", ["The view fixture's tree holds no node of a kind with viewState"]);
    return { fixture, nodeId: node.id };
  }
  async function start(page: Page, styles: Styles, settings: PageSettings, tree: UiTree) {
    await configure(page, settings);
    await mount(page, tree, styles);
    await settle(page);
  }

  return {
    async view_write_is_validated_and_saved(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, nodeId } = found;
      await start(page, styles, {}, fixture.tree);
      await fixture.write(page);
      await settle(page);
      const writes = await saved(page);
      const value = writes.at(-1)?.next[nodeId];
      check(writes.at(-1)?.nodeId === nodeId && value !== undefined, rule, "§11", [
        `The fixture's write did not reach onViewState for ${nodeId}`,
      ]);
      check(await fixture.shows(page, value as Json), rule, "§11", [`${nodeId} must draw the value it wrote`]);
      const rejected = (await events(page)).filter((event) => event.type === "view-rejected");
      check(!rejected.length, rule, "§11", ["A valid view-state write raised view-rejected"]);
      check(!(await emissions(page)).length, rule, "§11", ["A view-state write raised an intent"]);
    },
    async stored_view_state_is_restored(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, nodeId } = found;
      await start(page, styles, { viewState: { [nodeId]: fixture.stored } }, fixture.tree);
      check(await fixture.shows(page, fixture.stored), rule, "§11", [`${nodeId} must draw its stored view state`]);
      check(!dropped(await events(page), nodeId).length, rule, "§11", ["A fitting stored value was dropped"]);
    },
    async invalid_stored_view_state_is_dropped(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, nodeId } = found;
      await start(page, styles, { viewState: { [nodeId]: UNFIT } }, fixture.tree);
      const reported = dropped(await events(page), nodeId);
      check(
        reported.some((event) => event.type === "view-dropped" && event.errors.length > 0),
        rule,
        "§11",
        [`No view-dropped event for ${nodeId}`],
      );
      check(!JSON.stringify(reported).includes("lf-conformance-unfit"), rule, "§11", [
        "A view-dropped event carried the stored value",
      ]);
      check(!(await wrapperHtml(page)).includes(await fallbackMarkup(page)), rule, "§11", [
        `${nodeId} must keep drawing when its stored view state is dropped`,
      ]);
    },
    async view_state_of_a_changed_kind_is_dropped(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, nodeId } = found;
      await start(page, styles, { viewState: { [nodeId]: fixture.stored } }, fixture.tree);
      check(!dropped(await events(page), nodeId).length, rule, "§11", ["A fitting stored value was dropped"]);
      await mount(page, fixture.changed, styles);
      await settle(page);
      check(dropped(await events(page), nodeId).length > 0, rule, "§11", [
        `${nodeId} took another kind, and its stored view state was not dropped`,
      ]);
    },
  };
}
