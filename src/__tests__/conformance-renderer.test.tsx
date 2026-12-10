import { expect, test } from "bun:test";
import { ConformanceFailure } from "@arnilo/liveframe/conformance";
import { rendererSuite } from "@arnilo/liveframe/conformance/react";
import type { UiTree } from "../index.ts";
import { type Implementation, implement } from "../react/index.ts";
import {
  fixtures as conformanceFixtures,
  implementations as conformanceImplementations,
  pageOptions,
} from "./fixtures/conformance-browser.tsx";
import * as numeric from "./fixtures/numeric-events.ts";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import { catalog, identity, surfaceProps, tree } from "./fixtures/react-surface.tsx";
import * as slots from "./fixtures/slot-layout.tsx";

test("conformance_numeric_fixture", async () => {
  const cases = rendererSuite({
    ...options,
    catalog: numeric.catalog,
    capabilities: numeric.capabilities,
    manifest: numeric.manifest,
    implementations: numeric.catalog.definitions.map((definition) =>
      implement(definition, (input) => (
        <div className={input.slot("root")} style={input.style}>
          {input.children}
        </div>
      )),
    ),
    examples: ["onNumber", "onInteger"].map((event) =>
      numeric.numericTree(event, { type: "action", name: "numbers.commit", args: {}, bind: "value" }),
    ),
  });
  await Promise.all(cases.map((c) => c.run()));
});

function implementations(broken = ""): Implementation[] {
  return catalog.definitions.map((definition) =>
    implement(definition, (input) => {
      if (broken === "throw" && definition.kind === "button" && input.slot("root").includes("primary"))
        throw new Error("Broken primary variant");
      return (
        <div
          id={broken === "id" && definition.kind === "hint" ? undefined : input.domId}
          className={
            broken === "slot" && definition.kind === "text"
              ? undefined
              : broken === "classes"
                ? input.slot("root").split(" ")[0]
                : input.slot("root")
          }
          style={broken === "style" && definition.kind === "text" ? undefined : input.style}
        >
          {broken === "proxy-text" && definition.kind === "stack"
            ? // Draws text children from their props instead of through the renderer, so a failed binding is ignored.
              input.items.map((item) =>
                item.kind === "text" ? (
                  <div key={item.id} className={item.slot("root")} style={item.style} />
                ) : (
                  item.render()
                ),
              )
            : input.children}
        </div>
      );
    }),
  );
}
const base = tree();
const input: UiTree = {
  ...base,
  root: {
    ...base.root,
    children: [
      { id: "root/first", kind: "text", props: { text: "First" }, style: { padding: "space.2" } },
      { id: "root/second", kind: "text", props: { text: "Second" }, style: { padding: "space.2" } },
      { id: "root/button", kind: "button", variant: "primary", props: { label: "Save" } },
      { id: "root/hint", kind: "hint", props: { text: "Hint" } },
      { id: "root/field", kind: "textField", props: { label: "Field", describedBy: "root/hint" } },
    ],
    style: { gap: { base: "space.1", "bp.md": "space.2" } },
  },
};
const options = {
  catalog,
  capabilities,
  manifest,
  themes: [identity],
  designSystems: [identity],
  examples: [input],
  fallback: surfaceProps.fallback,
};

async function fails(bindings: Implementation[], name: string) {
  const c = rendererSuite({ ...options, implementations: bindings }).find((c) => c.name === name);
  if (!c) throw new Error(`Missing case: ${name}`);
  try {
    await c.run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConformanceFailure);
    expect(error).toMatchObject({ rule: name, spec: "§11" });
    return;
  }
  throw new Error(`Case passed: ${name}`);
}

test("renderer_server_cases_pass_and_are_runner_independent", async () => {
  const cases = rendererSuite({ ...options, implementations: implementations() });
  expect(cases.map((c) => c.name)).toEqual([
    "registry_check_passes",
    "every_example_renders_on_the_server_under_every_design_system",
    "every_node_carries_its_root_slot_class_and_style",
    "invalid_arrival_renders_only_the_fallback",
    "ref_props_resolve_to_elements_in_the_surface",
    "failed_binding_draws_the_node_fallback",
    "surface_streams_inside_suspense_with_the_same_markup",
    "server_render_fetches_nothing",
  ]);
  await Promise.all(cases.map((c) => c.run()));
});

test("renderer_server_cases_catch_broken_implementations", async () => {
  const slots = "every_node_carries_its_root_slot_class_and_style";
  await fails(implementations("slot"), slots);
  await fails(implementations("style"), slots);
  await fails(implementations("classes"), slots);
  await fails(implementations("throw"), "every_example_renders_on_the_server_under_every_design_system");
  await fails(implementations("throw"), "surface_streams_inside_suspense_with_the_same_markup");
  await fails(implementations().slice(1), "registry_check_passes");
  // A reference whose target never renders its domId names no element.
  await fails(implementations("id"), "ref_props_resolve_to_elements_in_the_surface");
  // One styled element cannot stand in for two nodes of the same kind/variant.
  let texts = 0;
  await fails(
    catalog.definitions.map((d) =>
      implement(d, (props) => (
        <div className={props.slot("root")} style={d.kind === "text" && texts++ === 1 ? {} : props.style}>
          {props.children}
        </div>
      )),
    ),
    slots,
  );
});

test("renderer_that_ignores_a_failed_binding_fails_its_rule", async () => {
  const rule = "failed_binding_draws_the_node_fallback";
  const cases = rendererSuite({ ...options, implementations: implementations("proxy-text") });
  for (const c of cases) {
    if (c.name !== rule) {
      await c.run();
      continue;
    }
    await expect(c.run()).rejects.toMatchObject({ rule, spec: "§8" });
  }
});

test("renderer_server_cases_reject_invalid_or_empty_examples", async () => {
  for (const examples of [[], [{ ...input, catalogId: "wrong.ui@1" }]]) {
    const cases = rendererSuite({ ...options, examples, implementations: implementations() });
    for (const c of cases.slice(1)) await expect(c.run()).rejects.toBeInstanceOf(ConformanceFailure);
  }
});

test("invalid_arrivals_never_call_even_throwing_implementations", async () => {
  const c = rendererSuite({ ...options, implementations: implementations("throw") }).find(
    (c) => c.name === "invalid_arrival_renders_only_the_fallback",
  );
  if (!c) throw new Error("Missing invalid-arrival case");
  await c.run();
});

test("conformance_semantics_fixtures_render", async () => {
  const children = ["form", "group", "figure", "status", "alert"].map((semantics) => ({
    id: `root/${semantics}`,
    kind: "stack",
    props: { semantics, label: semantics },
    children: [{ id: `root/${semantics}/text`, kind: "text", props: { text: semantics } }],
  }));
  const examples = [{ ...base, root: { ...base.root, children } }];
  const cases = rendererSuite({ ...options, examples, implementations: implementations() });
  await Promise.all(cases.map((c) => c.run()));
});

test("server_render_fetches_nothing", async () => {
  const rule = "server_render_fetches_nothing";
  const { resources } = conformanceFixtures;
  if (!resources) throw new Error("fixture");
  const run = (bindings: Implementation[]) =>
    rendererSuite({ ...pageOptions, examples: [resources.tree], implementations: bindings })
      .find((c) => c.name === rule)
      ?.run();
  await run(conformanceImplementations());
  // A primitive that reads while it renders asks the fetcher on the server.
  const eager = pageOptions.catalog.definitions.map((d) =>
    implement(d, (props) => {
      if (d.kind === "pagedList")
        void props
          .resource("rows")
          .read({ limit: 1 })
          .catch(() => {});
      return (
        <div className={props.slot("root")} style={props.style}>
          {props.children}
        </div>
      );
    }),
  );
  await expect(run(eager)).rejects.toMatchObject({ rule });
});

test("renderer_suite_fails_a_renderer_that_ignores_fill", async () => {
  const slotOptions = {
    ...options,
    catalog: slots.catalog,
    examples: [slots.layoutTree()],
    implementations: slots.reactImplementations,
  };
  const find = (suite: ReturnType<typeof rendererSuite>) => {
    const found = suite.find((c) => c.name === "slot_nodes_draw_what_fill_returns");
    if (!found) throw new Error("Missing slot case");
    return found;
  };
  // A catalog without a slot kind has no slot case.
  expect(rendererSuite({ ...options, implementations: implementations() }).map((c) => c.name)).not.toContain(
    "slot_nodes_draw_what_fill_returns",
  );
  await find(rendererSuite(slotOptions)).run();
  const ignoring = slots.catalog.definitions.map((definition, i) =>
    definition.kind === "region"
      ? implement(definition, (input) => <div className={input.slot("root")} />)
      : (slots.reactImplementations[i] as Implementation),
  );
  await expect(find(rendererSuite({ ...slotOptions, implementations: ignoring })).run()).rejects.toMatchObject({
    rule: "slot_nodes_draw_what_fill_returns",
  });
  // A slot kind needs an example that uses it.
  await expect(
    find(rendererSuite({ ...slotOptions, examples: [slots.slottedTree("main")] })).run(),
  ).rejects.toMatchObject({ rule: "slot_nodes_draw_what_fill_returns", spec: "§13" });
});
