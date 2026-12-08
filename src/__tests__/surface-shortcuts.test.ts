// Shortcut dispatch in the surface core (spec §11): the list of shortcuts on screen, the pick of the node a chord
// raises, and that the raise is exactly a click's: the same intent, origin, confirmation and queue.
import { expect, test } from "bun:test";
import {
  compileValidator,
  type Intent,
  type IntentOrigin,
  type UiNode,
  type UiTree,
  validateCatalog,
} from "@arnilo/liveframe";
import {
  ariaKeyShortcuts,
  createSurfaceCore,
  type NodeContext,
  type SurfaceCoreOptions,
  type SurfaceEvent,
} from "@arnilo/liveframe/surface";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import capabilities from "./fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "./fixtures/widgets/index.ts";

const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error("catalog");
const catalog = checked.value;
const manifest = {
  ...(proofWidgets[0]?.manifest as unknown as Record<string, unknown>),
  local: {
    type: "object",
    properties: { expanded: { type: "boolean" } },
    required: ["expanded"],
    additionalProperties: false,
  },
  initialLocal: { expanded: false },
};
const validator = compileValidator({ catalog: catalogJson, capabilities, manifest });
const confirming = compileValidator({
  catalog: catalogJson,
  capabilities: {
    ...capabilities,
    actions: { ...capabilities.actions, "queue.retry": { ...capabilities.actions["queue.retry"], confirm: true } },
  },
  manifest,
});

const retry = { type: "action", name: "queue.retry", args: {} } as const;
const button = (id: string, keys: UiNode["keys"], extra: Partial<UiNode> = {}): UiNode => ({
  id,
  kind: "button",
  props: { label: id },
  events: { onPress: retry },
  ...(keys ? { keys } : {}),
  ...extra,
});
const tree = (children: UiNode[], revision = 1): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision,
  root: { id: "root", kind: "stack", props: {}, children },
});
const shown = { $path: "local.expanded" };
const opener: UiNode = {
  id: "root/open",
  kind: "button",
  props: { label: "Open" },
  events: { onPress: { type: "setLocal", key: "expanded", value: true } },
};

function open(extra: Partial<SurfaceCoreOptions> = {}) {
  const sent: { intent: Intent; origin: IntentOrigin }[] = [];
  const events: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    emitQueue: 0,
    onIntent: (intent, origin) => void sent.push({ intent, origin }),
    onEvent: (event) => void events.push(event),
    ...extra,
  });
  return { core, sent, events };
}
const find = (context: NodeContext | undefined, id: string): NodeContext | undefined =>
  context?.id === id ? context : context?.items.map((item) => find(item, id)).find(Boolean);
const withoutId = ({ intentId: _, ...origin }: IntentOrigin) => origin;

test("shortcut_raises_the_same_intent_and_origin_as_emit", () => {
  const { core, sent } = open();
  core.accept(tree([button("root/save", { "mod+s": { event: "onPress" } })]));
  expect(core.shortcut("mod+s")).toBe(true);
  find(core.snapshot().root, "root/save")?.emit("onPress");
  expect(sent).toHaveLength(2);
  const [shortcut, click] = sent;
  expect(shortcut?.intent).toEqual(click?.intent as Intent);
  expect(withoutId(shortcut?.origin as IntentOrigin)).toEqual(withoutId(click?.origin as IntentOrigin));
  expect(shortcut?.origin).toMatchObject({ surfaceId: "s", revision: 1, nodeId: "root/save", event: "onPress" });
  // A fresh intent id per raise, as a click gets.
  expect(shortcut?.origin.intentId).not.toBe(click?.origin.intentId);
  expect(core.shortcut("mod+x")).toBe(false);
  expect(core.shortcut("not a chord")).toBe(false);
  expect(sent).toHaveLength(2);
});

test("shortcut_on_a_confirm_event_waits_for_confirm", async () => {
  let approve: (ok: boolean) => void = () => {};
  const { core, sent } = open({
    validator: confirming,
    confirm: () => new Promise<boolean>((resolve) => (approve = resolve)),
  });
  core.attach();
  core.accept(tree([button("root/save", { "mod+s": { event: "onPress" } })]));
  expect(core.shortcut("mod+s")).toBe(true);
  expect(sent).toHaveLength(0);
  approve(true);
  await Promise.resolve();
  await Promise.resolve();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.origin.confirmed).toBe(true);

  // With no `confirm` hook, nothing is sent: the shortcut cannot skip confirmation.
  const unconfirmed = open({ validator: confirming });
  unconfirmed.core.accept(tree([button("root/save", { "mod+s": { event: "onPress" } })]));
  unconfirmed.core.shortcut("mod+s");
  expect(unconfirmed.sent).toHaveLength(0);
  expect(unconfirmed.events).toContainEqual({
    type: "emit-rejected",
    nodeId: "root/save",
    event: "onPress",
    reason: "no-confirm",
  });
});

test("node_scope_wins_over_surface_scope_when_it_holds_focus", () => {
  const { core, sent } = open();
  core.accept(
    tree([
      button("root/save", { "mod+s": { event: "onPress" } }),
      button("root/panel", {
        "mod+s": { event: "onPress", scope: "node" },
        "mod+e": { event: "onPress", scope: "node" },
      }),
    ]),
  );
  const raised = () => sent.at(-1)?.origin.nodeId;
  core.shortcut("mod+s", "root/panel");
  expect(raised()).toBe("root/panel");
  // A focused descendant finds its ancestor's node shortcut through the key path, innermost first.
  core.shortcut("mod+s", "root/panel/inner/field");
  expect(raised()).toBe("root/panel");
  core.shortcut("mod+s", "root/save");
  expect(raised()).toBe("root/save");
  core.shortcut("mod+s");
  expect(raised()).toBe("root/save");
  // A node shortcut fires only while its node holds focus.
  expect(core.shortcut("mod+e")).toBe(false);
  expect(core.shortcut("mod+e", "root/save")).toBe(false);
  expect(core.shortcut("mod+e", "root/panel")).toBe(true);
});

test("surface_scope_takes_the_first_in_tree_order_and_reports_the_conflict", () => {
  const { core, sent, events } = open();
  const gated = (id: string) => button(id, { "mod+s": { event: "onPress" } }, { when: shown });
  core.accept(tree([opener, gated("root/a"), gated("root/b")]));
  find(core.snapshot().root, "root/open")?.emit("onPress");
  expect(core.shortcut("mod+s")).toBe(true);
  expect(sent.at(-1)?.origin.nodeId).toBe("root/a");
  const conflicts = () => events.filter((event) => event.type === "shortcut-conflict");
  expect(conflicts()).toEqual([{ type: "shortcut-conflict", key: "mod+s", nodeIds: ["root/a", "root/b"] }]);
  core.shortcut("mod+s");
  expect(conflicts()).toHaveLength(1);
  // Reported again once per accepted tree.
  core.accept(tree([opener, gated("root/a"), gated("root/b")], 2));
  core.shortcut("mod+s");
  expect(conflicts()).toHaveLength(2);
  // Tree order comes from the tree, not from the order the walk's record keeps.
  core.accept(tree([opener, gated("root/b"), gated("root/a")], 3));
  core.shortcut("mod+s");
  expect(sent.at(-1)?.origin.nodeId).toBe("root/b");
});

test("hidden_node_is_not_listed_and_does_not_fire", () => {
  const { core, sent } = open();
  core.accept(tree([opener, button("root/save", { "mod+s": { event: "onPress", label: "Save" } }, { when: shown })]));
  expect(core.snapshot().shortcuts).toEqual([]);
  expect(core.shortcut("mod+s")).toBe(false);
  expect(sent).toHaveLength(0);
  find(core.snapshot().root, "root/open")?.emit("onPress");
  expect(core.snapshot().shortcuts).toEqual([
    { nodeId: "root/save", event: "onPress", key: "mod+s", scope: "surface", label: "Save" },
  ]);
  expect(core.shortcut("mod+s")).toBe(true);
});

test("shortcuts_list_is_frozen_in_tree_order_and_each_context_carries_its_keys", () => {
  const { core } = open();
  core.accept(
    tree([
      button("root/a", { "mod+s": { event: "onPress" }, f2: { event: "onPress", scope: "node" } }),
      button("root/b", { "alt+1": { event: "onPress", label: "One" } }),
    ]),
  );
  const { shortcuts, root } = core.snapshot();
  expect(Object.isFrozen(shortcuts)).toBe(true);
  expect(shortcuts.every(Object.isFrozen)).toBe(true);
  expect(shortcuts.map(({ nodeId, key }) => `${nodeId} ${key}`)).toEqual(["root/a mod+s", "root/a f2", "root/b alt+1"]);
  expect(find(root, "root/b")?.keys).toEqual([
    { nodeId: "root/b", event: "onPress", key: "alt+1", scope: "surface", label: "One" },
  ]);
  expect(find(root, "root")?.keys).toEqual([]);
  expect(ariaKeyShortcuts(find(root, "root/a")?.keys ?? [], { apple: true })).toBe("Meta+S F2");
  expect(ariaKeyShortcuts(find(root, "root/a")?.keys ?? [], { apple: false })).toBe("Control+S F2");
  expect(ariaKeyShortcuts([], { apple: false })).toBeUndefined();
  // An invalid arrival lists nothing: the surface draws its fallback.
  core.accept({ ...tree([]), format: "other" });
  expect(core.snapshot().shortcuts).toEqual([]);
});

test("refused_target_raises_nothing", () => {
  const { core, sent } = open();
  core.accept(tree([button("root/save", { "mod+s": { event: "onPress" } })]));
  const asked: string[] = [];
  const refuse = (nodeId: string) => {
    asked.push(nodeId);
    return false;
  };
  expect(core.shortcut("mod+s", undefined, refuse)).toBe(false);
  expect(asked).toEqual(["root/save"]);
  expect(sent).toHaveLength(0);
});

test("a_tree_with_no_keys_keeps_one_empty_list", () => {
  const { core } = open();
  core.accept(tree([button("root/save", undefined)]));
  const first = core.snapshot().shortcuts;
  core.accept(tree([button("root/save", undefined), button("root/other", undefined)], 2));
  expect(core.snapshot().shortcuts).toBe(first);
  expect(first).toEqual([]);
  expect(core.shortcut("mod+s")).toBe(false);
});
