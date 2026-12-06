import { expect, spyOn, test } from "bun:test";
import {
  applyPatch,
  bool,
  checkOffered,
  compileValidator,
  type Intent,
  type IntentOrigin,
  obj,
  str,
  type UiTree,
  validatePatched,
} from "../index.ts";
import { complete } from "../validate/complete.ts";
import * as numeric from "./fixtures/numeric-events.ts";
import * as form from "./fixtures/object-events.ts";
import { catalog, surfaceProps, withRoot } from "./fixtures/react-surface.tsx";

test("complete_returns_a_frozen_copy_without_structured_clone", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "structuredClone");
  Reflect.deleteProperty(globalThis, "structuredClone");
  try {
    const payload = JSON.parse('{"nested":[null,true,3,"text",{"__proto__":{"safe":true}}]}');
    const cases: [Intent, typeof payload | undefined, Intent][] = [
      [
        { type: "setState", key: "value", value: payload },
        undefined,
        { type: "setState", key: "value", value: payload },
      ],
      [{ type: "setState", key: "value" }, payload, { type: "setState", key: "value", value: payload }],
      [
        { type: "action", name: "submit", args: { fixed: payload }, bind: "value" },
        payload,
        { type: "action", name: "submit", args: { fixed: payload, value: payload } },
      ],
      [
        { type: "action", name: "submit", args: { fixed: payload }, bindAll: true },
        { value: payload },
        { type: "action", name: "submit", args: { fixed: payload, value: payload } },
      ],
      [
        {
          type: "action",
          name: "submit",
          args: { fixed: payload },
          local: [{ key: "saving", value: true, until: "revision" }],
        },
        undefined,
        { type: "action", name: "submit", args: { fixed: payload } },
      ],
    ];
    function assertCopy(copy: unknown, source: unknown): void {
      expect(copy).toEqual(source);
      if (source === null || typeof source !== "object") return;
      expect(copy).not.toBe(source);
      expect(Object.isFrozen(copy)).toBe(true);
      expect(Object.isFrozen(source)).toBe(false);
      for (const key of Object.keys(source))
        assertCopy((copy as Record<string, unknown>)[key], (source as Record<string, unknown>)[key]);
    }
    for (const [offered, value, expected] of cases) assertCopy(complete(offered, value), expected);
    expect(checkOffered(bound, origin(bound), intent, surfaceProps.validator).ok).toBe(true);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "structuredClone", descriptor);
  }
});

const origin = (tree: UiTree, event = "onCommit"): IntentOrigin => ({
  surfaceId: tree.surfaceId,
  revision: tree.revision,
  nodeId: tree.root.id,
  event,
});
const bound = withRoot({
  id: "root",
  kind: "textField",
  props: { label: "Reason" },
  events: {
    onCommit: { type: "action", name: "tasks.escalate", args: { id: "t1" }, bind: "reason" },
  },
});
const intent: Intent = { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "review" } };

test("check_offered_rejects_each_forgery", () => {
  for (const [source, candidate, kind, pointer] of [
    [{ ...origin(bound), surfaceId: "other" }, intent, "version-conflict", "/origin/surfaceId"],
    [{ ...origin(bound), revision: 0 }, intent, "version-conflict", "/origin/revision"],
    [{ ...origin(bound), nodeId: "root/missing" }, intent, "not-found", "/origin/nodeId"],
    [{ ...origin(bound), event: "toString" }, intent, "undeclared-event", "/origin/event"],
    [origin(bound), { ...intent, args: { id: "changed", reason: "review" } }, "invalid-prop", "/args/id"],
    [origin(bound), { ...intent, args: { id: "t1", reason: "" } }, "invalid-prop", "/args/reason"],
    [origin(bound), { ...intent, bind: "reason" }, "invalid-prop", "/bind"],
    [origin(bound), { ...intent, name: "not.declared" }, "invalid-prop", "/name"],
    [origin(bound), { type: "setState", key: "reason", value: "review" }, "invalid-prop", "/type"],
    [origin(bound), { ...intent, args: { id: "t1", reason: "review", extra: true } }, "invalid-prop", "/args/extra"],
  ] as const) {
    const result = checkOffered(bound, source, candidate, surfaceProps.validator);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatchObject({ kind, pointer });
  }
  expect(checkOffered(bound, origin(bound), intent, surfaceProps.validator)).toEqual({ ok: true, value: undefined });
});

test("check_offered_rejects_a_malformed_intent_id_or_confirmed", () => {
  for (const [field, value] of [
    ["intentId", "x".repeat(2000)],
    ["intentId", "short"],
    ["intentId", "has spaces in it, sixteen+"],
    ["intentId", 1234567890123456],
    ["confirmed", "yes"],
    ["confirmed", false],
  ] as const) {
    const source = { ...origin(bound), [field]: value } as unknown as IntentOrigin;
    const result = checkOffered(bound, source, intent, surfaceProps.validator);
    expect(result.ok, `${field}: ${String(value).slice(0, 20)}`).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatchObject({ kind: "invalid-prop", pointer: `/origin/${field}` });
  }
  const full = { ...origin(bound), intentId: "A".repeat(16), confirmed: true } as const;
  expect(checkOffered(bound, full, intent, surfaceProps.validator).ok).toBe(true);
  expect(checkOffered(bound, { ...full, intentId: "a_-9".repeat(16) }, intent, surfaceProps.validator).ok).toBe(true);
});

test("origin_without_identity_still_passes_check_offered", () => {
  // The preview session and the MCP `set_state` tool post an origin with neither field.
  const { surfaceId, revision, nodeId, event } = origin(bound);
  expect(checkOffered(bound, { surfaceId, revision, nodeId, event }, intent, surfaceProps.validator).ok).toBe(true);
});

test("check_offered_checks_state_literals_and_schema", () => {
  for (const offered of [
    { type: "setState", key: "reason" },
    { type: "setState", key: "reason", value: "fixed" },
  ] as const) {
    const tree = withRoot({ ...bound.root, events: { onCommit: offered } });
    for (const candidate of [
      { type: "setState", key: "selected", value: "changed" },
      { type: "setState", key: "reason", value: 1 },
      ...(Object.hasOwn(offered, "value") ? [{ type: "setState", key: "reason", value: "changed" }] : []),
    ] as Intent[])
      expect(checkOffered(tree, origin(tree), candidate, surfaceProps.validator).ok).toBe(false);
  }
});

test("check_offered_checks_bind_all_event_keys_and_both_schemas", () => {
  const tree = form.formTree();
  const source = origin(tree, "onSubmit");
  const good: Intent = { type: "action", name: "form.submit", args: { id: "row", reason: "review", confirm: true } };
  expect(checkOffered(tree, source, good, form.validator).ok).toBe(true);
  for (const args of [
    { id: "changed", reason: "review", confirm: true },
    { id: "row", reason: "review", confirm: true, extra: 1 },
    { id: "row", reason: "x".repeat(101), confirm: true },
    { id: "row", reason: "review", confirm: "yes" },
  ])
    expect(checkOffered(tree, source, { ...good, args }, form.validator).ok).toBe(false);
  const numericTree = numeric.numericTree("onInteger", {
    type: "action",
    name: "numbers.commit",
    args: {},
    bind: "value",
  });
  for (const value of [0, 11, 1.5, NaN, Infinity])
    expect(
      checkOffered(
        numericTree,
        origin(numericTree, "onInteger"),
        { type: "action", name: "numbers.commit", args: { value } },
        numeric.validator,
      ).ok,
    ).toBe(false);
});

test("check_offered_fails_closed_for_malformed_transport_data", () => {
  for (const source of [null, {}, { ...origin(bound), revision: "1" }])
    expect(checkOffered(bound, source as IntentOrigin, intent, surfaceProps.validator).ok).toBe(false);
  for (const candidate of [null, {}, { ...intent, args: null }])
    expect(checkOffered(bound, origin(bound), candidate as Intent, surfaceProps.validator).ok).toBe(false);
});

test("check_offered_caches_validation_and_accepts_json_transport", () => {
  const tree = JSON.parse(JSON.stringify(bound)) as UiTree;
  const validate = spyOn(surfaceProps.validator, "validateTree");
  try {
    for (let i = 0; i < 3; i++) expect(checkOffered(tree, origin(tree), intent, surfaceProps.validator).ok).toBe(true);
    expect(validate).toHaveBeenCalledTimes(1);
  } finally {
    validate.mockRestore();
  }
  expect(checkOffered(tree, origin(tree), intent, {} as typeof surfaceProps.validator)).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop", pointer: "/validator" }],
  });
});

test("check_offered_results_are_unchanged", () => {
  // The first check walks and records the tree; a caller that changes it afterwards (a caller error, spec §10)
  // gets the changed node without another walk, as it did when `checkOffered` kept its own map.
  const tree = JSON.parse(JSON.stringify(bound)) as UiTree;
  const validate = spyOn(surfaceProps.validator, "validateTree");
  try {
    expect(checkOffered(tree, origin(tree), intent, surfaceProps.validator).ok).toBe(true);
    delete (tree.root as { events?: unknown }).events;
    expect(checkOffered(tree, origin(tree), intent, surfaceProps.validator)).toMatchObject({
      ok: false,
      errors: [{ kind: "undeclared-event", pointer: "/origin/event" }],
    });
    expect(validate).toHaveBeenCalledTimes(1);
  } finally {
    validate.mockRestore();
  }
});

test("check_offered_reads_a_tree_its_validator_accepted_under_larger_limits", () => {
  // Membership only (design A.5): the host's own limits stand, as they did for a revived served tree.
  const filler = Array.from({ length: 5000 }, (_, i) => ({ id: `root/r${i}`, kind: "text", props: { text: "r" } }));
  const big: UiTree = {
    ...bound,
    root: { id: "root", kind: "stack", props: {}, children: [{ ...bound.root, id: "root/field" }, ...filler] },
  };
  expect(surfaceProps.validator.validateTree(big).ok).toBe(false);
  expect(surfaceProps.validator.validateTree(big, { limits: { nodes: 6000 } }).ok).toBe(true);
  const source = { ...origin(big), nodeId: "root/field" };
  expect(checkOffered(big, source, intent, surfaceProps.validator).ok).toBe(true);
  expect(checkOffered(structuredClone(big), source, intent, surfaceProps.validator)).toMatchObject({
    ok: false,
    errors: [{ kind: "limit-exceeded" }],
  });
});

test("bind_all_cannot_fill_an_unoffered_optional_action_argument", () => {
  const validator = compileValidator({
    ...form,
    capabilities: {
      ...form.capabilities,
      actions: {
        ...form.capabilities.actions,
        "form.submit": {
          description: "Submit.",
          args: obj(
            { id: str({ maxLength: 80 }), reason: str({ maxLength: 100 }), confirm: bool() },
            { audit: bool() },
          ),
        },
      },
    },
  });
  const tree = form.formTree();
  const result = checkOffered(
    tree,
    origin(tree, "onSubmit"),
    {
      type: "action",
      name: "form.submit",
      args: { id: "row", reason: "review", confirm: true, audit: true },
    },
    validator,
  );
  expect(result).toMatchObject({ ok: false, errors: [{ kind: "invalid-prop", pointer: "/args/audit" }] });
});

test("check_offered_follows_patched_revision", () => {
  const result = applyPatch(bound, {
    format: "liveframe/tree-patch/1",
    catalogId: bound.catalogId,
    surfaceId: bound.surfaceId,
    base: bound.revision,
    revision: bound.revision + 1,
    ops: [],
  });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(checkOffered(result.value, origin(result.value), intent, surfaceProps.validator).ok).toBe(true);
  const stale = checkOffered(result.value, origin(bound), intent, surfaceProps.validator);
  expect(stale.ok).toBe(false);
  if (!stale.ok) expect(stale.errors[0]?.kind).toBe("version-conflict");
});

test("host_rejects_a_posted_local_field_and_accepts_stripped_compound_intent", () => {
  const validator = compileValidator({
    catalog,
    capabilities: {
      format: "liveframe-capabilities/1",
      actions: {
        "tasks.escalate": {
          description: "Escalate.",
          args: obj({ id: str({ maxLength: 64 }), reason: str({ maxLength: 200 }) }),
        },
      },
      sources: {},
    },
    manifest: {
      format: "liveframe-manifest/1",
      id: "w",
      version: "1.0.0",
      catalogId: catalog.catalogId,
      params: obj({}),
      state: obj({ reason: str({ maxLength: 200 }) }),
      context: obj({}),
      initialState: { reason: "" },
      sources: {},
      actions: ["tasks.escalate"],
      local: obj({ saving: bool() }),
      initialLocal: { saving: false },
    },
  });
  const compoundTree = withRoot({
    id: "root",
    kind: "textField",
    props: { label: "Reason" },
    events: {
      onCommit: {
        type: "action",
        name: "tasks.escalate",
        args: { id: "t1" },
        bind: "reason",
        local: [{ key: "saving", value: true, until: "revision" }],
      },
    },
  });
  expect(checkOffered(compoundTree, origin(compoundTree), intent, validator)).toEqual({ ok: true, value: undefined });
  expect(
    checkOffered(compoundTree, origin(compoundTree), { ...intent, local: [{ key: "saving", value: true }] }, validator),
  ).toMatchObject({ ok: false, errors: [{ kind: "invalid-prop", pointer: "/local" }] });
});

function fromLocalFixture() {
  const validator = compileValidator({
    catalog,
    capabilities: {
      format: "liveframe-capabilities/1",
      actions: {
        "tasks.escalate": {
          description: "Escalate.",
          args: obj({ id: str({ maxLength: 64 }), reason: str({ maxLength: 200 }) }),
        },
      },
      sources: {},
    },
    manifest: {
      format: "liveframe-manifest/1",
      id: "w",
      version: "1.0.0",
      catalogId: catalog.catalogId,
      params: obj({}),
      state: obj({ reason: str({ maxLength: 200 }) }),
      context: obj({}),
      initialState: { reason: "" },
      sources: {},
      actions: ["tasks.escalate"],
      local: obj({ draft: str({ maxLength: 200 }) }),
      initialLocal: { draft: "" },
    },
  });
  const tree = (offered: unknown) =>
    withRoot({
      id: "root",
      kind: "textField",
      props: { label: "Reason" },
      events: { onCommit: offered },
    } as never);
  return { validator, tree };
}

const escalate = (args: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ type: "action", name: "tasks.escalate", args, ...extra }) as Intent;

test("host_accepts_a_completed_from_local_intent_and_checks_filled_values_against_the_capability_schema", () => {
  const { validator, tree } = fromLocalFixture();
  const served = tree({ type: "action", name: "tasks.escalate", args: { id: "t1" }, fromLocal: { reason: "draft" } });
  const check = (candidate: Intent) => checkOffered(served, origin(served), candidate, validator);
  expect(check(escalate({ id: "t1", reason: "review" }))).toEqual({ ok: true, value: undefined });
  // A value over the capability's maxLength is refused: the tree's word is never trusted.
  expect(check(escalate({ id: "t1", reason: "x".repeat(201) }))).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop", pointer: "/args/reason" }],
  });
  expect(check(escalate({ id: "t1", reason: 5 }))).toMatchObject({ ok: false, errors: [{ pointer: "/args/reason" }] });
  expect(check(escalate({ id: "t1" }))).toMatchObject({ ok: false });
});

test("host_rejects_a_changed_literal_a_posted_extra_argument_and_a_posted_from_local_beside_from_local", () => {
  const { validator, tree } = fromLocalFixture();
  const served = tree({ type: "action", name: "tasks.escalate", args: { id: "t1" }, fromLocal: { reason: "draft" } });
  const check = (candidate: Intent) => checkOffered(served, origin(served), candidate, validator);
  expect(check(escalate({ id: "changed", reason: "review" }))).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop", pointer: "/args/id" }],
  });
  expect(check(escalate({ id: "t1", reason: "review", extra: true }))).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop" }],
  });
  expect(check(escalate({ id: "t1", reason: "review" }, { fromLocal: { reason: "draft" } }))).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop", pointer: "/fromLocal" }],
  });
});

test("host_checks_a_set_state_filled_from_local", () => {
  const { validator, tree } = fromLocalFixture();
  const served = tree({ type: "setState", key: "reason", fromLocal: "draft" });
  const check = (candidate: Intent) => checkOffered(served, origin(served), candidate, validator);
  expect(check({ type: "setState", key: "reason", value: "review" })).toEqual({ ok: true, value: undefined });
  expect(check({ type: "setState", key: "reason", value: "x".repeat(201) }).ok).toBe(false);
  expect(check({ type: "setState", key: "reason" }).ok).toBe(false);
  expect(check({ type: "setState", key: "reason", value: "review", fromLocal: "draft" }).ok).toBe(false);
});

test("an_intent_on_a_removed_node_is_not_found_after_an_apply", () => {
  // Plan 050 Task 9: the index a patch carries to its result must never resolve a removed node (law 2).
  const { validator } = surfaceProps;
  const field = { ...bound.root, id: "root/field" };
  const base: UiTree = { ...bound, root: { id: "root", kind: "stack", props: {}, children: [field] } };
  const source = { ...origin(base), nodeId: "root/field" };
  expect(validator.validateTree(base).ok).toBe(true);
  expect(checkOffered(base, source, intent, validator).ok).toBe(true);
  const patch = (tree: UiTree, ops: unknown[]) => ({
    format: "liveframe/tree-patch/1",
    catalogId: tree.catalogId,
    surfaceId: tree.surfaceId,
    base: tree.revision,
    revision: tree.revision + 1,
    ops,
  });
  const removing = patch(base, [{ op: "remove", id: "root/field" }]);
  for (const result of [validatePatched(base, removing, validator), applyPatch(base, removing)]) {
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const after = { ...source, revision: result.value.revision };
    expect(checkOffered(result.value, after, intent, validator)).toMatchObject({
      ok: false,
      errors: [{ kind: "not-found", pointer: "/origin/nodeId" }],
    });
  }
  // The base, whose index went to the results, still offers the event.
  expect(checkOffered(base, source, intent, validator).ok).toBe(true);
});
