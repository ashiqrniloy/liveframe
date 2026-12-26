// The trees and expectations the suite for renderers without a browser is tested with, and the driver that puts the
// plain renderer behind it: every argument and answer crosses as JSON, as it would between processes.
import type { NativeRendererDriver, NativeRendererSuiteOptions } from "../../conformance/index.ts";
import type { Catalog, DesignSystem, RecipeKey, UiNode, UiTree } from "../../index.ts";
import {
  conformanceCapabilities as capabilities,
  catalog as full,
  manifest,
  removeAction,
} from "./conformance-intents.ts";
import proof from "./proof/catalog.json" with { type: "json" };
import certified from "./proof/certified.design-system.json" with { type: "json" };

const kinds = ["stack", "inline", "text", "heading", "icon", "button", "textField", "checkbox", "disclosure", "dialog"];
const drawn = <T>(table: object): T =>
  Object.fromEntries(Object.entries(table).filter(([key]) => kinds.includes(key.split(".")[0] as string))) as T;

/** The kinds the plain renderer draws, with the proof's structure and the words it has no use for. */
export const catalog: Catalog = {
  ...full,
  definitions: full.definitions.filter(({ kind }) => kinds.includes(kind)),
  structure: {
    ...drawn<Catalog["structure"]>(proof.structure),
    "button.*.root.disabled": { minHeight: "3rem" },
    "button.*.label.alternate": { minHeight: "2.5rem" },
    // The one that must win is the larger: a minimum cannot show a part that is too tall.
    "checkbox.*.root.selected": { minHeight: "3rem" },
    "checkbox.*.root.disabled": { minHeight: "4rem" },
    "textField.*.input.rest": { maxWidth: "20rem" },
    "disclosure.*.panel.rest": { arrange: "column" },
  },
};
export const system = {
  ...certified,
  recipes: drawn<Partial<Record<RecipeKey, object>>>(certified.recipes),
} as unknown as DesignSystem;

const tree = (children: UiNode[], revision = 1, more: Partial<UiTree> = {}, props = {}): UiTree => ({
  ...{ format: "liveframe/1", catalogId: catalog.catalogId, surfaceId: "native", revision, ...more },
  root: { id: "root", kind: "stack", props, children },
});
const node = (id: string, kind: string, props: object, more: object = {}) =>
  ({ id: `root/${id}`, kind, props, ...more }) as UiNode;
const text = (id: string, words = id) => node(id, "text", { text: words });
const button = (id: string, intent: object, variant = "default") =>
  node(id, "button", { label: id }, { variant, events: { onPress: intent } });
const press = (id: string, slot?: string) => ({ node: `root/${id}`, do: "press", ...(slot && { slot }) }) as const;

const gated = node("gated", "text", { text: "Only while open" }, { when: { $path: "local.open" } });
const show = button("Show", { type: "setLocal", key: "open", value: true });
const hide = button("Hide", { type: "setLocal", key: "open", value: false });
const save = button("Save", { type: "setState", key: "reason", value: "saved" });
const field = (intent: object) =>
  node("reason", "textField", { label: "Reason", value: "" }, { events: { onChange: intent } });
const reason = field({ type: "setState", key: "reason" });
const escalate = { type: "action", name: "tasks.escalate", args: { id: "t1" } };
const remove = { type: "action", name: removeAction, args: { id: "t1" } } as const;

const everyKind = tree(
  [
    node("title", "heading", { text: "Tasks", level: 2 }),
    node("star", "icon", { name: "check", label: "Done" }),
    node("bare", "icon", { name: "check" }),
    node("row", "inline", {}, { children: [text("row/a", "First"), text("row/b", "Second")] }),
    ...["default", "primary", "danger", "ghost"].map((variant) =>
      node(variant, "button", { label: variant }, { variant }),
    ),
    node("off", "button", { label: "Off", disabled: true, icon: "check" }),
    reason,
    node("agree", "checkbox", { label: "Agree" }),
    node("agreed", "checkbox", { label: "Agreed", checked: true }),
    // Two states at once: the later one in the cascade must win.
    node("settled", "checkbox", { label: "Settled", checked: true, disabled: true }),
    node("more", "disclosure", { label: "More" }, { children: [text("more/in", "Inside")] }),
    node("less", "disclosure", { label: "Less" }, { children: [text("less/in", "Unseen")] }),
  ],
  1,
  {},
  { semantics: "form" },
);
const question = node("ask", "dialog", { label: "Sure?", open: true }, { children: [text("ask/why", "It is final.")] });

export const fixtures: NativeRendererSuiteOptions["fixtures"] = {
  examples: [{ tree: everyKind, steps: [press("more", "summary")], closed: ["root/less"] }, { tree: tree([question]) }],
  interactions: [
    { tree: tree([save]), steps: [press("Save")], intents: [{ type: "setState", key: "reason", value: "saved" }] },
    {
      tree: tree([field({ ...escalate, bind: "reason" })]),
      steps: [{ node: "root/reason", slot: "input", do: "type", text: "Urgent" }],
      intents: [{ type: "action", name: "tasks.escalate", args: { id: "t1", reason: "Urgent" } }],
    },
  ],
  local: { tree: tree([show, hide, gated]), show: [press("Show")], hide: [press("Hide")], gated: "root/gated" },
  confirmation: { tree: tree([button("Remove", remove, "danger")]), steps: [press("Remove")], intents: [remove] },
  survival: {
    tree: tree([show, reason, gated]),
    next: tree([text("new"), gated, reason, show], 4),
    steps: [press("Show"), { node: "root/reason", slot: "input", do: "focus" }],
    focus: "root/reason",
    gated: "root/gated",
  },
  focus: {
    tree: tree([save, reason]),
    next: tree([save, reason], 2, { focus: "root/reason" }),
    away: [{ node: "root/Save", do: "focus" }],
  },
  semantics: { form: "form" },
};
export const suite = (driver: NativeRendererDriver): NativeRendererSuiteOptions => ({
  ...{ catalog, capabilities, manifest, fixtures, driver },
});

/** Puts a client that answers calls by name behind the driver. */
export function driverOf(
  call: (name: string, value?: unknown) => unknown,
  settle: () => unknown,
): NativeRendererDriver {
  const run = async (name: string, value?: unknown) => {
    const answer = call(name, value);
    await settle();
    return answer;
  };
  return Object.fromEntries(
    ["open", "show", "report", "operate", "intents"].map((name) => [name, (value?: unknown) => run(name, value)]),
  ) as unknown as NativeRendererDriver;
}
