// What the renderer conformance fixtures add for the intent cases, shared by the React and DOM pages: a
// confirm-required action, a debounced event, a button that raises a selection for a bulk action, and navigation.
import {
  bool,
  type Capabilities,
  type Catalog,
  type Definition,
  handle,
  int,
  type Json,
  obj,
  selectionSchema,
  str,
} from "../../index.ts";
import { capabilities, catalog as formCatalog, manifest as formManifest } from "./object-events.ts";

/** The action the capabilities mark `confirm: true`; the `ungated` subject posts it anyway. */
export const removeAction = "tasks.remove";
/** The bulk action the selection fixture sends; the `partial-selection` subject posts it without its keys. */
export const archiveAction = "tasks.archive";
const rowKey = str({ maxLength: 80 });
/** The local key the selection fixture holds a selection in, and the archive action's argument. */
export const picked = selectionSchema(rowKey, 16);
/** What a button bound to `onSelectionChange` raises: every row except `t2`. */
export const allButT2 = { mode: "exclude", keys: ["t2"] } as const;
/** The collection the `pagedList` fixture reads, and the action that names it so the manifest keeps it. */
export const rowsResource = "tasks.rows";
const exportAction = "tasks.export";
/**
 * A primitive that reads pages of a handle prop: the first on mount, the next on its `Load more` button. It remembers
 * a `width` as view state, drawn as `data-width`, which its `Widen` button sets.
 */
const pagedList: Definition = {
  kind: "pagedList",
  description: "A list read page by page from a handle.",
  props: obj({ label: str({ maxLength: 80 }), rows: handle({ resource: "collection" }) }),
  viewState: obj({ width: int({ minimum: 40, maximum: 2000 }) }),
  children: "none",
  events: {},
  variants: ["default"],
  defaultVariant: "default",
  slots: ["root"],
  styleProps: [],
  a11y: { role: "list" },
};
/** The handle a `pagedList` example holds, and a page of `tasks.rows` its implementations draw as list items. */
export const rowsHandle = { $handle: "v1.conformance", of: rowsResource } as const;
export const firstPage: Json = { rows: [{ id: "t1", title: "First row" }], next: "c2", total: 2 };
/** The width `Widen` stores, and one the app could have saved. */
export const widened = { width: 240 } as const;
export const savedWidth = { width: 180 } as const;
/** Adds the `pagedList` recipes to a fixture design system: a copy of `text`'s. */
export function withPagedList<S extends { recipes: Record<string, unknown> }>(system: S): S {
  const copied = Object.entries(system.recipes).flatMap(([key, recipe]) =>
    key.startsWith("text.default.root.") ? [[`pagedList${key.slice(4)}`, recipe] as const] : [],
  );
  return { ...system, recipes: { ...system.recipes, ...Object.fromEntries(copied) } };
}

/** `textField.onCommit` waits this long; the fixture's commits come far faster than that. */
const debounceMs = 500;

/**
 * The fixtures' catalog with `textField.onCommit` debounced and `button.onSelectionChange` carrying a selection;
 * `rated: false` is the subject that ignores the rate.
 */
export function conformanceCatalog(rated = true): Catalog {
  const selection = { carries: { selection: { items: rowKey, maxItems: 16 } }, description: "Selected rows." };
  return {
    ...formCatalog,
    definitions: [
      ...formCatalog.definitions.map((definition: Definition): Definition => {
        const commit = definition.events.onCommit;
        if (definition.kind === "button")
          return { ...definition, events: { ...definition.events, onSelectionChange: selection } };
        return rated && definition.kind === "textField" && commit
          ? { ...definition, events: { ...definition.events, onCommit: { ...commit, debounceMs } } }
          : definition;
      }),
      pagedList,
    ],
  };
}
export const catalog = conformanceCatalog();

export const conformanceCapabilities: Capabilities = {
  ...capabilities,
  resources: {
    [rowsResource]: {
      resource: "collection",
      row: obj({ id: str({ maxLength: 80 }), title: str({ maxLength: 80 }) }),
      maxPage: 50,
    },
  },
  actions: {
    ...capabilities.actions,
    [removeAction]: { description: "Remove a task.", args: obj({ id: str({ maxLength: 80 }) }), confirm: true },
    [archiveAction]: { description: "Archive the selected tasks.", args: obj({ rows: picked }) },
    [exportAction]: {
      description: "Export a collection of tasks.",
      args: obj({ rows: handle({ resource: "collection", of: rowsResource }) }),
    },
  },
  navigation: { schemes: [], relative: true },
};

// Local state for the local, compound, fromLocal and selection fixtures; `navigate` for the navigation fixture.
export const manifest = {
  ...formManifest,
  navigate: true as const,
  actions: [...formManifest.actions, removeAction, archiveAction, exportAction],
  local: obj({ open: bool(), title: str({ maxLength: 80 }), picked }),
  initialLocal: { open: false, title: "", picked: { mode: "include", keys: [] } },
};
