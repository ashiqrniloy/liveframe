import { validateJson } from "../formats/json.ts";
import type { Manifest } from "../formats/manifest.ts";
import { NO_LOCAL } from "../formats/manifest.ts";
import { at, utf8Length } from "../internal.ts";
import { checkValue, isRecord } from "../schema.ts";

export const MAX_LOCAL_BYTES = 16384;

export function captureLocalError(
  value: unknown,
  schema?: Manifest["local"],
): { kind: "invalid-prop" | "limit-exceeded"; pointer: string; message: string } | undefined {
  const invalid = {
    kind: "invalid-prop",
    pointer: "/local",
    message: "Expected local values matching manifest.local",
  } as const;
  if (!isRecord(value) || !validateJson(value).ok) return invalid;
  if (utf8Length(JSON.stringify(value)) > MAX_LOCAL_BYTES)
    return { kind: "limit-exceeded", pointer: "/local", message: "local exceeds 16 KiB" };
  if (!schema) return;
  if (schema === NO_LOCAL) return invalid;
  for (const [key, item] of Object.entries(value)) {
    const property = Object.hasOwn(schema.properties, key) && schema.properties[key];
    if (!property || !checkValue(property, item, 1).ok) return { ...invalid, pointer: at("/local", key) };
  }
}
