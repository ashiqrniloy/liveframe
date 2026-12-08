/**
 * Plan 051 Task 6: upload through the app, the handle carry, and `verifyHandle` (spec §5, §7.7 H4a, §11, design U).
 * Task 8: a select-all bulk action over a collection handle at the host (design B).
 */
import { expect, test } from "bun:test";
import {
  type Capabilities,
  type Catalog,
  checkOffered,
  classifyCatalogChange,
  compileValidator,
  type Definition,
  handle,
  type Intent,
  type IntentOrigin,
  type Json,
  type Manifest,
  obj,
  type Result,
  selectionSchema,
  str,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { handleIntent, type HostEvent, renderPlacement } from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore } from "@arnilo/liveframe/store";
import { createSurfaceCore, type SurfaceCoreOptions, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { generateDigest } from "../sdk/gen.ts";
import capabilitiesDoc from "../../conformance/corpus/common/handle-capabilities.json" with { type: "json" };
import catalogDoc from "../../conformance/corpus/common/handle-catalog.json" with { type: "json" };
import manifestDoc from "../../conformance/corpus/common/handle-manifest.json" with { type: "json" };
import {
  attachAction,
  attachmentsResource,
  catalog as fixtureCatalog,
  conformanceCapabilities,
  manifest as fixtureManifest,
  rowsResource,
} from "./fixtures/conformance-intents.ts";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

// The surface half: the renderer fixtures' `filePicker`, whose `onUpload` is bound into `tasks.attach`.
const validator = compileValidator({
  catalog: fixtureCatalog,
  capabilities: conformanceCapabilities,
  manifest: fixtureManifest,
});
const picker: UiNode = {
  id: "root/attach",
  kind: "filePicker",
  props: { label: "Attachment" },
  events: { onUpload: { type: "action", name: attachAction, args: {}, bind: "file" } },
};
const surfaceTree: UiTree = {
  format: "liveframe/1",
  catalogId: fixtureCatalog.catalogId,
  surfaceId: "s",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children: [picker] },
};
const fileHandle = { $handle: "v1.upload", of: attachmentsResource };
const bytes = { opaque: true };

function surface(options: Partial<SurfaceCoreOptions> = {}) {
  const events: SurfaceEvent[] = [];
  const intents: Intent[] = [];
  const core = createSurfaceCore({
    catalog: fixtureCatalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    onEvent: (event) => void events.push(event),
    ...options,
  });
  value(core.accept(surfaceTree));
  const node = core.snapshot().root?.items[0];
  if (!node) throw new Error("No picker");
  return { node, events, intents };
}

test("upload_result_must_be_a_declared_file_handle", async () => {
  const seen: unknown[] = [];
  const good = surface({
    uploads: async (given, request) => {
      seen.push(given, request);
      return { ...fileHandle };
    },
  });
  const answered = await good.node.upload(bytes, { resource: attachmentsResource });
  expect(answered).toEqual(fileHandle);
  expect(Object.isFrozen(answered)).toBe(true);
  // The bytes pass through untouched; the core never reads them.
  expect(seen[0]).toBe(bytes);
  expect(seen[1]).toEqual({ resource: attachmentsResource });
  expect(good.events).toEqual([]);

  const refusals: [string, Partial<SurfaceCoreOptions>, string][] = [
    ["malformed", { uploads: async () => ({ $handle: "v1.upload" }) as never }, attachmentsResource],
    [
      "another resource",
      { uploads: async () => ({ $handle: "v1.upload", of: rowsResource }) as never },
      attachmentsResource,
    ],
    ["a string", { uploads: async () => "v1.upload" as never }, attachmentsResource],
    ["a throw", { uploads: async () => Promise.reject(new Error("SECRET")) }, attachmentsResource],
    ["no uploader", {}, attachmentsResource],
    ["a collection resource", { uploads: async () => ({ ...fileHandle }) }, rowsResource],
    ["an undeclared resource", { uploads: async () => ({ ...fileHandle }) }, "tasks.unknown"],
  ];
  for (const [what, options, resource] of refusals) {
    const { node, events } = surface(options);
    await expect(node.upload(bytes, { resource }), what).rejects.toMatchObject({ name: "RendererError" });
    expect(events, what).toEqual([{ type: "upload-rejected", nodeId: picker.id }]);
    expect(JSON.stringify(events)).not.toContain("SECRET");
  }
});

test("handle_carry_rejects_a_non_handle_value", async () => {
  const { node, events, intents } = surface();
  for (const bad of ["v1.upload", { $handle: "v1.upload", of: rowsResource }, { $handle: "", of: attachmentsResource }])
    expect(() => node.emit("onUpload", bad as Json)).toThrow();
  expect(events.map((event) => event.type === "emit-rejected" && event.reason)).toEqual([
    "invalid-value",
    "invalid-value",
    "invalid-value",
  ]);
  expect(intents).toEqual([]);
  await node.emit("onUpload", fileHandle);
  expect(intents).toEqual([{ type: "action", name: attachAction, args: { file: fileHandle } }]);
  // At the host, the completed argument is checked against the capability's `of`.
  const origin: IntentOrigin = { surfaceId: "s", revision: 1, nodeId: picker.id, event: "onUpload" };
  expect(checkOffered(surfaceTree, origin, intents[0] as Intent, validator).ok).toBe(true);
  const other = { type: "action", name: attachAction, args: { file: { $handle: "v1", of: "tasks.other" } } };
  expect(checkOffered(surfaceTree, origin, other as Intent, validator).ok).toBe(false);
});

test("handle_carry_is_a_file_handle_in_the_catalog_and_the_digest", () => {
  const base = fixtureCatalog.definitions.find((d) => d.kind === "filePicker") as Definition;
  const withCarry = (carries: unknown): Catalog =>
    ({
      ...fixtureCatalog,
      definitions: fixtureCatalog.definitions.map((d) =>
        d === base ? { ...d, events: { onUpload: { ...base.events.onUpload, carries } } } : d,
      ),
    }) as Catalog;
  expect(validateCatalog(withCarry({ handle: "collection" })).ok).toBe(false);
  expect(classifyCatalogChange(fixtureCatalog, withCarry("string")).level).toBe("major");
  expect(classifyCatalogChange(fixtureCatalog, withCarry({ handle: "file" })).level).toBe("none");
  expect(generateDigest(fixtureCatalog)).toContain("onUpload(handle<file>)");
});

// The host half: the corpus resources, a picker bound into `documents.attach`, and an action that takes no handle.
const catalog = value(
  validateCatalog({
    ...catalogDoc,
    definitions: [
      ...catalogDoc.definitions,
      {
        kind: "filePicker",
        description: "Uploads a file and raises its handle.",
        variants: ["default"],
        defaultVariant: "default",
        slots: ["root"],
        props: obj({}),
        children: "none",
        events: { onUpload: { carries: { handle: "file" }, description: "The uploaded file's handle." } },
        styleProps: [],
        a11y: { role: "group" },
      },
    ],
  }),
);
const base = capabilitiesDoc as unknown as Capabilities;
/** A selection of audit rows by `id`: what a grid's select-all holds in local state and a bulk action sends. */
const picked = selectionSchema(str({ maxLength: 64 }), 256);
const capabilities = value(
  validateCapabilities({
    ...base,
    actions: {
      ...base.actions,
      "audit.note": { description: "Note.", args: obj({ text: str({ maxLength: 20 }) }) },
      "audit.archive": {
        description: "Archive the selected rows of an audit collection.",
        args: obj({ rows: handle({ resource: "collection", of: "audit.rows" }), selection: picked }),
      },
    },
  }),
);
const install = { catalog, capabilities };
const manifest = { ...(manifestDoc as unknown as Manifest), actions: ["documents.attach", "audit.note"] };
const template = {
  format: "liveframe-template/1",
  root: {
    kind: "filePicker",
    events: { onUpload: { type: "action", name: "documents.attach", args: {}, bind: "file" } },
  },
};
const noting = {
  format: "liveframe-template/1",
  root: { kind: "button", events: { onPress: { type: "action", name: "audit.note", args: { text: "hi" } } } },
};
const ISSUED = "v1.issued";

async function served(doc: Record<string, unknown> = template, placed: Manifest = manifest) {
  const scenario = {
    name: "default",
    params: {},
    state: {},
    context: {},
    data: { audit: { rows: { $handle: "scenario", of: "audit.rows" } } },
  };
  const store = memoryStore();
  await store.putPackage(value(pack({ template: doc, manifest: placed, scenarios: [scenario] } as never, install)));
  await store.putPlacement({ id: "p1", slot: "main", widget: { id: "audit", version: "1.0.0" }, params: {} });
  const args = {
    store,
    runner: templateRunner(),
    installs: { "corpus.ui@1": install },
    resolve: async () => ({ audit: { ok: true as const, value: { rows: { $handle: "v1.rows", of: "audit.rows" } } } }),
    placementId: "p1",
    catalogId: "corpus.ui@1",
    viewer: "alice",
    context: {},
  };
  return { args, served: value(await renderPlacement(args)).served };
}

/** Posts the root's event with `filled` as its value, and records which host callbacks ran. */
async function post(
  filled: Json | undefined,
  hooks: { verifyHandle?: (handle: unknown, viewer: string) => boolean | Promise<boolean> } = {},
  doc?: Record<string, unknown>,
) {
  const { args, served: current } = await served(doc);
  const root = current.tree.root;
  const event = Object.keys(root.events ?? {})[0] as string;
  const offered = root.events?.[event] as Extract<Intent, { type: "action" }> & { bind?: string };
  const { bind, ...rest } = offered;
  const intent: Intent = bind ? { ...rest, args: { [bind]: filled as Json } } : rest;
  const calls: string[] = [];
  const events: HostEvent[] = [];
  const handled = await handleIntent<string>({
    ...args,
    served: current,
    origin: {
      surfaceId: current.tree.surfaceId,
      revision: current.tree.revision,
      nodeId: root.id,
      event,
      intentId: "intent-0000000001",
    },
    intent,
    onEvent: (e) => void events.push(e),
    authorize: () => {
      calls.push("authorize");
      return true;
    },
    ...(hooks.verifyHandle
      ? {
          verifyHandle: (posted: unknown, viewer: string) => {
            calls.push(`verify ${JSON.stringify(posted)}`);
            return hooks.verifyHandle?.(posted, viewer) ?? false;
          },
        }
      : {}),
    dispatch: async () => {
      calls.push("dispatch");
      return { ok: true };
    },
  });
  return { handled, calls, events };
}
const refusedFor = (events: readonly HostEvent[]) =>
  events.flatMap((event) => (event.type === "intent-refused" ? [event.reason] : []));

test("intent_with_an_unissued_handle_is_refused_before_authorize", async () => {
  const forged = { $handle: "v1.forged", of: "documents.upload" };
  const issuedTo = (posted: unknown, viewer: string) =>
    viewer === "alice" && (posted as { $handle: string }).$handle === ISSUED;
  const refused = await post(forged, { verifyHandle: issuedTo });
  expect(refused.calls).toEqual([`verify ${JSON.stringify(forged)}`]);
  expect(refusedFor(refused.events)).toEqual(["handle"]);
  expect(value(refused.handled).actions).toEqual({
    "documents.attach": { status: "refused", action: "documents.attach", reason: "Not allowed" },
  });
  // A throwing check refuses too.
  const thrown = await post(forged, {
    verifyHandle: () => {
      throw new Error("down");
    },
  });
  expect(thrown.calls.filter((call) => !call.startsWith("verify"))).toEqual([]);
  expect(refusedFor(thrown.events)).toEqual(["handle"]);
  // The issued token passes, then `authorize` and `dispatch` run.
  const issued = { $handle: ISSUED, of: "documents.upload" };
  const ran = await post(issued, { verifyHandle: issuedTo });
  expect(ran.calls).toEqual([`verify ${JSON.stringify(issued)}`, "authorize", "dispatch"]);
});

test("intent_with_a_handle_and_no_verifyHandle_is_refused", async () => {
  const { calls, events } = await post({ $handle: ISSUED, of: "documents.upload" });
  expect(calls).toEqual([]);
  expect(refusedFor(events)).toEqual(["handle"]);
});

test("intent_without_handles_never_calls_verifyHandle", async () => {
  const { calls, events } = await post(undefined, { verifyHandle: () => false }, noting);
  expect(calls).toEqual(["authorize", "dispatch"]);
  expect(refusedFor(events)).toEqual([]);
});

test("select_all_bulk_action_over_a_handle_is_verified_and_checked", async () => {
  // A button that archives the collection the source answered, with the selection a grid holds in local state.
  const archiving = {
    format: "liveframe-template/1",
    root: {
      kind: "button",
      events: {
        onPress: {
          type: "action",
          name: "audit.archive",
          args: { rows: { $path: "data.audit.rows" } },
          fromLocal: { selection: "picked" },
        },
      },
    },
  };
  const placed: Manifest = {
    ...manifest,
    actions: ["audit.archive"],
    local: obj({ picked }),
    initialLocal: { picked: { mode: "include", keys: [] } },
  } as Manifest;
  const { args, served: current } = await served(archiving, placed);
  const rows = { $handle: "v1.rows", of: "audit.rows" };
  const send = async (selection: Json) => {
    const calls: string[] = [];
    const events: HostEvent[] = [];
    const handled = await handleIntent<string>({
      ...args,
      served: current,
      origin: {
        surfaceId: current.tree.surfaceId,
        revision: current.tree.revision,
        nodeId: current.tree.root.id,
        event: "onPress",
        intentId: "intent-0000000002",
      },
      intent: { type: "action", name: "audit.archive", args: { rows, selection } },
      onEvent: (e) => void events.push(e),
      verifyHandle: (posted, viewer) => {
        calls.push(`verify ${viewer} ${JSON.stringify(posted)}`);
        return viewer === "alice" && JSON.stringify(posted) === JSON.stringify(rows);
      },
      authorize: () => {
        calls.push("authorize");
        return true;
      },
      dispatch: async (intent) => {
        calls.push(`dispatch ${JSON.stringify(intent.type === "action" ? intent.args : null)}`);
        return { ok: true };
      },
    });
    return { handled, calls, events };
  };
  // Select all, clear two rows on a later page: one small value, and the app's check sees the issued handle first.
  const selection = { mode: "exclude", keys: ["a4012", "a4019"] };
  const sent = await send(selection);
  expect(sent.calls).toEqual([
    `verify alice ${JSON.stringify(rows)}`,
    "authorize",
    `dispatch ${JSON.stringify({ rows, selection })}`,
  ]);
  // A selection is checked against the capability's `args` like any other value, before any host callback runs.
  for (const bad of [
    { mode: "all", keys: [] },
    { mode: "exclude", keys: [{ id: "a1", actor: "ada" }] },
    { mode: "exclude", keys: ["a1", "a1"] },
  ]) {
    const refused = await send(bad);
    expect(refused.calls).toEqual([]);
    expect(value(refused.handled).actions["audit.archive"]).toMatchObject({
      status: "refused",
      reason: "Not accepted",
    });
  }
});
