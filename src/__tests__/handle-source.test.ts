/** Plan 051 Task 3: a source answers a handle, and its shape reaches the widget and agents (spec §7.1, §7.2, §7.6, §7.7). */
import { expect, test } from "bun:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  type Capabilities,
  type Catalog,
  capabilitiesFor,
  handle,
  type Intent,
  type IntentOrigin,
  type Json,
  type Manifest,
  obj,
  type Result,
  type UiNode,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { createAuthoring } from "@arnilo/liveframe/authoring";
import { handleIntent, renderPlacement } from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { inProcessRunner, templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore } from "@arnilo/liveframe/store";
import { validateTemplate } from "@arnilo/liveframe/template";
import type { HostEvent, SourceResult } from "../host/index.ts";
import { generateDigest, generateTemplateSchema } from "../sdk/gen.ts";
import capabilitiesDoc from "../../conformance/corpus/common/handle-capabilities.json" with { type: "json" };
import catalogDoc from "../../conformance/corpus/common/handle-catalog.json" with { type: "json" };
import manifestDoc from "../../conformance/corpus/common/handle-manifest.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const TOKEN = "v1.SECRET-TOKEN";
const base = capabilitiesDoc as unknown as Capabilities;
const catalog = value(validateCatalog(catalogDoc)) as Catalog;
/** The corpus capabilities, plus an action over the collection so a tree can offer a handle in its arguments. */
const capabilities = value(
  validateCapabilities({
    ...base,
    actions: {
      ...base.actions,
      "audit.export": {
        description: "Export the rows.",
        args: obj({ rows: handle({ resource: "collection", of: "audit.rows" }) }),
      },
    },
  }),
);
const install = { catalog, capabilities };
const installs = { "corpus.ui@1": install };
const manifest = { ...(manifestDoc as unknown as Manifest), actions: ["documents.attach", "audit.export"] };

const rows = { $path: "data.audit.rows" };
const template = (root: Record<string, unknown>) => ({ format: "liveframe-template/1", root });
const table = template({
  kind: "pagedRows",
  props: { label: "Audit", rows },
});
const exporting = template({
  kind: "button",
  events: { onPress: { type: "action", name: "audit.export", args: { rows } } },
});

const issued = (token: string, of = "audit.rows") => ({ rows: { $handle: token, of } });

async function placed(doc: Record<string, unknown>) {
  const data = { audit: issued("scenario") };
  const scenario = { name: "default", params: {}, state: {}, context: {}, data };
  const pkg = value(pack({ template: doc, manifest, scenarios: [scenario] } as never, install));
  const store = memoryStore();
  await store.putPackage(pkg);
  await store.putPlacement({ id: "p1", slot: "main", widget: { id: "audit", version: "1.0.0" }, params: {} });
  return store;
}

const wiring = async (doc: Record<string, unknown>, answer: Json, events: HostEvent[] = []) => ({
  store: await placed(doc),
  runner: templateRunner(),
  installs,
  resolve: async (): Promise<Record<string, SourceResult>> => ({ audit: { ok: true, value: answer } }),
  placementId: "p1",
  catalogId: "corpus.ui@1",
  viewer: "alice",
  context: {},
  onEvent: (event: HostEvent) => events.push(event),
});

test("source_handle_reaches_the_widget_as_data", async () => {
  const rendered = value(await renderPlacement(await wiring(table, issued(TOKEN))));
  expect(rendered.served.tree.root.props?.rows).toEqual({ $handle: TOKEN, of: "audit.rows" });
});

test("malformed_source_handle_is_invalid_result", async () => {
  for (const answer of [
    issued(""),
    issued("x".repeat(513)),
    issued(TOKEN, "other.rows"),
    issued(TOKEN, "documents.upload"),
    { rows: { $handle: TOKEN } },
    { rows: { $handle: TOKEN, of: "audit.rows", extra: 1 } },
    { rows: TOKEN },
  ]) {
    const events: HostEvent[] = [];
    const result = await renderPlacement(await wiring(table, answer as Json, events));
    expect(result.ok ? [] : result.errors.map((error) => error.pointer.slice(0, 11))).toEqual(["/data/audit"]);
    expect(events[0]).toEqual({
      type: "source-failed",
      placementId: "p1",
      alias: "audit",
      source: "audit.query",
      reason: "invalid-result",
    });
    expect(JSON.stringify(events)).not.toContain("SECRET");
  }
});

/** `kind pointer` for each error `validateTemplate` reports. */
function problems(root: Record<string, unknown>): string[] {
  const result = validateTemplate(template(root), { catalog, capabilities, manifest });
  return result.ok ? [] : result.errors.map((error) => `${error.kind} ${error.pointer}`);
}

test("template_operator_on_a_handle_is_a_static_error", () => {
  // A path read moves a handle, into a prop or an action's arguments, and through `$cond` and `$coalesce`.
  expect(problems(table.root)).toEqual([]);
  expect(problems(exporting.root)).toEqual([]);
  expect(problems({ kind: "pagedRows", props: { label: "A", rows: { $cond: [true, rows, null] } } })).toEqual([]);
  expect(problems({ kind: "pagedRows", props: { label: "A", rows: { $coalesce: [rows, null] } } })).toEqual([]);
  expect(
    problems({ $let: [{ as: "r", value: rows }], kind: "pagedRows", props: { label: "A", rows: { $path: "r" } } }),
  ).toEqual([]);
  const label = (expr: unknown) => ({ kind: "pagedRows", props: { label: expr, rows } });
  const show = (expr: unknown) => ({ kind: "pagedRows", $if: expr, props: { label: "A", rows } });
  // Every operator applied to one is refused, `$eq` included, and so is a path into one.
  for (const [root, pointer] of [
    [show({ $eq: [rows, rows] }), "/root/$if/$eq/0"],
    [show({ $ne: [rows, null] }), "/root/$if/$ne/0"],
    [show({ $not: rows }), "/root/$if/$not"],
    [label({ $text: rows }), "/root/props/label/$text"],
    [label({ $concat: [rows, "x"] }), "/root/props/label/$concat/0"],
    [show({ $len: rows }), "/root/$if/$len"],
    [show({ $contains: [rows, "x"] }), "/root/$if/$contains/0"],
    [show({ $get: [rows, "of"] }), "/root/$if/$get/0"],
    [label({ $merge: [rows, { a: "b" }] }), "/root/props/label/$merge/0"],
    [show({ $at: [rows, 0] }), "/root/$if/$at/0"],
    [label({ $path: "data.audit.rows.$handle" }), "/root/props/label/$path"],
    [label({ $path: "data.audit.rows.of" }), "/root/props/label/$path"],
  ] as const)
    expect(problems(root as Record<string, unknown>).map((problem) => problem.split(" ")[1])).toContain(pointer);
  // A template cannot build one: an object constructor refuses `$`-prefixed keys, and a `$lit` cannot fill a handle
  // form, in a prop or in an action's arguments. Where no handle form is bound, a `$lit` is as it was in 0.4.
  const built = { $handle: TOKEN, of: "audit.rows" };
  expect(problems({ kind: "pagedRows", props: { label: "A", rows: built } })).not.toEqual([]);
  expect(problems({ kind: "pagedRows", props: { label: "A", rows: { $lit: built } } })).toEqual([
    "invalid-prop /root/props/rows",
  ]);
  const literalArgs = { type: "action", name: "audit.export", args: { rows: { $lit: built } } };
  expect(problems({ kind: "button", events: { onPress: literalArgs } })).toEqual([
    "invalid-prop /root/events/onPress/args/rows",
  ]);
  expect(problems(label({ $coalesce: [{ $get: [{ $lit: built }, "of"] }, "none"] }))).toEqual([]);
});

test("host_events_hold_no_handle_token", async () => {
  const events: HostEvent[] = [];
  const args = await wiring(exporting, issued(TOKEN), events);
  const served = value(await renderPlacement(args)).served;
  const button = served.tree.root as UiNode;
  const intent = button.events?.onPress as Intent;
  expect(JSON.stringify(intent)).toContain(TOKEN);
  const origin: IntentOrigin = {
    surfaceId: served.tree.surfaceId,
    revision: served.tree.revision,
    nodeId: button.id as string,
    event: "onPress",
    intentId: "intent-0000000001",
  };
  const handled = await handleIntent<string>({
    ...args,
    served,
    origin,
    intent,
    authorize: () => true,
    verifyHandle: (posted) => posted.$handle === TOKEN,
    dispatch: async () => ({ ok: true, value: null }),
  });
  value(handled);
  // A refused render and a refused intent are reported too, and hold no token either.
  await renderPlacement(await wiring(exporting, issued(`${TOKEN}`, "other.rows"), events));
  await handleIntent<string>({
    ...args,
    served,
    origin: { ...origin, intentId: "intent-0000000002" },
    intent,
    authorize: () => false,
    verifyHandle: () => true,
    dispatch: async () => ({ ok: true, value: null }),
  });
  await handleIntent<string>({
    ...args,
    served,
    origin: { ...origin, intentId: "intent-0000000003" },
    intent,
    authorize: () => true,
    verifyHandle: () => true,
    dispatch: async () => {
      throw new Error(`no export for ${TOKEN}`);
    },
  });
  expect(events.map((event) => event.type)).toEqual([
    "source-failed",
    "render-failed",
    "intent-refused",
    "action-failed",
  ]);
  expect(JSON.stringify(events)).not.toContain("SECRET");
});

test("digest_lists_resources_a_manifest_can_reach", () => {
  const kept = value(capabilitiesFor(capabilities, manifestDoc as unknown as Manifest));
  const digest = generateDigest(catalog, { capabilities: kept });
  expect(digest).toContain("## Resources");
  expect(digest).toContain(
    "- audit.rows: collection of {actor: string≤80; id: string≤64}, at most 200 rows a page: Audit rows.",
  );
  expect(digest).toContain("- documents.upload: file, accept application/pdf, .pdf, image/*, at most 10485760 bytes");
  // `other.rows` is declared, but no source or action names it.
  expect(digest).not.toContain("other.rows");
  expect(generateDigest(catalog)).not.toContain("## Resources");
  // The template schema accepts a path read where a prop takes a handle.
  const ajv = new Ajv2020({ strict: false, unicodeRegExp: true });
  const check = ajv.compile(JSON.parse(generateTemplateSchema(catalog, { capabilities: kept })));
  expect(check(table)).toBe(true);
});

test("mcp_capabilities_tool_returns_resources", async () => {
  const authoring = createAuthoring({ catalog, capabilities, runner: inProcessRunner() });
  const listed = value(await authoring.listCapabilities());
  expect(listed.resources).toEqual(capabilities.resources);
});
