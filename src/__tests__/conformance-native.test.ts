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

test("a_style_prop_wins_over_the_table", async () => {
  const options = suite(plain());
  const [example, ...others] = options.fixtures.examples as [{ tree: UiTree }, ...{ tree: UiTree }[]];
  const styled = (node: UiNode): UiNode => {
    if (node.kind === "icon") return { ...node, style: { shrink: 1 } };
    return node.id === "root/title" ? { ...node, style: { minWidth: "60%" } } : node;
  };
  const root = { ...example.tree.root, children: example.tree.root.children?.map(styled) };
  const examples = [{ ...example, tree: { ...example.tree, root } as UiTree }, ...others];
  // The heading is 60% of the window, wider than its entry's maximum, and the icons are squeezed.
  const { report, ...calls } = options.driver;
  const squeezed = async () => {
    const seen = await report();
    const width = { "root/title": 480, "root/star": 10, "root/bare": 10 } as Readonly<Record<string, number>>;
    const nodes = seen.nodes.map((node) => ({
      ...node,
      parts: node.parts.map((part) => ({
        ...part,
        box: part.box && { ...part.box, width: width[node.id] ?? part.box.width },
      })),
    }));
    return { ...seen, nodes };
  };
  const structure = { ...catalog.structure, "heading.*.root.rest": { maxWidth: "20rem" } };
  const all = { ...options, catalog: { ...catalog, structure }, driver: { ...calls, report: squeezed } };
  expect(await failures({ ...all, fixtures: { ...options.fixtures, examples } })).toEqual({});
  expect((await failures(all)).parts_are_built_as_the_catalog_says).toContain('"maxWidth" is 20rem in the catalog');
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
