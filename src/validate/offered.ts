import type { LiveframeError, Result } from "../errors.ts";
import { at, isRecord } from "../formats/capabilities.ts";
import type { Definition } from "../formats/catalog.ts";
import { reorders } from "../formats/drag.ts";
import { carriesValue } from "../formats/events.ts";
import { sameJson } from "../formats/json.ts";
import type { Intent, IntentOrigin, Json, UiNode, UiTree } from "../formats/tree.ts";
import { type Accepted, acceptedBy } from "./accepted.ts";
import { type CompiledValidator, factsOf, UNKNOWN_VALIDATOR } from "./compile.ts";
import { complete } from "./complete.ts";
import { difference } from "./difference.ts";
import { type DragEntry, dragEntry, offeredPayloads, offers, type Payloads } from "./drag.ts";
import { findNode } from "./patch.ts";
import type { SchemaCheck } from "./schema.ts";

export type OfferedEvent = {
  carries: Definition["events"][string]["carries"];
  check: SchemaCheck | undefined;
  role?: Definition["events"][string]["role"];
};

/** The intent id grammar (spec §8). */
const INTENT_ID = /^[A-Za-z0-9_-]{16,64}$/;

const failure = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});

/** Check against the host's served, immutable tree and its compiled schema context. */
export function checkOffered(
  tree: UiTree,
  origin: IntentOrigin,
  intent: Intent,
  validator: CompiledValidator,
): Result<void> {
  const fields = checkOrigin(tree, origin);
  if (!fields.ok) return fields;
  const facts = factsOf(validator);
  if (!facts) return failure("invalid-prop", "/validator", UNKNOWN_VALIDATOR);
  // Membership only: a host may have accepted the tree under larger limits than the defaults (spec §10).
  if (!acceptedBy(tree, facts)) {
    const checked = validator.validateTree(tree);
    if (!checked.ok) return checked;
  }
  const node = findNode(tree, origin.nodeId);
  if (!node) return failure("not-found", "/origin/nodeId", "Unknown origin node");
  const offered = node.events && Object.hasOwn(node.events, origin.event) ? node.events[origin.event] : undefined;
  if (!offered) return failure("undeclared-event", "/origin/event", "Event was not offered by this node");
  if (!isRecord(intent)) return failure("invalid-prop", "", "Expected a completed intent");
  // A local write or a navigation is the renderer's own (spec §8): no host dispatches it, so none is ever accepted.
  const posted = (intent as { readonly type?: unknown }).type;
  if (offered.type === "setLocal" || offered.type === "navigate" || posted === "setLocal" || posted === "navigate")
    return {
      ok: false,
      errors: [
        {
          kind: "invalid-prop",
          pointer: "/type",
          expected: "a host-dispatchable intent",
          message: "Expected a host-dispatchable intent",
        },
      ],
    };
  if (intent.type !== offered.type)
    return failure("invalid-prop", "/type", "Intent type differs from the offered event");
  const field = offered.type === "setState" ? "key" : "name";
  const expectedTarget = offered.type === "setState" ? offered.key : offered.name;
  const actualTarget = intent.type === "setState" ? intent.key : intent.name;
  if (actualTarget !== expectedTarget)
    return failure("invalid-prop", at("", field), "Intent target differs from the offered event");
  for (const marker of ["bind", "bindAll", "local", "fromLocal"])
    if (Object.hasOwn(intent, marker)) return failure("invalid-prop", at("", marker), "Expected a completed intent");
  const errors: LiveframeError[] = [];
  const checks = facts.offered;
  if (!checks.intent(intent, "", { errors, maxErrors: 1 })) return { ok: false, errors };
  const event = checks.events.get(node.kind)?.get(origin.event);
  if (!event) return failure("undeclared-event", "/origin/event", "Unknown catalog event");
  const completed = checkCompletion(offered, event, intent);
  if (!completed.ok || !eventFillsValue(offered)) return completed;
  return checkForwarded(tree, facts, node, origin.event, extractEventValue(offered, event, intent), event.role);
}

/** A forwarded value the served tree constrains: a drop's payload, or a reorder's children (spec §8). */
function checkForwarded(
  tree: UiTree,
  facts: NonNullable<ReturnType<typeof factsOf>>,
  node: UiNode,
  event: string,
  forwarded: { readonly value: Json | undefined; readonly pointer: string },
  role: OfferedEvent["role"],
): Result<void> {
  if (role === "reorder") return checkReorder(node, forwarded);
  if (node.drop?.event !== event) return { ok: true, value: undefined };
  return checkPayload(tree, acceptedBy(tree, facts), node.drop.accepts, forwarded);
}

/**
 * A reorder names the origin node's own children (spec §8): `moved` one child's key, `before` empty or a different
 * child's. The host cannot evaluate `when`, so a gated child counts.
 */
function checkReorder(
  node: UiNode,
  { value, pointer }: { readonly value: Json | undefined; readonly pointer: string },
): Result<void> {
  return reorders(value, node.children ?? [])
    ? { ok: true, value: undefined }
    : failure("invalid-prop", pointer, "Expected a reorder of two different children of the origin node");
}

/** Each served tree's payload index, built on the first drop the host checks against it (spec §10). */
const indexes = new WeakMap<object, Payloads>();

/**
 * A drop's value is a payload some `drag` in the served tree offers under a type the target accepts (spec §8). The
 * host cannot evaluate `when`, so a gated source counts.
 */
function checkPayload(
  tree: UiTree,
  record: Accepted | undefined,
  accepts: readonly string[],
  { value, pointer }: { readonly value: Json | undefined; readonly pointer: string },
): Result<void> {
  const key = record ?? tree;
  let index = indexes.get(key);
  if (!index) {
    index = offeredPayloads(record ? record.drags : treeSources(tree));
    indexes.set(key, index);
  }
  return offers(index, accepts, value)
    ? { ok: true, value: undefined }
    : failure(
        "invalid-prop",
        pointer,
        "Expected a payload a drag source in the served tree offers for an accepted type",
      );
}

/** The drag sources of a tree the validator holds no record for. */
function treeSources(tree: UiTree): DragEntry[] {
  const found: DragEntry[] = [];
  const pending: UiNode[] = [tree.root];
  for (const node of pending) {
    const entry = node.drag && dragEntry(node as unknown as Record<string, unknown>, node.id);
    if (entry) found.push(entry);
    if (node.children) pending.push(...node.children);
  }
  return found;
}

/** The origin names the served surface and revision; `intentId` and `confirmed` are well formed and grant nothing (spec §8). */
function checkOrigin(tree: UiTree, origin: IntentOrigin): Result<void> {
  if (!isRecord(origin) || origin.surfaceId !== tree.surfaceId)
    return failure("version-conflict", "/origin/surfaceId", "Origin surface differs from the served tree");
  if (origin.revision !== tree.revision)
    return failure("version-conflict", "/origin/revision", "Origin revision differs from the served tree");
  if (origin.intentId !== undefined && !(typeof origin.intentId === "string" && INTENT_ID.test(origin.intentId)))
    return failure("invalid-prop", "/origin/intentId", "Expected 16 to 64 characters of [A-Za-z0-9_-]");
  if (origin.confirmed !== undefined && origin.confirmed !== true)
    return failure("invalid-prop", "/origin/confirmed", "Expected true");
  return { ok: true, value: undefined };
}

function extractActionFromLocal(
  fromLocal: Readonly<Record<string, string>>,
  args: Readonly<Record<string, Json>>,
): Result<Record<string, Json>> {
  const localProxy: Record<string, Json> = {};
  for (const [arg, localKey] of Object.entries(fromLocal)) {
    if (!Object.hasOwn(args, arg))
      return failure("invalid-prop", at("/args", arg), "Intent differs from the offered event");
    const actual = args[arg] as Json;
    if (Object.hasOwn(localProxy, localKey) && !sameJson(localProxy[localKey], actual))
      return failure("invalid-prop", at("/args", arg), "Intent differs from the offered event");
    localProxy[localKey] = actual;
  }
  return { ok: true, value: localProxy };
}

function eventFillsValue(offered: Intent): boolean {
  return offered.type === "setState"
    ? !Object.hasOwn(offered, "value") && offered.fromLocal === undefined
    : offered.bind !== undefined || Boolean(offered.bindAll);
}

function extractEventValue(
  offered: Intent,
  event: OfferedEvent,
  intent: Intent,
): { readonly value: Json | undefined; readonly pointer: string } {
  if (offered.type === "setState") {
    const value =
      offered.fromLocal === undefined && !Object.hasOwn(offered, "value") && intent.type === "setState"
        ? intent.value
        : undefined;
    return { value, pointer: "/value" };
  }
  if (intent.type === "action") {
    if (offered.bind !== undefined) return { value: intent.args[offered.bind], pointer: at("/args", offered.bind) };
    if (offered.bindAll && typeof event.carries === "object" && "object" in event.carries) {
      const properties = event.carries.object.properties;
      return {
        value: Object.fromEntries(Object.entries(intent.args).filter(([key]) => Object.hasOwn(properties, key))),
        pointer: "/args",
      };
    }
  }
  return { value: undefined, pointer: "/value" };
}

function checkCompletion(offered: Intent, event: OfferedEvent, intent: Intent): Result<void> {
  const errors: LiveframeError[] = [];
  const { value, pointer } = extractEventValue(offered, event, intent);
  let localProxy: Record<string, Json> | undefined;
  if (offered.type === "setState" && offered.fromLocal !== undefined) {
    if (intent.type === "setState" && Object.hasOwn(intent, "value"))
      localProxy = { [offered.fromLocal]: intent.value as Json };
  } else if (offered.type === "action" && intent.type === "action" && offered.fromLocal !== undefined) {
    const extracted = extractActionFromLocal(offered.fromLocal, intent.args);
    if (!extracted.ok) return extracted;
    localProxy = extracted.value;
  }
  const mismatch = difference(complete(offered, value, localProxy), intent);
  if (mismatch !== undefined) return failure("invalid-prop", mismatch, "Intent differs from the offered event");
  if (
    eventFillsValue(offered) &&
    !(event.check ? event.check(value, pointer, { errors, maxErrors: 1 }) : carriesValue(event.carries, value))
  )
    return errors.length
      ? { ok: false, errors }
      : failure("invalid-prop", pointer, "Filled value does not match the event schema");
  return { ok: true, value: undefined };
}
