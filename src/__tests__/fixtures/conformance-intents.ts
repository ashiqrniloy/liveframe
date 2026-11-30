// What the renderer conformance fixtures add for the intent cases, shared by the React and DOM pages: a
// confirm-required action, a debounced event, a button that raises a selection for a bulk action, and navigation.
import { bool, type Capabilities, type Catalog, type Definition, obj, selectionSchema, str } from "../../index.ts";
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
    definitions: formCatalog.definitions.map((definition: Definition): Definition => {
      const commit = definition.events.onCommit;
      if (definition.kind === "button")
        return { ...definition, events: { ...definition.events, onSelectionChange: selection } };
      return rated && definition.kind === "textField" && commit
        ? { ...definition, events: { ...definition.events, onCommit: { ...commit, debounceMs } } }
        : definition;
    }),
  };
}
export const catalog = conformanceCatalog();

export const conformanceCapabilities: Capabilities = {
  ...capabilities,
  actions: {
    ...capabilities.actions,
    [removeAction]: { description: "Remove a task.", args: obj({ id: str({ maxLength: 80 }) }), confirm: true },
    [archiveAction]: { description: "Archive the selected tasks.", args: obj({ rows: picked }) },
  },
  navigation: { schemes: [], relative: true },
};

// Local state for the local, compound, fromLocal and selection fixtures; `navigate` for the navigation fixture.
export const manifest = {
  ...formManifest,
  navigate: true as const,
  actions: [...formManifest.actions, removeAction, archiveAction],
  local: obj({ open: bool(), title: str({ maxLength: 80 }), picked }),
  initialLocal: { open: false, title: "", picked: { mode: "include", keys: [] } },
};
