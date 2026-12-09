// The shortcut cases of the shared renderer suite (spec §11): a chord pressed with focus in the surface raises the
// node's own event through the same path a click takes, a `"node"` shortcut wins only while its node holds focus,
// a conflict the validator could not see is reported, and a bare key typed into a text input is the input's.
import type { Locator, Page } from "playwright";
import { checkOffered, compileValidator, type UiNode, type UiTree } from "../../index.ts";
import type { SurfaceEvent } from "../../surface/index.ts";
import { check } from "../case.ts";
import type { Styles, SuiteOptions } from "./page.ts";

type Target = (page: Page) => Locator;
export type ShortcutFixtures = {
  /**
   * `tree` gives nodes `keys` whose events raise host intents: a `"surface"` shortcut with `mod` or `ctrl`, a
   * `"surface"` shortcut with no modifier, and a `"node"` shortcut, on the node whose element `focus` locates, whose
   * chord a `"surface"` shortcut also holds. `input` locates a text input in `tree`. In `conflict`, two nodes, each
   * under a `when` that is true from the start, hold one `"surface"` chord. Each node with `keys` puts its `domId` on
   * its focusable element (spec §11).
   */
  shortcuts?: { tree: UiTree; focus: Target; input: Target; conflict: UiTree };
};

type Listed = { readonly nodeId: string; readonly event: string; readonly key: string; readonly node: boolean };

/** Every shortcut of `tree`, in tree order. */
function listed(tree: UiTree): Listed[] {
  const found: Listed[] = [];
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) {
    for (const [key, entry] of Object.entries(node.keys ?? {}))
      found.push({ nodeId: node.id, event: entry.event, key, node: entry.scope === "node" });
    nodes.splice(nodes.indexOf(node) + 1, 0, ...(node.children ?? []));
  }
  return found;
}

const NAMES: Readonly<Record<string, string>> = {
  mod: "ControlOrMeta",
  ctrl: "Control",
  alt: "Alt",
  shift: "Shift",
  enter: "Enter",
  escape: "Escape",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
};
/** The chord as Playwright presses it: `mod+s` is `ControlOrMeta+s`, `alt+f1` is `Alt+F1`. */
const keystroke = (chord: string) =>
  chord
    .split("+")
    .map((part) => NAMES[part] ?? (/^f\d+$/.test(part) ? part.toUpperCase() : part))
    .join("+");
const modified = (chord: string) => /^(mod|ctrl|alt)\+/.test(chord);

const emissions = (page: Page) => page.evaluate(() => window.liveframeConformance.emissions());
const events = (page: Page): Promise<SurfaceEvent[]> => page.evaluate(() => window.liveframeConformance.events());

export type ShortcutHarness = {
  mount(page: Page, tree: unknown, styles: Styles): Promise<void>;
  settle(page: Page): Promise<void>;
};

export function shortcutCases(options: SuiteOptions & { fixtures: ShortcutFixtures }, harness: ShortcutHarness) {
  const { mount, settle } = harness;
  const validator = () => compileValidator(options);
  function fixture(rule: string) {
    const found = options.fixtures.shortcuts;
    check(found, rule, "§13", ["Missing shortcuts fixture"]);
    const valid = validator().validateTree(found.tree).ok && validator().validateTree(found.conflict).ok;
    check(valid, rule, "§13", ["The shortcuts fixture's trees must be valid"]);
    return found;
  }
  /** Focuses the surface's wrapper, where a chord with no node focused is heard. */
  async function focusSurface(page: Page, rule: string) {
    const inside = await page.evaluate(() => {
      const host = document.querySelector("[data-lf-conformance]");
      const root = host?.shadowRoot ?? host;
      const wrapper = [...(root?.children ?? [])].find((child) => child.classList.contains("lf_surface"));
      if (!wrapper) return false;
      (wrapper as HTMLElement).focus();
      return wrapper.contains((wrapper.getRootNode() as Document | ShadowRoot).activeElement);
    });
    check(inside, rule, "§11", ["The surface's wrapper did not take focus"]);
  }
  /** Presses `chord` and returns what reached the host. */
  async function press(page: Page, chord: string) {
    const before = (await emissions(page)).length;
    await page.keyboard.press(keystroke(chord));
    await settle(page);
    return (await emissions(page)).slice(before);
  }
  /** Checks that pressing `chord` raised exactly `expected`'s event, as an offered intent of `tree`. */
  async function raises(page: Page, tree: UiTree, chord: string, expected: Listed, rule: string, where: string) {
    const sent = await press(page, chord);
    check(
      sent.length === 1 && sent[0]?.origin.nodeId === expected.nodeId && sent[0]?.origin.event === expected.event,
      rule,
      "§11",
      [`${chord} ${where} must raise ${expected.nodeId}.${expected.event} once; received ${JSON.stringify(sent)}`],
    );
    const [{ intent, origin }] = sent as [(typeof sent)[number]];
    const offered = checkOffered(tree, origin, intent, validator());
    check(offered.ok, rule, "§8", offered.ok ? [] : offered.errors);
  }

  return {
    async shortcut_dispatches(page: Page, styles: Styles, rule: string) {
      const f = fixture(rule);
      const shortcut = listed(f.tree).find((entry) => !entry.node && /^(mod|ctrl)\+/.test(entry.key));
      check(shortcut, rule, "§13", ["The shortcuts fixture's tree needs a surface shortcut with mod or ctrl"]);
      await mount(page, f.tree, styles);
      await focusSurface(page, rule);
      await raises(page, f.tree, shortcut.key, shortcut, rule, "with focus in the surface");
    },
    async shortcut_scope(page: Page, styles: Styles, rule: string) {
      const f = fixture(rule);
      const all = listed(f.tree);
      const own = all.find((entry) => entry.node && all.some((other) => !other.node && other.key === entry.key));
      const surface = own && all.find((other) => !other.node && other.key === own.key);
      check(own && surface, rule, "§13", [
        "The shortcuts fixture's tree needs a node shortcut whose chord a surface shortcut also holds",
      ]);
      await mount(page, f.tree, styles);
      await focusSurface(page, rule);
      await raises(page, f.tree, own.key, surface, rule, "with no node focused");
      await f.focus(page).focus();
      await raises(page, f.tree, own.key, own, rule, `with focus in ${own.nodeId}`);
    },
    async shortcut_conflict_is_reported(page: Page, styles: Styles, rule: string) {
      const f = fixture(rule);
      const surface = listed(f.conflict).filter((entry) => !entry.node);
      const first = surface.find((entry) => surface.some((other) => other !== entry && other.key === entry.key));
      check(first, rule, "§13", ["The shortcuts fixture's conflict tree needs two nodes holding one surface chord"]);
      const holders = surface.filter((entry) => entry.key === first.key).map((entry) => entry.nodeId);
      await mount(page, f.conflict, styles);
      await focusSurface(page, rule);
      await raises(page, f.conflict, first.key, first, rule, "held by two rendered nodes");
      const reported = (await events(page)).filter((event) => event.type === "shortcut-conflict");
      check(
        reported.length === 1 &&
          reported[0]?.type === "shortcut-conflict" &&
          reported[0].key === first.key &&
          JSON.stringify(reported[0].nodeIds) === JSON.stringify(holders),
        rule,
        "§11",
        [
          `Expected one shortcut-conflict for ${first.key} naming ${holders.join(", ")}; received ${JSON.stringify(reported)}`,
        ],
      );
    },
    async shortcut_does_not_fire_in_a_text_input_without_a_modifier(page: Page, styles: Styles, rule: string) {
      const f = fixture(rule);
      const all = listed(f.tree).filter((entry) => !entry.node);
      const bare = all.find((entry) => !modified(entry.key));
      const withMod = all.find((entry) => /^(mod|ctrl)\+/.test(entry.key));
      check(bare && withMod, rule, "§13", [
        "The shortcuts fixture's tree needs surface shortcuts with and without a modifier",
      ]);
      await mount(page, f.tree, styles);
      await f.input(page).focus();
      const typed = await press(page, bare.key);
      check(typed.length === 0, rule, "§11", [
        `${bare.key} typed into a text input raised ${JSON.stringify(typed)}; it belongs to the input`,
      ]);
      await f.input(page).focus();
      await raises(page, f.tree, withMod.key, withMod, rule, "from a text input");
      await focusSurface(page, rule);
      await raises(page, f.tree, bare.key, bare, rule, "outside a text input");
    },
  };
}
