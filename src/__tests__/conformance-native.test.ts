import { expect, test } from "bun:test";
import {
  ConformanceFailure,
  type NativeRendererDriver,
  type NativeRendererSuiteOptions,
  nativeRendererSuite,
} from "../conformance/index.ts";
import type { UiNode, UiTree } from "../index.ts";
import { catalog, driverOf, suite, system } from "./fixtures/native-suite.ts";
import { client, type Fault, faults } from "./fixtures/plain-renderer.ts";

const copy = (value: unknown) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function plain(...planted: Fault[]): NativeRendererDriver {
  client.configure({ system, faults: planted });
  const calls = client as unknown as Record<string, (value: unknown) => unknown>;
  return driverOf((name, value) => copy(calls[name]?.(copy(value))), settle);
}
/** The cases that fail, with what each says first. */
async function failures(options: NativeRendererSuiteOptions): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  for (const { name, run } of nativeRendererSuite(options))
    try {
      await run();
    } catch (error) {
      expect(error).toBeInstanceOf(ConformanceFailure);
      const { details } = error as ConformanceFailure;
      expect({ name, details: details.length }).not.toEqual({ name, details: 0 });
      found[name] = details.map((detail) => (typeof detail === "string" ? detail : detail.message)).join("\n");
    }
  return found;
}
const names = [
  "invalid_arrival_shows_only_the_fallback_and_recovers",
  "interactions_raise_one_complete_intent",
  "when_false_node_is_not_drawn",
  "set_local_redraws_and_never_reaches_the_host",
  "confirm_required_action_without_a_yes_sends_nothing",
  "focus_and_local_state_survive_a_revision",
  "focus_mark_moves_focus_once",
  "every_node_has_its_declared_role_and_name",
  "parts_are_built_as_the_catalog_says",
];

test("the_plain_renderer_passes", async () => {
  const options = suite(plain());
  expect(nativeRendererSuite(options).map(({ name }) => name)).toEqual(names);
  const started = process.cpuUsage();
  expect(await failures(options)).toEqual({});
  const { user, system: kernel } = process.cpuUsage(started);
  // Plan 059's budget: 5 s for the whole suite.
  expect((user + kernel) / 1e6).toBeLessThan(5);
});

test("each_case_catches_its_planted_mistake", async () => {
  // A case that nothing can fail proves nothing.
  expect(new Set(Object.values(faults))).toEqual(new Set(names) as never);
  for (const [fault, rule] of Object.entries(faults)) {
    const found = await failures(suite(plain(fault as Fault)));
    expect({ fault, caught: Object.keys(found).includes(rule) }).toEqual({ fault, caught: true });
  }
}, 60_000);

test("a_failure_names_the_node_and_what_is_wrong", async () => {
  const said = async (fault: Fault) => (await failures(suite(plain(fault))))[faults[fault]];
  expect(await said("no-min-height")).toContain(
    'root/primary button.primary.root: "minHeight" is 2.25rem in the catalog, height 32 on the screen',
  );
  expect(await said("ignores-alternate")).toContain("root/primary button.primary.label");
  expect(await said("first-state-wins")).toBe(
    'root/settled checkbox.default.root: "minHeight" is 4rem in the catalog, height 48 on the screen',
  );
  expect(await said("no-em")).toContain("report/nodes/0/parts/0/em");
  expect(await said("wrong-role")).toContain("root/title (heading): expected the role heading; found paragraph");
});

test("nothing_is_skipped_silently", async () => {
  const { report: _, ...mute } = plain();
  expect(Object.keys(await failures(suite(mute as NativeRendererDriver)))).toEqual(names);

  const options = suite(plain());
  const without = (field: string) =>
    failures({ ...options, fixtures: { ...options.fixtures, [field]: undefined } as never });
  expect(await without("confirmation")).toEqual({
    confirm_required_action_without_a_yes_sends_nothing: "Missing confirmation fixture for tasks.remove",
  });
  expect(Object.keys(await without("semantics"))).toEqual(["every_node_has_its_declared_role_and_name"]);
  const [example] = options.fixtures.examples;
  const partial = await failures({ ...options, fixtures: { ...options.fixtures, examples: [example as never] } });
  expect(partial.every_node_has_its_declared_role_and_name).toBe("dialog: no example draws one that is not closed");
  expect(partial.parts_are_built_as_the_catalog_says).toContain(
    "dialog.*.backdrop.rest: no example shows a part it describes",
  );

  // Without a table, or an action to confirm, there is nothing to judge and no case.
  const { structure: _table, ...bare } = catalog;
  expect(nativeRendererSuite({ ...options, catalog: bare }).map(({ name }) => name)).toEqual(names.slice(0, -1));
});

type Report = Awaited<ReturnType<NativeRendererDriver["report"]>>;
type Part = Report["nodes"][number]["parts"][number];
/** The plain renderer with its reports changed, on the first example with its nodes changed. */
function altered(change: {
  report?: (seen: Report) => Report;
  part?: (id: string, part: Part) => Partial<Part>;
  node?: (node: UiNode) => UiNode;
  structure?: object;
  unreachable?: string[];
}): NativeRendererSuiteOptions {
  const options = suite(plain());
  const { report, ...calls } = options.driver;
  const [example, ...others] = options.fixtures.examples as [{ tree: UiTree }, ...{ tree: UiTree }[]];
  const root = {
    ...example.tree.root,
    children: (example.tree.root.children ?? []).map((node) => change.node?.(node) ?? node),
  };
  const examples = [{ ...example, tree: { ...example.tree, root } }, ...others];
  const changed = async () => {
    const seen = await report();
    const nodes = seen.nodes.map((node) => ({
      ...node,
      parts: node.parts.map((part) => ({ ...part, ...change.part?.(node.id, part) })),
    }));
    return change.report?.(seen) ?? { ...seen, nodes };
  };
  return {
    ...options,
    catalog: { ...catalog, structure: { ...catalog.structure, ...change.structure } },
    fixtures: { ...options.fixtures, examples, ...(change.unreachable && { unreachable: change.unreachable }) },
    driver: { ...calls, report: changed },
  };
}
const sized = (sizes: Readonly<Record<string, Partial<NonNullable<Part["box"]>>>>) => (id: string, part: Part) => ({
  box: part.box && part.slot === "root" ? { ...part.box, ...sizes[id] } : part.box,
});
const styled = (id: string, style: object) => (node: UiNode) =>
  node.id === id ? ({ ...node, style } as UiNode) : node;

test("a_style_prop_wins_over_the_table", async () => {
  const structure = { "heading.*.root.rest": { maxWidth: "20rem" } };
  const wide = sized({ "root/title": { width: 480 } });
  expect(await failures(altered({ structure, part: wide, node: styled("root/title", { minWidth: "60%" }) }))).toEqual(
    {},
  );
  expect((await failures(altered({ structure, part: wide }))).parts_are_built_as_the_catalog_says).toContain(
    '"maxWidth" is 20rem in the catalog',
  );
  const squeezed = sized({ "root/star": { width: 10 } });
  expect(await failures(altered({ part: squeezed, node: styled("root/star", { shrink: 1 }) }))).toEqual({});
  const over = { "icon.*.root.rest": { place: "over", width: "1rem", height: "1rem" } };
  const placed = (id: string, part: Part) => ({
    ...squeezed(id, part),
    ...(id === "root/bare" && { place: "over" as const }),
  });
  const inLine = altered({ structure: over, part: placed, node: styled("root/star", { position: "static" }) });
  expect(await failures(inLine)).toEqual({});
  const cover = altered({
    structure: { "heading.*.root.rest": { cover: true } },
    node: styled("root/title", { position: "relative" }),
    part: (id) => (id === "root/title" ? { place: "flow", box: { x: 4, y: 4, width: 200, height: 0 } } : {}),
  });
  expect(await failures(cover)).toEqual({});
});

test("states_and_gestures_the_table_names_do_not_fail_an_honest_client", async () => {
  // Open, the disclosure leaves the line, so what follows may lie under it.
  const lifted = { "disclosure.*.root.open": { place: "over" } };
  const part = (id: string, each: Part) =>
    each.slot !== "root" || id !== "root/more"
      ? {}
      : { place: "over" as const, box: each.box && { ...each.box, y: 0 } };
  expect(await failures(altered({ structure: lifted, part }))).toEqual({});
  const dragged = { "stack.*.root.dragOver": { minHeight: "9rem" } };
  const dragOver = { attribute: "data-drag-over", description: "Something is dragged over it" };
  const vocabulary = { ...catalog.vocabulary, states: { ...catalog.vocabulary.states, dragOver } };
  const drag = (unreachable?: string[]) => {
    const options = altered({ structure: dragged, ...(unreachable && { unreachable }) });
    return { ...options, catalog: { ...(options.catalog as typeof catalog), vocabulary } };
  };
  expect(await failures(drag(["dragOver"]))).toEqual({});
  expect((await failures(drag())).parts_are_built_as_the_catalog_says).toBe(
    "stack.*.root.dragOver: no example shows a part it describes",
  );
});

test("a_report_that_contradicts_the_tree_or_the_table_is_refused", async () => {
  const both = await failures(altered({ report: (seen) => ({ ...seen, fallback: true }) }));
  expect(both.when_false_node_is_not_drawn).toBe("The fallback and nodes of a tree are both shown");
  const exposed = (seen: Report): Report => ({
    ...seen,
    nodes: seen.nodes.map((node) =>
      node.id === "root/less/in" ? { ...node, accessible: [{ role: "button", name: "x" }] } : node,
    ),
  });
  expect((await failures(altered({ report: exposed }))).every_node_has_its_declared_role_and_name).toContain(
    "closed, and root/less/in is on the screen",
  );
  const large = altered({
    part: (_, part) => (part.slot === "indicator" ? { box: part.box && { ...part.box, width: 300 } } : {}),
  });
  expect((await failures(large)).parts_are_built_as_the_catalog_says).toContain('"width" is 1em in the catalog, 300');
  const piled = altered({
    part: sized({ "root/star": { x: 0, y: 0, height: 400 } }),
    node: styled("root/star", { position: "relative" }),
  });
  expect((await failures(piled)).parts_are_built_as_the_catalog_says).toContain("overlap along it");
});

test("answers_from_an_earlier_run_do_not_pass", async () => {
  const good = plain() as unknown as Record<string, (value?: unknown) => Promise<unknown>>;
  const tape: unknown[] = [];
  const through = (call: (name: string, value?: unknown) => unknown) => suite(driverOf(call, () => undefined));
  expect(
    await failures(
      through(async (name, value) => {
        const answer = await good[name]?.(value);
        tape.push(answer);
        return answer;
      }),
    ),
  ).toEqual({});
  expect(Object.keys(await failures(through(() => tape.shift())))).toContain("interactions_raise_one_complete_intent");
});
