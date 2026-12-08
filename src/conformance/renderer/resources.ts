// The validated-read cases of the shared renderer suite (spec §11): a page reaches an implementation only after it
// fits the resource's declared `row`, a rejected page draws the node fallback, a failing fetcher is reported without
// its text, no page read raises an intent, and a select-all over a handle is sent as one small selection (law 2, law 4).
import type { Locator, Page } from "playwright";
import {
  compileValidator,
  type Intent,
  type Json,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "../../index.ts";
import { selectionItems } from "../../formats/events.ts";
import { isHandleValue } from "../../schema.ts";
import type { SurfaceEvent } from "../../surface/index.ts";
import { check } from "../case.ts";
import type { IntentHarness, Interaction } from "./intents.ts";
import { FETCHER_SECRET, type PageSettings, type Styles, type SuiteOptions } from "./page.ts";

export type ResourceFixtures = {
  /**
   * `tree` holds a node of a kind with a handle prop, whose implementation reads a page of it when drawn; `read` makes
   * it read again. `page` is a valid answer for its collection, and `rows` locates what the primitive draws from it.
   * Needed when the catalog declares a handle prop.
   */
  resources?: { tree: UiTree; read(page: Page): Promise<unknown>; page: Json; rows(page: Page): Locator };
};

export type ResourceHarness = {
  mount(page: Page, tree: unknown, styles: Styles): Promise<void>;
  settle(page: Page): Promise<void>;
  /** The markup of the app's fallback as the page draws it. */
  fallbackMarkup(page: Page): Promise<string>;
  interact: IntentHarness["interact"];
};

type Fixture = NonNullable<ResourceFixtures["resources"]>;

/** The first node of `tree` whose kind declares a handle prop holding a handle value, and that prop. */
function handleNode(tree: UiTree, handles: ReadonlyMap<string, readonly string[]>) {
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) {
    const prop = handles.get(node.kind)?.find((name) => isHandleValue(node.props[name]));
    if (prop !== undefined) return { node, prop };
    nodes.push(...(node.children ?? []));
  }
  return undefined;
}

const configure = (page: Page, settings: PageSettings) =>
  page.evaluate((next) => window.liveframeConformance.configure(next), settings as never);
const events = (page: Page): Promise<SurfaceEvent[]> => page.evaluate(() => window.liveframeConformance.events());
const resourceEvents = (all: readonly SurfaceEvent[]) =>
  all.filter((event) => event.type === "resource-rejected" || event.type === "resource-failed");
const wrapperHtml = (page: Page) => page.locator("[data-lf-conformance]").innerHTML();

/** Every node of `tree`, root first. */
function nodesOf(tree: UiTree): UiNode[] {
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) nodes.push(...(node.children ?? []));
  return nodes;
}

export function resourceCases(
  options: SuiteOptions & { fixtures: ResourceFixtures & { selection?: Interaction } },
  { mount, settle, fallbackMarkup, interact }: ResourceHarness,
) {
  /** The kinds' handle props; empty when the catalog declares none, and every case then passes. */
  function handleProps(): ReadonlyMap<string, readonly string[]> {
    const catalog = validateCatalog(options.catalog);
    if (!catalog.ok) return new Map();
    return new Map(
      catalog.value.definitions.flatMap((definition) => {
        const props = Object.entries(definition.props.properties)
          .filter(([, schema]) => "type" in schema && schema.type === "handle")
          .map(([name]) => name);
        return props.length ? [[definition.kind, props] as const] : [];
      }),
    );
  }
  /** The fixture and its handle node, or undefined when the catalog declares no handle prop. */
  function fixtureFor(rule: string): { fixture: Fixture; nodeId: string; prop: string; handle: Json } | undefined {
    const handles = handleProps();
    if (!handles.size) return undefined;
    const fixture = options.fixtures.resources;
    check(fixture, rule, "§13", ["Missing resources fixture: the catalog declares a handle prop"]);
    check(compileValidator(options).validateTree(fixture.tree).ok, rule, "§13", [
      "The resources fixture's tree must be valid",
    ]);
    const found = handleNode(fixture.tree, handles);
    check(found, rule, "§13", ["The resources fixture's tree holds no node with a handle prop"]);
    return { fixture, nodeId: found.node.id, prop: found.prop, handle: found.node.props[found.prop] as Json };
  }
  async function start(page: Page, styles: Styles, settings: PageSettings, fixture: Fixture) {
    await configure(page, settings);
    await mount(page, fixture.tree, styles);
    await settle(page);
  }
  /**
   * The manifest's bulk actions over a collection: each action whose capability `args` hold a collection handle and a
   * selection, by name, with those arguments' names.
   */
  function bulkActions(): ReadonlyMap<string, { handles: string[]; selections: string[] }> {
    const capabilities = validateCapabilities(options.capabilities);
    if (!capabilities.ok) return new Map();
    const kept = (options.manifest as { readonly actions?: readonly string[] } | undefined)?.actions ?? [];
    return new Map(
      kept.flatMap((name) => {
        const args = capabilities.value.actions[name]?.args;
        if (args?.type !== "object") return [];
        const entries = Object.entries(args.properties);
        const handles = entries.filter(([, s]) => s.type === "handle" && s.resource === "collection").map(([k]) => k);
        const selections = entries.filter(([, s]) => selectionItems(s) !== undefined).map(([k]) => k);
        return handles.length && selections.length ? [[name, { handles, selections }] as const] : [];
      }),
    );
  }
  const emitted = (page: Page) => page.evaluate(() => window.liveframeConformance.emissions().length);

  return {
    async valid_page_reaches_the_implementation(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, handle } = found;
      await start(page, styles, { pages: { answer: fixture.page } }, fixture);
      await fixture.rows(page).first().waitFor({ state: "visible" });
      const requests = await page.evaluate(() => window.liveframeConformance.requests());
      check(requests.length > 0, rule, "§11", ["The implementation drew rows without the app's fetcher being asked"]);
      check(
        requests.every((request) => JSON.stringify(request.handle) === JSON.stringify(handle)),
        rule,
        "§11",
        ["The fetcher must receive the node's own validated handle"],
      );
      const reported = resourceEvents(await events(page));
      check(!reported.length, rule, "§11", [`A valid page raised ${reported.map((e) => e.type).join(", ")}`]);
    },
    async rejected_page_draws_the_node_fallback(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, nodeId, prop } = found;
      // The fixture's rows with a member no page may hold: the whole page fails, so none of its rows may be drawn.
      const answer = { ...(fixture.page as Record<string, Json>), unexpected: true };
      await start(page, styles, { pages: { answer } }, fixture);
      await page.waitForFunction(() =>
        window.liveframeConformance.events().some((event) => event.type === "resource-rejected"),
      );
      await settle(page);
      const rejected = (await events(page)).filter((event) => event.type === "resource-rejected");
      check(
        rejected.some((event) => event.nodeId === nodeId && event.prop === prop && event.errors.length > 0),
        rule,
        "§11",
        [`No resource-rejected event for ${nodeId} at ${prop}`],
      );
      check(!(await fixture.rows(page).count()), rule, "§11", ["A row of a rejected page reached the implementation"]);
      check((await wrapperHtml(page)).includes(await fallbackMarkup(page)), rule, "§11", [
        `${nodeId} must draw the node fallback after a rejected page`,
      ]);
      check(!(await emitted(page)), rule, "§11", ["A page read raised an intent"]);
    },
    async failing_fetcher_raises_resource_failed(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture, nodeId, prop } = found;
      await start(page, styles, { pages: { fail: true } }, fixture);
      await page.waitForFunction(() =>
        window.liveframeConformance.events().some((event) => event.type === "resource-failed"),
      );
      await settle(page);
      const all = await events(page);
      check(
        all.some(
          (event) =>
            event.type === "resource-failed" &&
            event.nodeId === nodeId &&
            event.prop === prop &&
            Object.keys(event).length === 3,
        ),
        rule,
        "§11",
        [`No resource-failed event for ${nodeId} at ${prop}, with nothing but its type, node and prop`],
      );
      check(!JSON.stringify(all).includes(FETCHER_SECRET), rule, "§11", ["An event carried the fetcher's error text"]);
      check(!(await wrapperHtml(page)).includes(await fallbackMarkup(page)), rule, "§11", [
        `${nodeId} must keep drawing after a failed fetch: a failed fetch is the primitive's to show`,
      ]);
    },
    async page_reads_raise_no_intent(page: Page, styles: Styles, rule: string) {
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture } = found;
      await start(page, styles, { pages: { answer: fixture.page } }, fixture);
      await fixture.rows(page).first().waitFor({ state: "visible" });
      for (let i = 0; i < 3; i++) await fixture.read(page);
      await settle(page);
      const requests = await page.evaluate(() => window.liveframeConformance.requests().length);
      check(requests > 1, rule, "§13", ["The fixture's `read` must make the primitive read another page"]);
      check(!(await emitted(page)), rule, "§11", [`${requests} page reads raised an intent`]);
    },
    async select_all_over_a_handle_sends_one_small_selection(page: Page, styles: Styles, rule: string) {
      const bulk = bulkActions();
      if (!bulk.size) return;
      const found = fixtureFor(rule);
      if (!found) return;
      const { fixture } = found;
      const selection = options.fixtures.selection;
      check(selection, rule, "§13", [`Missing selection fixture for the bulk actions ${[...bulk.keys()].join(", ")}`]);
      // The handles the tree's primitives read: the ones the host issued for this viewer (law 4).
      const handles = handleProps();
      const issued = nodesOf(selection.tree).flatMap((node) =>
        (handles.get(node.kind) ?? []).map((prop) => JSON.stringify(node.props[prop])),
      );
      const sent = selection.intents.filter(
        (intent): intent is Extract<Intent, { type: "action" }> =>
          (intent as Intent).type === "action" && bulk.has((intent as { name: string }).name),
      );
      check(sent.length, rule, "§13", ["The selection fixture must raise a bulk action over a collection handle"]);
      const rows = ((fixture.page as { rows?: Json[] }).rows ?? []).map((row) => JSON.stringify(row));
      for (const intent of sent) {
        const { handles: held, selections } = bulk.get(intent.name) ?? { handles: [], selections: [] };
        const args = intent.args as Record<string, Json>;
        check(
          held.every((name) => issued.includes(JSON.stringify(args[name]))),
          rule,
          "§8",
          [`${intent.name} must carry the collection handle a drawn primitive holds, as the host issued it`],
        );
        check(
          selections.every((name) => {
            const value = args[name] as { mode?: unknown; keys?: unknown[] } | undefined;
            return value?.mode === "exclude" && Array.isArray(value.keys) && value.keys.length > 0;
          }),
          rule,
          "§8",
          [`${intent.name} must carry "every row except these" after the user selects all and clears some rows`],
        );
        const text = JSON.stringify(intent);
        check(!rows.some((row) => text.includes(row)), rule, "§8", [
          `${intent.name} listed rows of the collection: a selection names keys, never rows`,
        ]);
      }
      // A row exists only once a page arrives: the case gives the page a fetcher before the fixture mounts.
      await interact(page, styles, rule, selection, { pages: { answer: fixture.page } });
    },
  };
}
