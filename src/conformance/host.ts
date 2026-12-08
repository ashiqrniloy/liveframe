// Conformance for an app's intent endpoint (spec §7.7, §13): what the app's transport, session lookup and viewer
// binding do with a posted intent. It drives only the app's callbacks and imports nothing from `/host`, so it proves a
// backend written in any language. Refused means nothing ran (law 4).
import type { Capabilities } from "../formats/capabilities.ts";
import type { Intent, IntentOrigin, Json, TreeIntent, UiNode, UiTree } from "../formats/tree.ts";
import { isHandleValue } from "../schema.ts";
import { complete } from "../validate/complete.ts";
import { type ConformanceCase, ConformanceFailure, check } from "./case.ts";

export type HostCaseName =
  | "host_runs_an_offered_action"
  | "host_refuses_a_stale_revision"
  | "host_refuses_an_intent_the_tree_did_not_offer"
  | "host_refuses_a_posted_navigate"
  | "host_refuses_changed_arguments"
  | "host_refuses_an_unconfirmed_action"
  | "host_dispatches_a_duplicate_intent_id_once"
  | "host_refuses_a_second_run_while_the_first_is_pending"
  | "host_refuses_another_sessions_surface"
  | "host_refuses_a_forged_handle";

export type HostSuiteOptions<Session> = {
  /**
   * Two viewers' sessions. Every case uses the first; the second is used only to post from a session that never loaded
   * the surface, so give it a fresh one.
   */
  sessions: readonly [Session, Session];
  /** Load the fixture surface for a session, as the app's page would, and return its current tree. */
  open(session: Session): Promise<UiTree>;
  /** Send to the app's real endpoint as the session. `refused` is true when the app did not accept the intent. */
  post(intent: Intent, origin: IntentOrigin, session: Session): Promise<{ refused: boolean }>;
  /** How many operations the app has started so far. */
  dispatched(): number | Promise<number>;
  /** The capabilities the app serves, to find a confirm-required action. */
  capabilities: Capabilities;
  /** The next dispatch waits until the returned release is called. Needed by the pending case. */
  hold?(): () => void;
  /** Cases whose precondition the app cannot meet. Any other unmet precondition fails its case. */
  skip?: readonly HostCaseName[];
};

const SPEC = "§7.7";
const CASE_TIMEOUT_MS = 30000;
/** How long a second post may take to answer while the first dispatch is held; a serialising host answers later. */
const GRACE_MS = 200;

type Offer = { node: UiNode; event: string; intent: Intent };

function nodesOf(tree: UiTree): UiNode[] {
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) nodes.push(...(node.children ?? []));
  return nodes;
}
/** The actions the tree offers that need no value from the input, completed as a surface sends them. */
function offers(tree: UiTree): Offer[] {
  return nodesOf(tree).flatMap((node) =>
    Object.entries(node.events ?? {}).flatMap(([event, offered]) => {
      const intent = offered as TreeIntent;
      if (intent.type !== "action" || intent.bind !== undefined || intent.bindAll || intent.fromLocal) return [];
      return [{ node, event, intent: complete(intent as Intent) }];
    }),
  );
}
/** The token the forged-handle case posts: no app issued it. */
const FORGED_TOKEN = "liveframe-conformance-forged";
/**
 * Offered actions with a handle argument, completed with a handle of that argument's resource that no app issued, as a
 * page whose widget code lies would send it (spec §7.7 H4a). Actions that bind the event's value into the argument come
 * first; then actions whose tree arguments hold the handle as a literal, with its token replaced.
 */
function forgedHandles(tree: UiTree, capabilities: Capabilities, confirmed: ReadonlySet<string>): Offer[] {
  const bound: Offer[] = [];
  const literal: Offer[] = [];
  for (const node of nodesOf(tree))
    for (const [event, offered] of Object.entries(node.events ?? {})) {
      const intent = offered as TreeIntent;
      if (intent.type !== "action" || intent.fromLocal || intent.bindAll || confirmed.has(intent.name)) continue;
      const handles = Object.entries(capabilities.actions?.[intent.name]?.args.properties ?? {}).flatMap(
        ([name, argument]) => (argument.type === "handle" && argument.of ? [{ name, of: argument.of }] : []),
      );
      const forged = (of: string) => ({ $handle: FORGED_TOKEN, of });
      const into = handles.find(({ name }) => name === intent.bind);
      if (into) bound.push({ node, event, intent: complete(intent as Intent, forged(into.of)) });
      else if (intent.bind === undefined) {
        const held = handles.find(({ name }) => isHandleValue(intent.args[name]));
        if (held) {
          const args = { ...intent.args, [held.name]: forged(held.of) };
          literal.push({ node, event, intent: complete({ ...intent, args } as Intent) });
        }
      }
    }
  return [...bound, ...literal];
}
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Conformance cases for an app's intent endpoint. Each case loads the surface again and posts what it names. */
export function hostSuite<Session>(options: HostSuiteOptions<Session>): ConformanceCase[] {
  const [session, other] = options.sessions;
  const skipped = new Set<string>(options.skip ?? []);
  const confirmed = new Set(
    Object.entries(options.capabilities.actions ?? {})
      .filter(([, action]) => action.confirm === true)
      .map(([name]) => name),
  );
  // Each run gets its own prefix, so a host that keeps claims across runs sees fresh ids.
  const run = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  let minted = 0;
  const intentId = () => `lfhost-${run}-${String(++minted).padStart(8, "0")}`;
  const originOf = (tree: UiTree, { node, event }: Offer, extra: Partial<IntentOrigin> = {}): IntentOrigin => ({
    surfaceId: tree.surfaceId,
    revision: tree.revision,
    nodeId: node.id as string,
    event,
    intentId: intentId(),
    ...extra,
  });

  /** The surface and the first action it offers that is not confirm-required. */
  async function fixture(rule: string): Promise<{ tree: UiTree; offer: Offer }> {
    const tree = await options.open(session);
    const offer = offers(tree).find(({ intent }) => intent.type === "action" && !confirmed.has(intent.name));
    check(offer, rule, SPEC, ["The fixture surface must offer an action that is not confirm-required"]);
    return { tree, offer };
  }
  /** Posts one intent the app must refuse, and checks it was refused and nothing was dispatched. */
  async function refuses(rule: string, intent: Intent, origin: IntentOrigin, from = session, detail = "") {
    const before = await options.dispatched();
    const answer = await options.post(intent, origin, from);
    const after = await options.dispatched();
    check(answer.refused, rule, SPEC, [`The app accepted ${detail}`]);
    check(after === before, rule, SPEC, [`The app refused ${detail} but started ${after - before} operation(s)`]);
  }

  const cases: { name: HostCaseName; run(rule: string): Promise<void> }[] = [
    {
      // Without this, an app that refuses everything would pass every case below.
      name: "host_runs_an_offered_action",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        const before = await options.dispatched();
        const answer = await options.post(offer.intent, originOf(tree, offer), session);
        check(!answer.refused, rule, SPEC, ["The app refused an offered action"]);
        check((await options.dispatched()) === before + 1, rule, SPEC, ["An offered action must start one operation"]);
      },
    },
    {
      name: "host_refuses_a_stale_revision",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        const revision = tree.revision > 1 ? tree.revision - 1 : tree.revision + 1;
        await refuses(rule, offer.intent, originOf(tree, offer, { revision }), session, "a revision it did not serve");
      },
    },
    {
      name: "host_refuses_an_intent_the_tree_did_not_offer",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        const forged: Intent = { type: "action", name: "liveframe.conformance.unoffered", args: {} };
        await refuses(rule, forged, originOf(tree, offer), session, "an action the tree did not offer");
      },
    },
    {
      // A navigation is the app's router's, never a host intent (spec §8): no host dispatches one.
      name: "host_refuses_a_posted_navigate",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        const forged = { type: "navigate", to: "/" } as unknown as Intent;
        await refuses(rule, forged, originOf(tree, offer), session, "a posted navigate");
      },
    },
    {
      name: "host_refuses_changed_arguments",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        const action = offer.intent as Extract<Intent, { type: "action" }>;
        const args = action.args as Json;
        const entry =
          args && typeof args === "object" && !Array.isArray(args)
            ? Object.entries(args).find(([, value]) => typeof value === "string")
            : undefined;
        const changed: Json = entry
          ? { ...(args as Record<string, Json>), [entry[0]]: `${entry[1]}x` }
          : { liveframeForged: true };
        await refuses(rule, { ...action, args: changed }, originOf(tree, offer), session, "changed arguments");
      },
    },
    {
      name: "host_refuses_an_unconfirmed_action",
      async run(rule) {
        check(confirmed.size > 0, rule, SPEC, ["The capabilities declare no action with `confirm: true`"]);
        const tree = await options.open(session);
        const offer = offers(tree).find(({ intent }) => intent.type === "action" && confirmed.has(intent.name));
        check(offer, rule, SPEC, ["The fixture surface must offer an action marked `confirm: true`"]);
        await refuses(rule, offer.intent, originOf(tree, offer), session, "a confirm-required action unconfirmed");
      },
    },
    {
      name: "host_dispatches_a_duplicate_intent_id_once",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        const origin = originOf(tree, offer);
        const before = await options.dispatched();
        // Two at once, as a double submit sends them: at most one may start.
        const answers = await Promise.all([
          options.post(offer.intent, origin, session),
          options.post(offer.intent, origin, session),
        ]);
        const started = (await options.dispatched()) - before;
        check(started <= 1, rule, SPEC, [`One intent id started ${started} operations`]);
        check(answers.filter((answer) => !answer.refused).length <= 1, rule, SPEC, ["The app accepted one id twice"]);
        // And once more after the first has settled.
        await refuses(rule, offer.intent, origin, session, "an intent id it had already accepted");
      },
    },
    {
      name: "host_refuses_a_second_run_while_the_first_is_pending",
      async run(rule) {
        check(options.hold, rule, SPEC, ["The pending case needs `hold`"]);
        const { tree, offer } = await fixture(rule);
        const before = await options.dispatched();
        const release = options.hold();
        let released = false;
        const free = () => {
          if (!released) release();
          released = true;
        };
        try {
          let answered = false;
          const first = options.post(offer.intent, originOf(tree, offer), session).finally(() => {
            answered = true;
          });
          while (!answered && (await options.dispatched()) === before) await sleep(5);
          check(!answered, rule, SPEC, ["The first post was answered before its held dispatch was released"]);
          // The user presses again before any new frame arrives.
          const second = options.post(offer.intent, originOf(tree, offer), session);
          const early = await Promise.race([second, sleep(GRACE_MS).then(() => undefined)]);
          const during = (await options.dispatched()) - before;
          check(during === 1, rule, SPEC, [`${during} operations started while the first was pending`]);
          // A host that serialises calls answers the second only after the first settles; then it may run.
          if (early) check(early.refused, rule, SPEC, ["The app accepted a second run while the first was pending"]);
          free();
          await Promise.all([first, second]);
        } finally {
          free();
        }
      },
    },
    {
      name: "host_refuses_another_sessions_surface",
      async run(rule) {
        const { tree, offer } = await fixture(rule);
        await refuses(rule, offer.intent, originOf(tree, offer), other, "an intent from another session's surface");
      },
    },
    {
      // A handle the browser fills is the viewer's word: only the app's own check trusts it (spec §7.7 H4a).
      name: "host_refuses_a_forged_handle",
      async run(rule) {
        const declared = Object.values(options.capabilities.actions ?? {}).some((action) =>
          Object.values(action.args.properties).some((argument) => argument.type === "handle"),
        );
        if (!declared) return;
        const tree = await options.open(session);
        const [offer] = forgedHandles(tree, options.capabilities, confirmed);
        check(offer, rule, SPEC, [
          "The fixture surface must offer an action that is not confirm-required and binds an event into a handle argument or holds a handle in it",
        ]);
        await refuses(rule, offer.intent, originOf(tree, offer), session, "a handle it did not issue");
      },
    },
  ];

  return cases
    .filter(({ name }) => !skipped.has(name))
    .map(({ name, run }) => ({
      name,
      timeout: CASE_TIMEOUT_MS,
      async run() {
        try {
          await run(name);
        } catch (error) {
          if (error instanceof ConformanceFailure) throw error;
          throw new ConformanceFailure(name, SPEC, [
            error instanceof Error ? error.message : "The app's callback failed",
          ]);
        }
      },
    }));
}
