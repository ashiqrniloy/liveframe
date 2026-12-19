import { describe, expect, test } from "bun:test";
import { compileValidator, type UiNode, type UiTree, validateCatalog, validatePatched } from "@arnilo/liveframe";
import { surfaceAttributes } from "@arnilo/liveframe/css";
import { createSurfaceCore } from "@arnilo/liveframe/surface";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import { countStyleReads } from "./fixtures/style-reads.ts";
import capabilities from "./fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "./fixtures/widgets/index.ts";

/**
 * The surface core's work per arrival and per event, as counts that do not depend on the host: table lookups
 * and writes, the `Set`s it creates, and the objects it freezes (each context's events, every snapshot and
 * origin). A change that only restructures the core leaves them as they are.
 */
function work(run: () => void): Record<string, number> {
  const NativeSet = globalThis.Set;
  const nativeFreeze = Object.freeze;
  let sets = 0;
  let freezes = 0;
  globalThis.Set = class extends NativeSet<unknown> {
    constructor(values?: Iterable<unknown> | null) {
      super(values);
      sets++;
    }
  } as SetConstructor;
  Object.freeze = ((value: unknown) => {
    freezes++;
    return nativeFreeze(value);
  }) as typeof Object.freeze;
  const counts: Record<string, number> = {};
  const restore: (() => void)[] = [];
  const watch = (name: string, proto: object, method: string): void => {
    const target = proto as Record<string, (...args: unknown[]) => unknown>;
    const original = target[method] as (...args: unknown[]) => unknown;
    counts[name] = 0;
    target[method] = function (this: unknown, ...args: unknown[]) {
      (counts[name] as number)++;
      return original.apply(this, args);
    };
    restore.push(() => {
      target[method] = original;
    });
  };
  watch("weakMapGet", WeakMap.prototype, "get");
  watch("weakMapSet", WeakMap.prototype, "set");
  watch("weakSetHas", WeakSet.prototype, "has");
  watch("mapGet", Map.prototype, "get");
  watch("setHas", NativeSet.prototype, "has");
  try {
    run();
  } finally {
    globalThis.Set = NativeSet;
    Object.freeze = nativeFreeze;
    for (const undo of restore) undo();
  }
  return { ...counts, sets, freezes };
}

const checked = validateCatalog(catalogJson);
if (!checked.ok) throw new Error("catalog");
const catalog = checked.value;
const validator = compileValidator({
  catalog: catalogJson,
  capabilities: {
    ...capabilities,
    actions: {
      ...capabilities.actions,
      "tasks.escalate": { ...capabilities.actions["tasks.escalate"], confirm: true, irreversible: true },
    },
  },
  manifest: {
    ...(proofWidgets[0]?.manifest as unknown as Record<string, unknown>),
    local: {
      type: "object",
      properties: { q: { type: "string", maxLength: 64 } },
      required: ["q"],
      additionalProperties: false,
    },
    initialLocal: { q: "" },
  },
});

/** A filter field, a confirmed action, and 100 rows of which half are hidden by the filter. */
function tree(revision: number): UiTree {
  const rows: UiNode[] = Array.from({ length: 100 }, (_, i) => ({
    id: `root/r${i}`,
    kind: "text",
    props: { text: `row ${i} r${revision}` },
    ...(i % 2 ? { when: { $contains: [`row ${i}`, { $path: "local.q" }] } } : {}),
  }));
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "s",
    revision,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: [
        {
          id: "root/field",
          kind: "textField",
          props: { label: "F" },
          events: { onChange: { type: "setLocal", key: "q" } },
        },
        {
          id: "root/b",
          kind: "button",
          props: { label: "Go" },
          events: { onPress: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "r" } } },
        },
        ...rows,
      ],
    },
  };
}

describe("surface core work", () => {
  test("surface_core_work_per_arrival_and_event_is_unchanged", () => {
    // Warm the module-level caches (per-catalog specs, compiled schemas), which another test file may already
    // have filled, so every count is the work of one core.
    createSurfaceCore({ catalog, validator, onIntent: () => {} }).accept(tree(0));
    const core = createSurfaceCore({ catalog, validator, onIntent: () => {}, confirm: async () => true });
    core.attach();
    const first = tree(1);
    const second = tree(2);
    const counts = {
      firstArrival: work(() => void core.accept(first)),
      nextRevision: work(() => void core.accept(second)),
      sameInput: work(() => void core.accept(second)),
      setLocal: work(() => void core.snapshot().root?.items[0]?.emit("onChange", "row 1")),
      confirmedAction: work(() => void core.snapshot().root?.items[1]?.emit("onPress")),
    };
    // Recorded before intent raising and context construction left the core's closure. The frame slots of
    // `local`, `self` and `shown` are fixed once per module, so compiling a node's bindings builds one scope fewer.
    // Plan 046 Task 2: the walk freezes and writes its acceptance record, and the core looks it up once.
    // Plan 046 Task 4: until a node fails, the reuse pass does not consult the failed set.
    // Plan 052 Task 3: an arrival reads from the record whether the tree declares `keys` and notes it (two reads of
    // the record, one write), and each new snapshot reads that note (one read); a tree with none walks nothing.
    // Plan 057 Task 3: a context freezes no events for a node without them and makes no `styleDeclarations` call
    // (its catalog lookup) for a node without style, but looks its slot classes up once (one `Map` read); a node
    // whose subtree reads no local key builds no `Set`.
    // Plan 057 Task 4: one record per node replaces the three tables of builds, bindings and subtrees. A node's
    // record is made by the subtree pass and read once more by the build, a rebuild changes its record in place
    // instead of writing a new entry, and an arrival notes whether the tree is responsive (one write).
    // Plan 057 Task 9a: a next revision asks once in the reuse pass and once in the context build whether an
    // application recorded the root's children as kept in place (two reads, which find no record for a whole tree).
    const none = { freezes: 0, mapGet: 0, setHas: 0, sets: 0, weakMapGet: 0, weakMapSet: 0, weakSetHas: 0 };
    expect(counts).toEqual({
      firstArrival: {
        freezes: 55,
        mapGet: 930,
        setHas: 1245,
        sets: 154,
        weakMapGet: 212,
        weakMapSet: 107,
        weakSetHas: 0,
      },
      nextRevision: {
        freezes: 53,
        mapGet: 923,
        setHas: 1245,
        sets: 154,
        weakMapGet: 213,
        weakMapSet: 105,
        weakSetHas: 0,
      },
      sameInput: none,
      setLocal: { ...none, freezes: 2, mapGet: 4, weakMapGet: 104 },
      confirmedAction: { ...none, freezes: 4, mapGet: 1 },
    });
  });

  test("building_a_context_allocates_no_event_or_style_object_for_a_plain_node", () => {
    // Plain rows: no events, no style, no bindings. Their contexts differ in count only, so any freeze, `Set` or
    // per-node catalog lookup (the projection's) a plain node costs shows as a difference between the two counts.
    const plain = (count: number): UiTree => ({
      format: "liveframe/1",
      catalogId: catalog.catalogId,
      surfaceId: "s",
      revision: 1,
      root: {
        id: "root",
        kind: "stack",
        props: {},
        children: Array.from({ length: count }, (_, i) => ({
          id: `root/r${i}`,
          kind: "text",
          props: { text: `${i}` },
        })),
      },
    });
    const accepted = (count: number) => {
      const input = plain(count);
      const result = validator.validateTree(input);
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
      const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
      return work(() => void core.accept(result.value));
    };
    accepted(1);
    const few = accepted(10);
    const many = accepted(110);
    const delta = (name: string) => ((many[name] ?? 0) - (few[name] ?? 0)) / 100;
    expect(delta("freezes")).toBe(0);
    expect(delta("sets")).toBe(0);
    // Plan 057 Task 4: two table reads per node are the core's own, both of the node's one record: the subtree
    // pass makes it, the build reads it. (Task 3 left five, over three tables; the projection's lookup was gone.)
    expect(delta("weakMapGet")).toBe(2);
  });

  /** `rows` text rows under the root, each node wrapped so a read of any of its fields records its id in `read`. */
  function watchedRows(count: number, read: Set<string>): UiTree {
    const watched = (node: UiNode): UiNode =>
      new Proxy(node, {
        get(target, key, receiver) {
          read.add(target.id);
          return Reflect.get(target, key, receiver);
        },
      });
    const children = Array.from({ length: count }, (_, i) =>
      watched({ id: `root/r${i}`, kind: "text", props: { text: `row ${i}` } }),
    );
    return {
      format: "liveframe/1",
      catalogId: catalog.catalogId,
      surfaceId: "s",
      revision: 1,
      root: watched({ id: "root", kind: "stack", props: {}, children }),
    };
  }

  const setRow = (base: UiTree, id: string, text: string) => ({
    format: "liveframe/tree-patch/1",
    catalogId: base.catalogId,
    surfaceId: base.surfaceId,
    base: base.revision,
    revision: base.revision + 1,
    ops: [{ op: "set", id, kind: "text", props: { text } }],
  });

  test("accepting_a_patched_tree_visits_only_the_touched_path", () => {
    const read = new Set<string>();
    const base = watchedRows(4899, read);
    const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
    expect(core.accept(base).ok).toBe(true);
    expect(read.size).toBe(4900);
    // The first patch on a base builds its id index once; the patches after it carry that index.
    const first = validatePatched(base, setRow(base, "root/r1", "first"), validator);
    if (!first.ok || !core.accept(first.value).ok) throw new Error("first patch");
    read.clear();
    const next = validatePatched(first.value, setRow(first.value, "root/r2000", "changed"), validator);
    if (!next.ok) throw new Error(JSON.stringify(next.errors));
    // The patch reads the row it replaces, by identity for every other row.
    expect([...read].sort()).toEqual(["root/r2000"]);
    read.clear();
    // Counted after the patch accepted the tree; the core does not walk an accepted tree again.
    const styles = countStyleReads(next.value);
    read.clear();
    let accepted: ReturnType<typeof core.accept> | undefined;
    const counts = work(() => {
      accepted = core.accept(next.value);
    });
    // Plan 057 Task 4: whether the tree is responsive is found on the touched path. The new root and row are each
    // read by the subtree pass and by their context, and the root once more by the reuse pass comparing it with the
    // old root; `surfaceAttributes` then reads the core's answer and walks nothing.
    expect(styles.reads()).toBe(5);
    // The reuse pass and the context build compare the root's other 4,898 rows by identity: no field of theirs
    // is read, and no table is consulted for them. The row's old version is compared with its new one.
    expect([...read].sort()).toEqual(["root/r2000"]);
    // Plan 052 Task 3: three reads and one write note whether the patched tree declares `keys`.
    // Plan 057 Task 3: the two rebuilt contexts freeze no events, project no style and build no `Set`.
    // Plan 057 Task 4: the two new nodes' records (two writes), the old root's record for its children's note, one
    // record lookup each in the build, and one write noting the answer: three writes fewer than three tables.
    // Plan 057 Task 9a: the reuse pass, the subtree pass and the context build each read the root's recorded
    // in-place prefix once, the copy's record and its source's number (six reads), which spares them the 2,000
    // rows before the patched one.
    expect(counts).toEqual({ freezes: 1, mapGet: 6, setHas: 0, sets: 0, weakMapGet: 17, weakMapSet: 4, weakSetHas: 0 });
    if (!accepted?.ok) throw new Error("accepted");
    const identity = { id: "certified", version: "1.0.0" };
    expect(
      surfaceAttributes({ theme: identity, designSystem: identity, tree: accepted.value.tree as UiTree }).class,
    ).toBe("lf_surface");
    expect(styles.reads()).toBe(5);
    const items = accepted.value.root?.items ?? [];
    expect(items).toHaveLength(4899);
    expect(items[2000]?.props).toEqual({ text: "changed" });
    expect(accepted.value.tree).toBe(next.value);
  });

  test("a_failed_node_still_blocks_reuse_of_its_ancestors", () => {
    const group = (id: string, rows: number): UiNode => ({
      id: `root/${id}`,
      kind: "stack",
      props: {},
      children: Array.from({ length: rows }, (_, i) => ({
        id: `root/${id}/r${i}`,
        kind: "text",
        props: { text: `${id} ${i}` },
      })),
    });
    const first: UiTree = {
      format: "liveframe/1",
      catalogId: catalog.catalogId,
      surfaceId: "s",
      revision: 1,
      root: { id: "root", kind: "stack", props: {}, children: [group("a", 3), group("b", 3)] },
    };
    const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
    expect(core.accept(first).ok).toBe(true);
    const [a, b] = first.root.children as UiNode[];
    const failedRow = a?.children?.[1] as UiNode;
    const before = core.snapshot().root?.items[0]?.items[1];
    core.fail(failedRow);
    // An equal tree in new objects: the failed row and its ancestors are not reused, so the row is retried, and
    // the group with no failure is still the accepted tree's own object.
    const second = JSON.parse(JSON.stringify({ ...first, revision: 2 })) as UiTree;
    const shared = core.accept(second);
    if (!shared.ok) throw new Error("accepted");
    const tree = shared.value.tree as UiTree;
    expect(tree.root).not.toBe(first.root);
    expect(tree.root.children?.[0]).not.toBe(a);
    expect(tree.root.children?.[0]?.children?.[1]).not.toBe(failedRow);
    expect(tree.root.children?.[1]).toBe(b);
    expect(shared.value.root?.items[0]?.items[1]).not.toBe(before);
    // A patch on the result after a failure still accepts and draws the patched row.
    const patched = validatePatched(tree, setRow(tree, "root/b/r0", "again"), validator);
    if (!patched.ok) throw new Error(JSON.stringify(patched.errors));
    const after = core.accept(patched.value);
    if (!after.ok) throw new Error("accepted");
    expect(after.value.root?.items[1]?.items[0]?.props).toEqual({ text: "again" });
    expect(after.value.root?.items[0]).toBe(shared.value.root?.items[0]);
  });

  // Plan 046 Task 7: a streamed list grows below the root, one appended row per patch. Accepting the append does
  // a constant amount of table work, whatever the list's length: the reuse pass builds no id map for an appended
  // tail (`mapEntries` counts the entries of every map built), and the read analysis matches the list with the node it replaces, as the context build does.
  test("appending_to_a_nested_list_does_table_work_independent_of_its_length", () => {
    const appendWork = (rows: number) => {
      const list: UiNode = {
        id: "root/rows",
        kind: "stack",
        props: {},
        children: Array.from({ length: rows }, (_, i) => ({
          id: `root/rows/r${i}`,
          kind: "text",
          props: { text: `${i}` },
        })),
      };
      const title: UiNode = { id: "root/title", kind: "text", props: { text: "title" } };
      const base: UiTree = {
        format: "liveframe/1",
        catalogId: catalog.catalogId,
        surfaceId: "s",
        revision: 1,
        root: { id: "root", kind: "stack", props: {}, children: [title, list] },
      };
      const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
      let current = base;
      expect(core.accept(current).ok).toBe(true);
      let counts: Record<string, number> = {};
      // The second append is measured: the first builds the base's id index.
      for (const i of [rows, rows + 1]) {
        const patched = validatePatched(
          current,
          {
            format: "liveframe/tree-patch/1",
            catalogId: current.catalogId,
            surfaceId: current.surfaceId,
            base: current.revision,
            revision: current.revision + 1,
            ops: [
              {
                op: "insert",
                parent: "root/rows",
                index: i,
                node: { id: `root/rows/r${i}`, kind: "text", props: { text: `${i}` } },
              },
            ],
          },
          validator,
        );
        if (!patched.ok) throw new Error(JSON.stringify(patched.errors));
        current = patched.value;
        let accepted: ReturnType<typeof core.accept> | undefined;
        const NativeMap = globalThis.Map;
        let mapEntries = 0;
        globalThis.Map = class extends NativeMap<unknown, unknown> {
          constructor(values?: Iterable<readonly [unknown, unknown]> | null) {
            super(values);
            mapEntries += this.size;
          }
        } as MapConstructor;
        try {
          counts = work(() => {
            accepted = core.accept(current);
          });
        } finally {
          globalThis.Map = NativeMap;
        }
        counts.mapEntries = mapEntries;
        if (!accepted?.ok) throw new Error("accepted");
        expect(accepted.value.root?.items[1]?.items).toHaveLength(i + 1);
      }
      return counts;
    };
    expect(appendWork(2_000)).toEqual(appendWork(100));
  });

  // Plan 057 Task 9a: the children an application kept in place are not visited by the subtree pass, the reuse
  // pass or the context build.
  describe("the in-place prefix (plan 057 Task 9a)", () => {
    /** A root holding `count` text rows, in a children array that counts each read of an index below `count`. */
    function countedRows(count: number) {
      const reads = new Uint32Array(count);
      const rows: UiNode[] = Array.from({ length: count }, (_, i) => ({
        id: `root/r${i}`,
        kind: "text",
        props: { text: `${i}` },
      }));
      const children = new Proxy(rows, {
        get(target, key, receiver) {
          if (typeof key === "string") {
            const i = Number(key);
            if (Number.isInteger(i) && i >= 0 && i < count) reads[i] = (reads[i] as number) + 1;
          }
          return Reflect.get(target, key, receiver);
        },
      });
      const tree: UiTree = {
        format: "liveframe/1",
        catalogId: catalog.catalogId,
        surfaceId: "s",
        revision: 1,
        root: { id: "root", kind: "stack", props: {}, children },
      };
      return { tree, reads };
    }
    const patchOf = (base: UiTree, ops: readonly unknown[]) => ({
      format: "liveframe/tree-patch/1",
      catalogId: base.catalogId,
      surfaceId: base.surfaceId,
      base: base.revision,
      revision: base.revision + 1,
      ops,
    });
    const appended = (at: number) => ({
      op: "insert",
      parent: "root",
      index: at,
      node: { id: `root/n${at}`, kind: "text", props: { text: "new" } },
    });

    test("an_append_visits_only_the_new_children", () => {
      const { tree, reads } = countedRows(4_000);
      const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
      expect(core.accept(tree).ok).toBe(true);
      const before = core.snapshot().root?.items ?? [];
      const patched = validatePatched(tree, patchOf(tree, [appended(4_000)]), validator);
      if (!patched.ok) throw new Error(JSON.stringify(patched.errors));
      reads.fill(0);
      const accepted = core.accept(patched.value);
      if (!accepted.ok) throw new Error("accepted");
      // No kept row of the old children is read: each keeps its context by the recorded prefix alone.
      expect(Math.max(...reads)).toBe(0);
      const items = accepted.value.root?.items ?? [];
      expect(items).toHaveLength(4_001);
      expect(items[3_999]).toBe(before[3_999]);
      expect(items[4_000]?.props).toEqual({ text: "new" });
      expect(accepted.value.tree).toBe(patched.value);
    });

    test("a_child_replaced_inside_the_prefix_ends_it", () => {
      const { tree } = countedRows(4_000);
      const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
      expect(core.accept(tree).ok).toBe(true);
      const row = tree.root.children?.[3] as UiNode;
      const before = core.snapshot().root?.items ?? [];
      // An equal copy of row 3 in its place, and an append: the prefix ends at 3, so the reuse pass compares the
      // copy with the row it replaces, finds it equal, and draws the accepted row's own object.
      const patched = validatePatched(
        tree,
        patchOf(tree, [{ op: "set", id: "root/r3", kind: "text", props: { text: "3" } }, appended(4_000)]),
        validator,
      );
      if (!patched.ok) throw new Error(JSON.stringify(patched.errors));
      expect(patched.value.root.children?.[3]).not.toBe(row);
      const accepted = core.accept(patched.value);
      if (!accepted.ok) throw new Error("accepted");
      expect((accepted.value.tree as UiTree).root.children?.[3]).toBe(row);
      const items = accepted.value.root?.items ?? [];
      expect(items[3]).toBe(before[3]);
      expect(items[4_000]?.props).toEqual({ text: "new" });
    });
  });

  test("surface_attributes_walks_a_tree_once", () => {
    const identity = { id: "certified", version: "1.0.0" };
    const input = tree(1);
    const watched = countStyleReads(input);
    const first = surfaceAttributes({ theme: identity, designSystem: identity, tree: input });
    const walked = watched.reads();
    // Every node is read once: the root, the field, the button and 100 rows.
    expect(walked).toBe(103);
    expect(surfaceAttributes({ theme: identity, designSystem: identity, tree: input, density: "compact" })).toEqual({
      ...first,
      "data-lf-density": "compact",
    });
    expect(watched.reads()).toBe(walked);
  });
});
