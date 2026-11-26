// What the renderer conformance fixtures add for the intent cases, shared by the React and DOM pages: a
// confirm-required action and a debounced event.
import { type Capabilities, type Catalog, type Definition, obj, str } from "../../index.ts";
import { capabilities, catalog as formCatalog } from "./object-events.ts";

/** The action the capabilities mark `confirm: true`; the `ungated` subject posts it anyway. */
export const removeAction = "tasks.remove";
/** `textField.onCommit` waits this long; the fixture's commits come far faster than that. */
const debounceMs = 500;

/** The fixtures' catalog with `textField.onCommit` debounced; `rated: false` is the subject that ignores the rate. */
export function conformanceCatalog(rated = true): Catalog {
  return {
    ...formCatalog,
    definitions: formCatalog.definitions.map((definition: Definition): Definition => {
      const commit = definition.events.onCommit;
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
  },
};
