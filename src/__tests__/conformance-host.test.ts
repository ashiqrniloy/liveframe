import { expect, test } from "bun:test";
import {
  type Intent,
  type IntentOrigin,
  handle,
  obj,
  type Result,
  str,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { ConformanceFailure, type HostCaseName, hostSuite } from "@arnilo/liveframe/conformance";
import { type Actions, handleIntent, type HostEvent, renderPlacement, type Served } from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore, type Store } from "@arnilo/liveframe/store";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

// The proof catalog with a primitive that raises an uploaded file's handle, for the forged-handle case.
const catalog = value(
  validateCatalog({
    ...catalogDoc,
    definitions: [
      ...catalogDoc.definitions,
      {
        kind: "filePicker",
        description: "Uploads a file and raises its handle.",
        props: obj({ label: str({ maxLength: 80 }) }),
        children: "none",
        events: { onUpload: { carries: { handle: "file" }, description: "The uploaded file's handle." } },
        variants: ["default"],
        defaultVariant: "default",
        slots: ["root"],
        styleProps: [],
        a11y: { role: "group" },
      },
    ],
  }),
);
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: {
      "tasks.claim": {
        description: "Claim a task",
        args: obj({ id: str({ maxLength: 20, pattern: "^[a-z0-9]+$" }) }),
        result: obj({ owner: str({ maxLength: 20 }) }),
      },
      "tasks.remove": { description: "Remove a task", args: obj({ id: str({ maxLength: 20 }) }), confirm: true },
      "tasks.attach": {
        description: "Attach an uploaded file",
        args: obj({ file: handle({ resource: "file", of: "tasks.files" }) }),
      },
    },
    resources: { "tasks.files": { resource: "file", accept: [".txt"], maxBytes: 1024 } },
    sources: {},
  }),
);
const install = { catalog, capabilities };
const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const press = (name: string) => ({
  key: name,
  kind: "button",
  props: { label: name },
  events: { onPress: { type: "action", name, args: { id: "t1" } } },
});
const doc = {
  manifest: {
    format: "liveframe-manifest/1",
    id: "tasks",
    version: "1.0.0",
    catalogId: "proof.ui@1",
    params: schema({}),
    state: schema({}),
    context: schema({}),
    initialState: {},
    sources: {},
    actions: ["tasks.claim", "tasks.remove", "tasks.attach"],
  },
  template: {
    format: "liveframe-template/1",
    root: {
      kind: "stack",
      children: [
        press("tasks.claim"),
        press("tasks.remove"),
        {
          key: "attach",
          kind: "filePicker",
          props: { label: "Attach" },
          events: { onUpload: { type: "action", name: "tasks.attach", args: {}, bind: "file" } },
        },
      ],
    },
  },
  scenarios: [{ name: "default", params: {}, state: {}, context: {}, data: {} }],
};

type Session = { readonly viewer: string };
type Mutant = "skips-check-offered" | "no-claim" | "shared-served" | "trusts-handles";
/** The tokens the reference app issued; it issues none, so any handle posted to it is forged. */
const issued = new Set<string>();

/**
 * An app endpoint built on `handleIntent`: one surface per session, its action statuses beside it, and a count of the
 * operations it started. Each mutant breaks one of the rules the suite checks.
 */
async function referenceHost(mutant?: Mutant) {
  const { claimIntent: _claim, ...unclaimed } = memoryStore();
  const store: Store = mutant === "no-claim" ? unclaimed : memoryStore();
  await store.putPackage(value(pack(doc as never, install)));
  await store.putPlacement({ id: "p1", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });
  const wiring = { store, runner: templateRunner(), installs: { "proof.ui@1": install }, resolve: async () => ({}) };
  const served = new Map<string, Served>();
  const results = new Map<string, Actions>();
  const key = (session: Session) => (mutant === "shared-served" ? "all" : session.viewer);
  let started = 0;
  let waiting: Promise<void> | undefined;
  const dispatch = async () => {
    started++;
    const wait = waiting;
    waiting = undefined;
    await wait;
    return { ok: true as const, value: { owner: "ada" } };
  };
  return {
    sessions: [{ viewer: "ada" }, { viewer: "bob" }] as const,
    capabilities,
    async open(session: Session) {
      const rendered = value(
        await renderPlacement({
          ...wiring,
          placementId: "p1",
          catalogId: "proof.ui@1",
          scope: `viewer:${session.viewer}`,
          viewer: session.viewer,
          context: {},
          actions: results.get(key(session)) ?? {},
          ...(served.has(key(session)) ? { previous: served.get(key(session)) as Served } : {}),
        }),
      ).served;
      served.set(key(session), rendered);
      return rendered.tree;
    },
    async post(intent: Intent, origin: IntentOrigin, session: Session) {
      const current = served.get(key(session));
      if (!current) return { refused: true };
      if (mutant === "skips-check-offered") {
        await dispatch();
        return { refused: false };
      }
      let refused = false;
      const handled = await handleIntent({
        ...wiring,
        served: current,
        origin,
        intent,
        viewer: session.viewer,
        context: {},
        actions: results.get(key(session)) ?? {},
        authorize: () => true,
        verifyHandle: (posted) => mutant === "trusts-handles" || issued.has(posted.$handle),
        dispatch,
        publish: async (next) => {
          served.set(key(session), next.served);
        },
        onEvent: (event: HostEvent) => {
          if (event.type === "intent-refused") refused = true;
        },
      });
      if (!handled.ok) return { refused: true };
      served.set(key(session), handled.value.served);
      results.set(key(session), handled.value.actions);
      return { refused };
    },
    dispatched: () => started,
    hold() {
      let release = () => {};
      waiting = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
  };
}

/** The names of the cases that fail, each run in order on one host. */
async function failures(options: Parameters<typeof hostSuite<Session>>[0]): Promise<string[]> {
  const failed: string[] = [];
  for (const c of hostSuite(options))
    await c.run().catch((error: unknown) => {
      if (!(error instanceof ConformanceFailure)) throw error;
      failed.push(c.name);
    });
  return failed;
}

const names: HostCaseName[] = [
  "host_runs_an_offered_action",
  "host_refuses_a_stale_revision",
  "host_refuses_an_intent_the_tree_did_not_offer",
  "host_refuses_a_posted_navigate",
  "host_refuses_changed_arguments",
  "host_refuses_an_unconfirmed_action",
  "host_dispatches_a_duplicate_intent_id_once",
  "host_refuses_a_second_run_while_the_first_is_pending",
  "host_refuses_another_sessions_surface",
  "host_refuses_a_forged_handle",
];

test("host_suite_passes_on_the_reference_host", async () => {
  const host = await referenceHost();
  expect(hostSuite(host).map((c) => c.name)).toEqual(names);
  for (const c of hostSuite(host)) await c.run();
});

test("host_suite_catches_a_host_that_skips_check_offered", async () => {
  const failed = await failures(await referenceHost("skips-check-offered"));
  for (const name of [
    "host_refuses_a_stale_revision",
    "host_refuses_an_intent_the_tree_did_not_offer",
    "host_refuses_a_posted_navigate",
    "host_refuses_changed_arguments",
    "host_refuses_an_unconfirmed_action",
  ])
    expect(failed).toContain(name);
});

test("host_suite_catches_a_host_that_dispatches_duplicates", async () => {
  expect(await failures(await referenceHost("no-claim"))).toEqual(["host_dispatches_a_duplicate_intent_id_once"]);
});

test("host_suite_catches_a_host_that_serves_another_sessions_surface", async () => {
  expect(await failures(await referenceHost("shared-served"))).toEqual(["host_refuses_another_sessions_surface"]);
});

test("host_suite_forged_handle_case_fails_a_mutant_host", async () => {
  expect(await failures(await referenceHost("trusts-handles"))).toEqual(["host_refuses_a_forged_handle"]);
});

/** The host's surface with its `filePicker` replaced by the given nodes. */
function withoutPicker(host: Awaited<ReturnType<typeof referenceHost>>, ...extra: UiTree["root"][]) {
  return async (session: Session): Promise<UiTree> => {
    const tree = await host.open(session);
    const children = [...(tree.root.children ?? []).filter((n) => n.kind !== "filePicker"), ...extra];
    return { ...tree, root: { ...tree.root, children } };
  };
}

test("host_suite_forged_handle_case_needs_a_handle_offer", async () => {
  const host = await referenceHost();
  expect(await failures({ ...host, open: withoutPicker(host) })).toEqual(["host_refuses_a_forged_handle"]);
});

// An app whose handle arguments are literals the tree offers has no event to bind: the case forges the literal's token.
test("host_suite_forged_handle_case_forges_a_literal_handle", async () => {
  const attach = {
    id: "root/attachIssued",
    kind: "button",
    props: { label: "Attach" },
    events: {
      onPress: { type: "action", name: "tasks.attach", args: { file: { $handle: "issued-1", of: "tasks.files" } } },
    },
  } as UiTree["root"];
  const host = await referenceHost();
  expect(await failures({ ...host, open: withoutPicker(host, attach) })).toEqual([]);
  const trusting = await referenceHost("skips-check-offered");
  expect(await failures({ ...trusting, open: withoutPicker(trusting, attach) })).toContain(
    "host_refuses_a_forged_handle",
  );
});

test("host_suite_fails_closed_on_a_missing_precondition", async () => {
  const { hold: _hold, ...host } = await referenceHost();
  const unconfirmed = value(
    validateCapabilities({ ...capabilities, actions: { "tasks.claim": capabilities.actions["tasks.claim"] } }),
  );
  const unmet = ["host_refuses_an_unconfirmed_action", "host_refuses_a_second_run_while_the_first_is_pending"];
  expect(await failures({ ...host, capabilities: unconfirmed })).toEqual(unmet);
  // Opting out by name drops the case; nothing else is skipped.
  const skip = unmet as HostCaseName[];
  const kept = hostSuite({ ...host, capabilities: unconfirmed, skip }).map((c) => c.name);
  expect(kept).toEqual(names.filter((name) => !skip.includes(name)));
  expect(await failures({ ...host, capabilities: unconfirmed, skip })).toEqual([]);
});
