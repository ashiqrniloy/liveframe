// The intent-boundary cases of the shared renderer suite (spec §8, §11): confirmation, the emit identity, the emit
// queue and event rates. They prove the surface half of the rules the host re-checks (law 4).
import type { Page } from "playwright";
import {
  checkOffered,
  compileValidator,
  type Definition,
  type Intent,
  type IntentOrigin,
  type TreeIntent,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "../../index.ts";
import { actionFacts } from "../../validate/compile.ts";
import { check } from "../case.ts";
import type { PageSettings, Styles, SuiteOptions } from "./page.ts";

/** `act` raises host intents on the mounted `tree`; `intents` is what reaches `onIntent`, in order. */
export type Interaction = { tree: UiTree; act(page: Page): Promise<unknown>; intents: readonly unknown[] };

export type IntentFixtures = {
  /** `act` raises an action the capabilities mark `confirm: true`. Needed when they declare one. */
  confirmation?: Interaction;
  /** `act` raises one host intent; the queue case acts twice while the first is unanswered. */
  queue?: Interaction;
  /**
   * `act` raises one debounced event several times inside its `debounceMs`; `intents` is the one send that
   * follows. Needed when the catalog declares `debounceMs`.
   */
  debounced?: Interaction;
  /**
   * `act` makes a primitive raise a selection and then raises the bulk action that sends it; `intents` is that
   * action, with the selection complete. Needed when the catalog declares a selection carry.
   */
  selection?: Interaction;
  /**
   * `act` raises `navigate` events on the mounted `tree`; `targets` is each `to` the app's `onNavigate` receives, in
   * order. Needed when the manifest opts in to navigation (`navigate: true`).
   */
  navigation?: { tree: UiTree; act(page: Page): Promise<unknown>; targets: readonly string[] };
};

/** What the intent cases borrow from the browser cases. */
export type IntentHarness = {
  mount(page: Page, tree: unknown, styles: Styles): Promise<void>;
  settle(page: Page): Promise<void>;
  /** Opens a fresh page under `settings`, mounts the fixture, acts, and checks what was sent is offered and equals `intents`. */
  interact(page: Page, styles: Styles, rule: string, fixture: Interaction, settings?: PageSettings): Promise<void>;
};

const intentId = /^[A-Za-z0-9_-]{16,64}$/;

function nodesOf(tree: UiTree): UiNode[] {
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) nodes.push(...(node.children ?? []));
  return nodes;
}
const emissions = (page: Page): Promise<{ intent: Intent; origin: IntentOrigin }[]> =>
  page.evaluate(() => window.liveframeConformance.emissions());

export function intentCases(
  options: SuiteOptions & { fixtures: IntentFixtures },
  { mount, settle, interact }: IntentHarness,
) {
  // Read when a case runs, so an invalid catalog fails a named case rather than the suite's creation.
  const validator = () => compileValidator(options);
  const confirmedActions = () =>
    [...actionFacts(validator())].filter(([, facts]) => facts.confirm).map(([name]) => name);
  type Event = Definition["events"][string];
  /** `kind event` for each catalog event `test` holds for. */
  function eventsWhere(test: (event: Event) => boolean): string[] {
    const catalog = validateCatalog(options.catalog);
    return catalog.ok
      ? catalog.value.definitions.flatMap((definition) =>
          Object.entries(definition.events ?? {})
            .filter(([, event]) => test(event))
            .map(([event]) => `${definition.kind} ${event}`),
        )
      : [];
  }
  /** Whether a node of `tree` binds one of `events`. */
  const binds = (tree: UiTree, events: readonly string[]) =>
    nodesOf(tree).some((node) => Object.keys(node.events ?? {}).some((e) => events.includes(`${node.kind} ${e}`)));
  const configure = (page: Page, settings: PageSettings) =>
    page.evaluate((settings) => window.liveframeConformance.configure(settings), settings as never);
  /** The confirmation fixture, checked to offer a confirm-required action; undefined when none is declared. */
  function confirmation(rule: string): Interaction | undefined {
    const confirmed = confirmedActions();
    if (!confirmed.length) return undefined;
    const fixture = options.fixtures.confirmation;
    check(fixture, rule, "§13", [`Missing confirmation fixture for ${confirmed.join(", ")}`]);
    const offered = (fixture as Interaction).tree;
    const actions = nodesOf(offered).flatMap((node) => Object.values(node.events ?? {}) as TreeIntent[]);
    check(
      actions.some((intent) => intent.type === "action" && confirmed.includes(intent.name)),
      rule,
      "§13",
      ["The confirmation fixture's tree must offer an action marked `confirm: true`"],
    );
    return fixture;
  }
  return {
    async confirm_required_action_without_confirm_raises_nothing(page: Page, styles: Styles, rule: string) {
      const fixture = confirmation(rule);
      if (!fixture) return;
      await configure(page, {});
      await mount(page, fixture.tree, styles);
      await fixture.act(page);
      await settle(page);
      const sent = await emissions(page);
      // Law 4 and spec §11: with no one to confirm, the surface refuses rather than sending unconfirmed.
      check(sent.length === 0, rule, "§11", [
        `A confirm-required action reached onIntent without confirmation: ${JSON.stringify(sent)}`,
      ]);
      const events = await page.evaluate(() => window.liveframeConformance.events());
      check(
        events.some((event) => event.type === "emit-rejected" && event.reason === "no-confirm"),
        rule,
        "§11",
        ["The refusal was not reported as `emit-rejected` (`no-confirm`)"],
      );
    },
    async approved_emit_carries_confirmed_and_an_intent_id(page: Page, styles: Styles, rule: string) {
      const fixture = confirmation(rule);
      if (!fixture) return;
      await interact(page, styles, rule, fixture, { confirm: true });
      for (const { origin } of await emissions(page))
        check(origin.confirmed === true && intentId.test(origin.intentId ?? ""), rule, "§8", [
          `An approved emit must carry \`confirmed: true\` and an intent id; received ${JSON.stringify(origin)}`,
        ]);
    },
    async held_emit_is_sent_at_the_newer_revision(page: Page, styles: Styles, rule: string) {
      const fixture = options.fixtures.queue;
      check(fixture, rule, "§13", ["Missing queue fixture"]);
      const { tree, act, intents } = fixture as Interaction;
      const next = { ...tree, revision: tree.revision + 1 };
      await configure(page, { hold: true });
      await mount(page, tree, styles);
      await act(page);
      await act(page);
      await settle(page);
      const first = await emissions(page);
      check(first.length === intents.length, rule, "§11", [
        `A second emit was sent while the first was unanswered: ${JSON.stringify(first.map((e) => e.origin))}`,
      ]);
      // The host answers as spec §11 requires: the new tree is accepted before the promise settles.
      await mount(page, next, styles);
      await page.evaluate(() => window.liveframeConformance.release());
      await settle(page);
      const sent = await emissions(page);
      await page.evaluate(() => window.liveframeConformance.release());
      check(sent.length === intents.length * 2, rule, "§11", [
        `Expected both emits; received ${JSON.stringify(sent.map((e) => e.intent))}`,
      ]);
      const ids = new Set(sent.map(({ origin }) => origin.intentId));
      check(ids.size === sent.length, rule, "§8", ["Two emits shared an intent id"]);
      for (const [i, { intent, origin }] of sent.entries()) {
        const at = i < intents.length ? tree : next;
        check(origin.revision === at.revision, rule, "§11", [
          `Emit ${i + 1} was sent at revision ${origin.revision}; expected ${at.revision}`,
        ]);
        const offered = checkOffered(at, origin, intent, validator());
        check(offered.ok, rule, "§8", offered.ok ? [] : offered.errors);
      }
    },
    async debounced_event_sends_once(page: Page, styles: Styles, rule: string) {
      const debounced = eventsWhere((event) => event.debounceMs !== undefined);
      if (!debounced.length) return;
      const fixture = options.fixtures.debounced;
      check(fixture, rule, "§13", [`Missing debounced fixture for ${debounced.join(", ")}`]);
      const f = fixture as Interaction;
      check(binds(f.tree, debounced), rule, "§13", [
        "The debounced fixture's tree must bind an event that declares `debounceMs`",
      ]);
      await interact(page, styles, rule, {
        ...f,
        async act(page) {
          await f.act(page);
          // The send follows the pause; wait for it rather than for a fixed time.
          await page.waitForFunction((n) => window.liveframeConformance.emissions().length >= n, f.intents.length);
        },
      });
    },
    async bulk_action_sends_the_selection(page: Page, styles: Styles, rule: string) {
      const selections = eventsWhere((event) => typeof event.carries === "object" && "selection" in event.carries);
      if (!selections.length) return;
      const fixture = options.fixtures.selection;
      check(fixture, rule, "§13", [`Missing selection fixture for ${selections.join(", ")}`]);
      const f = fixture as Interaction;
      check(binds(f.tree, selections), rule, "§13", [
        "The selection fixture's tree must bind an event that carries a selection",
      ]);
      // The action arrives once, its selection whole: the mode and every key the primitive raised (spec §8).
      await interact(page, styles, rule, f);
    },
    async navigate_is_delivered_to_the_app(page: Page, styles: Styles, rule: string) {
      if ((options.manifest as { readonly navigate?: unknown } | undefined)?.navigate !== true) return;
      const fixture = options.fixtures.navigation;
      check(fixture, rule, "§13", ["Missing navigation fixture: the manifest opts in to `navigate`"]);
      const f = fixture as NonNullable<IntentFixtures["navigation"]>;
      const navigates = nodesOf(f.tree).some((node) =>
        Object.values(node.events ?? {}).some((intent) => intent.type === "navigate"),
      );
      check(navigates, rule, "§13", ["The navigation fixture's tree must carry a `navigate` event"]);
      // Law 4: a navigation is the app's router's, never a host intent, so nothing reaches `onIntent` (spec §8).
      await interact(page, styles, rule, { tree: f.tree, act: f.act, intents: [] });
      const navigated = await page.evaluate(() => window.liveframeConformance.navigations());
      const targets = navigated.map(({ to }) => to);
      check(JSON.stringify(targets) === JSON.stringify(f.targets), rule, "§8", [
        `Expected onNavigate to receive ${JSON.stringify(f.targets)}; received ${JSON.stringify(targets)}`,
      ]);
      for (const { origin } of navigated)
        check(origin.surfaceId === f.tree.surfaceId && origin.revision === f.tree.revision, rule, "§8", [
          `A navigation's origin must name the accepted surface and revision; received ${JSON.stringify(origin)}`,
        ]);
    },
  };
}
