// Plan 047 Task 5: a selection carry, "these keys" or "every key except these" (spec §5, §8; design S.1–S.5).
import { describe, expect, test } from "bun:test";
import {
  arr,
  bool,
  type Capabilities,
  type Catalog,
  checkOffered,
  classifyCatalogChange,
  compileValidator,
  type Intent,
  int,
  type LiveframeError,
  obj,
  selectionSchema,
  str,
  type UiTree,
  validateCatalog,
  validateManifest,
} from "@arnilo/liveframe";
import { createSurfaceCore, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { generateDigest } from "../sdk/gen.ts";
import { validateTemplate } from "../template/index.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };

const key = str({ maxLength: 64 });
const rows = selectionSchema(key, 3);

/** The proof catalog, with a stack that raises a selection of up to 3 string keys, and a press. */
function catalogWith(events: Record<string, unknown> = {}): Catalog {
  const catalog = structuredClone(catalogJson);
  const stack = catalog.definitions.find((d) => d.kind === "stack");
  if (!stack) throw new Error("Missing stack");
  Object.assign(stack, {
    events: {
      onSelectionChange: { carries: { selection: { items: key, maxItems: 3 } }, description: "Selected rows." },
      onPress: { carries: "none", description: "Pressed." },
      ...events,
    },
  });
  return catalog as unknown as Catalog;
}
const catalogDoc = catalogWith();
const checked = validateCatalog(catalogDoc);
if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
const catalog = checked.value;

const capabilities: Capabilities = {
  format: "liveframe-capabilities/1",
  actions: {
    "tasks.archive": { description: "Archive.", args: obj({ list: str({ maxLength: 80 }), rows }) },
    "tasks.plain": { description: "Plain array.", args: obj({ rows: arr(key, { maxItems: 3, uniqueItems: true }) }) },
    "tasks.other": {
      description: "An object that is not a selection.",
      args: obj({
        rows: obj({ mode: str({ maxLength: 7, enum: ["include", "exclude"] }), keys: arr(key, { maxItems: 3 }) }),
      }),
    },
    "tasks.ids": { description: "Integer keys.", args: obj({ rows: selectionSchema(int(), 3) }) },
  },
  sources: {},
};
const manifest = {
  format: "liveframe-manifest/1",
  id: "w",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({ chosen: rows, flags: arr(key, { maxItems: 3, uniqueItems: true }), done: bool() }),
  context: obj({}),
  initialState: { chosen: { mode: "include", keys: [] }, flags: [], done: false },
  sources: {},
  actions: ["tasks.archive", "tasks.plain", "tasks.other", "tasks.ids"],
  local: obj({ picked: rows, expanded: arr(key, { maxItems: 3, uniqueItems: true }) }),
  initialLocal: { picked: { mode: "include", keys: [] }, expanded: [] },
} as const;
const validator = compileValidator({ catalog: catalogDoc, capabilities, manifest });

const tree = (events: Record<string, unknown>, extra: Record<string, unknown> = {}): UiTree =>
  ({
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "s",
    revision: 1,
    root: { id: "root", kind: "stack", props: {}, events, ...extra },
  }) as UiTree;
const errorsOf = (events: Record<string, unknown>): readonly LiveframeError[] => {
  const result = validator.validateTree(tree(events));
  return result.ok ? [] : result.errors;
};
const archive = (extra: Record<string, unknown> = {}): Intent =>
  ({ type: "action", name: "tasks.archive", args: { list: "l1" }, bind: "rows", ...extra }) as Intent;

/** A core over a root stack with `events`, with the intents it sends and the events it reports. */
function mount(events: Record<string, unknown>) {
  const intents: Intent[] = [];
  const reported: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    onEvent: (event) => void reported.push(event),
  });
  core.accept(tree(events));
  const emit = (event: string, value?: unknown) => core.snapshot().root?.emit(event, value as never);
  return { core, intents, reported, emit };
}

describe("the selection carry and its helper (S.1, S.2)", () => {
  test("selection_carry_validates_with_bounds", () => {
    for (const [selection, pointer] of [
      [{ items: key }, "/definitions/"],
      [{ items: key, maxItems: 257 }, "/maxItems"],
      [{ items: key, maxItems: 0 }, "/maxItems"],
      [{ items: { type: "boolean" }, maxItems: 3 }, "/items"],
      [{ items: { type: "number" }, maxItems: 3 }, "/items"],
      [{ items: arr(key, { maxItems: 2 }), maxItems: 3 }, "/items"],
      [{ items: str({ maxLength: 257 }), maxItems: 3 }, "/items"],
      [{ items: str({ maxLength: 8, nullable: true }), maxItems: 3 }, "/items"],
      [{ items: key, maxItems: 3, extra: 1 }, "/definitions/"],
    ] as const) {
      const result = validateCatalog(catalogWith({ onPick: { carries: { selection }, description: "Picked." } }));
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors[0]?.kind).toBe("invalid-document");
        expect(result.errors[0]?.pointer).toContain(pointer);
      }
    }
    expect(errorsOf({ onSelectionChange: { ...archive(), bind: undefined, bindAll: true } })[0]).toMatchObject({
      kind: "invalid-prop",
      pointer: "/root/events/onSelectionChange/bindAll",
    });
  });

  test("select_all_is_one_small_value", () => {
    const { intents, emit } = mount({ onSelectionChange: archive() });
    // "Every row", over a collection of any size, is one value with no keys.
    emit("onSelectionChange", { mode: "exclude", keys: [] });
    emit("onSelectionChange", { mode: "exclude", keys: ["r3", "r7"] });
    expect(intents).toEqual([
      { type: "action", name: "tasks.archive", args: { list: "l1", rows: { mode: "exclude", keys: [] } } },
      { type: "action", name: "tasks.archive", args: { list: "l1", rows: { mode: "exclude", keys: ["r3", "r7"] } } },
    ]);
    // The value never grows with the collection: at most `maxItems` keys, whatever the rows.
    expect(JSON.stringify(intents[0]).length).toBeLessThan(120);
  });

  test("the_digest_names_a_selection_carry", () => {
    expect(generateDigest(catalog)).toContain("onSelectionChange(selection of string≤64[≤3 unique])");
  });

  test("selection_schema_is_closed_and_recognised_by_structure", () => {
    expect(rows).toEqual({
      type: "object",
      properties: {
        mode: { type: "string", maxLength: 7, enum: ["include", "exclude"] },
        keys: { type: "array", items: key, maxItems: 3, uniqueItems: true },
      },
      required: ["mode", "keys"],
      additionalProperties: false,
    });
    // A hand-written equivalent with a description fits; the helper is a convenience, not a tag.
    const written = { ...JSON.parse(JSON.stringify(rows)), description: "Rows.", required: ["keys", "mode"] };
    const v = compileValidator({
      catalog: catalogDoc,
      capabilities: {
        ...capabilities,
        actions: {
          "tasks.archive": { description: "Archive.", args: obj({ list: str({ maxLength: 80 }), rows: written }) },
        },
      },
      manifest: { ...manifest, actions: ["tasks.archive"] },
    });
    expect(v.validateTree(tree({ onSelectionChange: archive() })).ok).toBe(true);
  });
});

describe("where a selection fits (S.1, S.3)", () => {
  test("selection_fits_only_the_helper_schema", () => {
    for (const events of [
      { onSelectionChange: archive() },
      { onSelectionChange: { type: "setState", key: "chosen" } },
      { onSelectionChange: { type: "setLocal", key: "picked" } },
      { onSelectionChange: { type: "setLocal", key: "picked", op: "set" } },
      { onSelectionChange: { ...archive(), local: [{ key: "picked" }] } },
      {
        onSelectionChange: {
          type: "action",
          name: "tasks.archive",
          args: { list: "l1" },
          fromLocal: { rows: "picked" },
        },
      },
      { onSelectionChange: { type: "setState", key: "chosen", fromLocal: "picked" } },
    ])
      expect(errorsOf(events)).toEqual([]);
    for (const [events, pointer] of [
      [{ onSelectionChange: archive({ name: "tasks.plain", args: {} }) }, "/bind"],
      [{ onSelectionChange: archive({ name: "tasks.other", args: {} }) }, "/bind"],
      // String keys never fill integer keys.
      [{ onSelectionChange: archive({ name: "tasks.ids", args: {} }) }, "/bind"],
      [{ onSelectionChange: { type: "setState", key: "flags" } }, "/value"],
      [{ onSelectionChange: { type: "setLocal", key: "expanded" } }, "/value"],
      [{ onSelectionChange: { type: "setLocal", key: "picked", op: "toggle" } }, "/op"],
      [{ onSelectionChange: { type: "setLocal", key: "picked", op: "add", value: "r1" } }, "/op"],
      [
        { onPress: { type: "action", name: "tasks.plain", args: {}, fromLocal: { rows: "picked" } } },
        "/fromLocal/rows",
      ],
      [{ onPress: { type: "setState", key: "flags", fromLocal: "picked" } }, "/fromLocal"],
    ] as const)
      expect(errorsOf(events)[0]).toMatchObject({
        kind: "invalid-prop",
        pointer: `/root/events/${Object.keys(events)[0]}${pointer}`,
      });
  });

  test("a_held_selection_is_sent_by_a_bulk_action", () => {
    const bulk = { type: "action", name: "tasks.archive", args: { list: "l1" }, fromLocal: { rows: "picked" } };
    const { core, intents, emit } = mount({
      onSelectionChange: { type: "setLocal", key: "picked" },
      onPress: bulk,
    });
    const picked = { mode: "include", keys: ["r1", "r2"] };
    emit("onSelectionChange", picked);
    picked.keys.push("r3");
    expect(core.snapshot().local.picked).toEqual({ mode: "include", keys: ["r1", "r2"] });
    expect(intents).toEqual([]);
    emit("onPress");
    expect(intents).toEqual([
      { type: "action", name: "tasks.archive", args: { list: "l1", rows: { mode: "include", keys: ["r1", "r2"] } } },
    ]);
  });

  test("a_row_reads_its_selected_state_with_existing_operators", () => {
    const selected = {
      $ne: [
        { $contains: [{ $path: "local.picked.keys" }, "r1"] },
        { $eq: [{ $path: "local.picked.mode" }, "exclude"] },
      ],
    };
    const result = validator.validateTree(
      tree({ onSelectionChange: { type: "setLocal", key: "picked" } }, { when: selected }),
    );
    expect(result.ok).toBe(true);
  });

  test("templates_apply_the_selection_fit_rule", () => {
    const problems = (onSelectionChange: Record<string, unknown>) => {
      const result = validateTemplate(
        { format: "liveframe-template/1", root: { kind: "stack", props: {}, events: { onSelectionChange } } },
        { catalog, capabilities, manifest } as never,
      );
      return result.ok ? [] : result.errors.map((error) => `${error.kind} ${error.pointer}`);
    };
    expect(problems(archive())).toEqual([]);
    expect(problems({ type: "setLocal", key: "picked" })).toEqual([]);
    expect(problems({ type: "setLocal", key: "expanded" })).toEqual([
      "invalid-prop /root/events/onSelectionChange/value",
    ]);
    expect(problems(archive({ name: "tasks.plain", args: {} }))).toEqual([
      "invalid-prop /root/events/onSelectionChange/bind",
    ]);
  });

  test("local_selection_is_bounded_and_counted", () => {
    const local = (picked: unknown, extra: Record<string, unknown> = {}) =>
      validateManifest(
        {
          ...manifest,
          local: obj({ picked: picked as never, ...extra }),
          initialLocal: {
            picked: { mode: "include", keys: [] },
            ...Object.fromEntries(Object.keys(extra).map((k) => [k, ""])),
          },
        },
        { catalog, capabilities },
      );
    expect(local(selectionSchema(str({ maxLength: 256 }), 256)).ok).toBe(true);
    for (const [picked, pointer, kind] of [
      [
        selectionSchema(str({ maxLength: 257 }), 3),
        "/local/properties/picked/properties/keys/items/maxLength",
        "limit-exceeded",
      ],
      [selectionSchema(key, 257), "/local/properties/picked/properties/keys/maxItems", "limit-exceeded"],
      [{ ...rows, nullable: true }, "/local/properties/picked", "invalid-document"],
      [
        obj({ mode: str({ maxLength: 7 }), keys: arr(key, { maxItems: 3, uniqueItems: true }) }),
        "/local/properties/picked",
        "invalid-document",
      ],
    ] as const) {
      const result = local(picked);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0]).toMatchObject({ kind, pointer });
    }
    // 256 keys of 256 characters fill the whole capacity; one more string property exceeds it.
    const over = local(selectionSchema(str({ maxLength: 256 }), 256), { q: str({ maxLength: 1 }) });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.errors[0]).toMatchObject({ kind: "limit-exceeded", pointer: "/local" });
  });
});

describe("a selection is checked at emit and on arrival (S.2, law 2, law 4)", () => {
  test("emit_rejects_duplicate_keys_and_oversized_selection", () => {
    const { intents, reported, emit } = mount({ onSelectionChange: archive() });
    for (const invalid of [
      { mode: "all", keys: [] },
      { mode: "include", keys: ["a", "a"] },
      { mode: "include", keys: ["a", "b", "c", "d"] },
      { mode: "include", keys: [1] },
      { mode: "include", keys: ["x".repeat(65)] },
      { mode: "include" },
      { mode: "include", keys: [], extra: true },
      ["a"],
    ])
      expect(() => emit("onSelectionChange", invalid)).toThrow("Invalid event value");
    expect(reported.filter((event) => event.type === "emit-rejected")).toHaveLength(8);
    expect(reported).toContainEqual({
      type: "emit-rejected",
      nodeId: "root",
      event: "onSelectionChange",
      reason: "invalid-value",
    });
    expect(intents).toEqual([]);
  });

  test("host_rechecks_a_posted_selection", () => {
    const offered = tree({ onSelectionChange: archive() });
    const origin = { surfaceId: "s", revision: 1, nodeId: "root", event: "onSelectionChange" };
    const posted = (selection: unknown): Intent =>
      ({ type: "action", name: "tasks.archive", args: { list: "l1", rows: selection } }) as Intent;
    expect(checkOffered(offered, origin, posted({ mode: "exclude", keys: ["a"] }), validator).ok).toBe(true);
    for (const [selection, pointer] of [
      [{ mode: "include", keys: ["a", "a"] }, "/args/rows/keys/1"],
      [{ mode: "include", keys: ["a", "b", "c", "d"] }, "/args/rows/keys"],
      [{ mode: "every", keys: [] }, "/args/rows/mode"],
      [["a"], "/args/rows"],
    ] as const) {
      const result = checkOffered(offered, origin, posted(selection), validator);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0]).toMatchObject({ kind: "invalid-prop", pointer });
    }
  });

  test("selection_carry_change_is_a_major_catalog_change", () => {
    expect(classifyCatalogChange(catalogDoc, catalogWith()).level).toBe("none");
    for (const carries of [
      { selection: { items: key, maxItems: 4 } },
      { selection: { items: int(), maxItems: 3 } },
      { array: { items: key, maxItems: 3 } },
      { object: rows },
    ]) {
      const changed = catalogWith({ onSelectionChange: { carries, description: "Selected rows." } });
      expect(validateCatalog(changed).ok).toBe(true);
      expect(classifyCatalogChange(catalogDoc, changed).level).toBe("major");
    }
    const added = catalogWith({
      onPick: { carries: { selection: { items: int(), maxItems: 2 } }, description: "Pick." },
    });
    expect(classifyCatalogChange(catalogDoc, added).level).toBe("minor");
  });
});
