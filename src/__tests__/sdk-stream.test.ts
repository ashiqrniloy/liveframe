import { expect, spyOn, test } from "bun:test";
import { type ElementStream, renderElements, streamElements } from "@arnilo/liveframe/sdk";
import type { LiveframeError, Result } from "../errors.ts";
import type { UiTree } from "../formats/tree.ts";
import { applyPatch, compileValidator, diffTrees } from "../index.ts";
import { utf8Length } from "../internal.ts";
import { ephemeralManifest } from "../sdk/elements.ts";
import * as renderModule from "../sdk/render.ts";
import cases from "./fixtures/elements.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogDocument from "./fixtures/proof/catalog.json" with { type: "json" };
import { renderWorkloads } from "./fixtures/render-workloads.ts";
import recorded from "./fixtures/stream-0.4-trees.json" with { type: "json" };

const workloads = renderWorkloads();
const documents = cases.map((entry, index) => {
  const workload = workloads[index];
  if (!workload) throw new Error("Missing workload");
  return { name: entry.name, doc: entry.elements as unknown, validator: workload.validator };
});
const first = documents[0];
if (!first) throw new Error("Missing documents");
const { validator } = first;
const options = { validator, surfaceId: "stream" };

/** A small deterministic generator, so a failing split can be replayed. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function chunked(text: string, next: () => number, largest: number): string[] {
  const out: string[] = [];
  for (let at = 0; at < text.length; ) {
    const size = 1 + Math.floor(next() * largest);
    out.push(text.slice(at, at + size));
    at += size;
  }
  return out;
}

type Run = { readonly trees: UiTree[]; readonly final: Result<UiTree>; readonly early: Result<unknown>[] };

/** Pushes each chunk and takes a tree after every push, the way the 0.4 `push` returned one. */
function run(doc: unknown, chunks: readonly string[], overrides: object = {}): Run {
  const stream = streamElements({ ...options, validator: validatorOf(doc), ...overrides });
  const trees: UiTree[] = [];
  const early: Result<unknown>[] = [];
  for (const chunk of chunks) {
    const result = stream.push(chunk);
    if (!result.ok) early.push(result);
    const taken = stream.take();
    if (taken) trees.push(taken.tree);
  }
  return { trees, final: stream.end(), early };
}

/** The tree a take after this push gives, or undefined. */
function pushTake(stream: ElementStream, chunk: string): UiTree | undefined {
  stream.push(chunk);
  return stream.take()?.tree;
}

function validatorOf(doc: unknown) {
  return documents.find((entry) => entry.doc === doc)?.validator ?? validator;
}

function expectEquivalent(doc: unknown, chunks: readonly string[]): Run {
  const result = run(doc, chunks);
  const expected = renderElements(doc, { ...options, validator: validatorOf(doc), revision: result.trees.length + 1 });
  expect(result.final).toEqual(expected);
  return result;
}

test("stream_end_equals_renderElements", () => {
  for (const { name, doc } of documents) {
    const text = JSON.stringify(doc);
    const next = random(name.length);
    const label = `${name} (${text.length} chars)`;
    if (text.length <= 2000) {
      // Every split point, in two chunks.
      for (let at = 0; at <= text.length; at++) expectEquivalent(doc, [text.slice(0, at), text.slice(at)]);
    }
    expectEquivalent(doc, [text]);
    expectEquivalent(doc, [...text]);
    for (let round = 0; round < 6; round++) {
      const result = expectEquivalent(doc, chunked(text, next, 1 + round * 40));
      expect(result.early, label).toEqual([]);
    }
  }
});

test("stream_trees_are_valid_and_grow", () => {
  for (const { name, doc, validator: own } of documents) {
    const text = JSON.stringify(doc);
    const result = run(doc, chunked(text, random(7), 64));
    expect(result.trees.length, name).toBeGreaterThan(1);
    result.trees.forEach((tree, index) => {
      expect(tree.revision).toBe(index + 1);
      const checked = own.validateTree(tree);
      if (!checked.ok) throw new Error(`${name} tree ${index}: ${JSON.stringify(checked.errors.slice(0, 3))}`);
    });
    expect(result.final.ok).toBe(true);
    if (!result.final.ok) continue;
    expect(result.final.value.revision).toBe(result.trees.length + 1);
  }
});

test("incomplete_node_omitted", () => {
  const stream = streamElements(options);
  const first = pushTake(
    stream,
    '{"kind":"stack","props":{},"children":[{"kind":"text","key":"a","props":{"text":"one"}},{"kind":"te',
  );
  expect(first?.root.children?.map((child) => child.id)).toEqual(["root/a"]);
  // A half-written node, and everything after it, is not in a tree until its object closes.
  expect(stream.push('xt","key":"b","props":{"text":"two"')).toEqual({ ok: true, value: { changed: false } });
  expect(stream.take()).toBeUndefined();
  const second = pushTake(stream, '}},{"kind":"text","key":"c","props":{"text":"three"}}');
  expect(second?.root.children?.map((child) => child.id)).toEqual(["root/a", "root/b", "root/c"]);
  expect(stream.end().ok).toBe(false);
});

test("stream_trees_diff_cleanly", () => {
  for (const { name, doc } of documents.slice(0, 3)) {
    const result = run(doc, chunked(JSON.stringify(doc), random(11), 80));
    let held = result.trees[0] as UiTree;
    for (const next of result.trees.slice(1)) {
      const patch = diffTrees(held, next);
      if (!patch.ok) throw new Error(`${name}: ${JSON.stringify(patch.errors)}`);
      const applied = applyPatch(held, patch.value);
      expect(applied.ok && applied.value).toEqual(next);
      held = next;
    }
    // Earlier trees are never changed by later chunks.
    const again = run(doc, chunked(JSON.stringify(doc), random(11), 80));
    expect(result.trees).toEqual(again.trees);
  }
});

function failure(result: Result<unknown> | undefined): LiveframeError {
  if (!result || result.ok) throw new Error("Expected a failure");
  return result.errors[0] as LiveframeError;
}

test("malformed_json_reports_offset", () => {
  const text = '{"kind":"text","props":{"text":x}}';
  const stream = streamElements(options);
  expect(stream.push(text.slice(0, 20)).ok).toBe(true);
  const error = failure(stream.push(text.slice(20)));
  expect(error.kind).toBe("invalid-document");
  expect(error.pointer).toBe(`/$stream/${text.indexOf("x}")}`);
  // The failure stands from then on.
  expect(failure(stream.push("{}")).pointer).toBe(error.pointer);
  expect(failure(stream.end()).pointer).toBe(error.pointer);
  expect(stream.take()).toBeUndefined();

  for (const [bad, offset] of [
    ['{"kind" "text"}', 8],
    ["[1,]", 3],
    ['{"a":1}x', 7],
    ['{"a":"\\q"}', 7],
    ['{"a":"\\u00zz"}', 10],
    ['{"a":tru}', 5],
    ['{"a":01}', 5],
    ['{"a":"\n"}', 6],
  ] as const) {
    const result = streamElements(options);
    const early = result.push(bad);
    const error = failure(early.ok ? result.end() : early);
    expect(`${bad} ${error.kind} ${error.pointer}`).toBe(`${bad} invalid-document /$stream/${offset}`);
  }
  expect(failure(streamElements(options).end()).pointer).toBe("/$stream/0");
  const open = streamElements(options);
  open.push('{"kind":"text"');
  expect(failure(open.end()).pointer).toBe("/$stream/14");
});

test("stream_respects_byte_limit", () => {
  const stream = streamElements({ ...options, limits: { bytes: 400 } });
  const rows = Array.from({ length: 12 }, (_, i) => ({ kind: "text", key: `r${i}`, props: { text: "x".repeat(60) } }));
  const text = JSON.stringify({ kind: "stack", props: {}, children: rows });
  let reported: Result<unknown> | undefined;
  for (const chunk of chunked(text, random(3), 50)) {
    const result = stream.push(chunk);
    if (!result.ok) reported ??= result;
  }
  expect(failure(reported).kind).toBe("limit-exceeded");
  expect(failure(stream.end()).kind).toBe("limit-exceeded");

  // A document far past the budget is refused before it is held.
  const huge = streamElements({ ...options, limits: { bytes: 100 } });
  const error = failure(huge.push(`{"kind":"text","props":{"text":"${"y".repeat(500)}"}}`));
  expect(error.kind).toBe("limit-exceeded");
  expect(error.pointer).toStartWith("/$stream/");
});

test("invalid_node_is_omitted_then_reported", () => {
  const doc = {
    kind: "stack",
    props: {},
    children: [
      { kind: "text", key: "a", props: { text: "fine" } },
      { kind: "text", key: "b", props: { text: 3 } },
      { kind: "text", key: "c", props: { text: "also fine" } },
    ],
  };
  const result = expectEquivalent(doc, chunked(JSON.stringify(doc), random(5), 9));
  const last = result.trees.at(-1);
  expect(last?.root.children?.map((child) => child.id)).toEqual(["root/a", "root/c"]);
  expect(result.final.ok).toBe(false);
});

test("members_after_children_still_end_exactly", () => {
  const doc = {
    children: [{ kind: "text", props: { text: "inside" } }],
    props: {},
    key: "late",
    kind: "stack",
  };
  const result = expectEquivalent(doc, chunked(JSON.stringify(doc), random(9), 7));
  expect(result.final.ok && result.final.value.root.id).toBe("root");
  expect(result.trees.length).toBeLessThanOrEqual(1);
});

test("fragments_references_and_strays_end_exactly", () => {
  const docs: unknown[] = [
    {
      kind: "stack",
      props: {},
      children: [
        {
          kind: "fragment",
          key: "f",
          children: [
            { kind: "text", key: "a", props: { text: "a" } },
            { kind: "text", key: "b", props: { text: "b" } },
          ],
        },
      ],
    },
    { kind: "stack", props: {}, children: [{ kind: "text", props: { text: "a" } }, 5] },
    { kind: "stack", props: {}, children: "no" },
    { kind: "stack", props: {}, children: [[{ kind: "text", props: { text: "a" } }]] },
    [{ kind: "text", props: { text: "a" } }],
    { kind: "stack", props: {}, extra: 1, children: [{ kind: "text", props: { text: "a" } }] },
    { kind: "text", props: { text: "leaf root" } },
    { kind: "stack", props: {}, children: [] },
    { kind: "stack", props: {}, children: [{ kind: "text", props: { text: "__proto__" }, __proto__: 1 }] },
  ];
  for (const doc of docs) {
    const text = JSON.stringify(doc);
    for (const chunks of [[text], [...text], chunked(text, random(2), 5)]) {
      const result = run(doc, chunks);
      const expected = renderElements(doc, { ...options, revision: result.trees.length + 1 });
      expect(result.final, text).toEqual(expected);
    }
  }
});

test("revision_option_continues_numbering", () => {
  const text = JSON.stringify({ kind: "stack", props: {}, children: [{ kind: "text", props: { text: "a" } }] });
  const result = run(undefined, chunked(text, random(1), 20), { revision: 41 });
  expect(result.trees[0]?.revision).toBe(42);
  expect(result.final.ok && result.final.value.revision).toBe(42 + result.trees.length);
});

test("bad_options_fail_at_the_first_call", () => {
  const stream = streamElements({ ...options, surfaceId: "" });
  expect(failure(stream.push("{}")).kind).toBe("invalid-prop");
  expect(failure(stream.end()).kind).toBe("invalid-prop");
});

test("references_draw_when_the_text_ends", () => {
  const catalog = {
    ...catalogDocument,
    definitions: catalogDocument.definitions.map((d) =>
      d.kind === "text"
        ? {
            ...d,
            refProps: ["describedBy"],
            props: {
              ...d.props,
              properties: { ...d.props.properties, describedBy: { type: "string", maxLength: 1024 } },
            },
          }
        : d,
    ),
  };
  const manifest = ephemeralManifest({ catalogId: catalog.catalogId, actions: [] });
  const refs = { validator: compileValidator({ catalog, capabilities, manifest }), surfaceId: "refs" };
  const doc = {
    kind: "stack",
    props: {},
    children: [
      { kind: "text", key: "plain", props: { text: "Plain" } },
      { kind: "text", key: "field", props: { text: "Field", describedBy: { $ref: "hint" } } },
      { kind: "text", key: "hint", $anchor: "hint", props: { text: "Hint" } },
    ],
  };
  const text = JSON.stringify(doc);
  const stream = streamElements(refs);
  const seen: string[][] = [];
  for (const chunk of chunked(text, random(4), 12)) {
    const tree = pushTake(stream, chunk);
    if (tree) seen.push((tree.root.children ?? []).map((child) => child.id));
  }
  // The node waiting on a reference is never drawn early; the anchor and the plain node are.
  expect(seen.flat()).not.toContain("root/field");
  expect(seen.flat()).toContain("root/plain");
  const final = stream.end();
  expect(final).toEqual(renderElements(doc, { ...refs, revision: seen.length + 1 }));
  expect(final.ok && final.value.root.children?.[1]?.props.describedBy).toBe("root/hint");
});

/** Feeds `text` in pieces of `size` and returns the first failure, as a host loop would see it. */
function firstFailure(stream: ReturnType<typeof streamElements>, text: string, size: number) {
  for (let at = 0; at < text.length; at += size) {
    const result = stream.push(text.slice(at, at + size));
    if (!result.ok) return failure(result);
  }
  return failure(stream.end());
}

test("stream_nesting_stops_at_1024", () => {
  const nested = (depth: number) => `{"kind":"stack","props":{"a":${"[".repeat(depth)}`;
  // Inside the bound the text is merely incomplete; past it the stream stops at the offset.
  const inside = firstFailure(streamElements(options), nested(1000), 4096);
  expect(inside.kind).toBe("invalid-document");
  const past = firstFailure(streamElements(options), nested(1_000_000), 4096);
  expect(past.kind).toBe("limit-exceeded");
  expect(past.pointer).toStartWith("/$stream/");
});

test("stream_work_is_linear_in_open_containers", () => {
  const time = (items: number) => {
    const text = `{"kind":"text","props":{"text":"a","x":[${"1,".repeat(items)}`;
    const started = performance.now();
    firstFailure(streamElements({ ...options, limits: { bytes: 10_000_000 } }), text, 64);
    return performance.now() - started;
  };
  time(10_000); // warm the paths
  const small = time(50_000);
  const large = time(400_000);
  // Eight times the text must not cost anywhere near sixty-four times the work.
  expect(large).toBeLessThan(Math.max(small, 1) * 32);
});

test("stream_refuses_text_past_four_times_the_byte_limit", () => {
  const error = firstFailure(streamElements({ ...options, limits: { bytes: 1000 } }), " ".repeat(100_000), 4096);
  expect(error.kind).toBe("limit-exceeded");
  expect(error.pointer).toBe("/$stream/4000");
});

/** Wraps the stream build so a test can count the trees it builds. */
function countBuilds() {
  const counts = { shell: 0, tree: 0 };
  const original = renderModule.streamBuild;
  const spy = spyOn(renderModule, "streamBuild").mockImplementation((...args) => {
    const built = original(...args);
    if (Array.isArray(built)) return built;
    return {
      ...built,
      get stopped() {
        return built.stopped;
      },
      shell: (...shellArgs) => {
        counts.shell++;
        return built.shell(...shellArgs);
      },
      tree: (...treeArgs) => {
        counts.tree++;
        return built.tree(...treeArgs);
      },
    };
  });
  return { counts, restore: () => spy.mockRestore() };
}

test("push_builds_no_tree", () => {
  const { counts, restore } = countBuilds();
  try {
    const { doc, validator: own } = documents[0] as (typeof documents)[number];
    const text = JSON.stringify(doc);
    const stream = streamElements({ ...options, validator: own });
    let changed = 0;
    for (const chunk of chunked(text, random(13), 64)) {
      const pushed = stream.push(chunk);
      if (pushed.ok && pushed.value.changed) changed++;
    }
    expect(changed).toBeGreaterThan(1);
    expect(counts).toEqual({ shell: 0, tree: 0 });
    // The spy reaches the build: one take builds one tree.
    expect(stream.take()).toBeDefined();
    expect(counts.tree).toBe(1);
    expect(stream.end().ok).toBe(true);
  } finally {
    restore();
  }
});

test("take_returns_each_change_once_and_numbers_from_revision", () => {
  const text = JSON.stringify({
    kind: "stack",
    props: {},
    children: [
      { kind: "text", key: "a", props: { text: "a" } },
      { kind: "text", key: "b", props: { text: "b" } },
      { kind: "text", key: "c", props: { text: "c" } },
    ],
  });
  const stream = streamElements({ ...options, revision: 9 });
  expect(stream.take()).toBeUndefined();
  const revisions: number[] = [];
  for (const chunk of chunked(text, random(6), 12)) {
    const pushed = stream.push(chunk);
    const taken = stream.take();
    // A take follows a change, and only a change.
    expect(pushed.ok && pushed.value.changed).toBe(taken !== undefined);
    if (taken) revisions.push(taken.tree.revision);
    // Nothing changed since that take, so the next take and push report nothing.
    expect(stream.take()).toBeUndefined();
    expect(stream.push("")).toEqual({ ok: true, value: { changed: false } });
  }
  expect(revisions.length).toBeGreaterThan(2);
  expect(revisions).toEqual(revisions.map((_, index) => 10 + index));
  // Changes between takes are taken once, as one tree.
  const coalesced = streamElements(options);
  coalesced.push(text);
  expect(coalesced.take()?.tree.revision).toBe(1);
  expect(coalesced.take()).toBeUndefined();
});

test("taken_trees_equal_the_trees_the_old_push_returned", () => {
  // The recording (`fixtures/stream-0.4-trees.json`) holds, per document and chunk size, the number of
  // trees the 0.4 `push` returned plus the final one, and a digest of their JSON.
  const sha = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");
  for (const { name, doc, validator: own } of documents) {
    const text = JSON.stringify(doc);
    const sizes = recorded[name as keyof typeof recorded];
    for (const [size, expected] of Object.entries(sizes)) {
      const stream = streamElements({ ...options, validator: own });
      const trees: string[] = [];
      for (let at = 0; at < text.length; at += Number(size)) {
        stream.push(text.slice(at, at + Number(size)));
        const taken = stream.take();
        if (taken) trees.push(sha(JSON.stringify(taken.tree)).slice(0, 16));
      }
      const final = stream.end();
      trees.push(final.ok ? sha(JSON.stringify(final.value)).slice(0, 16) : "failed");
      const digest = sha(trees.join(" ")).slice(0, 32);
      expect({ name, size, trees: trees.length, digest }).toEqual({ name, size, ...expected });
    }
  }
});

test("take_after_end_returns_the_final_tree_once", () => {
  const text = JSON.stringify({
    kind: "stack",
    props: {},
    children: [{ kind: "text", key: "a", props: { text: "a" } }],
  });
  // The root never closed before `end()`: the final tree differs from the last taken one.
  const open = streamElements(options);
  open.push(text.slice(0, -1));
  const shell = open.take();
  expect(shell?.tree.revision).toBe(1);
  open.push(text.slice(-1));
  const final = open.end();
  expect(final.ok).toBe(true);
  const last = open.take();
  expect(last?.tree).toBe(final.ok ? final.value : undefined);
  expect(last?.tree.revision).toBe(2);
  expect(open.take()).toBeUndefined();
  expect(open.push("")).toEqual({ ok: true, value: { changed: false } });

  // The last take already held the final tree: nothing more to take.
  const closed = streamElements(options);
  closed.push(text);
  expect(closed.take()?.tree.revision).toBe(1);
  expect(closed.end().ok).toBe(true);
  expect(closed.take()).toBeUndefined();

  // A focus mark arrives only with the final tree, so that tree is taken.
  const focused = streamElements(options);
  focused.push(
    JSON.stringify({
      kind: "stack",
      props: {},
      children: [{ kind: "button", key: "a", focus: true, props: { label: "A" } }],
    }),
  );
  expect(focused.take()?.tree.focus).toBeUndefined();
  expect(focused.end().ok).toBe(true);
  expect(focused.take()?.tree.focus).toBe("root/a");

  // A failed end gives nothing to take.
  const failed = streamElements(options);
  failed.push('{"kind":"text"');
  expect(failed.end().ok).toBe(false);
  expect(failed.take()).toBeUndefined();
});

/** Nested stacks with long keys, each beside a text, so open shells hold many bytes before they close. */
function nestedShells(levels: number): unknown {
  let node: Record<string, unknown> | undefined;
  for (let i = levels - 1; i >= 0; i--) {
    const text = { kind: "text", key: "t", props: { text: "x".repeat(30) } };
    node = { kind: "stack", key: `s${i}${"k".repeat(20)}`, props: {}, ...(node ? { children: [node, text] } : {}) };
  }
  return node;
}

test("taken_trees_fit_the_byte_budget", () => {
  const doc = nestedShells(6);
  const text = JSON.stringify(doc);
  const whole = renderElements(doc, { ...options, revision: 1 });
  if (!whole.ok) throw new Error(JSON.stringify(whole.errors));
  const size = utf8Length(JSON.stringify(whole.value));
  let drawnAtSize = 0;
  for (let bytes = size + 2; bytes > 150; bytes--) {
    const limits = { bytes };
    const stream = streamElements({ ...options, limits });
    let taken = 0;
    for (const chunk of [...text]) {
      stream.push(chunk);
      const frame = stream.take();
      if (!frame) continue;
      taken++;
      // The open shells, the closing bracket and the revision's digits all count (spec §10).
      const checked = validator.validateTree(frame.tree, { limits });
      expect(checked.ok, `budget ${bytes}, revision ${frame.tree.revision}`).toBe(true);
    }
    if (bytes === size) drawnAtSize = taken;
    const final = stream.end();
    const revision = taken + 1;
    expect(final.ok, `budget ${bytes}`).toBe(renderElements(doc, { ...options, limits, revision }).ok);
    if (final.ok) expect(utf8Length(JSON.stringify(final.value))).toBeLessThanOrEqual(bytes);
  }
  // The budget withholds only what would not fit: at the document's own size, trees are still drawn.
  expect(drawnAtSize).toBeGreaterThan(5);
});
