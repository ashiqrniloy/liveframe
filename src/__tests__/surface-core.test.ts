import { describe, expect, test } from "bun:test";
import {
  compileValidator,
  type Intent,
  type IntentOrigin,
  type Json,
  type UiNode,
  type UiTree,
  validateCatalog,
  validatePatched,
} from "@arnilo/liveframe";
import { slotClass, styleDeclarations, surfaceAttributes } from "@arnilo/liveframe/css";
import {
  createSurfaceCore,
  type NodeContext,
  type SurfaceCoreOptions,
  type SurfaceEvent,
} from "@arnilo/liveframe/surface";
import axesCatalogJson from "../../conformance/corpus/common/axes-proof-catalog.json" with { type: "json" };
import { axisCombinations } from "../formats/axes.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import { countStyleReads } from "./fixtures/style-reads.ts";
import capabilities from "./fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "./fixtures/widgets/index.ts";

const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error("catalog");
const catalog = checked.value;
const base = proofWidgets[0]?.manifest as unknown as Record<string, unknown>;
const manifest = {
  ...base,
  local: {
    type: "object",
    properties: { q: { type: "string", maxLength: 64 }, expanded: { type: "boolean" }, count: { type: "integer" } },
    required: ["q", "expanded", "count"],
    additionalProperties: false,
  },
  initialLocal: { q: "", expanded: false, count: 0 },
};
const validator = compileValidator({ catalog: catalogJson, capabilities, manifest });
const confirming = compileValidator({
  catalog: catalogJson,
  capabilities: {
    ...capabilities,
    actions: {
      ...capabilities.actions,
      "tasks.escalate": { ...capabilities.actions["tasks.escalate"], confirm: true, irreversible: true },
    },
  },
  manifest,
});

const tree = (children: UiNode[], extra: Partial<UiTree> = {}): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children },
  ...extra,
});
const row = (name: string, extra: Partial<UiNode> = {}): UiNode => ({
  id: `root/${name}`,
  kind: "text",
  props: { text: name },
  ...extra,
});
const field: UiNode = {
  id: "root/field",
  kind: "textField",
  props: { label: "Filter" },
  events: { onChange: { type: "setLocal", key: "q" } },
};

function open(extra: Partial<SurfaceCoreOptions> = {}) {
  const intents: { intent: Intent; origin: unknown }[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent, origin) => void intents.push({ intent, origin }),
    ...extra,
  });
  return { core, intents };
}
const ids = (context: NodeContext | undefined) => (context?.items ?? []).map((item) => item.id);
const rows = (): UiNode[] => [
  field,
  row("alpha", { when: { $contains: ["alpha", { $path: "local.q" }] } }),
  row("beta", { when: { $contains: ["beta", { $path: "local.q" }] } }),
  row("static"),
];

describe("arrival", () => {
  test("accept_validates_before_reading_and_keeps_the_last_good_tree", () => {
    const { core } = open();
    expect(core.snapshot().valid).toBe(false);
    const first = core.accept(tree(rows()));
    expect(first.ok).toBe(true);
    const bad = core.accept({ ...tree(rows()), format: "other" });
    expect(bad.ok).toBe(false);
    expect(core.snapshot().valid).toBe(false);
    // The tree is kept, so a later revision still compares against it while the surface stays invalid.
    expect(core.snapshot().tree?.revision).toBe(1);
    const stale = core.accept(tree(rows(), { revision: 0 }));
    expect(stale.ok).toBe(false);
    if (!bad.ok && !stale.ok) expect(stale.errors).toEqual(bad.errors);
    expect(core.snapshot().tree?.revision).toBe(1);
    expect(core.snapshot().valid).toBe(false);
    expect(core.accept(tree(rows(), { revision: 2 })).ok).toBe(true);
    expect(core.snapshot().tree?.revision).toBe(2);
    expect(core.snapshot().valid).toBe(true);
  });

  test("a_wrapped_validator_that_rejects_every_arrival_needs_no_facts", () => {
    const rejecting = { ...validator, validateTree: () => ({ ok: false as const, errors: [] }) };
    const { core } = open({ validator: rejecting });
    expect(core.accept(tree(rows())).ok).toBe(false);
    expect(core.snapshot().valid).toBe(false);
  });

  test("a_lower_revision_of_the_same_surface_is_ignored_and_a_new_surface_replaces_it", () => {
    const { core } = open();
    core.accept(tree(rows(), { revision: 5 }));
    const kept = core.snapshot();
    core.accept(tree([row("old")], { revision: 4 }));
    expect(core.snapshot()).toBe(kept);
    core.accept(tree([row("other")], { revision: 1, surfaceId: "t" }));
    expect(ids(core.snapshot().root)).toEqual(["root/other"]);
  });

  test("accepting_the_same_input_twice_is_a_no_op", () => {
    const { core } = open();
    const input = tree(rows());
    core.accept(input);
    const snapshot = core.snapshot();
    expect(core.accept(input)).toEqual({ ok: true, value: snapshot });
    expect(core.snapshot()).toBe(snapshot);
  });

  test("surface_accepts_a_tree_within_raised_limits", () => {
    const many = Array.from({ length: 5999 }, (_, i) => row(String(i)));
    const large = tree(many);
    const limited = open();
    const rejected = limited.core.accept(large);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.errors[0]?.kind).toBe("limit-exceeded");

    const raised = open({ limits: { nodes: 10_000 } });
    expect(raised.core.accept(large).ok).toBe(true);
    expect(raised.core.snapshot().valid).toBe(true);

    const malformed = open({ limits: { nodes: -1 } });
    const bad = malformed.core.accept(tree(rows()));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]?.kind).toBe("invalid-prop");
    expect(malformed.core.snapshot().valid).toBe(false);
  });

  test("surface_reads_limits_when_a_tree_arrives", () => {
    let limits: SurfaceCoreOptions["limits"];
    const core = createSurfaceCore({
      catalog,
      validator,
      onIntent: () => {},
      get limits() {
        return limits;
      },
    });
    expect(core.accept(tree([field], { revision: 1 })).ok).toBe(true);
    core.snapshot().root?.items[0]?.emit("onChange", "kept");
    expect(core.snapshot().local.q).toBe("kept");

    limits = { nodes: 10_000 };
    const large = tree([field, ...Array.from({ length: 5998 }, (_, i) => row(String(i)))], { revision: 2 });
    expect(core.accept(large).ok).toBe(true);
    expect(core.snapshot().valid).toBe(true);
    expect(core.snapshot().local.q).toBe("kept");
  });

  test("unreadable_validator_draws_the_fallback", () => {
    const seen: SurfaceEvent[] = [];
    const wrapper = { checkNode: validator.checkNode, validateTree: validator.validateTree };
    const { core } = open({ validator: wrapper, onEvent: (event) => void seen.push(event) });
    const result = core.accept(tree(rows()));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toMatchObject([{ kind: "catalog-mismatch", pointer: "/validator" }]);
    expect(core.snapshot().valid).toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      type: "arrival-rejected",
      errors: [{ kind: "catalog-mismatch", pointer: "/validator" }],
    });
  });

  test("an_unchanged_revision_keeps_every_node_context", () => {
    const { core } = open();
    core.accept(tree(rows()));
    const before = core.snapshot().root;
    core.accept(tree(rows(), { revision: 2 }));
    expect(core.snapshot().root).toBe(before);
  });

  test("stale_arrival_keeps_an_invalid_surface_invalid", () => {
    const seen: SurfaceEvent[] = [];
    const { core } = open({ onEvent: (event) => void seen.push(event) });
    expect(core.accept(tree(rows(), { revision: 5 })).ok).toBe(true);
    const rejected = core.accept({ ...tree(rows(), { revision: 6 }), format: "other" });
    expect(rejected.ok).toBe(false);
    const invalidSnap = core.snapshot();
    expect(invalidSnap.valid).toBe(false);
    const stale = core.accept(tree(rows(), { revision: 3 }));
    expect(stale.ok).toBe(false);
    if (!rejected.ok && !stale.ok) expect(stale.errors).toEqual(rejected.errors);
    expect(core.snapshot()).toBe(invalidSnap);
    expect(core.snapshot().valid).toBe(false);
    expect(seen).toHaveLength(2);
    expect(seen[0]?.type).toBe("arrival-rejected");
    expect(seen[1]).toEqual({ type: "stale-revision", surfaceId: "s", revision: 3, current: 5 });
  });

  test("stale_arrival_on_a_valid_surface_changes_nothing", () => {
    const seen: SurfaceEvent[] = [];
    const { core } = open({ onEvent: (event) => void seen.push(event) });
    core.accept(tree(rows(), { revision: 5 }));
    const kept = core.snapshot();
    const stale = core.accept(tree(rows(), { revision: 3 }));
    expect(stale).toEqual({ ok: true, value: kept });
    expect(core.snapshot()).toBe(kept);
    expect(seen).toEqual([{ type: "stale-revision", surfaceId: "s", revision: 3, current: 5 }]);
  });
});

describe("local state", () => {
  test("initial_local_overrides_valid_keys_and_drops_invalid_values_without_an_intent", () => {
    const events: unknown[] = [];
    const { core, intents } = open({
      initialLocal: { expanded: true, q: 2, missing: true },
      onEvent: (event) => events.push(event),
    });
    core.accept(tree(rows()));
    expect(core.snapshot().local).toEqual({ q: "", expanded: true, count: 0 });
    expect(events).toEqual([{ type: "invalid-local" }, { type: "invalid-local" }]);
    expect(intents).toEqual([]);
  });
  test("set_local_never_calls_onIntent", () => {
    const { core, intents } = open();
    core.accept(tree(rows()));
    const input = core.snapshot().root?.items[0];
    let notified = 0;
    core.subscribe(() => void notified++);
    const result = input?.emit("onChange", "alp");
    expect(result).toBeUndefined();
    expect(intents).toEqual([]);
    expect(notified).toBe(1);
    expect(core.snapshot().local).toEqual({ q: "alp", expanded: false, count: 0 });
    expect(input?.events.onChange).toEqual({ type: "setLocal", confirm: false, irreversible: false });
  });

  test("when_hides_and_shows_nodes_and_unrelated_nodes_keep_their_identity", () => {
    const { core } = open();
    core.accept(tree(rows()));
    // The empty string is contained in every title, so nothing is hidden at first.
    expect(ids(core.snapshot().root)).toEqual(["root/field", "root/alpha", "root/beta", "root/static"]);
    const before = core.snapshot().root;
    const field0 = before?.items[0];
    const static0 = before?.items[3];
    core.snapshot().root?.items[0]?.emit("onChange", "alp");
    const after = core.snapshot().root;
    expect(ids(after)).toEqual(["root/field", "root/alpha", "root/static"]);
    expect(after).not.toBe(before);
    expect(after?.items[0]).toBe(field0);
    expect(after?.items.at(-1)).toBe(static0);
    // Returning to the earlier value shows the node again.
    after?.items[0]?.emit("onChange", "");
    expect(ids(core.snapshot().root)).toEqual(["root/field", "root/alpha", "root/beta", "root/static"]);
  });

  test("writing_the_same_value_changes_nothing", () => {
    const { core } = open();
    core.accept(tree(rows()));
    let notified = 0;
    core.subscribe(() => void notified++);
    const snapshot = core.snapshot();
    core.snapshot().root?.items[0]?.emit("onChange", "");
    expect(notified).toBe(0);
    expect(core.snapshot()).toBe(snapshot);
  });

  test("a_value_outside_the_local_schema_is_rejected_and_writes_nothing", () => {
    const { core } = open();
    core.accept(tree(rows()));
    const input = core.snapshot().root?.items[0];
    expect(() => input?.emit("onChange", "x".repeat(65))).toThrow("Invalid event value: textField.onChange");
    expect(() => input?.emit("onChange", 3 as never)).toThrow("Invalid event value");
    expect(core.snapshot().local.q).toBe("");
  });

  test("local_state_resets_on_surface_change", () => {
    const { core } = open();
    core.accept(tree(rows()));
    core.snapshot().root?.items[0]?.emit("onChange", "alp");
    // A new revision of the same surface keeps a half-typed filter.
    core.accept(tree(rows(), { revision: 2 }));
    expect(core.snapshot().local.q).toBe("alp");
    expect(ids(core.snapshot().root)).toEqual(["root/field", "root/alpha", "root/static"]);
    core.accept(tree(rows(), { surfaceId: "t" }));
    expect(core.snapshot().local.q).toBe("");
    expect(ids(core.snapshot().root)).toEqual(["root/field", "root/alpha", "root/beta", "root/static"]);
  });

  test("a_hidden_root_leaves_no_context", () => {
    const { core } = open();
    core.accept({
      ...tree([]),
      root: { id: "root", kind: "stack", props: {}, when: { $eq: [{ $path: "local.count" }, 1] } },
    });
    expect(core.snapshot().valid).toBe(true);
    expect(core.snapshot().root).toBeUndefined();
  });
});

describe("bindings", () => {
  const bound = (extra: Partial<UiNode>): UiNode => ({
    id: "root/bound",
    kind: "textField",
    props: { label: "F" },
    ...extra,
  });

  test("bind_overrides_a_prop_with_the_evaluated_value", () => {
    const { core } = open();
    const input = bound({ bind: { placeholder: { $concat: ["Find ", { $path: "local.q" }] } } });
    core.accept(tree([field, input]));
    expect(core.snapshot().root?.items[1]?.props).toEqual({ label: "F", placeholder: "Find " });
    core.snapshot().root?.items[0]?.emit("onChange", "a");
    expect(core.snapshot().root?.items[1]?.props).toEqual({ label: "F", placeholder: "Find a" });
  });

  test("bound_value_failing_schema_renders_node_fallback", () => {
    const { core } = open();
    // The type fits (integer), the value does not: maxLength has a minimum of 1.
    core.accept(tree([bound({ bind: { maxLength: { $path: "local.count" } } })]));
    const fault = core.snapshot().root?.items[0];
    expect(fault?.fault?.[0]).toMatchObject({ kind: "invalid-prop", nodeId: "root/bound" });
    expect(fault?.items).toEqual([]);
    expect(core.snapshot().valid).toBe(true);
  });

  test("an_evaluation_error_is_a_node_fault_not_a_surface_failure", () => {
    const { core } = open();
    core.accept(tree([row("a", { when: { $eq: [{ $div: [1, { $path: "local.count" }] }, 1] } }), row("b")]));
    const items = core.snapshot().root?.items ?? [];
    expect(items.map((item) => [item.id, item.fault !== undefined])).toEqual([
      ["root/a", true],
      ["root/b", false],
    ]);
  });

  test("a_binding_failure_clears_when_the_local_value_changes", () => {
    const { core } = open();
    core.accept(tree([field, bound({ bind: { maxLength: { $len: { $path: "local.q" } } } })]));
    expect(core.snapshot().root?.items[1]?.fault).toBeDefined();
    core.snapshot().root?.items[0]?.emit("onChange", "abc");
    expect(core.snapshot().root?.items[1]?.fault).toBeUndefined();
    expect(core.snapshot().root?.items[1]?.props).toEqual({ label: "F", maxLength: 3 });
  });
});

describe("intents", () => {
  const button = (events: NonNullable<UiNode["events"]>): UiNode => ({
    id: "root/b",
    kind: "button",
    props: { label: "Go" },
    events,
  });

  test("setState_and_action_intents_are_completed_and_carry_their_origin", () => {
    const { core, intents } = open();
    core.accept(
      tree([
        {
          id: "root/f",
          kind: "textField",
          props: { label: "F" },
          events: { onChange: { type: "setState", key: "selected" } },
        },
      ]),
    );
    core.snapshot().root?.items[0]?.emit("onChange", "hi");
    expect(intents).toHaveLength(1);
    expect(intents[0]?.intent).toEqual({ type: "setState", key: "selected", value: "hi" });
    expect(intents[0]?.origin).toEqual({
      surfaceId: "s",
      revision: 1,
      nodeId: "root/f",
      event: "onChange",
      intentId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
    });
    expect(Object.isFrozen(intents[0]?.intent)).toBe(true);
  });

  const escalate = (extra: Partial<Extract<Intent, { type: "action" }>> = {}) =>
    button({ onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" }, ...extra } });

  test("emit_without_confirm_hook_refuses_a_confirm_required_action", () => {
    const seen: SurfaceEvent[] = [];
    const { core, intents } = open({ validator: confirming, onEvent: (event) => void seen.push(event) });
    core.attach();
    core.accept(tree([escalate()]));
    expect(core.snapshot().root?.items[0]?.emit("onPress")).toBeUndefined();
    expect(intents).toEqual([]);
    expect(seen).toEqual([{ type: "emit-rejected", nodeId: "root/b", event: "onPress", reason: "no-confirm" }]);
    // An action that needs no confirmation still goes straight through.
    core.accept(
      tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } })], { revision: 2 }),
    );
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(intents).toHaveLength(1);
  });

  test("refused_emit_applies_no_local_write", () => {
    const { core, intents } = open({ validator: confirming });
    core.attach();
    core.accept(tree([escalate({ local: [{ key: "expanded", value: true }] })]));
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(core.snapshot().local.expanded).toBe(false);
    expect(intents).toEqual([]);
  });

  test("confirmed_origin_is_marked_only_after_approval", async () => {
    let answer = false;
    const { core, intents } = open({ validator: confirming, confirm: async () => answer });
    core.attach();
    core.accept(
      tree([
        escalate(),
        {
          ...row("x"),
          id: "root/c",
          kind: "button",
          props: { label: "C" },
          events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } },
        },
      ]),
    );
    const [press, claim] = core.snapshot().root?.items ?? [];
    await press?.emit("onPress");
    expect(intents).toEqual([]);
    answer = true;
    await press?.emit("onPress");
    await claim?.emit("onPress");
    const [approved, direct] = intents.map(({ origin }) => origin as Record<string, unknown>);
    expect(approved?.confirmed).toBe(true);
    expect(Object.isFrozen(approved)).toBe(true);
    expect(direct && "confirmed" in direct).toBe(false);
  });

  test("each_emit_has_a_fresh_intent_id", async () => {
    const { core, intents } = open({ validator: confirming, confirm: async () => true });
    core.attach();
    core.accept(tree([escalate()]));
    const item = core.snapshot().root?.items[0];
    await item?.emit("onPress");
    await item?.emit("onPress");
    const minted = intents.map(({ origin }) => (origin as { intentId: string }).intentId);
    expect(minted).toHaveLength(2);
    expect(minted[0]).not.toBe(minted[1]);
    for (const id of minted) expect(id).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    // An app's own source is used as given, read when used.
    let next = 0;
    const own = open({ intentId: () => `app-id-${String(++next).padStart(9, "0")}` });
    own.core.accept(tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } })]));
    own.core.snapshot().root?.items[0]?.emit("onPress");
    expect(own.intents[0]?.origin).toMatchObject({ intentId: "app-id-000000001" });
  });

  test("emit_checks_the_carried_value_and_raises_nothing_on_mismatch", () => {
    const { core, intents } = open();
    core.accept(tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } })]));
    expect(() => core.snapshot().root?.items[0]?.emit("onPress", "x")).toThrow("Invalid event value");
    expect(intents).toEqual([]);
  });

  test("emit_is_inert_while_the_arrival_is_invalid", () => {
    const { core, intents } = open();
    core.accept(tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } })]));
    const item = core.snapshot().root?.items[0];
    core.accept({ nope: true });
    expect(item?.emit("onPress")).toBeUndefined();
    expect(intents).toEqual([]);
  });

  test("confirmation_is_single_flight_and_drops_after_unmount", async () => {
    const asked: Intent[] = [];
    let release: (approved: boolean) => void = () => undefined;
    const { core, intents } = open({
      validator: confirming,
      confirm: (intent) => {
        asked.push(intent);
        return new Promise<boolean>((resolve) => {
          release = resolve;
        });
      },
    });
    const detach = core.attach();
    core.accept(
      tree([button({ onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" } } })]),
    );
    const item = core.snapshot().root?.items[0];
    const first = item?.emit("onPress");
    expect(item?.emit("onPress")).toBeUndefined();
    expect(asked).toHaveLength(1);
    detach();
    release(true);
    await first;
    expect(intents).toEqual([]);
  });

  test("sync_throw_from_on_intent_is_contained", () => {
    let calls = 0;
    const { core } = open({
      onIntent: () => {
        calls++;
        throw new Error("host boom");
      },
    });
    core.accept(tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } })]));
    expect(core.snapshot().root?.items[0]?.emit("onPress")).toBeUndefined();
    expect(calls).toBe(1);
  });

  test("carries_mismatch_still_throws", () => {
    let calls = 0;
    const { core } = open({
      onIntent: () => {
        calls++;
        throw new Error("host boom");
      },
    });
    core.accept(tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } })]));
    expect(() => core.snapshot().root?.items[0]?.emit("onPress", "x")).toThrow("Invalid event value");
    expect(calls).toBe(0);
  });

  test("action_arguments_are_filled_from_local_state_at_emit", () => {
    const { core, intents } = open();
    core.accept(
      tree([
        field,
        button({
          onPress: { type: "action", name: "tasks.escalate", args: { id: "t1" }, fromLocal: { reason: "q" } },
        }),
      ]),
    );
    core.snapshot().root?.items[0]?.emit("onChange", "because");
    core.snapshot().root?.items[1]?.emit("onPress");
    expect(intents.map((entry) => entry.intent)).toEqual([
      { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "because" } },
    ]);
    expect("fromLocal" in (intents[0]?.intent ?? {})).toBe(false);
    // Each press reads the state as it is then.
    core.snapshot().root?.items[0]?.emit("onChange", "again");
    core.snapshot().root?.items[1]?.emit("onPress");
    expect(intents[1]?.intent).toMatchObject({ args: { reason: "again" } });
  });

  test("set_state_is_filled_from_local_state_at_emit", () => {
    const { core, intents } = open();
    core.accept(tree([field, button({ onPress: { type: "setState", key: "selected", fromLocal: "q" } })]));
    core.snapshot().root?.items[0]?.emit("onChange", "picked");
    core.snapshot().root?.items[1]?.emit("onPress");
    expect(intents.map((entry) => entry.intent)).toEqual([{ type: "setState", key: "selected", value: "picked" }]);
  });

  test("from_local_reads_the_writes_of_the_same_event_even_after_confirmation", async () => {
    const press = {
      onPress: {
        type: "action",
        name: "tasks.escalate",
        args: { id: "t1" },
        local: [{ key: "q", value: "after" }],
        fromLocal: { reason: "q" },
      },
    } as const;
    const plain = open();
    plain.core.accept(tree([button(press)]));
    plain.core.snapshot().root?.items[0]?.emit("onPress");
    expect(plain.intents[0]?.intent).toMatchObject({ args: { reason: "after" } });

    const asked: Intent[] = [];
    const confirmed = open({
      validator: confirming,
      confirm: (intent) => {
        asked.push(intent);
        return Promise.resolve(true);
      },
    });
    confirmed.core.attach();
    confirmed.core.accept(tree([button(press)]));
    await confirmed.core.snapshot().root?.items[0]?.emit("onPress");
    expect(confirmed.intents).toHaveLength(1);
    expect(confirmed.intents[0]?.intent).toMatchObject({ args: { reason: "after" } });
    expect(asked).toHaveLength(1);
  });

  test("event_applies_local_writes_then_raises_one_intent", () => {
    const order: string[] = [];
    const { core, intents } = open({
      onIntent: (intent, origin) => {
        order.push(`intent:${core.snapshot().local.expanded}:${core.snapshot().local.count}`);
        intents.push({ intent, origin });
      },
    });
    core.accept(
      tree([
        button({
          onPress: {
            type: "action",
            name: "tasks.claim",
            args: { id: "t1" },
            local: [
              { key: "expanded", value: true },
              { key: "count", value: 1 },
              { key: "count", value: 2 },
            ],
          },
        }),
        row("details", { when: { $path: "local.expanded" } }),
      ]),
    );
    expect(ids(core.snapshot().root)).toEqual(["root/b"]);
    let notifications = 0;
    core.subscribe(() => {
      notifications++;
      order.push(`sub:${core.snapshot().local.expanded}:${core.snapshot().local.count}`);
    });
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(notifications).toBe(1);
    expect(order).toEqual(["sub:true:2", "intent:true:2"]);
    expect(ids(core.snapshot().root)).toEqual(["root/b", "root/details"]);
    expect(intents).toEqual([
      {
        intent: { type: "action", name: "tasks.claim", args: { id: "t1" } },
        origin: { surfaceId: "s", revision: 1, nodeId: "root/b", event: "onPress", intentId: expect.any(String) },
      },
    ]);
    expect("local" in (intents[0]?.intent ?? {})).toBe(false);
  });

  test("until_revision_write_is_undone_by_the_next_accepted_revision", () => {
    const { core } = open();
    const save = button({
      onPress: {
        type: "action",
        name: "tasks.claim",
        args: { id: "t1" },
        local: [{ key: "expanded", value: true, until: "revision" }],
      },
    });
    const rev1 = tree([save, row("saving", { when: { $path: "local.expanded" } })], { revision: 1 });
    core.accept(rev1);
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(core.snapshot().local.expanded).toBe(true);
    expect(ids(core.snapshot().root)).toEqual(["root/b", "root/saving"]);

    // Identical repeated tree object does not revert.
    core.accept(rev1);
    expect(core.snapshot().local.expanded).toBe(true);

    // Rejected arrival is not a revision: revert survives it.
    expect(core.accept({ ...rev1, format: "other", revision: 2 }).ok).toBe(false);
    expect(core.snapshot().local.expanded).toBe(true);

    // Stale arrival is not a revision: revert survives it.
    expect(core.accept(tree([save], { revision: 0 })).ok).toBe(false);
    expect(core.snapshot().local.expanded).toBe(true);

    // Next accepted revision of the same surfaceId undoes the temporary write.
    core.accept(tree([save, row("saving", { when: { $path: "local.expanded" } })], { revision: 2 }));
    expect(core.snapshot().local.expanded).toBe(false);
    expect(ids(core.snapshot().root)).toEqual(["root/b"]);
  });

  test("permanent_write_supersedes_until_revision_and_earliest_pre_write_is_kept", () => {
    const { core } = open();
    const first = button({
      onPress: {
        type: "action",
        name: "tasks.claim",
        args: { id: "t1" },
        local: [
          { key: "count", value: 1, until: "revision" },
          { key: "expanded", value: true, until: "revision" },
        ],
      },
    });
    const second = {
      ...button({
        onPress: {
          type: "action",
          name: "tasks.claim",
          args: { id: "t2" },
          local: [{ key: "count", value: 2, until: "revision" }],
        },
      }),
      id: "root/b2",
    };
    core.accept(tree([first, second, field], { revision: 1 }));
    // Two until:"revision" writes to `count`: earliest pre-write (0) is preserved.
    core.snapshot().root?.items[0]?.emit("onPress");
    core.snapshot().root?.items[1]?.emit("onPress");
    expect(core.snapshot().local).toEqual({ q: "", expanded: true, count: 2 });

    // A permanent write to `expanded` supersedes its pending revert.
    const permanent = {
      ...button({
        onPress: {
          type: "setState",
          key: "selected",
          value: "x",
          local: [{ key: "expanded", value: true }],
        },
      }),
      id: "root/b3",
    };
    core.accept(tree([first, second, permanent, field], { revision: 2 }));
    expect(core.snapshot().local).toEqual({ q: "", expanded: false, count: 0 });
    core.snapshot().root?.items[0]?.emit("onPress");
    core.snapshot().root?.items[2]?.emit("onPress");
    core.accept(tree([first, second, permanent, field], { revision: 3 }));
    expect(core.snapshot().local).toEqual({ q: "", expanded: true, count: 0 });
  });

  test("unconfirmed_intent_writes_nothing", async () => {
    let release: (approved: boolean) => void = () => undefined;
    const { core, intents } = open({
      validator: confirming,
      confirm: () =>
        new Promise<boolean>((resolve) => {
          release = resolve;
        }),
    });
    const detach = core.attach();
    const escalate = button({
      onPress: {
        type: "action",
        name: "tasks.escalate",
        args: { id: "t1", reason: "r" },
        local: [{ key: "expanded", value: true, until: "revision" }],
      },
    });
    core.accept(tree([escalate], { revision: 1 }));
    const first = core.snapshot().root?.items[0]?.emit("onPress");
    // Before confirmation resolves, nothing is written yet.
    expect(core.snapshot().local.expanded).toBe(false);
    // Refused confirmation writes nothing and raises nothing.
    release(false);
    await first;
    expect(core.snapshot().local.expanded).toBe(false);
    expect(intents).toEqual([]);

    // Unmounted before confirmation resolves: dropped, writes nothing.
    const second = core.snapshot().root?.items[0]?.emit("onPress");
    detach();
    release(true);
    await second;
    expect(core.snapshot().local.expanded).toBe(false);
    expect(intents).toEqual([]);

    // Approved while mounted: writes local state before calling onIntent.
    const reattach = core.attach();
    const third = core.snapshot().root?.items[0]?.emit("onPress");
    expect(core.snapshot().local.expanded).toBe(false);
    release(true);
    await third;
    reattach();
    expect(core.snapshot().local.expanded).toBe(true);
    expect(intents).toHaveLength(1);
    expect("local" in (intents[0]?.intent ?? {})).toBe(false);
  });

  test("failed_local_write_on_intent_throws_mutates_nothing_and_raises_nothing", () => {
    const seen: SurfaceEvent[] = [];
    const { core, intents } = open({ onEvent: (event) => void seen.push(event) });
    // Bypass validator with a textField carrying an oversized string to test runtime local schema check on emit.
    core.accept(
      tree([
        {
          id: "root/f",
          kind: "textField",
          props: { label: "Filter" },
          events: {
            onChange: {
              type: "setState",
              key: "selected",
              local: [{ key: "expanded", value: true }, { key: "q" }],
            },
          },
        },
      ]),
    );
    expect(() => core.snapshot().root?.items[0]?.emit("onChange", "x".repeat(65))).toThrow("Invalid event value");
    expect(core.snapshot().local).toEqual({ q: "", expanded: false, count: 0 });
    expect(intents).toEqual([]);
    expect(seen).toEqual([{ type: "emit-rejected", nodeId: "root/f", event: "onChange", reason: "invalid-local" }]);
  });
});

describe("emit queue", () => {
  const check = (id: string, args: Record<string, Json> = { id: "t1" }): UiNode => ({
    id,
    kind: "button",
    props: { label: "Go" },
    events: { onPress: { type: "action", name: "tasks.claim", args } },
  });
  /** A host whose `onIntent` answers each intent only when the test says so. */
  function slow(extra: Partial<SurfaceCoreOptions> = {}) {
    const sent: { intent: Intent; origin: IntentOrigin; answer: () => void }[] = [];
    const seen: SurfaceEvent[] = [];
    const core = createSurfaceCore({
      catalog,
      validator,
      onIntent: (intent, origin) => new Promise<void>((answer) => void sent.push({ intent, origin, answer })),
      onEvent: (event) => void seen.push(event),
      ...extra,
    });
    const press = (id = "root/a") => drawnItem(core.snapshot().root, id)?.emit("onPress");
    return { core, sent, seen, press };
  }
  const drawnItem = (root: NodeContext | undefined, id: string) => root?.items.find((item) => item.id === id);
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  test("second_emit_waits_and_is_sent_with_the_new_revision", async () => {
    const { core, sent, press } = slow();
    core.accept(tree([check("root/a"), check("root/b")]));
    press("root/a");
    const second = press("root/b");
    expect(sent).toHaveLength(1);
    // The answering frame arrives before the host's promise settles (the transport contract).
    core.accept(tree([check("root/a"), check("root/b")], { revision: 2 }));
    sent[0]?.answer();
    await flush();
    expect(sent).toHaveLength(2);
    expect(sent[1]?.origin).toMatchObject({ surfaceId: "s", revision: 2, nodeId: "root/b", event: "onPress" });
    sent[1]?.answer();
    await expect(second).resolves.toBeUndefined();
  });

  test("held_emit_keeps_its_intent_id", async () => {
    let n = 0;
    const { core, sent, press } = slow({ intentId: () => `id-${String(++n).padStart(14, "0")}` });
    core.accept(tree([check("root/a"), check("root/b")]));
    press("root/a");
    press("root/b");
    core.accept(tree([check("root/a"), check("root/b")], { revision: 2 }));
    sent[0]?.answer();
    await flush();
    expect(n).toBe(2);
    expect(sent.map((item) => item.origin.intentId)).toEqual(["id-00000000000001", "id-00000000000002"]);
  });

  test("held_emit_whose_node_vanished_is_dropped_and_reported", async () => {
    const { core, sent, seen, press } = slow();
    core.accept(tree([check("root/a"), check("root/b")]));
    press("root/a");
    const second = press("root/b");
    core.accept(tree([check("root/a")], { revision: 2 }));
    sent[0]?.answer();
    await expect(second).resolves.toBeUndefined();
    expect(sent).toHaveLength(1);
    expect(seen).toEqual([{ type: "emit-dropped", nodeId: "root/b", event: "onPress", reason: "not-offered" }]);
  });

  test("held_emit_whose_offered_intent_changed_is_dropped", async () => {
    const { core, sent, seen, press } = slow();
    core.accept(tree([check("root/a", { id: "on" })]));
    press();
    const second = press();
    // The toggle's offer flipped: pressing it again now means the opposite.
    core.accept(tree([check("root/a", { id: "off" })], { revision: 2 }));
    sent[0]?.answer();
    await second;
    expect(sent).toHaveLength(1);
    expect(seen).toEqual([{ type: "emit-dropped", nodeId: "root/a", event: "onPress", reason: "not-offered" }]);
  });

  test("held_emit_on_a_replaced_or_unmounted_surface_is_dropped", async () => {
    const replaced = slow();
    replaced.core.accept(tree([check("root/a")]));
    replaced.press();
    const second = replaced.press();
    replaced.core.accept(tree([check("root/a")], { surfaceId: "other" }));
    replaced.sent[0]?.answer();
    await second;
    expect(replaced.seen).toEqual([
      { type: "emit-dropped", nodeId: "root/a", event: "onPress", reason: "surface-replaced" },
    ]);
    const gone = slow();
    const detach = gone.core.attach();
    gone.core.accept(tree([check("root/a")]));
    gone.press();
    const held = gone.press();
    detach();
    gone.sent[0]?.answer();
    await held;
    expect(gone.sent).toHaveLength(1);
    expect(gone.seen).toEqual([{ type: "emit-dropped", nodeId: "root/a", event: "onPress", reason: "unmounted" }]);
  });

  test("queue_overflow_drops_with_queue_full", async () => {
    const { core, sent, seen, press } = slow();
    core.accept(tree([check("root/a")]));
    press();
    const held = Array.from({ length: 16 }, () => press());
    expect(press()).toBeUndefined();
    expect(seen).toEqual([{ type: "emit-dropped", nodeId: "root/a", event: "onPress", reason: "queue-full" }]);
    // Each held emit is sent in order, one at a time.
    for (let i = 0; i < 16; i++) {
      sent[i]?.answer();
      await flush();
    }
    sent[16]?.answer();
    await Promise.all(held);
    expect(sent).toHaveLength(17);
  });

  test("on_intent_without_a_promise_sends_at_once", () => {
    const { core, intents } = open();
    core.accept(tree([check("root/a")]));
    for (let i = 0; i < 3; i++) core.snapshot().root?.items[0]?.emit("onPress");
    expect(intents).toHaveLength(3);
  });

  test("queue_off_sends_every_emit_at_once", () => {
    const { core, sent, press } = slow({ emitQueue: 0 });
    core.accept(tree([check("root/a")]));
    press();
    press();
    expect(sent).toHaveLength(2);
    expect(() => slow({ emitQueue: 17 })).toThrow(RangeError);
    expect(() => slow({ emitQueue: 1.5 })).toThrow(RangeError);
  });

  test("a_rejected_emit_releases_the_queue", async () => {
    let calls = 0;
    const { core, press } = slow({
      onIntent: () => (++calls === 1 ? Promise.reject(new Error("down")) : undefined),
    });
    core.accept(tree([check("root/a")]));
    press();
    await press();
    expect(calls).toBe(2);
  });

  test("confirmation_and_local_writes_run_when_the_user_acts", async () => {
    const confirmed: Intent[] = [];
    const { core, sent, press } = slow({
      validator: confirming,
      confirm: async (intent) => {
        confirmed.push(intent);
        return true;
      },
    });
    core.attach();
    const escalate: UiNode = {
      id: "root/e",
      kind: "button",
      props: { label: "E" },
      events: {
        onPress: {
          type: "action",
          name: "tasks.escalate",
          args: { id: "t1", reason: "r" },
          local: [{ key: "expanded", value: true }],
        },
      },
    };
    core.accept(tree([check("root/a"), escalate]));
    press();
    const second = press("root/e");
    await flush();
    expect(confirmed).toHaveLength(1);
    expect(core.snapshot().local.expanded).toBe(true);
    expect(sent).toHaveLength(1);
    sent[0]?.answer();
    await flush();
    expect(sent[1]?.origin).toMatchObject({ nodeId: "root/e", confirmed: true });
    sent[1]?.answer();
    await second;
  });
});

describe("event rates", () => {
  // The proof catalog with a debounced text field and a throttled select.
  const ratedJson = {
    ...catalogJson,
    definitions: catalogJson.definitions.map((definition) =>
      definition.kind === "textField"
        ? {
            ...definition,
            events: { ...definition.events, onChange: { ...definition.events.onChange, debounceMs: 250 } },
          }
        : definition.kind === "select"
          ? { ...definition, events: { onChange: { ...definition.events.onChange, throttleMs: 100 } } }
          : definition,
    ),
  };
  const ratedChecked = validateCatalog(ratedJson);
  if (!ratedChecked.ok) throw new Error("rated catalog");
  const rated = ratedChecked.value;
  const ratedValidator = compileValidator({ catalog: ratedJson, capabilities, manifest });
  const ratedConfirming = compileValidator({
    catalog: ratedJson,
    capabilities: {
      ...capabilities,
      actions: {
        ...capabilities.actions,
        "tasks.escalate": { ...capabilities.actions["tasks.escalate"], confirm: true },
      },
    },
    manifest,
  });
  const typed = (events: NonNullable<UiNode["events"]>): UiNode => ({
    id: "root/field",
    kind: "textField",
    props: { label: "Filter" },
    events,
  });
  const picker: UiNode = {
    id: "root/picker",
    kind: "select",
    props: { label: "View", options: [{ value: "x", label: "X" }] },
    events: { onChange: { type: "setState", key: "selected" } },
  };
  /** Timers the test runs by hand. */
  function fakeTimers() {
    const due = new Set<{ run: () => void; ms: number }>();
    return {
      due,
      timers: {
        setTimeout: (run: () => void, ms: number) => {
          const entry = { run, ms };
          due.add(entry);
          return entry;
        },
        clearTimeout: (handle: unknown) => void due.delete(handle as { run: () => void; ms: number }),
      },
      /** Runs every timer due now; timers they set wait for the next call. */
      elapse() {
        const now = [...due];
        due.clear();
        for (const entry of now) entry.run();
      },
    };
  }
  function rig(extra: Partial<SurfaceCoreOptions> = {}) {
    const clock = fakeTimers();
    const intents: { intent: Intent; origin: IntentOrigin }[] = [];
    const seen: SurfaceEvent[] = [];
    let n = 0;
    const core = createSurfaceCore({
      catalog: rated,
      validator: ratedValidator,
      onIntent: (intent, origin) => void intents.push({ intent, origin }),
      onEvent: (event) => void seen.push(event),
      intentId: () => `id-${String(++n).padStart(14, "0")}`,
      timers: clock.timers,
      ...extra,
    });
    const item = (id: string) => core.snapshot().root?.items.find((entry) => entry.id === id);
    return { core, clock, intents, seen, item };
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  test("debounced_event_sends_one_intent_per_pause", async () => {
    const { core, clock, intents, item } = rig();
    core.accept(tree([typed({ onChange: { type: "setState", key: "selected" } })]));
    const acts = ["a", "ab", "abc"].map((value) => item("root/field")?.emit("onChange", value));
    expect(intents).toEqual([]);
    expect(clock.due.size).toBe(1);
    expect([...clock.due][0]?.ms).toBe(250);
    clock.elapse();
    expect(intents.map((entry) => entry.intent)).toEqual([{ type: "setState", key: "selected", value: "abc" }]);
    // The send keeps the id minted for the act that supplied its value.
    expect(intents[0]?.origin.intentId).toBe("id-00000000000003");
    await Promise.all(acts);
    item("root/field")?.emit("onChange", "abcd");
    clock.elapse();
    expect(intents.map((entry) => entry.intent.type === "setState" && entry.intent.value)).toEqual(["abc", "abcd"]);
    expect(clock.due.size).toBe(0);
  });

  test("throttled_event_sends_first_and_last_per_window", () => {
    const { core, clock, intents, item } = rig();
    core.accept(tree([picker]));
    const value = () => intents.map((entry) => entry.intent.type === "setState" && entry.intent.value);
    item("root/picker")?.emit("onChange", "x");
    expect(value()).toEqual(["x"]);
    item("root/picker")?.emit("onChange", "y");
    item("root/picker")?.emit("onChange", "z");
    expect(value()).toEqual(["x"]);
    clock.elapse();
    expect(value()).toEqual(["x", "z"]);
    // The window stays open after a trailing send, and closes when one passes with no act.
    expect(clock.due.size).toBe(1);
    clock.elapse();
    expect(clock.due.size).toBe(0);
    item("root/picker")?.emit("onChange", "w");
    expect(value()).toEqual(["x", "z", "w"]);
  });

  test("local_writes_are_never_delayed", () => {
    const { core, clock, intents, item } = rig();
    core.accept(tree([typed({ onChange: { type: "setLocal", key: "q" } })]));
    item("root/field")?.emit("onChange", "now");
    expect(core.snapshot().local.q).toBe("now");
    expect(clock.due.size).toBe(0);
    core.accept(
      tree([typed({ onChange: { type: "setState", key: "selected", local: [{ key: "count", value: 1 }] } })], {
        revision: 2,
      }),
    );
    item("root/field")?.emit("onChange", "later");
    expect(core.snapshot().local.count).toBe(1);
    expect(intents).toEqual([]);
    clock.elapse();
    expect(intents).toHaveLength(1);
  });

  test("detach_drops_a_pending_send_and_reports_it", async () => {
    const { core, clock, intents, seen, item } = rig();
    const detach = core.attach();
    core.accept(tree([typed({ onChange: { type: "setState", key: "selected" } })]));
    const act = item("root/field")?.emit("onChange", "gone");
    detach();
    expect(clock.due.size).toBe(0);
    clock.elapse();
    await expect(act).resolves.toBeUndefined();
    expect(intents).toEqual([]);
    expect(seen).toEqual([{ type: "emit-dropped", nodeId: "root/field", event: "onChange", reason: "unmounted" }]);
  });

  test("delayed_send_is_confirmed_when_it_fires", async () => {
    const asked: Intent[] = [];
    const { core, clock, intents, item } = rig({
      validator: ratedConfirming,
      confirm: async (intent) => {
        asked.push(intent);
        return true;
      },
    });
    core.attach();
    core.accept(
      tree([typed({ onChange: { type: "action", name: "tasks.escalate", args: { id: "t1" }, bind: "reason" } })]),
    );
    item("root/field")?.emit("onChange", "r");
    item("root/field")?.emit("onChange", "re");
    expect(asked).toEqual([]);
    clock.elapse();
    await flush();
    expect(asked).toHaveLength(1);
    expect(intents[0]?.intent).toEqual({ type: "action", name: "tasks.escalate", args: { id: "t1", reason: "re" } });
    expect(intents[0]?.origin).toMatchObject({ intentId: "id-00000000000002", confirmed: true });
  });

  test("delayed_send_is_raised_from_the_tree_accepted_by_then", () => {
    const { core, clock, intents, seen, item } = rig();
    core.accept(tree([typed({ onChange: { type: "setState", key: "selected" } })]));
    item("root/field")?.emit("onChange", "kept");
    core.accept(tree([typed({ onChange: { type: "setState", key: "selected" } })], { revision: 2 }));
    clock.elapse();
    expect(intents[0]?.origin.revision).toBe(2);
    item("root/field")?.emit("onChange", "lost");
    core.accept(tree([], { revision: 3 }));
    clock.elapse();
    expect(intents).toHaveLength(1);
    expect(seen).toEqual([{ type: "emit-dropped", nodeId: "root/field", event: "onChange", reason: "not-offered" }]);
  });

  test("a_core_without_timers_sends_a_rated_event_at_once", () => {
    const { core, intents, item } = rig({ timers: undefined });
    core.accept(tree([typed({ onChange: { type: "setState", key: "selected" } })]));
    item("root/field")?.emit("onChange", "a");
    item("root/field")?.emit("onChange", "ab");
    expect(intents).toHaveLength(2);
  });
});

describe("observability events", () => {
  const button = (events: NonNullable<UiNode["events"]>): UiNode => ({
    id: "root/b",
    kind: "button",
    props: { label: "Go" },
    events,
  });
  const claim = { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } } as const;
  function watch(extra: Partial<SurfaceCoreOptions> = {}) {
    const seen: SurfaceEvent[] = [];
    const opened = open({ onEvent: (event) => void seen.push(event), ...extra });
    return { ...opened, seen };
  }

  test("arrival_rejected_event_carries_errors", () => {
    const { core, seen } = watch();
    core.accept({ nope: true });
    expect(seen).toHaveLength(1);
    const [event] = seen;
    expect(event?.type).toBe("arrival-rejected");
    expect(event && "surfaceId" in event).toBe(false);
    expect(event?.type === "arrival-rejected" && event.errors.length).toBeGreaterThan(0);
    // The surface on screen is named once there is one, and the same input reports once.
    core.accept(tree(rows()));
    const bad = { ...tree(rows()), format: "other" };
    core.accept(bad);
    core.accept(bad);
    expect(seen).toHaveLength(2);
    expect(seen[1]).toMatchObject({ type: "arrival-rejected", surfaceId: "s" });
  });

  test("stale_revision_event_names_both_revisions", () => {
    const { core, seen } = watch();
    core.accept(tree(rows(), { revision: 5 }));
    core.accept(tree(rows(), { revision: 4 }));
    expect(seen).toEqual([{ type: "stale-revision", surfaceId: "s", revision: 4, current: 5 }]);
  });

  test("emit_rejected_event_names_node_event_and_reason", () => {
    const { core, seen } = watch();
    core.accept(tree([button(claim), field]));
    expect(() => core.snapshot().root?.items[0]?.emit("onPress", "x")).toThrow("Invalid event value");
    expect(() => core.snapshot().root?.items[1]?.emit("onChange", "x".repeat(200))).toThrow("Invalid event value");
    expect(seen).toEqual([
      { type: "emit-rejected", nodeId: "root/b", event: "onPress", reason: "invalid-value" },
      { type: "emit-rejected", nodeId: "root/field", event: "onChange", reason: "invalid-local" },
    ]);
  });

  test("implementation_failed_event_names_node", () => {
    const { core, seen } = watch();
    core.accept(tree(rows()));
    const node = core.snapshot().root?.items[0]?.node;
    if (!node) throw new Error("no node");
    core.fail(node);
    expect(seen).toEqual([{ type: "implementation-failed", nodeId: "root/field", kind: "textField" }]);
  });

  test("binding_failed_event_names_node_and_prop_once_per_change", () => {
    const { core, seen } = watch();
    const bad: UiNode = {
      id: "root/bound",
      kind: "textField",
      props: { label: "F" },
      bind: { maxLength: { $len: { $path: "local.q" } } },
    };
    core.accept(tree([field, bad]));
    core.accept(tree([field, bad], { revision: 2 }));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ type: "binding-failed", nodeId: "root/bound", prop: "maxLength" });
    core.snapshot().root?.items[0]?.emit("onChange", "abc");
    expect(seen).toHaveLength(1);
    core.snapshot().root?.items[0]?.emit("onChange", "");
    expect(seen).toHaveLength(2);
    const failing: UiNode = { ...row("a"), when: { $eq: [{ $div: [1, { $path: "local.count" }] }, 1] } };
    core.accept(tree([failing], { revision: 3 }));
    const last = seen.at(-1);
    expect(last).toMatchObject({ type: "binding-failed", nodeId: "root/a" });
    expect(last && "prop" in last).toBe(false);
  });

  test("confirm_dropped_event_for_single_flight_and_unmount", async () => {
    let release: (approved: boolean) => void = () => undefined;
    const { core, seen } = watch({
      validator: confirming,
      confirm: () =>
        new Promise<boolean>((resolve) => {
          release = resolve;
        }),
    });
    const detach = core.attach();
    core.accept(
      tree([button({ onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" } } })]),
    );
    const item = core.snapshot().root?.items[0];
    const first = item?.emit("onPress");
    item?.emit("onPress");
    expect(seen).toEqual([{ type: "confirm-dropped", nodeId: "root/b" }]);
    detach();
    release(true);
    await first;
    expect(seen).toEqual([
      { type: "confirm-dropped", nodeId: "root/b" },
      { type: "confirm-dropped", nodeId: "root/b" },
    ]);
  });

  test("on_intent_sync_throw_raises_intent_failed", async () => {
    const { core, seen } = watch({
      onIntent: () => {
        throw new Error("host down");
      },
    });
    core.accept(tree([button(claim)]));
    expect(() => core.snapshot().root?.items[0]?.emit("onPress")).not.toThrow();
    expect(seen).toEqual([{ type: "intent-failed", nodeId: "root/b", event: "onPress" }]);
    // A rejected promise on the direct path is reported too, and `emit`'s promise resolves.
    const rejecting = watch({ onIntent: () => Promise.reject(new Error("host down")) });
    rejecting.core.accept(tree([button(claim)]));
    await rejecting.core.snapshot().root?.items[0]?.emit("onPress");
    expect(rejecting.seen).toEqual([{ type: "intent-failed", nodeId: "root/b", event: "onPress" }]);
  });

  test("on_intent_rejection_raises_intent_failed_after_confirm", async () => {
    const escalate = { onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" } } } as const;
    for (const onIntent of [
      () => Promise.reject(new Error("host down")),
      () => {
        throw new Error("host down");
      },
    ]) {
      const { core, seen } = watch({ validator: confirming, confirm: async () => true, onIntent });
      const detach = core.attach();
      core.accept(tree([button(escalate)]));
      await expect(core.snapshot().root?.items[0]?.emit("onPress")).resolves.toBeUndefined();
      expect(seen).toEqual([{ type: "intent-failed", nodeId: "root/b", event: "onPress" }]);
      detach();
    }
  });

  test("intent_failed_carries_no_values", async () => {
    const secret = "s3cret-user-data";
    const { core, seen } = watch({ onIntent: () => Promise.reject(new Error(secret)) });
    core.accept(tree([button({ onPress: { type: "action", name: "tasks.claim", args: { id: secret } } })]));
    await core.snapshot().root?.items[0]?.emit("onPress");
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0] ?? {}).sort()).toEqual(["event", "nodeId", "type"]);
    expect(Object.isFrozen(seen[0])).toBe(true);
    expect(JSON.stringify(seen)).not.toContain(secret);
  });

  test("successful_intent_raises_no_event", async () => {
    const { core, seen } = watch({ onIntent: async () => undefined });
    core.accept(tree([button(claim)]));
    await core.snapshot().root?.items[0]?.emit("onPress");
    expect(seen).toEqual([]);
  });

  test("events_are_frozen_and_the_union_is_what_the_core_reports", () => {
    const { core, seen } = watch();
    core.accept({ nope: true });
    expect(Object.isFrozen(seen[0])).toBe(true);
    expect(Object.isFrozen((seen[0] as { errors: unknown }).errors)).toBe(true);
  });

  test("throwing_onEvent_contained", async () => {
    const { core, intents } = open({
      onEvent: () => {
        throw new Error("logger down");
      },
    });
    expect(() => core.accept({ nope: true })).not.toThrow();
    core.accept(tree([button(claim)]));
    expect(core.snapshot().valid).toBe(true);
    expect(() => core.snapshot().root?.items[0]?.emit("onPress", "x")).toThrow("Invalid event value");
    core.snapshot().root?.items[0]?.emit("onPress");
    expect(intents).toHaveLength(1);
    const rejecting = open({ onEvent: () => Promise.reject(new Error("async logger down")) });
    rejecting.core.accept({ nope: true });
    await Promise.resolve();
  });

  test("events_carry_no_prop_values", () => {
    const secret = "s3cret-user-data";
    const { core, seen } = watch();
    // An invalid arrival, a failing binding, a rejected emit and a stale revision, each with a secret in play.
    core.accept(tree([{ ...row("x"), props: { text: secret, extra: secret } }], { revision: 9 }));
    core.accept(
      tree(
        [
          {
            id: "root/f",
            kind: "textField",
            props: { label: secret },
            bind: { maxLength: { $len: { $path: "local.q" } } },
          },
        ],
        {
          revision: 10,
        },
      ),
    );
    core.accept(tree([button(claim)], { revision: 11 }));
    try {
      core.snapshot().root?.items[0]?.emit("onPress", secret);
    } catch {
      // Expected: a carries mismatch.
    }
    core.accept(tree([row(secret)], { revision: 1 }));
    expect(seen.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(seen)).not.toContain(secret);
  });

  test("no_allocation_without_onEvent", async () => {
    const types = new Set([
      "arrival-rejected",
      "stale-revision",
      "emit-rejected",
      "implementation-failed",
      "binding-failed",
      "confirm-dropped",
      "intent-failed",
      "emit-dropped",
    ]);
    const frozen: unknown[] = [];
    const freeze = Object.freeze;
    Object.freeze = ((value: unknown) => {
      frozen.push(value);
      return freeze(value as object);
    }) as typeof Object.freeze;
    try {
      let release: (approved: boolean) => void = () => undefined;
      const { core } = open({
        validator: confirming,
        onIntent: () => Promise.reject(new Error("host down")),
        confirm: () =>
          new Promise<boolean>((resolve) => {
            release = resolve;
          }),
      });
      const detach = core.attach();
      core.accept({ nope: true });
      core.accept(tree([button(claim), field], { revision: 5 }));
      core.accept(tree([button(claim)], { revision: 4 }));
      core.accept(
        tree(
          [
            button(claim),
            {
              id: "root/f",
              kind: "textField",
              props: { label: "F" },
              bind: { maxLength: { $len: { $path: "local.q" } } },
            },
            {
              ...button({ onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" } } }),
              id: "root/e",
            },
          ],
          { revision: 6 },
        ),
      );
      const items = core.snapshot().root?.items ?? [];
      expect(() => items[0]?.emit("onPress", "x")).toThrow();
      // The second press is held behind the first, then dropped once the surface has unmounted.
      const first = items[0]?.emit("onPress");
      const held = items[0]?.emit("onPress");
      const node = items[1]?.node;
      if (node) core.fail(node);
      const pending = items[2]?.emit("onPress");
      items[2]?.emit("onPress");
      detach();
      release(true);
      await Promise.all([pending, first, held]);
    } finally {
      Object.freeze = freeze;
    }
    expect(frozen.filter((value) => types.has((value as { type?: string } | null)?.type ?? ""))).toEqual([]);
  });
});

describe("context build", () => {
  test("a_node_without_events_or_style_shares_the_empty_values", () => {
    const { core } = open();
    const result = core.accept(tree([row("a"), row("b")]));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const [a, b] = result.value.root?.items ?? [];
    expect(a?.events).toEqual({});
    expect(a?.style).toEqual({});
    expect(a?.events).toBe(b?.events as NodeContext["events"]);
    expect(a?.style).toBe(b?.style as NodeContext["style"]);
    expect(Object.isFrozen(a?.events)).toBe(true);
    expect(Object.isFrozen(a?.style)).toBe(true);
  });

  test("a_node_without_events_or_handles_shares_emit_and_resource", () => {
    const seen: unknown[] = [];
    const { core, intents } = open({ onEvent: (event) => void seen.push(event) });
    const result = core.accept(tree([row("a"), row("b"), field]));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const [a, b, input] = result.value.root?.items ?? [];
    expect(a?.emit).toBe(b?.emit as NodeContext["emit"]);
    expect(a?.resource).toBe(b?.resource as NodeContext["resource"]);
    // A node with events keeps its own `emit`; another kind gets its own shared `resource`.
    expect(input?.emit).not.toBe(a?.emit as NodeContext["emit"]);
    expect(input?.resource).not.toBe(a?.resource as NodeContext["resource"]);
    expect(a?.emit("onPress", undefined)).toBeUndefined();
    expect(intents).toEqual([]);
    expect(seen).toEqual([]);
    expect(() => a?.resource("text")).toThrow(
      expect.objectContaining({
        name: "RendererError",
        errors: [{ kind: "unknown-name", pointer: "/props/text", message: "Not a handle prop of text: text" }],
      }),
    );
  });

  test("nodes_with_events_of_one_kind_share_their_metas", () => {
    const { core } = open({ validator: confirming });
    const press = (name: string): UiNode => ({
      id: `root/${name}`,
      kind: "button",
      props: { label: name },
      events: { onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" } } },
    });
    const result = core.accept(tree([press("a"), press("b"), field]));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const [a, b, input] = result.value.root?.items ?? [];
    expect(a?.events).toEqual({ onPress: { type: "action", confirm: true, irreversible: true } });
    expect(a?.events).not.toBe(b?.events as NodeContext["events"]);
    expect(a?.events.onPress).toBe(b?.events.onPress as NonNullable<NodeContext["events"][string]>);
    expect(input?.events).toEqual({ onChange: { type: "setLocal", confirm: false, irreversible: false } });
    expect(Object.isFrozen(a?.events.onPress)).toBe(true);
  });

  test("slot_returns_the_same_classes_as_before_for_every_kind_variant_and_axis", () => {
    const axesChecked = validateCatalog(axesCatalogJson);
    if (!axesChecked.ok) throw new Error("axes catalog");
    const axesCatalog = axesChecked.value;
    const sample: Record<string, Json> = {
      label: "L",
      text: "T",
      level: 1,
      name: "n",
      src: "/a",
      alt: "A",
      href: "/a",
      options: [],
      value: "v",
    };
    // Every kind declares `width` and `grow`; responsive values add `lf_r_width lf_r_grow` to the root slot.
    const style = { width: { base: "fill", "bp.md": "size.rail" }, grow: { base: 1 } } as const;
    const required = (kind: string) =>
      Object.fromEntries(
        (axesCatalog.definitions.find((each) => each.kind === kind)?.props.required ?? []).map((prop) => [
          prop,
          sample[prop] ?? null,
        ]),
      );
    const nodes: UiNode[] = [];
    for (const definition of axesCatalog.definitions) {
      const axes = Object.keys(definition.axes ?? {});
      // A kind with a children list (`menu`, `tabs`) needs one child of the listed kind.
      const listed = Array.isArray(definition.children) ? definition.children[0]?.kind : undefined;
      for (const variant of definition.variants)
        for (const values of axisCombinations(definition))
          for (const styled of [false, true]) {
            const id = `root/${definition.kind}-${variant}-${values.join("-")}-${styled}`;
            nodes.push({
              id,
              kind: definition.kind,
              ...(variant === definition.defaultVariant ? {} : { variant }),
              props: {
                ...required(definition.kind),
                ...Object.fromEntries(axes.map((axis, i) => [axis, values[i] as string])),
              },
              ...(styled ? { style } : {}),
              ...(listed ? { children: [{ id: `${id}/child`, kind: listed, props: required(listed) }] } : {}),
            });
          }
    }
    const axesValidator = compileValidator({ catalog: axesCatalogJson, capabilities, manifest });
    const core = createSurfaceCore({ catalog: axesCatalog, validator: axesValidator, onIntent: () => {} });
    const result = core.accept(tree(nodes));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const all = (context: NodeContext): NodeContext[] => [context, ...context.items.flatMap(all)];
    const items = (result.value.root?.items ?? []).flatMap(all);
    expect(items.length).toBeGreaterThan(nodes.length);
    expect(items.some((item) => item.kind === "button" && item.props.tone === "critical")).toBe(true);
    const projected = styleDeclarations(style, axesCatalog).classes;
    expect(projected).toHaveLength(2);
    for (const item of items) {
      const definition = axesCatalog.definitions.find((each) => each.kind === item.kind);
      if (!definition) throw new Error(item.kind);
      const values = Object.entries(definition.axes ?? {}).map(([axis, { default: fallback }]) =>
        typeof item.props[axis] === "string" ? (item.props[axis] as string) : fallback,
      );
      for (const name of definition.slots)
        for (const _twice of [0, 1]) {
          const recipe = slotClass(item.kind, item.variant ?? definition.defaultVariant, name, values);
          const extra = name === "root" && item.node.style ? projected : [];
          expect(item.slot(name)).toBe([recipe, ...extra].join(" "));
        }
      expect(() => item.slot("nope")).toThrow(`Undeclared slot: ${item.kind}.nope`);
    }
  });

  test("an_invalid_style_value_still_throws_at_the_projection", () => {
    // The validator accepts the tree; its style is changed afterwards, so only law 3's check at the projection
    // stands between the value and the drawn style.
    const accepted = validator.validateTree(tree([row("a", { style: { padding: "space.2" } })]));
    if (!accepted.ok) throw new Error(JSON.stringify(accepted.errors));
    const node = accepted.value.root.children?.[0] as { style: Record<string, unknown> };
    node.style.padding = "red";
    const { core } = open();
    expect(() => core.accept(accepted.value)).toThrow("/style/padding");
  });
});

describe("responsive answer", () => {
  test("a_responsive_value_under_a_hidden_node_still_counts", () => {
    // `surfaceAttributes` walks the whole tree, so the core's answer covers nodes a `when` hides, not drawn contexts.
    const identity = { id: "certified", version: "1.0.0" };
    const hidden = row("group/hidden", {
      when: { $path: "local.expanded" },
      style: { position: { base: "static", "bp.md": "sticky" } },
    });
    const group: UiNode = { id: "root/group", kind: "stack", props: {}, children: [hidden] };
    const first = validator.validateTree(tree([row("a"), group]));
    if (!first.ok) throw new Error(JSON.stringify(first.errors));
    const { core } = open();
    expect(core.accept(first.value).ok).toBe(true);
    // A patch to a sibling: the hidden node's group is skipped by identity and still counts.
    const next = validatePatched(
      first.value,
      {
        format: "liveframe/tree-patch/1",
        catalogId: catalog.catalogId,
        surfaceId: "s",
        base: 1,
        revision: 2,
        ops: [{ op: "set", id: "root/a", kind: "text", props: { text: "A" } }],
      },
      validator,
    );
    if (!next.ok) throw new Error(JSON.stringify(next.errors));
    const accepted = core.accept(next.value);
    if (!accepted.ok) throw new Error("accepted");
    const drawn = accepted.value.tree as UiTree;
    expect(accepted.value.root?.items.map((item) => item.id)).toEqual(["root/a", "root/group"]);
    expect(accepted.value.root?.items[1]?.items).toEqual([]);
    // Counted after acceptance: the answer is the core's, so `surfaceAttributes` reads no node.
    const reads = countStyleReads(drawn);
    expect(surfaceAttributes({ theme: identity, designSystem: identity, tree: drawn }).class).toBe(
      "lf_surface lf_container",
    );
    expect(reads.reads()).toBe(0);
  });
});

describe("portability", () => {
  test("core_has_no_react_or_dom_imports", async () => {
    const forbidden = /from\s+["'](?:react|react-dom)(?:\/[^"']*)?["']|\b(?:document|window|navigator)\s*[.[]/;
    for await (const path of new Bun.Glob("*.ts").scan(new URL("../surface/", import.meta.url).pathname)) {
      const source = await Bun.file(new URL(`../surface/${path}`, import.meta.url)).text();
      expect(source, path).not.toMatch(forbidden);
      expect(source, path).not.toMatch(/from\s+["'][^"']*\/react\//);
    }
  });
});
