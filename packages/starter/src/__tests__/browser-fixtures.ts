import type { Json, TreeIntent, UiNode, UiTree } from "@arnilo/liveframe";
import type { BrowserFixtures } from "@arnilo/liveframe/conformance/react";
import type { Locator, Page } from "playwright";
import { dataTableNode, notify, rowsHandle, tree, uploadNode } from "./host.ts";

const text = (id: string, label: string): UiNode => ({ id, kind: "text", props: { text: label } });
const press = (id: string, label: string): UiNode => ({
  id,
  kind: "button",
  props: { label },
  events: { onPress: notify("saved") },
});
const draft: UiNode = {
  id: "root/scroll/draft",
  kind: "textField",
  props: { label: "Draft", value: "initial" },
  events: { onChange: { type: "setState", key: "query" }, onCommit: notify("", "message") },
};
const interaction = tree("interaction", {
  id: "root",
  kind: "stack",
  props: {},
  children: [
    {
      id: "root/scroll",
      kind: "scroll",
      props: { label: "Results" },
      style: { height: "space.7" },
      children: [draft, ...Array.from({ length: 15 }, (_, i) => text(`root/scroll/row${i}`, `Row ${i}`))],
    },
    press("root/save", "Save"),
    press("root/other", "Other"),
    { id: "root/local", kind: "switch", props: { label: "Local" } },
  ],
});
// A later revision with the same ids and ancestry, and the buttons reordered.
const [scroll, save, other, local] = interaction.root.children as [UiNode, UiNode, UiNode, UiNode];
const next: UiTree = {
  ...interaction,
  revision: 3,
  root: { ...interaction.root, children: [scroll, other, save, local] },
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

// The slot each state is driven on. A state that several slots style is reached through the first.
const reach = [
  ["scroll", ["default"], ["focus"], "viewport"],
  ["button", ["default", "primary", "ghost"], ["hover", "active", "focus", "disabled"], "root"],
  ["link", ["default"], ["hover", "focus"], "root"],
  ["textField", ["default"], ["hover", "focus", "disabled"], "input"],
  ["select", ["default"], ["hover", "focus", "disabled", "selected"], "trigger"],
  ["checkbox", ["default"], ["focus", "disabled", "selected"], "root"],
  ["switch", ["default"], ["focus", "disabled", "selected"], "root"],
  ["menu", ["default"], ["hover", "focus", "disabled"], "trigger"],
  ["menuItem", ["default"], ["hover", "focus", "disabled"], "root"],
  ["popover", ["default"], ["hover", "focus"], "trigger"],
  ["dialog", ["default"], ["hover", "focus"], "close"],
  ["tabs", ["default"], ["focus"], "panel"],
  ["tab", ["default"], ["hover", "focus", "disabled", "selected"], "root"],
  ["disclosure", ["default"], ["hover", "focus"], "summary"],
] as const;

/** A state fixture for one `kind.variant.state`, driven by real pointer and keyboard input where it must be. */
function stateFixtures(): NonNullable<BrowserFixtures["states"]> {
  const result: Record<string, NonNullable<BrowserFixtures["states"]>[string]> = {};
  // A button's tone is an axis: its states are reached one axis value at a time.
  for (const [kind, variants, states, slot] of reach)
    for (const variant of variants)
      for (const tone of kind === "button" ? ["neutral", "critical"] : [undefined])
        for (const state of states) {
          const selected = state === "selected";
          const disabled = state === "disabled";
          const props: Record<string, unknown> = { label: "State target" };
          if (tone) props.tone = tone;
          if (kind === "link") props.href = "#state";
          if (["button", "textField", "select", "checkbox", "switch", "menu", "menuItem", "tab"].includes(kind))
            props.disabled = disabled;
          if (kind === "checkbox" || kind === "switch") props.checked = selected;
          if (kind === "dialog") props.open = true;
          if (kind === "select") Object.assign(props, { value: "one", options: [{ label: "One", value: "one" }] });
          if (kind === "tab" || kind === "tabs") props.value = "one";
          let root: UiNode = { id: "root", kind, variant, props } as UiNode;
          if (kind === "menu")
            root = { ...root, children: [{ id: "root/item", kind: "menuItem", props: { label: "Item" } }] };
          if (kind === "menuItem")
            root = {
              id: "root",
              kind: "menu",
              props: { label: "Menu" },
              children: [{ ...root, id: "root/item" }],
            };
          if (kind === "tab")
            root = {
              id: "root",
              kind: "tabs",
              props: { label: "Tabs", value: "one" },
              children: [{ ...root, id: "root/tab", children: [text("root/tab/text", "Panel")] }],
            };
          if (kind === "tabs")
            root = { ...root, children: [{ id: "root/tab", kind: "tab", props: { label: "One", value: "one" } }] };
          const key = `${kind}.${variant}${tone ? `__${tone}` : ""}.${state}`;
          const className = `.lf_${kind}_${variant}${tone ? `__${tone}` : ""}_${slot}`;
          const target = (page: Page) =>
            // A selected option lives in the opened list.
            page.locator(kind === "select" && selected ? ".lf_select_default_option" : className).first();
          const drives = state === "focus" || kind === "menuItem" || (kind === "select" && selected);
          result[key] = {
            tree: tree(`state-${key}`, root),
            target,
            ...(drives
              ? {
                  async drive(page: Page) {
                    // A focused menu item is reached from the keyboard: ArrowDown on the trigger opens the menu
                    // and focuses the item. Opened by a click, the item's focus is not visible, and a key press
                    // that leaves focus where it is makes it visible in Chromium but not in Firefox.
                    const trigger = page.locator(".lf_menu_default_trigger");
                    if (kind === "menuItem" && state === "focus") await trigger.focus();
                    else if (kind === "menuItem") await trigger.click();
                    if (kind === "select" && selected) await page.locator(".lf_select_default_trigger").click();
                    if (state === "focus") {
                      await page.keyboard.press(kind === "menuItem" ? "ArrowDown" : "Tab");
                      if (kind === "checkbox" || kind === "switch") await target(page).locator("input").focus();
                      else await target(page).focus();
                    } else if (state === "hover") await target(page).hover();
                  },
                }
              : {}),
          };
        }
  return result;
}

const keyboardFocus = (target: (page: Page) => Locator) => async (page: Page) => {
  // A key press first puts the engine and React Aria in keyboard modality, so the focus is visible.
  await page.keyboard.press("Tab");
  await target(page).focus();
};
const first = (selector: string) => (page: Page) => page.locator(selector).first();

/**
 * `box` and `stack` as drag sources (focus, `dragLifted`) and `box` as a drop target (`dragOver`), each reached from the
 * keyboard: a drag source is focusable, Space lifts it and an arrow key moves it over the first accepting target.
 */
function dragStateFixtures(): NonNullable<BrowserFixtures["states"]> {
  const result: Record<string, NonNullable<BrowserFixtures["states"]>[string]> = {};
  const drag = { type: "task", value: "t1" };
  const file = { type: "action", name: "app.file", args: {}, bind: "id" } as const;
  for (const [kind, variants] of [
    ["box", ["default", "plate", "rule", "callout"]],
    ["stack", ["default"]],
  ] as const)
    for (const variant of variants)
      for (const state of kind === "box" ? ["focus", "dragLifted", "dragOver"] : ["focus", "dragLifted"]) {
        const key = `${kind}.${variant}.${state}`;
        const target = first(`.lf_${kind}_${variant}_root`);
        const label = text("root/source/label", "Source");
        // Over: the target is the root, a drop target holding the source; otherwise the root is the source.
        const root: UiNode =
          state === "dragOver"
            ? {
                id: "root",
                kind,
                variant,
                props: { label: "Target" },
                events: { onDrop: file },
                drop: { event: "onDrop", accepts: ["task"] },
                children: [{ id: "root/source", kind: "stack", props: {}, drag, children: [label] }],
              }
            : { id: "root", kind, variant, props: { label: "Source" }, drag, children: [label] };
        const source = state === "dragOver" ? first('[id$=":root/source"]') : target;
        result[key] = {
          tree: tree(`state-${key}`, root),
          target,
          async drive(page: Page) {
            await keyboardFocus(source)(page);
            if (state !== "focus") await page.keyboard.press("Space");
            if (state === "dragOver") await page.keyboard.press("ArrowDown");
          },
        };
      }
  return result;
}

/** The 0.4 controls and content kinds: each state is reached on the element that carries its attribute. */
function controlStateFixtures(): NonNullable<BrowserFixtures["states"]> {
  const label = "State target";
  const group = (props: UiNode["props"] = {}, radio: UiNode["props"] = {}): UiNode => ({
    id: "root",
    kind: "radioGroup",
    props: { label, ...props },
    children: [
      { id: "root/a", kind: "radio", props: { label: "A", value: "a", ...radio } },
      { id: "root/b", kind: "radio", props: { label: "B", value: "b" } },
    ],
  });
  const slider = (props: UiNode["props"] = {}): UiNode => ({
    id: "root",
    kind: "slider",
    props: { label, value: 40, ...props },
  });
  const date = (props: UiNode["props"] = {}): UiNode => ({
    id: "root",
    kind: "dateField",
    props: { label, value: "2026-11-19", ...props },
  });
  const rich: UiNode = { id: "root", kind: "richText", props: { text: "## Report\n\nSee the [report](#state)." } };
  const link = first(".lf_richText_default_link");
  const radioInput = first(".lf_radio_default_root input");
  const thumbInput = first(".lf_slider_default_thumb input");
  const segment = first(".lf_dateField_default_segment[role=spinbutton]");
  const entries: [string, UiNode, (page: Page) => Locator, ((page: Page) => Promise<unknown>)?][] = [
    [
      "radioGroup.default.focus",
      group({ value: "a" }),
      first(".lf_radioGroup_default_root"),
      keyboardFocus(radioInput),
    ],
    ["radioGroup.default.disabled", group({ disabled: true }), first(".lf_radioGroup_default_root")],
    ["radio.default.hover", group(), first(".lf_radio_default_root")],
    ["radio.default.active", group(), first(".lf_radio_default_root")],
    ["radio.default.focus", group({ value: "a" }), first(".lf_radio_default_root"), keyboardFocus(radioInput)],
    ["radio.default.disabled", group({}, { disabled: true }), first(".lf_radio_default_root")],
    ["radio.default.selected", group({ value: "a" }), first(".lf_radio_default_root")],
    ["slider.default.hover", slider(), first(".lf_slider_default_thumb")],
    ["slider.default.active", slider(), first(".lf_slider_default_thumb")],
    ["slider.default.focus", slider(), first(".lf_slider_default_thumb"), keyboardFocus(thumbInput)],
    ["slider.default.disabled", slider({ disabled: true }), first(".lf_slider_default_root")],
    // No value: indeterminate.
    ["progress.default.mixed", { id: "root", kind: "progress", props: { label } }, first(".lf_progress_default_root")],
    ["dateField.default.hover", date(), first(".lf_dateField_default_input")],
    ["dateField.default.focus", date(), first(".lf_dateField_default_input"), keyboardFocus(segment)],
    ["dateField.default.readonly", date({ readOnly: true }), first(".lf_dateField_default_root")],
    // A value after `maximum` is out of range, shown as it arrives.
    ["dateField.default.invalid", date({ maximum: "2026-01-01" }), first(".lf_dateField_default_root")],
    ["dateField.default.disabled", date({ disabled: true }), first(".lf_dateField_default_root")],
    // The content kinds raise nothing; a formatted text's links are its one styled interaction.
    ["richText.default.hover", rich, link],
    ["richText.default.focus", rich, link, keyboardFocus(link)],
  ];
  return Object.fromEntries(
    entries.map(([key, root, target, drive]) => [
      key,
      { tree: tree(`state-${key}`, root), target, ...(drive ? { drive } : {}) },
    ]),
  );
}

/** A page of `app.rows` that always has another after it, so a `dataTable` reads on as it scrolls. */
export const rowsPage = {
  rows: [
    { id: "t1", title: "First row", owner: "Ada" },
    { id: "t2", title: "Second row", owner: "Grace" },
    { id: "t3", title: "Third row" },
  ],
  next: "more",
} satisfies Json;

/** Page `n` of three of 100 distinct rows, `Row 0` to `Row 299`; its `next` is the next page's number. */
const numberedPage = (n: number): Json => ({
  rows: Array.from({ length: 100 }, (_, i) => ({ id: `t${n * 100 + i}`, title: `Row ${n * 100 + i}` })),
  ...(n < 2 ? { next: String(n + 1) } : {}),
});

/**
 * Mounts `input` again under the scope the page draws now, with the page's fetcher answering `rowsPage`, or `pages` by
 * cursor (see `numberedPage`): a state or intent fixture is mounted with no fetcher, and a row exists only once a page arrives. A placeholder
 * surface between the two mounts replaces the surface, so the table reads afresh and `input` keeps its revision.
 */
async function withRows(page: Page, input: UiTree, pages: readonly Json[] = [rowsPage]) {
  await page.evaluate(
    ({ serialized, placeholder, answers }) => {
      const host = document.querySelector("[data-lf-conformance]");
      const scope = (host?.shadowRoot ?? host)?.querySelector(".lf_surface");
      const [theme, themeVersion] = (scope?.getAttribute("data-lf-theme") ?? "").split("@");
      const [system, systemVersion] = (scope?.getAttribute("data-lf-ds") ?? "").split("@");
      if (!theme || !themeVersion || !system || !systemVersion) throw new Error("Missing fixture scope");
      const styles = {
        theme: { id: theme, version: themeVersion },
        designSystem: { id: system, version: systemVersion },
      };
      window.liveframeConformance.configure({ pages: { answers: JSON.parse(answers) } });
      window.liveframeConformance.mount(JSON.parse(placeholder), styles);
      window.liveframeConformance.mount(JSON.parse(serialized), styles);
    },
    {
      serialized: JSON.stringify(input),
      placeholder: JSON.stringify(tree("starter-placeholder", text("root", "Loading"))),
      answers: JSON.stringify(pages),
    },
  );
  await page.locator(".lf_dataTable_default_row").first().waitFor();
}

/** The `dataTable`, `meter` and `upload` states: a row exists only once the page's fetcher answers. */
function dataStateFixtures(): NonNullable<BrowserFixtures["states"]> {
  const table = (props: UiNode["props"] = {}) => dataTableNode("root", props);
  const row = first(".lf_dataTable_default_row");
  const rows =
    (input: UiTree, then?: (page: Page) => Promise<unknown>) =>
    async (page: Page): Promise<unknown> => {
      await withRows(page, input);
      return then?.(page);
    };
  const trigger = first(".lf_upload_default_trigger");
  const upload = (disabled = false): UiNode => {
    const node = uploadNode("root");
    return { ...node, props: { ...node.props, disabled } };
  };
  const entries: [string, UiNode, (page: Page) => Locator, ((input: UiTree) => (page: Page) => Promise<unknown>)?][] = [
    // A kind's state is reached on one of the slots its recipe styles: here the row, which needs a page.
    ["dataTable.default.hover", table(), row, (input) => rows(input, (page) => row(page).hover())],
    ["dataTable.default.focus", table(), row, (input) => rows(input, keyboardFocus(row))],
    ["dataTable.default.selected", table({ selection: { mode: "include", keys: ["t1"] } }), row, rows],
    // 90 lies above `high`, and the optimum 10 below `low`: the far region.
    [
      "meter.default.invalid",
      { id: "root", kind: "meter", props: { label: "Load", value: 90, low: 20, high: 80, optimum: 10 } },
      first(".lf_meter_default_fill"),
    ],
    ["upload.default.hover", upload(), trigger],
    ["upload.default.active", upload(), trigger],
    ["upload.default.focus", upload(), trigger, () => keyboardFocus(trigger)],
    ["upload.default.disabled", upload(true), trigger],
  ];
  return Object.fromEntries(
    entries.map(([key, root, target, drive]) => {
      const input = tree(`state-${key}`, root);
      return [key, { tree: input, target, ...(drive ? { drive: drive(input) } : {}) }];
    }),
  );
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

/** A `dataTable` that selects into local state, and a button that archives that selection of its rows. */
const selectionTree = tree("selection", {
  id: "root",
  kind: "stack",
  props: {},
  children: [
    dataTableNode("root/rows"),
    {
      id: "root/archive",
      kind: "button",
      props: { label: "Archive" },
      events: {
        onPress: {
          type: "action",
          name: "app.archive",
          args: { rows: rowsHandle },
          fromLocal: { selection: "picked" },
        },
      },
    },
  ],
});

/** The view fixture's tree: a `dataTable` whose column widths are its view state, or `rows` in its place. */
function viewTree(rows: UiNode = dataTableNode("root/rows"), revision = 1): UiTree {
  return tree("view", { id: "root", kind: "stack", props: {}, children: [rows] }, revision);
}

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

/** A box with a text label: a block a transform can move, unlike a text's inline span. */
const card = (id: string, label: string, extra: Partial<UiNode> = {}): UiNode => ({
  id,
  kind: "box",
  props: { label },
  ...extra,
  children: [text(`${id}/label`, label)],
});
const reorder = {
  tree: screen("reorder", [
    {
      id: "root/list",
      kind: "stack",
      props: { label: "Tasks" },
      events: { onReorder: { type: "action", name: "app.move", args: {}, bindAll: true } },
      children: ["a", "b", "c"].map((key) => card(`root/list/${key}`, `Task ${key}`)),
    },
  ]),
  items: (page: Page) => page.locator('[id$=":root/list"] > [id]'),
};
const drop = {
  tree: screen("drop", [
    card("root/card", "Task t1", { drag: { type: "task", value: "t1" } }),
    card("root/bin", "Done", {
      events: { onDrop: { type: "action", name: "app.file", args: {}, bind: "id" } },
      drop: { event: "onDrop", accepts: ["task"] },
    }),
  ]),
  source: (page: Page) => page.locator('[id$=":root/card"]'),
  target: (page: Page) => page.locator('[id$=":root/bin"]'),
};

export const fixtures = {
  shortcuts,
  reorder,
  drop,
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
      button("root/save", "Save", { type: "action", name: "app.notify", args: {}, fromLocal: { message: "title" } }),
    ]),
    async act(page: Page) {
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
    next: { ...interaction, revision: 2, focus: "root/scroll/draft" },
    target: draftBox,
  },
  // Pressed twice while the first answer is in flight: the second is sent at the answer's revision.
  queue: {
    tree: interaction,
    act: (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click(),
    intents: [notify("saved")],
  },
  interactions: [
    {
      tree: interaction,
      act: (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click(),
      intents: [notify("saved")],
    },
    { tree: interaction, act: (page: Page) => page.getByRole("switch", { name: "Local" }).press("Space"), intents: [] },
    {
      tree: interaction,
      async act(page: Page) {
        await draftBox(page).fill("draft");
        await draftBox(page).press("Enter");
      },
      intents: [{ type: "setState", key: "query", value: "draft" }, notify("draft")],
    },
  ],
  survival: {
    tree: interaction,
    next,
    focus: draftBox,
    input: draftBox,
    scroll: (page: Page) => page.getByRole("region", { name: "Results" }),
  },
  states: { ...stateFixtures(), ...controlStateFixtures(), ...dataStateFixtures(), ...dragStateFixtures() },
  // Select every row, scroll to the second page, clear two of its rows, then archive: one action whose selection is
  // "all except t150 and t151", never a list of rows (spec §8).
  selection: {
    tree: selectionTree,
    async act(page: Page) {
      await withRows(page, selectionTree, [0, 1, 2].map(numberedPage));
      // The boxes are visually hidden inputs: the pointer presses their labels.
      await page.locator("thead .lf_dataTable_default_check").click();
      const row = (title: string) =>
        page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: title, exact: true }) });
      // Step toward the second page's rows, up or down, until both are drawn: pages arrive as the table scrolls.
      for (let i = 0; i < 80 && !((await row("Row 150").count()) && (await row("Row 151").count())); i++) {
        await page.locator(".lf_dataTable_default_viewport").evaluate((element) => {
          const first = Number(/Row (\d+)/.exec(element.querySelector("tbody > tr")?.textContent ?? "")?.[1] ?? 0);
          element.scrollTop += ((first > 150 ? -1 : 1) * element.clientHeight) / 2;
        });
        await page.waitForTimeout(50);
      }
      // The last scroll step can still move the drawn window while a box is pressed, and that press lands between
      // rows: press again until the row reads as cleared.
      for (const title of ["Row 150", "Row 151"]) {
        const cleared = row(title).and(page.locator('[aria-selected="false"]'));
        for (let i = 0; i < 5 && !(await cleared.count()); i++) {
          await row(title).locator(".lf_dataTable_default_check").click();
          await cleared.waitFor({ timeout: 1000 }).catch(() => {});
        }
      }
      await click("Archive")(page);
    },
    intents: [
      {
        type: "action",
        name: "app.archive",
        args: { rows: rowsHandle, selection: { mode: "exclude", keys: ["t150", "t151"] } },
      },
    ],
  },
  resources: {
    tree: tree("resources", { id: "root", kind: "stack", props: {}, children: [dataTableNode("root/rows")] }),
    // Scrolled to its end, the table reads the next page.
    read: (page: Page) =>
      page.locator(".lf_dataTable_default_viewport").evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      }),
    page: rowsPage,
    rows: (page: Page) => page.getByRole("row").filter({ hasText: "First row" }),
  },
  view: {
    tree: viewTree(),
    // A pointer drag on the first column's resizer: React Aria reports every column's width when it ends.
    async write(page: Page) {
      const box = await page.locator(".lf_dataTable_default_resizer").first().boundingBox();
      if (!box) throw new Error("Missing the column resizer");
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 30, y, { steps: 4 });
      await page.mouse.move(x + 60, y, { steps: 4 });
      await page.mouse.up();
    },
    stored: { widths: [240, 160] },
    shows: async (page: Page, value: Json) => {
      // The data columns: the selection column has no resizer.
      const drawn = await page
        .locator(".lf_dataTable_default_column:has(.lf_dataTable_default_resizer)")
        .evaluateAll((columns) => columns.map((column) => column.getBoundingClientRect().width));
      const widths = (value as { widths: number[] }).widths;
      return widths.length === drawn.length && widths.every((width, i) => Math.abs(width - (drawn[i] ?? 0)) <= 1);
    },
    // The same node id, now a `text`, which declares no view state.
    changed: viewTree({ id: "root/rows", kind: "text", props: { text: "Tasks" } }, 2),
  },
  upload: {
    tree: tree("upload", { id: "root", kind: "stack", props: {}, children: [uploadNode("root/attach")] }),
    act: (page: Page) =>
      page.locator(".lf_upload_default_root input[type=file]").setInputFiles({
        name: "report.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n"),
      }),
  },
  overlayKinds: ["dialog"],
  overlays: [
    {
      kind: "dialog",
      tree: dialog(false),
      async open(page: Page) {
        await page.evaluate(
          (serialized) => {
            const host = document.querySelector("[data-lf-conformance]");
            const scope = (host?.shadowRoot ?? host)?.querySelector(".lf_surface");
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
      @keyframes starter-exit { from { opacity: 1 } to { opacity: 0 } }
      .lf_dialog_default_backdrop[data-exiting] { animation: starter-exit 400ms linear }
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
