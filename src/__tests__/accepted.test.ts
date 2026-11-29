import { describe, expect, spyOn, test } from "bun:test";
import type { UiNode, UiTree } from "../formats/tree.ts";
import { type CompiledValidator, compileValidator } from "../index.ts";
import { createSurfaceCore } from "../surface/index.ts";
import { acceptedBy } from "../validate/accepted.ts";
import { factsOf } from "../validate/compile.ts";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import { catalog, tree, validator } from "./fixtures/react-surface.tsx";

/** A stack of `rows` text nodes under the root: `rows + 1` nodes. */
function rows(count: number, revision = 1): UiTree {
  const children: UiNode[] = Array.from({ length: count }, (_, i) => ({
    id: `root/r${i}`,
    kind: "text",
    props: { text: `row ${i}` },
  }));
  return { ...tree(revision), root: { id: "root", kind: "stack", props: {}, children } };
}

/** How often each `core.accept` of a new core over `input` walks it with `using`. */
function walks(input: unknown, using: CompiledValidator, limits?: { nodes?: number; depth?: number; bytes?: number }) {
  const walk = spyOn(using, "validateTree");
  try {
    const core = createSurfaceCore({ catalog, validator: using, onIntent: () => {}, ...(limits ? { limits } : {}) });
    const result = core.accept(input);
    return { calls: walk.mock.calls.length, result, valid: core.snapshot().valid };
  } finally {
    walk.mockRestore();
  }
}

describe("acceptance record (spec §10)", () => {
  test("accepted_tree_is_not_walked_again_by_its_validator", () => {
    const accepted = rows(20);
    expect(walks(accepted, validator)).toMatchObject({ calls: 1, valid: true });
    // A second core over the same object reads the record the first walk wrote.
    expect(walks(accepted, validator)).toMatchObject({ calls: 0, valid: true });
    const direct = rows(20);
    expect(validator.validateTree(direct).ok).toBe(true);
    expect(walks(direct, validator)).toMatchObject({ calls: 0, valid: true });
  });

  test("json_copy_of_an_accepted_tree_is_walked", () => {
    const accepted = rows(20);
    expect(validator.validateTree(accepted).ok).toBe(true);
    expect(walks(JSON.parse(JSON.stringify(accepted)), validator).calls).toBe(1);
    expect(walks(structuredClone(accepted), validator).calls).toBe(1);
  });

  test("tree_accepted_by_another_validator_is_walked", () => {
    const other = compileValidator({ catalog, capabilities, manifest });
    const accepted = rows(20);
    expect(validator.validateTree(accepted).ok).toBe(true);
    expect(walks(accepted, other)).toMatchObject({ calls: 1, valid: true });
    expect(acceptedBy(accepted, factsOf(other))).toBeDefined();
  });

  test("wrapped_validator_is_unknown", () => {
    const accepted = rows(20);
    expect(validator.validateTree(accepted).ok).toBe(true);
    const wrapped = { ...validator };
    const seen = walks(accepted, wrapped);
    // The core still fails closed at `/validator` (plan 033 D5), and walked the tree to get there.
    expect(seen.calls).toBe(1);
    expect(seen.result).toMatchObject({ ok: false, errors: [{ kind: "catalog-mismatch", pointer: "/validator" }] });
    expect(acceptedBy(accepted, factsOf(wrapped))).toBeUndefined();
    // A hand-written validator with the same shape writes no record either.
    const forged = { checkNode: validator.checkNode, validateTree: (input: unknown) => ({ ok: true, value: input }) };
    const unseen = rows(20);
    (forged as CompiledValidator).validateTree(unseen);
    expect(walks(unseen, validator).calls).toBe(1);
  });

  test("known_tree_over_the_cores_limits_is_rejected_with_the_walks_error", () => {
    const accepted = rows(4999);
    expect(validator.validateTree(accepted).ok).toBe(true);
    for (const limits of [{ nodes: 10 }, { depth: 1 }, { bytes: 100 }, { nodes: 10.5 }, { nodes: 0 }]) {
      const expected = validator.validateTree(accepted, { limits });
      if (expected.ok) throw new Error(`expected ${JSON.stringify(limits)} to reject`);
      const seen = walks(accepted, validator, limits);
      expect(seen.calls).toBe(1);
      expect(seen.result).toEqual({ ok: false, errors: expected.errors });
    }
    // Within larger limits, the record answers.
    expect(walks(accepted, validator, { nodes: 6000 })).toMatchObject({ calls: 0, valid: true });
  });

  test("a_rejected_tree_is_not_recorded", () => {
    const rejected = rows(20);
    expect(validator.validateTree(rejected, { limits: { nodes: 5 } }).ok).toBe(false);
    expect(acceptedBy(rejected, factsOf(validator))).toBeUndefined();
    expect(walks(rejected, validator).calls).toBe(1);
  });

  test("the_record_holds_the_walks_totals", () => {
    const local = {
      type: "object",
      properties: { open: { type: "boolean" } },
      required: ["open"],
      additionalProperties: false,
    };
    const gating = compileValidator({
      catalog,
      capabilities,
      manifest: { ...manifest, local, initialLocal: { open: false } },
    });
    const accepted: UiTree = {
      ...tree(1),
      focus: "root/a",
      root: {
        id: "root",
        kind: "stack",
        props: {},
        children: [
          { id: "root/a", kind: "text", props: { text: "a" } },
          { id: "root/b", kind: "stack", props: {}, when: { $path: "local.open" }, children: [] },
        ],
      },
    };
    expect(gating.validateTree(accepted)).toMatchObject({ ok: true });
    const record = acceptedBy(accepted, factsOf(gating));
    expect(record).toMatchObject({
      nodes: 3,
      bytes: new TextEncoder().encode(JSON.stringify(accepted)).length,
      depth: 2,
      focus: "root/a",
    });
    expect(record && Object.isFrozen(record)).toBe(true);
    expect([...(record?.gated ?? [])]).toEqual(["root/b"]);
    expect([...(record?.ids ?? [])]).toEqual(["root", "root/a", "root/b"]);
  });
});
