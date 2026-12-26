import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser } from "playwright";
import { type DomSuiteOptions, domRendererBrowserSuite } from "../conformance/dom/index.ts";
import { ConformanceFailure } from "../conformance/index.ts";
import { validateCatalog } from "../index.ts";
import { launchBrowser } from "./fixtures/browser.ts";
import { examples, fixtures, overlayFixtures, textFixtures } from "./fixtures/conformance-browser.tsx";
import { browserHost } from "./fixtures/conformance-browser-host.ts";
import {
  domImplementations,
  domPageOptions,
  domSlotImplementations,
  domSlotPageOptions,
} from "./fixtures/conformance-dom.ts";
import { conformanceCatalog, structuredCatalog } from "./fixtures/conformance-intents.ts";
import * as slots from "./fixtures/slot-layout.tsx";

let server: Awaited<ReturnType<typeof browserHost>>;
let browser: Browser;
beforeAll(async () => {
  server = await browserHost(new URL("./fixtures/conformance-dom-client.ts", import.meta.url).pathname);
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

const { fallback: _fallback, ...shared } = domPageOptions;
const [current] = examples;
if (!current) throw new Error("Missing example");
/** Text, a hint and a field that references it: what the slot, reference and binding cases inspect. */
const refs = {
  ...current,
  surfaceId: "refs",
  root: {
    ...current.root,
    children: [
      { id: "root/first", kind: "text", props: { text: "First" }, style: { padding: "space.2" } },
      { id: "root/second", kind: "text", props: { text: "Second" }, style: { padding: "space.2" } },
      { id: "root/hint", kind: "hint", props: { text: "Hint" } },
      { id: "root/field", kind: "textField", props: { label: "Field", describedBy: "root/hint" } },
    ],
  },
};
const allFixtures: DomSuiteOptions["fixtures"] = {
  ...fixtures,
  overlayKinds: ["dialog"],
  overlays: overlayFixtures,
  textInputKinds: ["textField"],
  textInputs: textFixtures,
};
const suite = (mode = "", implementations = domImplementations(), element = false) =>
  domRendererBrowserSuite({
    ...shared,
    implementations,
    examples: [current, refs],
    fixtures: allFixtures,
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}${element ? "&element=1" : ""}`,
  });
const stateRule = "every_styled_state_is_reachable";

test("dom_suite_runs_the_shared_cases", () => {
  expect(suite().map((c) => c.name)).toEqual([
    "registry_check_passes",
    "every_example_renders_on_the_server_under_every_design_system",
    "every_node_carries_its_root_slot_class_and_style",
    "invalid_arrival_renders_only_the_fallback",
    "ref_props_resolve_to_elements_in_the_surface",
    "failed_binding_draws_the_node_fallback",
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
    stateRule,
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
test("style_update_case_fails_a_renderer_that_writes_shorthands: dom", async () => {
  const run = (mode: string) =>
    suite(mode, domImplementations(mode))
      .find((c) => c.name === updateRule)
      ?.run();
  await run("");
  expect(await run("shorthand")?.catch((error) => error)).toMatchObject({
    rule: updateRule,
    details: [expect.stringMatching(/^Padding is (\S+) \1 \1 \1 after an update of padding beside paddingTop, and /)],
  });
}, 120000);
test("style_update_case_needs_a_root_with_both_props_and_two_space_names: dom", () => {
  const names = (catalog: object) =>
    domRendererBrowserSuite({
      ...shared,
      implementations: domImplementations(),
      examples: [current, refs],
      fixtures: allFixtures,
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
const structuredSuite = (mode: string, element = false) =>
  domRendererBrowserSuite({
    ...shared,
    catalog: structuredCatalog,
    implementations: domImplementations(mode),
    examples: [current, refs],
    fixtures: allFixtures,
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}${element ? "&element=1" : ""}`,
  });
test("conformance_without_structure_is_unchanged: dom", () => {
  const names = suite().map((c) => c.name);
  expect(names).not.toContain(partsRule);
  // A table adds one case, and changes no other.
  expect(structuredSuite("parts").map((c) => c.name)).toEqual([...names, partsRule]);
});
for (const element of [false, true])
  test(`conformance_catches_ignored_structure: dom${element ? " inside the element" : ""}`, async () => {
    const run = (mode: string) =>
      structuredSuite(mode, element)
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

test("dom_fixture_registry_passes_every_shared_case", async () => {
  // The styled-state case needs a fixture per projected state; `conformance-states.test.ts` covers it for both.
  for (const c of suite().filter((c) => c.name !== stateRule)) await c.run();
}, 600000);

test("dom_renderer_browser_suite_passes_inside_the_element", async () => {
  // Runs every shared case inside `<lf-surface>` in shadow mode (`domConformancePage({ element: true })`).
  for (const c of suite("", domImplementations(), true).filter((c) => c.name !== stateRule)) await c.run();
}, 600000);

test("both_adapters_pass_the_intent_cases: dom", async () => {
  const rules = [
    "confirm_required_action_without_confirm_raises_nothing",
    "approved_emit_carries_confirmed_and_an_intent_id",
    "held_emit_is_sent_at_the_newer_revision",
    "debounced_event_sends_once",
    "bulk_action_sends_the_selection",
    "navigate_is_delivered_to_the_app",
  ];
  const cases = suite().filter((c) => rules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(rules);
  for (const c of cases) await c.run();
}, 120000);

const dragRules = [
  "reorder_by_pointer_sends_one_intent",
  "reorder_by_keyboard_sends_one_intent",
  "reorder_cancelled_with_escape_sends_nothing",
  "drop_by_pointer_carries_the_source_payload",
  "drop_by_keyboard_carries_the_source_payload",
];
test("both_adapters_pass_the_drag_cases: dom", async () => {
  const cases = suite().filter((c) => dragRules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(dragRules);
  for (const c of cases) await c.run();
}, 120000);

test("helper_dialog_passes_the_overlay_conformance_cases_in_dom", async () => {
  // The fixture's dialog is built on `openOverlay` alone (plan 048 Task 10), and leaves the live regions audible.
  const rules = [
    "overlay_keeps_surface_scope",
    "overlay_exit_finishes_before_unmount",
    "open_overlay_locks_scroll_and_makes_background_inert",
    "announcement_is_spoken_once_in_order",
    "overlay_responsive_values_follow_the_surface",
  ];
  const cases = suite().filter((c) => rules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(rules);
  for (const c of cases) await c.run();
}, 120000);

test("dom_overlay_keeps_surface_scope", async () => {
  const rule = "overlay_keeps_surface_scope";
  await suite()
    .find((c) => c.name === rule)
    ?.run();
  await expect(
    suite("scope")
      .find((c) => c.name === rule)
      ?.run(),
  ).rejects.toMatchObject({ rule });
}, 120000);

// One broken subject per shared case it must catch: an implementation or page defect, named by its mode.
for (const [mode, name] of [
  ["throw", "every_example_renders_on_the_server_under_every_design_system"],
  ["slot", "every_node_carries_its_root_slot_class_and_style"],
  ["id", "ref_props_resolve_to_elements_in_the_surface"],
  ["proxy-text", "failed_binding_draws_the_node_fallback"],
  ["ignore-keep-last", "keep_last_invalid_arrival_keeps_the_last_tree_marked"],
  ["undeclared", "interactions_raise_one_complete_intent"],
  ["wrong-value", "interactions_raise_one_complete_intent"],
  ["stale-children", "when_false_node_is_not_drawn"],
  ["forward-local", "set_local_redraws_and_never_reaches_the_host"],
  ["post-local", "local_writes_apply_with_one_complete_host_intent"],
  ["unfilled", "from_local_intent_arrives_complete"],
  ["partial-selection", "bulk_action_sends_the_selection"],
  ["forward-navigate", "navigate_is_delivered_to_the_app"],
  ["no-dom-id", "focus_mark_moves_focus_once"],
  ["replace", "focus_scroll_and_local_state_survive_revisions"],
  ["context", "switching_keeps_nodes_and_focus_and_rerenders_nothing"],
  ["instant-exit", "overlay_exit_finishes_before_unmount"],
  ["no-lock", "open_overlay_locks_scroll_and_makes_background_inert"],
  ["utf16", "text_input_counts_code_points"],
  ["ungated", "confirm_required_action_without_confirm_raises_nothing"],
  ["unconfirmed", "approved_emit_carries_confirmed_and_an_intent_id"],
  ["no-queue", "held_emit_is_sent_at_the_newer_revision"],
  ["no-rate", "debounced_event_sends_once"],
  ["no-key-id", "shortcut_dispatches"],
  ["no-reorder", "reorder_by_keyboard_sends_one_intent"],
] as const)
  test(`dom_suite_fails_a_broken_subject_on_its_named_rule: ${mode}`, async () => {
    const c = suite(mode, domImplementations(mode)).find((c) => c.name === name);
    expect(c).toBeDefined();
    try {
      await c?.run();
      throw new Error("Mutant passed");
    } catch (error) {
      expect(error).toBeInstanceOf(ConformanceFailure);
      expect((error as ConformanceFailure).rule).toBe(name);
    }
  }, 120000);

test("dom_suite_fails_a_broken_subject_on_its_named_rule: registry", async () => {
  const c = suite("", domImplementations().slice(1)).find((c) => c.name === "registry_check_passes");
  await expect(c?.run()).rejects.toMatchObject({ rule: "registry_check_passes" });
});

test("dom_law_4_a_renderer_that_forwards_set_local_fails_only_its_rule", async () => {
  const rules = [
    "when_false_node_is_not_drawn",
    "set_local_redraws_and_never_reaches_the_host",
    "local_writes_apply_with_one_complete_host_intent",
    "from_local_intent_arrives_complete",
    "focus_mark_moves_focus_once",
  ];
  const rule = "set_local_redraws_and_never_reaches_the_host";
  for (const c of suite("forward-local", domImplementations("forward-local")).filter((c) => rules.includes(c.name))) {
    if (c.name === rule) await expect(c.run()).rejects.toMatchObject({ rule });
    else await c.run();
  }
}, 240000);

function stateCase(mode = "") {
  return domRendererBrowserSuite({
    ...shared,
    designSystems: shared.designSystems.map((system) => ({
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
        "button.primary.root.selected": { opacity: 0.5 },
      },
    })),
    implementations: domImplementations(mode),
    examples: [current],
    fixtures: {
      ...allFixtures,
      states: {
        "button.primary.selected": {
          tree: {
            ...fixtures.survival.tree,
            root: { id: "root", kind: "button", variant: "primary", props: { label: "Selected", pressed: true } },
          },
          target: (p) => p.getByRole("button", { name: "Selected" }),
        },
      },
    },
    page: () => browser.newPage(),
    url: `${server.url.href}?mutant=${mode}`,
  }).find((c) => c.name === stateRule);
}
test("dom_state_case_reaches_selected_and_catches_an_unreachable_state", async () => {
  await stateCase()?.run();
  await expect(stateCase("selected")?.run()).rejects.toMatchObject({
    rule: stateRule,
    details: [expect.stringContaining("button.primary.selected")],
  });
}, 120000);

const resourceRules = [
  "valid_page_reaches_the_implementation",
  "rejected_page_draws_the_node_fallback",
  "failing_fetcher_raises_resource_failed",
  "page_reads_raise_no_intent",
  "select_all_over_a_handle_sends_one_small_selection",
];
test("both_adapters_pass_the_resource_cases: dom", async () => {
  const cases = suite().filter((c) => resourceRules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(resourceRules);
  for (const c of cases) await c.run();
}, 120000);
const viewRules = [
  "view_write_is_validated_and_saved",
  "stored_view_state_is_restored",
  "invalid_stored_view_state_is_dropped",
  "view_state_of_a_changed_kind_is_dropped",
];
test("both_adapters_pass_the_view_cases: dom", async () => {
  const cases = suite().filter((c) => viewRules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(viewRules);
  for (const c of cases) await c.run();
}, 120000);
test("dom_suite_catches_a_forgotten_view_and_a_hidden_drop", async () => {
  for (const [mode, rule] of [
    ["forget-view", "stored_view_state_is_restored"],
    ["hide-dropped", "invalid_stored_view_state_is_dropped"],
    ["hide-dropped", "view_state_of_a_changed_kind_is_dropped"],
  ] as const)
    await expect(
      suite(mode)
        .find((c) => c.name === rule)
        ?.run(),
    ).rejects.toMatchObject({ rule });
}, 120000);
const uploadRules = ["upload_emits_the_uploaders_handle", "rejected_upload_raises_upload_rejected"];
test("both_adapters_pass_the_upload_cases: dom", async () => {
  const cases = suite().filter((c) => uploadRules.includes(c.name));
  expect(cases.map((c) => c.name)).toEqual(uploadRules);
  for (const c of cases) await c.run();
}, 120000);
test("dom_suite_catches_a_lost_upload_and_a_hidden_rejection", async () => {
  for (const [mode, rule] of [
    ["lose-upload", "upload_emits_the_uploaders_handle"],
    ["hide-upload-rejected", "rejected_upload_raises_upload_rejected"],
  ] as const)
    await expect(
      suite(mode)
        .find((c) => c.name === rule)
        ?.run(),
    ).rejects.toMatchObject({ rule });
}, 120000);
test("dom_suite_catches_a_select_all_without_its_exclusions", async () => {
  const rule = "select_all_over_a_handle_sends_one_small_selection";
  await expect(
    suite("partial-selection")
      .find((c) => c.name === rule)
      ?.run(),
  ).rejects.toMatchObject({ rule });
}, 120000);
test("dom_suite_catches_a_hidden_rejection_and_an_intent_per_page", async () => {
  for (const [mode, rule] of [
    ["hide-rejected", "rejected_page_draws_the_node_fallback"],
    ["page-intent", "page_reads_raise_no_intent"],
  ] as const)
    await expect(
      suite(mode)
        .find((c) => c.name === rule)
        ?.run(),
    ).rejects.toMatchObject({ rule });
}, 120000);

// Plan 053 Task 9a (impact finding F3): the slot case on `/dom`, over a catalog with a slot kind.
const slotRule = "slot_nodes_draw_what_fill_returns";
const slotCase = (mode = "") => {
  const { fallback: _f, ...options } = domSlotPageOptions;
  const found = domRendererBrowserSuite({
    ...options,
    implementations: domSlotImplementations(mode),
    examples: [slots.layoutTree()],
    fixtures: allFixtures,
    page: () => browser.newPage(),
    url: `${server.url.href}?slots=1&mutant=${mode}`,
  }).find((c) => c.name === slotRule);
  if (!found) throw new Error("Missing slot case");
  return found;
};
test("dom_suite_runs_the_slot_case_and_catches_a_renderer_that_ignores_fill", async () => {
  await slotCase().run();
  await expect(slotCase("ignore-fill").run()).rejects.toMatchObject({ rule: slotRule });
}, 120000);
