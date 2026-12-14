import type { LiveframeError, Result } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import { validateJson } from "../formats/json.ts";
import type { Json } from "../formats/tree.ts";
import { utf8Length } from "../internal.ts";
import type { Template } from "./document.ts";

export type TemplatePatchOp =
  | { readonly op: "set"; readonly pointer: string; readonly value: Json }
  | { readonly op: "insert"; readonly pointer: string; readonly value: Json }
  | { readonly op: "remove"; readonly pointer: string };

export const TEMPLATE_PATCH_LIMITS = { operations: 64, bytes: 262_144 } as const;

function failure(kind: LiveframeError["kind"], pointer: string, message: string): Result<never> {
  return { ok: false, errors: [{ kind, pointer, message }] };
}

const indexPattern = /^(0|[1-9][0-9]*)$/;

function apply(root: unknown, operation: unknown, path: string): Result<never> | undefined {
  if (!isRecord(operation)) return failure("invalid-document", path, "Expected a patch operation");
  const { op, pointer, value } = operation;
  if (op !== "set" && op !== "insert" && op !== "remove")
    return failure("invalid-prop", `${path}/op`, "Expected set, insert or remove");
  if (Object.hasOwn(operation, "value") !== (op !== "remove"))
    return failure("invalid-prop", `${path}/value`, "Only set and insert require a value");
  const at = `${path}/pointer`;
  if (typeof pointer !== "string" || !pointer.startsWith("/") || /~(?![01])/.test(pointer))
    return failure("invalid-prop", at, "Expected a non-empty JSON pointer");
  const keys = pointer
    .slice(1)
    .split("/")
    .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
  if (keys.some((key) => key === "__proto__" || key === "constructor" || key === "prototype"))
    return failure("invalid-prop", at, "Forbidden pointer segment");

  const key = keys.pop() as string;
  let parent = root;
  for (const part of keys) {
    if (Array.isArray(parent) && !indexPattern.test(part))
      return failure("invalid-prop", at, "Expected an array index");
    if (!isRecord(parent) && !Array.isArray(parent)) return failure("invalid-prop", at, "Expected an object or array");
    if (!Object.hasOwn(parent, part)) return failure("not-found", at, "Missing pointer segment");
    parent = (parent as Record<string, unknown>)[part];
  }
  return edit(parent, key, op, value, at);
}

function edit(
  parent: unknown,
  key: string,
  op: TemplatePatchOp["op"],
  value: unknown,
  at: string,
): Result<never> | undefined {
  if (Array.isArray(parent)) {
    const append = op === "insert" && key === "-";
    if (!append && !indexPattern.test(key)) return failure("invalid-prop", at, "Expected an array index");
    const index = append ? parent.length : Number(key);
    if (index > parent.length || (index === parent.length && op !== "insert"))
      return failure("not-found", at, "Array index out of range");
    if (op === "insert") parent.splice(index, 0, value);
    else if (op === "remove") parent.splice(index, 1);
    else parent[index] = value;
    return;
  }
  if (!isRecord(parent)) return failure("invalid-prop", at, "Expected an object or array");
  if (op === "insert") return failure("invalid-prop", at, "Insert requires an array");
  if (op === "remove") {
    if (!Object.hasOwn(parent, key)) return failure("not-found", at, "Missing object member");
    delete parent[key];
  } else parent[key] = value;
}

/** Structural edits only. Pack or validate the result before using it as a widget. */
export function patchTemplate(
  template: unknown,
  operations: unknown,
  options: { readonly maxOperations?: number; readonly maxBytes?: number } = {},
): Result<Template> {
  const { operations: count, bytes } = TEMPLATE_PATCH_LIMITS;
  const maxOperations = Math.min(options.maxOperations ?? count, count);
  const maxBytes = Math.min(options.maxBytes ?? bytes, bytes);
  if (!Array.isArray(operations) || !operations.length)
    return failure("invalid-document", "/operations", "Expected a non-empty operation list");
  if (!(operations.length <= maxOperations))
    return failure("limit-exceeded", "/operations", "Too many patch operations");
  const valid = validateJson(operations);
  if (!valid.ok)
    return { ok: false, errors: valid.errors.map((error) => ({ ...error, pointer: `/operations${error.pointer}` })) };
  let encoded: string;
  try {
    encoded = JSON.stringify(operations);
  } catch {
    return failure("invalid-document", "/operations", "Cannot encode patch operations");
  }
  if (!(utf8Length(encoded, maxBytes) <= maxBytes))
    return failure("limit-exceeded", "/operations", "Patch exceeds the UTF-8 byte limit");
  const checked = validateJson(template);
  if (!checked.ok) return checked;
  let copy: unknown;
  try {
    copy = JSON.parse(JSON.stringify(template));
  } catch {
    return failure("invalid-document", "", "Cannot copy template");
  }
  // Parsing the measured payload gives every edit its own detached value.
  const edits: unknown[] = JSON.parse(encoded);
  for (const [i, operation] of edits.entries()) {
    const error = apply(copy, operation, `/operations/${i}`);
    if (error) return error;
  }
  return { ok: true, value: copy as Template };
}
