import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser } from "playwright";
import { renderToString } from "react-dom/server";
import { ConformanceFailure } from "../conformance/index.ts";
import { type BrowserFixtures, rendererBrowserSuite } from "../conformance/react/index.ts";
import { compileValidator, validateCatalog } from "../index.ts";
import { createRenderer } from "../react/index.ts";
import { launchBrowser } from "./fixtures/browser.ts";
import {
  examples,
  fixtures,
  implementations,
  overlayFixtures,
  pageOptions,
  textFixtures,
} from "./fixtures/conformance-browser.tsx";
import { browserHost } from "./fixtures/conformance-browser-host.ts";
import { conformanceCatalog, structuredCatalog } from "./fixtures/conformance-intents.ts";
import { LOWER_TABLE } from "./fixtures/lower-table.ts";

let server: Awaited<ReturnType<typeof browserHost>>;
let browser: Browser;
beforeAll(async () => {
  server = await browserHost(new URL("./fixtures/conformance-client.tsx", import.meta.url).pathname);
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});
const suite = (mode = "") =>
  rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures,
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}`,
  });

test("react_suite_is_unchanged_by_the_shared_cases", () => {
  // The case names and their order before the cases moved to `src/conformance/renderer/` (plan 038 Task 6); the
  // outcomes are the tests below.
  expect(suite().map((c) => c.name)).toEqual([
    "every_example_hydrates_without_mismatch",
    "surface_hydrates_inside_suspense_without_recoverable_errors",
    "invalid_arrival_shows_only_the_fallback_and_recovers",
    "keep_last_invalid_arrival_keeps_the_last_tree_marked",
    "interactions_raise_one_complete_intent",
    "when_false_node_is_not_drawn",
    "set_local_redraws_and_never_reaches_the_host",
    "local_writes_apply_with_one_complete_host_intent",
    "from_local_intent_arrives_complete",
    "live_filter_ignores_case_without_a_host_intent",
    "focus_mark_moves_focus_once",
    "focus_scroll_and_local_state_survive_revisions",
    "switching_keeps_nodes_and_focus_and_rerenders_nothing",
    "every_styled_state_is_reachable",
    "confirm_required_action_without_confirm_raises_nothing",
    "approved_emit_carries_confirmed_and_an_intent_id",
    "held_emit_is_sent_at_the_newer_revision",
    "debounced_event_sends_once",
    "bulk_action_sends_the_selection",
    "navigate_is_delivered_to_the_app",
    "valid_page_reaches_the_implementation",
    "rejected_page_draws_the_node_fallback",
    "failing_fetcher_raises_resource_failed",
    "page_reads_raise_no_intent",
    "select_all_over_a_handle_sends_one_small_selection",
    "view_write_is_validated_and_saved",
    "stored_view_state_is_restored",
    "invalid_stored_view_state_is_dropped",
    "view_state_of_a_changed_kind_is_dropped",
    "upload_emits_the_uploaders_handle",
    "rejected_upload_raises_upload_rejected",
    "shortcut_dispatches",
    "shortcut_scope",
    "shortcut_conflict_is_reported",
    "shortcut_does_not_fire_in_a_text_input_without_a_modifier",
    "reorder_by_pointer_sends_one_intent",
    "reorder_by_keyboard_sends_one_intent",
    "reorder_cancelled_with_escape_sends_nothing",
    "drop_by_pointer_carries_the_source_payload",
    "drop_by_keyboard_carries_the_source_payload",
    "overlay_keeps_surface_scope",
    "overlay_exit_finishes_before_unmount",
    "open_overlay_locks_scroll_and_makes_background_inert",
    "announcement_is_spoken_once_in_order",
    "overlay_responsive_values_follow_the_surface",
    "text_input_counts_code_points",
    "a_style_update_draws_what_a_fresh_mount_draws",
  ]);
});

const updateRule = "a_style_update_draws_what_a_fresh_mount_draws";
test("style_update_case_fails_a_renderer_that_writes_shorthands: react", async () => {
  const run = (mode: string) =>
    suite(mode)
      .find((c) => c.name === updateRule)
      ?.run();
  await run("");
  expect(await run("shorthand")?.catch((error) => error)).toMatchObject({
    rule: updateRule,
    details: [expect.stringMatching(/^Padding is (\S+) \1 \1 \1 after an update of padding beside paddingTop, and /)],
  });
}, 120000);
test("style_update_case_needs_a_root_with_both_props_and_two_space_names: react", () => {
  const names = (catalog: object) =>
    rendererBrowserSuite({
      ...pageOptions,
      examples,
      fixtures,
      page: () => browser.newPage(),
      url: "",
      catalog,
    } as never).map((c) => c.name);
  const { structure: _structure, ...base } = conformanceCatalog(true);
  const definitions = base.definitions.map((each) => ({
    ...each,
    styleProps: each.styleProps.filter((prop) => prop !== "paddingTop"),
  }));
  const vocabulary = { ...base.vocabulary, space: base.vocabulary.space.slice(0, 1) };
  expect(names(base)).toContain(updateRule);
  for (const catalog of [
    { ...base, definitions },
    { ...base, vocabulary },
  ]) {
    expect(validateCatalog(catalog)).toMatchObject({ ok: true });
    expect(names(catalog)).not.toContain(updateRule);
  }
});

const partsRule = "parts_are_built_as_the_catalog_says";
const structuredSuite = (mode: string) =>
  rendererBrowserSuite({
    ...pageOptions,
    catalog: structuredCatalog,
    examples,
    fixtures: { ...fixtures, overlayKinds: ["dialog"], overlays: overlayFixtures },
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}`,
  });
test("conformance_without_structure_is_unchanged: react", () => {
  const names = suite().map((c) => c.name);
  expect(names).not.toContain(partsRule);
  // A table adds one case, and changes no other.
  expect(structuredSuite("parts").map((c) => c.name)).toEqual([...names, partsRule]);
});
test("conformance_catches_ignored_structure: react", async () => {
  const run = (mode: string) =>
    structuredSuite(mode)
      .find((c) => c.name === partsRule)
      ?.run();
  await run("parts");
  expect(await run("parts-no-class")?.catch((error) => error)).toMatchObject({
    rule: partsRule,
    details: ["button.root: no element carries its slot class in any example or fixture"],
  });
  expect(await run("parts-css")?.catch((error) => error)).toMatchObject({
    rule: partsRule,
    details: [
      expect.stringMatching(/^button\.default\.root: "arrange" is row with hug in the catalog, display /),
      'button.default.root: "minHeight" is 3rem in the catalog, 16px on the page',
    ],
  });
}, 120000);

const intentRules = [
  "confirm_required_action_without_confirm_raises_nothing",
  "approved_emit_carries_confirmed_and_an_intent_id",
  "held_emit_is_sent_at_the_newer_revision",
  "debounced_event_sends_once",
  "bulk_action_sends_the_selection",
  "navigate_is_delivered_to_the_app",
] as const;
test("both_adapters_pass_the_intent_cases: react", async () => {
  const cases = suite().filter((c) => (intentRules as readonly string[]).includes(c.name));
  expect(cases.map((c) => c.name)).toEqual([...intentRules]);
  for (const c of cases) await c.run();
}, 120000);
const dragRules = [
  "reorder_by_pointer_sends_one_intent",
  "reorder_by_keyboard_sends_one_intent",
  "reorder_cancelled_with_escape_sends_nothing",
  "drop_by_pointer_carries_the_source_payload",
  "drop_by_keyboard_carries_the_source_payload",
];
test("both_adapters_pass_the_drag_cases: react", async () => {
  const cases = suite().filter((c) => dragRules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(dragRules);
  for (const c of cases) await c.run();
}, 120000);
/** Runs `rule` against the subject `mode`: it must fail on that rule. */
async function catches(mode: string, rule: string) {
  const c = suite(mode).find((c) => c.name === rule);
  await expect(c?.run()).rejects.toMatchObject({ rule });
}
test("renderer_suite_catches_an_emit_without_confirmation", async () => {
  await catches("ungated", intentRules[0]);
  await catches("unconfirmed", intentRules[1]);
}, 120000);
test("renderer_suite_catches_a_second_emit_at_the_old_revision", async () => {
  await catches("no-queue", intentRules[2]);
}, 120000);
test("renderer_suite_catches_an_ignored_debounce", async () => {
  await catches("no-rate", intentRules[3]);
}, 120000);
test("intent_cases_name_missing_fixtures", async () => {
  const { confirmation: _c, queue: _q, debounced: _d, selection: _s, navigation: _n, ...rest } = fixtures;
  for (const c of rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: rest,
    page: () => browser.newPage(),
    url: server.url.href,
  }).filter((c) => (intentRules as readonly string[]).includes(c.name)))
    await expect(c.run()).rejects.toMatchObject({ rule: c.name, details: [expect.stringContaining("fixture")] });
}, 120000);

test("conformance_form_fixture", async () => {
  await suite()
    .find((c) => c.name === "interactions_raise_one_complete_intent")
    ?.run();
}, 120000);

test("reference_fixture_passes_arrival_and_interaction_browser_cases", async () => {
  // The page, view and upload cases run in their own tests below.
  const own = new Set<string>(["every_styled_state_is_reachable", ...resourceRules, ...viewRules, ...uploadRules]);
  for (const c of suite().filter((c) => !own.has(c.name))) await c.run();
}, 300000);

const stateRule = "every_styled_state_is_reachable";
function stateCase(
  mode = "",
  states: BrowserFixtures["states"] = {
    "button.primary.selected": {
      tree: {
        ...fixtures.survival.tree,
        root: { id: "root", kind: "button", variant: "primary", props: { label: "Selected", pressed: true } },
      },
      target: (p: import("playwright").Page) => p.getByRole("button", { name: "Selected" }),
    },
  },
) {
  return rendererBrowserSuite({
    ...pageOptions,
    designSystems: pageOptions.designSystems.map((system) => ({
      ...system,
      recipes: {
        ...Object.fromEntries(
          Object.entries(system.recipes)
            .filter(([key]) => key.endsWith(".rest"))
            .flatMap(([key, value]) => [
              [key, value],
              [key.replace(/rest$/, "focus"), {}],
            ]),
        ),
        "button.primary.root.alternate": { opacity: 0.7 },
        "button.primary.root.selected": { opacity: 0.5 },
      },
    })),
    examples,
    fixtures: { ...fixtures, states },
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}`,
  }).find((c) => c.name === stateRule);
}
test("state_case_reaches_selected_and_catches_an_unreachable_state", async () => {
  expect(stateCase()).toBeDefined();
  await stateCase()?.run();
  await expect(stateCase("selected")?.run()).rejects.toMatchObject({
    rule: stateRule,
    details: [expect.stringContaining("button.primary.selected")],
  });
}, 120000);
test("state_case_lists_missing_fixtures", async () => {
  await expect(stateCase("", {})?.run()).rejects.toMatchObject({
    rule: stateRule,
    details: [expect.stringContaining("button.primary.selected")],
  });
}, 120000);

for (const [mode, name] of [
  ["hydration", "every_example_hydrates_without_mismatch"],
  ["undeclared", "interactions_raise_one_complete_intent"],
  ["wrong-value", "interactions_raise_one_complete_intent"],
  ["index", "focus_scroll_and_local_state_survive_revisions"],
  ["context", "switching_keeps_nodes_and_focus_and_rerenders_nothing"],
  ["post-local", "local_writes_apply_with_one_complete_host_intent"],
  ["stale-children", "live_filter_ignores_case_without_a_host_intent"],
  ["unfilled", "from_local_intent_arrives_complete"],
  ["partial-selection", "bulk_action_sends_the_selection"],
  ["forward-navigate", "navigate_is_delivered_to_the_app"],
  ["no-dom-id", "focus_mark_moves_focus_once"],
  ["no-key-id", "shortcut_dispatches"],
  ["no-reorder", "reorder_by_keyboard_sends_one_intent"],
] as const)
  test(`renderer_browser_cases_catch_${mode}`, async () => {
    const c = suite(mode).find((c) => c.name === name);
    expect(c).toBeDefined();
    try {
      await c?.run();
      throw new Error("Mutant passed");
    } catch (error) {
      expect(error).toBeInstanceOf(ConformanceFailure);
      expect((error as ConformanceFailure).rule).toBe(name);
    }
  }, 120000);

const suspenseRule = "surface_hydrates_inside_suspense_without_recoverable_errors";
test("suspense_hydration_case_passes_with_an_overlay_and_catches_portal_content_on_the_server", async () => {
  // The overlay example holds the declared dialog, whose portal content the server must leave out.
  const withOverlay = (mode = "") =>
    rendererBrowserSuite({
      ...pageOptions,
      implementations: implementations(mode),
      examples: [...examples, ...overlayFixtures.map((fixture) => fixture.tree)],
      fixtures,
      page: () => browser.newPage(),
      url: server.url.href,
    }).find((c) => c.name === suspenseRule);
  await withOverlay()?.run();
  // The page hydrates with the reference bindings; only the server's markup holds the dialog's content.
  await expect(withOverlay("server-portal")?.run()).rejects.toMatchObject({
    rule: suspenseRule,
    details: expect.arrayContaining([expect.stringContaining("Hydration failed")]),
  });
}, 120000);

const localRules = [
  "when_false_node_is_not_drawn",
  "set_local_redraws_and_never_reaches_the_host",
  "local_writes_apply_with_one_complete_host_intent",
  "from_local_intent_arrives_complete",
  "focus_mark_moves_focus_once",
];
/** Runs the local-state cases against one subject: only `rule` may fail, and it must. */
async function failsOnly(mode: string, rule: string) {
  const cases = suite(mode).filter((c) => localRules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(localRules);
  for (const c of cases) {
    if (c.name === rule) await expect(c.run()).rejects.toMatchObject({ rule });
    else await c.run();
  }
}
test("renderer_that_forwards_set_local_fails_its_rule", async () => {
  await failsOnly("forward-local", "set_local_redraws_and_never_reaches_the_host");
}, 240000);
test("renderer_that_draws_a_hidden_node_fails_its_rule", async () => {
  await failsOnly("stale-children", "when_false_node_is_not_drawn");
}, 240000);
test("missing_local_fixtures_fail_with_the_named_rule", async () => {
  const { local: _l, compound: _c, fromLocal: _f, focus: _focus, ...rest } = fixtures;
  for (const c of rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: rest,
    page: () => browser.newPage(),
    url: server.url.href,
  }).filter((c) => localRules.includes(c.name)))
    await expect(c.run()).rejects.toMatchObject({ rule: c.name, details: [expect.stringContaining("fixture")] });
}, 240000);
test("missing_filter_fixture_fails_with_the_named_rule", async () => {
  const { filter: _filter, ...rest } = fixtures;
  const rule = "live_filter_ignores_case_without_a_host_intent";
  const c = rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: rest,
    page: () => browser.newPage(),
    url: server.url.href,
  }).find((c) => c.name === rule);
  await expect(c?.run()).rejects.toMatchObject({ rule, details: ["Missing filter fixture"] });
}, 120000);

test("conformance_page_accepts_trees_only_and_rejects_unknown_styles", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.liveframeConformance);
    const result = await page.evaluate(() => {
      const styles = {
        theme: { id: "certified", version: "1.0.0" },
        designSystem: { id: "certified", version: "1.0.0" },
      };
      return [null, [], "code", 42, { code: "alert(1)" }, { format: "liveframe/1", root: {} }].map((value) => {
        try {
          window.liveframeConformance.mount(value, styles);
          return false;
        } catch {
          return true;
        }
      });
    });
    expect(result.every(Boolean)).toBe(true);
    expect(await page.locator("[data-lf-conformance] *").count()).toBe(0);
    const unknownStyles = page.evaluate(
      (serialized: string) =>
        window.liveframeConformance.mount(JSON.parse(serialized), {
          theme: { id: "missing", version: "1" },
          designSystem: { id: "certified", version: "1.0.0" },
        }),
      JSON.stringify(fixtures.survival.tree),
    );
    await expect(unknownStyles).rejects.toThrow("Unknown theme");
    expect(await page.evaluate(() => window.liveframeConformance.renders())).toBe(0);
  } finally {
    await page.close();
  }
});

test("missing_browser_fixtures_fail_with_the_named_rule", async () => {
  const c = rendererBrowserSuite({
    ...pageOptions,
    examples: [],
    fixtures,
    page: () => browser.newPage(),
    url: server.url.href,
  })[0];
  await expect(c?.run()).rejects.toMatchObject({ rule: "every_example_hydrates_without_mismatch" });
}, 30000);

test("hydration_can_be_followed_by_updates_without_remounting", async () => {
  const { Surface } = createRenderer(pageOptions);
  const styles = { theme: { id: "certified", version: "1.0.0" }, designSystem: { id: "certified", version: "1.0.0" } };
  const markup = renderToString(
    <Surface
      {...styles}
      validator={compileValidator(pageOptions)}
      tree={fixtures.survival.tree}
      fallback={pageOptions.fallback}
      onIntent={() => {}}
    />,
  );
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.liveframeConformance);
    await page.evaluate(
      ({ markup, serialized, styles }) => window.liveframeConformance.hydrate?.(markup, JSON.parse(serialized), styles),
      { markup, serialized: JSON.stringify(fixtures.survival.tree), styles },
    );
    const field = fixtures.survival.focus(page);
    await field.fill("draft");
    const node = await field.elementHandle();
    await page.evaluate(({ serialized, styles }) => window.liveframeConformance.mount(JSON.parse(serialized), styles), {
      serialized: JSON.stringify(fixtures.survival.next),
      styles,
    });
    expect(await field.inputValue()).toBe("draft");
    expect(await field.evaluate((element, original) => element === original, node)).toBe(true);
    await page.evaluate(() =>
      window.liveframeConformance.switch({
        theme: { id: "rack", version: "1.0.0" },
        designSystem: { id: "rack", version: "1.0.0" },
      }),
    );
    expect(await field.evaluate((element, original) => element === original, node)).toBe(true);
    await node?.dispose();
  } finally {
    await page.close();
  }
});

test("lower_folds_the_table_the_same_in_the_browser", async () => {
  // Plan 054 Task 3: the surface evaluates `$lower` with the browser's own `toLowerCase`.
  const styles = { theme: { id: "certified", version: "1.0.0" }, designSystem: { id: "certified", version: "1.0.0" } };
  const tree = {
    ...fixtures.survival.tree,
    surfaceId: "lower",
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: LOWER_TABLE.map(([text], i) => ({
        id: `root/t${i}`,
        kind: "text",
        props: { text },
        bind: { text: { $lower: { $path: "self.text" } } },
      })),
    },
  };
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.liveframeConformance);
    await page.evaluate(({ serialized, styles }) => window.liveframeConformance.mount(JSON.parse(serialized), styles), {
      serialized: JSON.stringify(tree),
      styles,
    });
    for (const [, lowered] of LOWER_TABLE)
      expect(await page.getByText(lowered, { exact: true }).count(), lowered).toBeGreaterThan(0);
  } finally {
    await page.close();
  }
});

test("production_without_profiling_fails_instead_of_hiding_renders", async () => {
  const production = await browserHost(
    new URL("./fixtures/conformance-client.tsx", import.meta.url).pathname,
    "",
    true,
  );
  try {
    const c = rendererBrowserSuite({
      ...pageOptions,
      examples,
      fixtures,
      page: () => browser.newPage(),
      url: production.url.href,
    }).find((c) => c.name === "switching_keeps_nodes_and_focus_and_rerenders_nothing");
    await expect(c?.run()).rejects.toMatchObject({
      rule: "switching_keeps_nodes_and_focus_and_rerenders_nothing",
      details: [expect.stringContaining("development or profiling React build")],
    });
  } finally {
    await production.stop(true);
  }
}, 30000);

const lifecycleRules = [
  "overlay_keeps_surface_scope",
  "overlay_exit_finishes_before_unmount",
  "open_overlay_locks_scroll_and_makes_background_inert",
  "announcement_is_spoken_once_in_order",
  "overlay_responsive_values_follow_the_surface",
  "text_input_counts_code_points",
];
function lifecycleSuite(mode = "", extra: Partial<BrowserFixtures> = {}) {
  return rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: {
      ...fixtures,
      overlayKinds: ["dialog"],
      overlays: overlayFixtures,
      textInputKinds: ["textField"],
      textInputs: textFixtures,
      ...extra,
    },
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}`,
  }).filter((c) => lifecycleRules.includes(c.name));
}
test("overlay_and_text_cases_pass_on_reference_implementations", async () => {
  const cases = lifecycleSuite();
  expect(cases).toHaveLength(6);
  for (const c of cases) await c.run();
}, 120000);
test("helper_dialog_passes_the_overlay_conformance_cases_in_react", async () => {
  // The `helper` dialog uses `openOverlay` and no behaviour library (plan 048 Task 10).
  const cases = lifecycleSuite("helper").filter((c) => !c.name.startsWith("text_"));
  expect(cases).toHaveLength(5);
  for (const c of cases) await c.run();
}, 120000);
async function fails(c: ReturnType<typeof lifecycleSuite>[number] | undefined, detail?: string) {
  if (!c) throw new Error("Missing lifecycle case");
  try {
    await c.run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConformanceFailure);
    expect((error as ConformanceFailure).rule).toBe(c.name);
    if (detail) expect(JSON.stringify((error as ConformanceFailure).details)).toContain(detail);
    return;
  }
  throw new Error(`Mutant passed ${c.name}`);
}
for (const [mode, rule] of [
  ["scope", lifecycleRules[0]],
  ["instant-exit", lifecycleRules[1]],
  ["nonmodal", lifecycleRules[2]],
  ["utf16", lifecycleRules[5]],
  ["text-intent", lifecycleRules[5]],
])
  test(`overlay_and_text_cases_catch_${mode}`, async () => {
    await fails(lifecycleSuite(mode).find((c) => c.name === rule));
  }, 120000);
test("overlay_and_text_cases_name_missing_declared_kinds", async () => {
  for (const c of lifecycleSuite("", { overlays: [], textInputs: [] }))
    await fails(c, c.name.startsWith("text_") ? "textField" : "dialog");
  for (const c of lifecycleSuite("", { overlayKinds: ["dialog", "popover"], textInputKinds: ["textField", "other"] }))
    await fails(c, c.name.startsWith("text_") ? "other" : "popover");
}, 120000);
test("overlay_cases_catch_backdrop_ancestors_and_reduced_motion", async () => {
  for (const css of [".lf_surface { opacity: 0.8 }", ".lf_surface { filter: blur(0px) }"]) {
    await fails(
      lifecycleSuite("", { overlays: overlayFixtures.map((f) => ({ ...f, exitCss: f.exitCss + css })) }).find(
        (c) => c.name === lifecycleRules[0],
      ),
      "backdrop ancestor",
    );
  }
  await fails(
    lifecycleSuite("", {
      overlays: overlayFixtures.map((f) => ({
        ...f,
        exitCss: `${f.exitCss}@media (prefers-reduced-motion: reduce) {
      .lf_dialog_default_backdrop[data-exiting] { animation: conformance-exit 400ms linear !important }
    }`,
      })),
    }).find((c) => c.name === lifecycleRules[1]),
    "reducedMotion=true",
  );
}, 120000);
test("overlay_case_rejects_content_removed_during_exit", async () => {
  await fails(
    lifecycleSuite("", {
      overlays: overlayFixtures.map((f) => ({
        ...f,
        async close(p) {
          await f.close(p);
          await p.locator(".lf_dialog_default_backdrop[data-exiting]").waitFor();
          await f.content(p).evaluate((element) => element.remove());
        },
      })),
    }).find((c) => c.name === lifecycleRules[1]),
  );
}, 120000);

test("text_case_accepts_intents_emitted_while_typing", async () => {
  const c = lifecycleSuite("live-change").find((c) => c.name === lifecycleRules[3]);
  if (!c) throw new Error("Missing text case");
  await c.run();
}, 120000);

const resourceRules = [
  "valid_page_reaches_the_implementation",
  "rejected_page_draws_the_node_fallback",
  "failing_fetcher_raises_resource_failed",
  "page_reads_raise_no_intent",
  "select_all_over_a_handle_sends_one_small_selection",
] as const;
test("both_adapters_pass_the_resource_cases: react", async () => {
  const cases = suite().filter((c) => (resourceRules as readonly string[]).includes(c.name));
  expect(cases.map((c) => c.name)).toEqual([...resourceRules]);
  for (const c of cases) await c.run();
}, 120000);
test("renderer_suite_catches_a_hidden_rejection_and_an_intent_per_page", async () => {
  await catches("hide-rejected", resourceRules[1]);
  await catches("page-intent", resourceRules[3]);
}, 120000);
test("renderer_suite_catches_a_select_all_without_its_exclusions", async () => {
  await catches("partial-selection", resourceRules[4]);
}, 120000);
const viewRules = [
  "view_write_is_validated_and_saved",
  "stored_view_state_is_restored",
  "invalid_stored_view_state_is_dropped",
  "view_state_of_a_changed_kind_is_dropped",
] as const;
test("both_adapters_pass_the_view_cases: react", async () => {
  const cases = suite().filter((c) => (viewRules as readonly string[]).includes(c.name));
  expect(cases.map((c) => c.name)).toEqual([...viewRules]);
  for (const c of cases) await c.run();
}, 120000);
test("renderer_suite_catches_a_forgotten_view_and_a_hidden_drop", async () => {
  await catches("forget-view", viewRules[1]);
  await catches("hide-dropped", viewRules[2]);
  await catches("hide-dropped", viewRules[3]);
}, 120000);
const uploadRules = ["upload_emits_the_uploaders_handle", "rejected_upload_raises_upload_rejected"] as const;
test("both_adapters_pass_the_upload_cases: react", async () => {
  const cases = suite().filter((c) => (uploadRules as readonly string[]).includes(c.name));
  expect(cases.map((c) => c.name)).toEqual([...uploadRules]);
  for (const c of cases) await c.run();
}, 120000);
test("renderer_suite_catches_a_lost_upload_and_a_hidden_rejection", async () => {
  await catches("lose-upload", uploadRules[0]);
  await catches("hide-upload-rejected", uploadRules[1]);
}, 120000);
test("upload_cases_name_a_missing_fixture", async () => {
  const { upload: _u, ...rest } = fixtures;
  for (const c of rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: rest,
    page: () => browser.newPage(),
    url: server.url.href,
  }).filter((c) => (uploadRules as readonly string[]).includes(c.name)))
    await expect(c.run()).rejects.toMatchObject({ rule: c.name, details: [expect.stringContaining("fixture")] });
}, 120000);
test("view_cases_name_a_missing_fixture", async () => {
  const { view: _v, ...rest } = fixtures;
  for (const c of rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: rest,
    page: () => browser.newPage(),
    url: server.url.href,
  }).filter((c) => (viewRules as readonly string[]).includes(c.name)))
    await expect(c.run()).rejects.toMatchObject({ rule: c.name, details: [expect.stringContaining("fixture")] });
}, 120000);
test("resource_cases_name_a_missing_fixture", async () => {
  const { resources: _r, ...rest } = fixtures;
  for (const c of rendererBrowserSuite({
    ...pageOptions,
    examples,
    fixtures: rest,
    page: () => browser.newPage(),
    url: server.url.href,
  }).filter((c) => (resourceRules as readonly string[]).includes(c.name)))
    await expect(c.run()).rejects.toMatchObject({ rule: c.name, details: [expect.stringContaining("fixture")] });
}, 120000);
