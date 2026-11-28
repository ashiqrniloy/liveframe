// A host for the session tests, and the child process of `two_processes_continue_one_patch_chain`:
// `bun session-process.ts render <dir>` prints the session record it wrote; `… intent <dir>` reads one on stdin,
// handles a `setState` intent against it and prints the frame and the served tree.
import {
  obj,
  type Result,
  str,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { createSession, memoryServedStore, type ServedStore, type SessionRecord } from "@arnilo/liveframe/host";
import { pack, type Scenario } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import type { Store } from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import catalogDoc from "./proof/catalog.json" with { type: "json" };

export function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: { "tasks.claim": { description: "Claim a task", args: obj({ id: str({ maxLength: 20 }) }) } },
    sources: { "notes.read": { description: "A note", params: obj({}), result: str({ maxLength: 20 }) } },
  }),
);
export const install = { catalog, capabilities };
export const installs = { "proof.ui@1": install };
const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const manifest = (version: string) => ({
  format: "liveframe-manifest/1",
  id: "tasks",
  version,
  catalogId: "proof.ui@1",
  params: schema({}),
  state: schema({ label: { type: "string", maxLength: 10 } }),
  context: schema({}),
  initialState: { label: "first" },
  sources: { note: { source: "notes.read", params: {} } },
  actions: ["tasks.claim"],
});
const template = (heading: string) => ({
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { key: "heading", kind: "text", props: { text: heading } },
      { key: "title", kind: "text", props: { text: { $path: "state.label" } } },
      { key: "note", kind: "text", props: { text: { $path: "data.note" } } },
      {
        key: "claim",
        kind: "button",
        props: { label: "Claim" },
        events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } },
      },
      {
        key: "field",
        kind: "textField",
        props: { label: "Label", value: { $path: "state.label" } },
        events: { onChange: { type: "setState", key: "label" } },
      },
    ],
  },
});
const scenario: Scenario = { name: "default", params: {}, state: { label: "first" }, context: {}, data: { note: "a" } };

/** `tasks@<version>`; a different `heading` gives a different hash. */
export const packageOf = (version = "1.0.0", heading = "Tasks") =>
  value(pack({ template: template(heading), manifest: manifest(version), scenarios: [scenario] } as never, install));

/** One placement `p1` of `tasks@1.0.0` in `store`. */
export async function seed(store: Store) {
  await store.putPackage(packageOf());
  await store.putPlacement({ id: "p1", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });
}

/** The host's wiring over `store`; `note()` is what the source answers on each read. */
export const wiringOf = (store: Store, note: () => string = () => "a") => ({
  store,
  runner: templateRunner(),
  installs,
  resolve: async () => ({ note: { ok: true as const, value: note() } }),
});

export const renderArgs = { placementId: "p1", catalogId: "proof.ui@1", scope: "u-42", viewer: "alice", context: {} };
export const KEY = JSON.stringify(["viewer-session-1", "p1", "u-42"]);

export function nodeOf(tree: UiTree, kind: string): UiNode {
  const walk = (node: UiNode): UiNode | undefined =>
    node.kind === kind ? node : node.children?.map(walk).find((found) => found !== undefined);
  const found = walk(tree.root);
  if (!found) throw new Error(`No ${kind}`);
  return found;
}

/** What a client posts for `kind`'s first event, at `tree`'s revision. */
export function posted(tree: UiTree, kind: "button" | "textField", intentId: string) {
  const node = nodeOf(tree, kind);
  const event = kind === "button" ? "onPress" : "onChange";
  return {
    origin: { surfaceId: tree.surfaceId, revision: tree.revision, nodeId: node.id as string, event, intentId },
    intent:
      kind === "button"
        ? { type: "action" as const, name: "tasks.claim", args: { id: "t1" } }
        : { type: "setState" as const, key: "label", value: "second" },
  };
}

if (import.meta.main) {
  const [mode, dir] = process.argv.slice(2) as ["render" | "intent", string];
  const wiring = wiringOf(fileStore(dir));
  const served: ServedStore = memoryServedStore();
  const session = createSession(wiring, served);
  if (mode === "render") {
    value(await session.render({ ...renderArgs, key: KEY }));
    console.log(JSON.stringify(await served.get(KEY)));
  } else {
    const record = JSON.parse(await Bun.stdin.text()) as SessionRecord;
    await served.put(KEY, undefined, record);
    const { origin, intent } = posted(record.served.tree, "textField", "intent-0000000001");
    const answered = value(
      await session.intent({
        key: KEY,
        origin,
        intent,
        viewer: "alice",
        context: {},
        accepted: record.served.revision,
        authorize: async () => true,
        dispatch: async () => ({ ok: true }),
      }),
    );
    console.log(JSON.stringify({ frame: answered.frame, tree: answered.handled.served.tree }));
  }
}
