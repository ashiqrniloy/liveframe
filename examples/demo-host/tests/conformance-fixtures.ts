import type { TreeIntent, UiNode, UiTree } from "@arnilo/liveframe";
import type { BrowserFixtures } from "@arnilo/liveframe/conformance/react";
import type { Page } from "playwright";
import { notify, pagedTable, pageOptions, tree } from "../conformance-host.ts";

const text = (id: string, label: string): UiNode => ({ id, kind: "text", props: { text: label } });
const press = (id: string, label: string): UiNode => ({
  id,
  kind: "button",
  props: { label },
  events: { onPress: notify("saved") },
});
const draft: UiNode = {
  id: "root/draft",
  kind: "textField",
  props: { label: "Draft", value: "initial" },
  events: { onChange: { type: "setState", key: "query" }, onCommit: notify("", "message") },
};
const interaction = tree("interaction", {
  id: "root",
  kind: "stack",
  props: {},
  children: [draft, press("root/save", "Save"), press("root/other", "Other")],
});
// A later revision with the same ids and ancestry, and the buttons reordered.
const next: UiTree = {
  ...interaction,
  revision: 3,
  root: { ...interaction.root, children: [draft, press("root/other", "Other"), press("root/save", "Save")] },
};
const draftBox = (page: Page) => page.getByRole("textbox", { name: "Draft", exact: true });

const dialog = (open: boolean): UiTree =>
  tree(
    "dialog",
    {
      id: "root",
      kind: "stack",
      props: {},
      children: [
        press("root/background", "Background"),
        {
          id: "root/dialog",
          kind: "dialog",
          props: { label: "Lifecycle", open },
          children: [text("root/dialog/text", "Inside")],
        },
      ],
    },
    open ? 2 : 1,
  );

/** A state fixture for one `kind.variant.state`, driven by real pointer and keyboard input where it must be. */
function stateFixtures(): NonNullable<BrowserFixtures["states"]> {
  const result: Record<string, NonNullable<BrowserFixtures["states"]>[string]> = {};
  for (const [kind, variants, states, slot] of [
    ["button", ["default", "primary", "danger", "ghost"], ["hover", "active", "focus", "disabled"], "root"],
    ["textField", ["default"], ["hover", "focus", "disabled"], "input"],
    ["dialog", ["default"], ["hover", "active", "focus"], "close"],
  ] as const)
    for (const variant of variants)
      for (const state of states) {
        const root: UiNode = {
          id: "root",
          kind,
          variant,
          props: {
            label: "State target",
            ...(kind === "dialog" ? { open: true } : { disabled: state === "disabled" }),
          },
        };
        const target = (page: Page) => page.locator(`.lf_${kind}_${variant}_${slot}`).first();
        result[`${kind}.${variant}.${state}`] = {
          tree: tree(`state-${kind}-${variant}-${state}`, root),
          target,
          ...(state === "focus" || state === "hover" || state === "active"
            ? {
                async drive(page: Page) {
                  if (state === "focus") {
                    await page.keyboard.press("Tab");
                    await target(page).focus();
                  } else {
                    await target(page).hover();
                    if (state === "active") await page.mouse.down();
                  }
                },
              }
            : {}),
        };
      }
  return result;
}

const screen = (surfaceId: string, children: UiNode[]) =>
  tree(surfaceId, { id: "root", kind: "stack", props: {}, children });
const button = (id: string, label: string, onPress: TreeIntent): UiNode => ({
  id,
  kind: "button",
  props: { label },
  events: { onPress },
});
const gated: UiNode = { id: "root/shown", kind: "text", props: { text: "Shown" }, when: { $path: "local.open" } };
const shown = (page: Page) => page.getByText("Shown", { exact: true });
const click = (name: string) => (page: Page) => page.getByRole("button", { name, exact: true }).click();

/** Shortcuts: a surface chord with `mod`, a bare one, and a node chord on `Own` that `Save` also holds. */
const shortcut = (label: string, keys: UiNode["keys"], when?: UiNode["when"]): UiNode => ({
  ...button(`root/${label.toLowerCase()}`, label, notify(label)),
  ...(keys ? { keys } : {}),
  ...(when === undefined ? {} : { when }),
});
const shortcuts = {
  tree: screen("shortcuts", [
    { id: "root/draft", kind: "textField", props: { label: "Draft", value: "" } },
    shortcut("Save", { "mod+s": { event: "onPress" } }),
    shortcut("Next", { n: { event: "onPress" } }),
    shortcut("Own", { "mod+s": { event: "onPress", scope: "node" } }),
  ]),
  focus: (page: Page) => page.getByRole("button", { name: "Own", exact: true }),
  input: (page: Page) => page.getByRole("textbox", { name: "Draft", exact: true }),
  // True from the start, so only the surface can see the conflict.
  conflict: screen(
    "shortcut-conflict",
    ["First", "Second"].map((label) =>
      shortcut(label, { "mod+k": { event: "onPress" } }, { $not: { $path: "local.open" } }),
    ),
  ),
};

export const fixtures = {
  shortcuts,
  local: {
    tree: screen("local", [
      button("root/show", "Show", { type: "setLocal", key: "open", value: true }),
      button("root/hide", "Hide", { type: "setLocal", key: "open", value: false }),
      gated,
    ]),
    show: click("Show"),
    hide: click("Hide"),
    gated: shown,
  },
  compound: {
    tree: screen("compound", [
      button("root/save", "Save", { ...notify("saved"), local: [{ key: "open", value: true }] }),
      gated,
    ]),
    act: click("Save"),
    intents: [notify("saved")],
    gated: shown,
  },
  fromLocal: {
    tree: screen("from-local", [
      {
        id: "root/title",
        kind: "textField",
        props: { label: "Title", value: "" },
        events: { onChange: { type: "setLocal", key: "title" } },
      },
      button("root/save", "Save", { type: "action", name: "demo.notify", args: {}, fromLocal: { message: "title" } }),
    ]),
    async act(page: Page) {
      // The field emits on blur, so clicking Save writes the title before the press.
      await page.getByRole("textbox", { name: "Title" }).fill("draft");
      await click("Save")(page);
    },
    intents: [notify("draft")],
  },
  filter: {
    // Both sides lowered, so "SHIP" draws "Ship the importer" and hides "Write the report".
    tree: screen("filter", [
      {
        id: "root/filter",
        kind: "textField",
        props: { label: "Filter", value: "" },
        events: { onChange: { type: "setLocal", key: "title" } },
      },
      ...["Ship the importer", "Write the report"].map((label, i) => ({
        id: `root/row${i}`,
        kind: "text",
        props: { text: label },
        when: { $contains: [{ $lower: { $path: "self.text" } }, { $lower: { $path: "local.title" } }] },
      })),
    ]),
    async act(page: Page) {
      const field = page.getByRole("textbox", { name: "Filter" });
      await field.fill("SHIP");
      await field.blur();
    },
    match: (page: Page) => page.getByText("Ship the importer", { exact: true }),
    miss: (page: Page) => page.getByText("Write the report", { exact: true }),
  },
  focus: {
    tree: interaction,
    next: { ...interaction, revision: 2, focus: "root/draft" },
    target: draftBox,
  },
  // Pressed twice while the first answer is in flight: the second is sent at the answer's revision.
  queue: { tree: interaction, act: click("Save"), intents: [notify("saved")] },
  interactions: [
    {
      tree: interaction,
      act: (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click(),
      intents: [notify("saved")],
    },
    {
      tree: interaction,
      async act(page: Page) {
        await draftBox(page).fill("draft");
        await draftBox(page).press("Enter");
      },
      intents: [{ type: "setState", key: "query", value: "draft" }, notify("draft")],
    },
  ],
  survival: { tree: interaction, next, focus: draftBox, input: draftBox },
  // The task log: the table reads a page when drawn, and `More` reads the next.
  resources: {
    tree: tree("resources", { id: "root", kind: "stack", props: {}, children: [pagedTable("root/log")] }),
    read: click("More"),
    page: { rows: [{ id: "l0", title: "Log entry 0", owner: "t1" }], next: "1", total: 1000000 },
    rows: (page: Page) => page.getByRole("cell", { name: "Log entry 0", exact: true }),
  },
  states: stateFixtures(),
  overlayKinds: ["dialog"],
  overlays: [
    {
      kind: "dialog",
      tree: dialog(false),
      async open(page: Page) {
        await page.evaluate(
          (serialized) => {
            const scope = document.querySelector("[data-lf-conformance] > .lf_surface");
            const [theme, themeVersion] = (scope?.getAttribute("data-lf-theme") ?? "").split("@");
            const [system, systemVersion] = (scope?.getAttribute("data-lf-ds") ?? "").split("@");
            if (!theme || !themeVersion || !system || !systemVersion) throw new Error("Missing fixture scope");
            window.liveframeConformance.mount(JSON.parse(serialized), {
              theme: { id: theme, version: themeVersion },
              designSystem: { id: system, version: systemVersion },
            });
          },
          JSON.stringify(dialog(true)),
        );
        await page.getByRole("dialog", { name: "Lifecycle" }).focus();
      },
      close: (page: Page) => page.keyboard.press("Escape"),
      content: (page: Page) => page.getByRole("dialog", { name: "Lifecycle", includeHidden: true }),
      backdrop: (page: Page) => page.locator(".lf_dialog_default_backdrop"),
      background: (page: Page) => page.getByRole("button", { name: "Background", includeHidden: true }),
      exitCss: `
      @keyframes demo-exit { from { opacity: 1 } to { opacity: 0 } }
      .lf_dialog_default_backdrop[data-exiting] { animation: demo-exit 400ms linear }
      @media (prefers-reduced-motion: reduce) { .lf_dialog_default_backdrop[data-exiting] { animation: none } }
    `,
    },
  ],
  textInputKinds: ["textField"],
  textInputs: [
    {
      kind: "textField",
      tree: tree("text-bound", {
        id: "root",
        kind: "textField",
        props: { label: "Bound", value: "", maxLength: 3 },
        events: { onChange: { type: "setState", key: "query" } },
      }),
      field: (page: Page) => page.getByRole("textbox", { name: "Bound" }),
      maxLength: 3,
    },
  ],
} satisfies BrowserFixtures;

/** Hydration examples may hold deferred content: a dialog that arrives open mounts in its portal after load. */
export const hydrationExamples: UiTree[] = [
  interaction,
  tree("hydrated-overlay", {
    id: "root",
    kind: "dialog",
    props: { label: "Hydrated dialog", open: true },
    children: [text("root/text", "Deferred portal content")],
  }),
];

export { pageOptions };
