import { expect, test } from "bun:test";
import {
  type Intent,
  type LiveframeError,
  obj,
  type Result,
  str,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import {
  handleIntent,
  renderPlacement,
  reviveServed,
  type Served,
  type ServedRecord,
  toServedRecord,
  validateServedRecord,
} from "@arnilo/liveframe/host";
import { pack, type Scenario } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore } from "@arnilo/liveframe/store";
import { Ajv2020 } from "ajv/dist/2020.js";
import { formats, schemaDocument } from "../formats/registry.ts";
import { loadCases } from "./corpus-cases.ts";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const errorsOf = (result: Result<unknown>): readonly LiveframeError[] => {
  if (result.ok) throw new Error("Expected a failure");
  return result.errors;
};

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: {
      "tasks.claim": { description: "Claim a task", args: obj({ id: str({ maxLength: 20 }) }) },
      "tasks.extra": { description: "Not in the manifest", args: obj({ id: str({ maxLength: 20 }) }) },
    },
    sources: { "notes.read": { description: "A note", params: obj({}), result: str({ maxLength: 20 }) } },
  }),
);
const install = { catalog, capabilities };
const installs = { "proof.ui@1": install };
const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const manifest = {
  format: "liveframe-manifest/1",
  id: "tasks",
  version: "1.0.0",
  catalogId: "proof.ui@1",
  params: schema({}),
  state: schema({ label: { type: "string", maxLength: 10 } }),
  context: schema({}),
  initialState: { label: "first" },
  sources: { note: { source: "notes.read", params: {} } },
  actions: ["tasks.claim"],
};
const press = (name: string) => ({
  key: name,
  kind: "button",
  props: { label: name },
  events: { onPress: { type: "action", name, args: { id: "t1" } } },
});
const template = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { key: "title", kind: "text", props: { text: { $path: "state.label" } } },
      { key: "note", kind: "text", props: { text: { $path: "data.note" } } },
      press("tasks.claim"),
    ],
  },
};

async function fixture() {
  const scenario: Scenario = {
    name: "default",
    params: {},
    state: { label: "first" },
    context: {},
    data: { note: "hello" },
  };
  const pkg = value(pack({ template, manifest, scenarios: [scenario] } as never, install));
  const store = memoryStore();
  await store.putPackage(pkg);
  await store.putPlacement({ id: "p1", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });
  const host = {
    store,
    runner: templateRunner(),
    installs,
    resolve: async () => ({ note: { ok: true as const, value: "hello" } }),
  };
  const args = { ...host, placementId: "p1", catalogId: "proof.ui@1", scope: "u-42", viewer: "alice", context: {} };
  const first = value(await renderPlacement(args)).served;
  return { pkg, store, host, args, first };
}

/** The record as a backend hands it back: through JSON. */
const stored = (served: Served): ServedRecord => JSON.parse(JSON.stringify(toServedRecord(served)));

const nodeOf = (tree: UiTree, kind: string): UiNode => {
  const walk = (node: UiNode): UiNode | undefined =>
    node.kind === kind ? node : node.children?.map(walk).find((found) => found !== undefined);
  const found = walk(tree.root);
  if (!found) throw new Error(`No ${kind}`);
  return found;
};

let minted = 0;
const claim = (f: Awaited<ReturnType<typeof fixture>>, served: Served, node = nodeOf(served.tree, "button")) =>
  handleIntent<string>({
    ...f.host,
    served,
    origin: {
      surfaceId: served.tree.surfaceId,
      revision: served.revision,
      nodeId: node.id as string,
      event: "onPress",
      intentId: `intent-${String(++minted).padStart(10, "0")}`,
    },
    intent: node.events?.onPress as Intent,
    viewer: "alice",
    context: {},
    authorize: async () => true,
    dispatch: async () => ({ ok: true, value: null }),
  });

test("record_round_trips_through_json_and_revives_to_an_equal_served", async () => {
  const f = await fixture();
  const record = stored(f.first);
  expect(record.format).toBe("liveframe-served/1");
  expect(value(validateServedRecord(record))).toBe(record);
  // A plain copy: changing the record never reaches the served value.
  expect(toServedRecord(f.first).tree).not.toBe(f.first.tree);

  const revived = value(await reviveServed(record, f.host));
  const { validator: _v, manifest: _m, ...data } = f.first;
  const { validator, manifest: revivedManifest, ...revivedData } = revived;
  expect(revivedData).toEqual(data);
  expect(revivedManifest).toEqual(f.first.manifest);
  // The validator is the one `/runner-kit` keeps for this install and package (LF-31), not a new compile.
  expect(validator).toBe(f.first.validator);

  // As `previous`, the revived value renders exactly as the original does: a skip, then the same tree and patch.
  for (const previous of [f.first, revived])
    expect(value(await renderPlacement({ ...f.args, previous })).skipped).toBe(true);
  const changed = { ...f.args, state: { label: "second" } };
  const fromOriginal = value(await renderPlacement({ ...changed, previous: f.first }));
  const fromRevived = value(await renderPlacement({ ...changed, previous: revived }));
  if (fromOriginal.skipped || fromRevived.skipped) throw new Error("Expected a render");
  expect(fromRevived.patch).toBeDefined();
  expect(fromRevived.patch).toEqual(fromOriginal.patch as never);
  expect(toServedRecord(fromRevived.served)).toEqual(toServedRecord(fromOriginal.served));

  // As `served`, it accepts the same intents.
  expect((await claim(f, f.first)).ok).toBe(true);
  expect((await claim(f, revived)).ok).toBe(true);
}, 30000);

test("revive_rejects_each_untrusted_record", async () => {
  const f = await fixture();
  const record = stored(f.first);
  const tree = record.tree;
  const unknown = { ...tree.root, children: [{ id: "root/x", kind: "nope", props: {} }] };
  const swapped = { ...record.package, hash: `sha256-${"0".repeat(64)}` };
  const cases: [string, unknown, LiveframeError["kind"], string][] = [
    ["unknown format", { ...record, format: "liveframe-served/2" }, "invalid-document", "/format"],
    ["a field that is not JSON", { ...record, state: { label: Number.NaN } }, "invalid-document", "/state/label"],
    ["a package the store lacks", { ...record, package: { ...swapped, version: "9.9.9" } }, "not-found", "/package"],
    ["a hash that differs", { ...record, package: swapped }, "hash-mismatch", "/package/hash"],
    [
      "a catalog the host has not installed",
      { ...record, tree: { ...tree, catalogId: "other.ui@1" } },
      "catalog-mismatch",
      "/tree/catalogId",
    ],
    [
      "a tree that fails validation",
      { ...record, tree: { ...tree, root: unknown } },
      "unknown-component",
      "/tree/root",
    ],
    ["a revision that differs", { ...record, revision: record.revision + 1 }, "invalid-document", "/revision"],
  ];
  for (const [name, doc, kind, pointer] of cases) {
    const [error] = errorsOf(await reviveServed(doc, f.host));
    expect({ name, kind: error?.kind, under: error?.pointer.startsWith(pointer) }).toEqual({ name, kind, under: true });
  }
});

test("revive_never_compiles_from_the_record", async () => {
  const f = await fixture();
  const record = stored(f.first);
  const forged = { ...f.pkg.manifest, actions: ["tasks.claim", "tasks.extra"] };
  // An extra field is refused by structure, whatever it holds.
  expect(errorsOf(await reviveServed({ ...record, manifest: forged }, f.host))[0]?.kind).toBe("invalid-document");

  // A tree that offers the forged action fails against the verified manifest, with or without the forged field.
  const { key: _key, ...node } = press("tasks.extra");
  const extra = { ...node, id: "root/tasks.extra" };
  const root = { ...record.tree.root, children: [...(record.tree.root.children ?? []), extra] };
  const offering = { ...record, tree: { ...record.tree, root } };
  expect(errorsOf(await reviveServed(offering, f.host))[0]?.kind).toBe("undeclared-action");

  // A revived surface never accepts an intent for it: its validator is the verified manifest's.
  const revived = value(await reviveServed(record, f.host));
  const refused = await claim(f, { ...revived, tree: { ...revived.tree, root } as UiTree }, extra as UiNode);
  expect(refused.ok).toBe(false);
});

test("revived_validator_is_reused_by_the_next_render", async () => {
  const f = await fixture();
  const revived = value(await reviveServed(stored(f.first), f.host));
  const next = value(await renderPlacement({ ...f.args, state: { label: "second" }, previous: revived }));
  expect(next.served.validator).toBe(revived.validator);

  // `checkOffered` does not walk the revived tree again on the first intent: revive registered the pair.
  const real = revived.validator as { validateTree: (tree: unknown, options?: unknown) => unknown };
  const original = real.validateTree;
  real.validateTree = (tree, options) => {
    if (tree === revived.tree) throw new Error("walked the revived tree again");
    return original.call(revived.validator, tree, options);
  };
  try {
    expect((await claim(f, revived)).ok).toBe(true);
  } finally {
    real.validateTree = original;
  }
});

test("served_schema_and_checker_agree_on_the_corpus", async () => {
  const ajv = new Ajv2020({ strict: true, formats: { regex: true } });
  for (const name of Object.keys(formats) as (keyof typeof formats)[]) ajv.addSchema(schemaDocument(name));
  const published = ajv.getSchema("urn:liveframe:served:1");
  if (!published) throw new Error("Missing schema: served");
  const cases = (await loadCases()).filter((entry) => entry.format === "served");
  expect(cases.length).toBeGreaterThanOrEqual(4);
  const f = await fixture();
  const record = stored(f.first);
  const docs = [
    ...cases.map((entry) => entry.doc),
    record,
    { ...record, key: "not-a-key" },
    { ...record, scope: "x".repeat(129) },
    { ...record, bound: { "Not-A-Name": { source: "notes.read", params: {} } } },
    { ...record, extra: true },
  ];
  for (const doc of docs) expect(published(doc)).toBe(validateServedRecord(doc).ok);
  expect(validateServedRecord(record).ok).toBe(true);
});
