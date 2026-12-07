import type { LiveframeError } from "../errors.ts";
import { pointerSegment } from "../internal.ts";
import {
  codePointsWithin,
  firstDuplicate,
  handleExpected,
  isHandleValue,
  type LanguageSchema,
  type ResourceKind,
} from "../schema.ts";
import { checkUrl, deploymentExpected, narrowUrl, urlExpected } from "../url.ts";

export type SchemaSink = {
  readonly errors: LiveframeError[];
  readonly maxErrors: number;
  readonly nodeId?: string;
  /** A running count of tree-expression nodes, when the caller bounds them for the whole tree (spec §8). */
  readonly expressions?: { nodes: number };
};

export type SchemaCheck = (value: unknown, at: string, sink: SchemaSink) => boolean;

function reject(at: string, sink: SchemaSink, expected: string): false {
  if (sink.errors.length < sink.maxErrors)
    sink.errors.push({
      kind: "invalid-prop",
      pointer: at,
      message: `Expected ${expected}`,
      expected,
      ...(sink.nodeId === undefined ? {} : { nodeId: sink.nodeId }),
    });
  return false;
}

function prefixErrors(sink: SchemaSink, start: number, at: string, key: string | number): void {
  const prefix = `${at}/${pointerSegment(key)}`;
  for (let i = start; i < sink.errors.length; i++) {
    const error = sink.errors[i];
    if (error) sink.errors[i] = { ...error, pointer: prefix + error.pointer };
  }
}

type ObjectCheck = {
  readonly properties: Map<string, SchemaCheck>;
  readonly required: readonly { readonly key: string; readonly expected: string }[];
  readonly expected: string;
  readonly objectExpected: string;
};

/** A missing required property, reported at its own pointer. */
function missing(sink: SchemaSink, at: string, key: string, expected: string): false {
  const start = sink.errors.length;
  const failed = reject("", sink, expected);
  prefixErrors(sink, start, at, key);
  return failed;
}

/** One declared property: its own check, or "not declared"; failures are re-based on the key. */
function checkProperty(
  check: SchemaCheck | undefined,
  value: unknown,
  at: string,
  key: string,
  sink: SchemaSink,
  expected: string,
): boolean {
  const start = sink.errors.length;
  const passed = check ? check(value, "", sink) : reject("", sink, expected);
  if (passed) return true;
  prefixErrors(sink, start, at, key);
  return false;
}

/** The object case of `compileSchema`: required properties first, then every declared property. */
export function objectCheck(spec: ObjectCheck): SchemaCheck {
  return (value, at, sink) => {
    if (value === null || typeof value !== "object" || Array.isArray(value))
      return reject(at, sink, spec.objectExpected);
    let valid = true;
    for (const { key, expected } of spec.required) {
      if (!valid && sink.errors.length >= sink.maxErrors) return false;
      if (!Object.hasOwn(value, key)) valid = missing(sink, at, key, expected);
    }
    for (const key in value) {
      if (!valid && sink.errors.length >= sink.maxErrors) return false;
      if (!Object.hasOwn(value, key)) continue;
      const check = spec.properties.get(key);
      if (!checkProperty(check, (value as Record<string, unknown>)[key], at, key, sink, spec.expected)) valid = false;
    }
    return valid;
  };
}

/** Edit distance between `a` and `b`, or `limit + 1` once it must exceed `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    if (Math.min(...next) > limit) return limit + 1;
    row = next;
  }
  return row[b.length] ?? limit + 1;
}

/** "A declared icon name", with up to three declared names within two edits of `value`, nearest first (spec §10). */
export function iconExpected(value: string, icons: ReadonlySet<string>): string {
  const near = [...icons]
    .map((name) => [name, editDistance(value, name, 2)] as const)
    .filter(([, distance]) => distance <= 2)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3)
    .map(([name]) => name);
  return near.length ? `a declared icon name (nearest: ${near.join(", ")})` : "a declared icon name";
}

/** An `icon` string: within its length bounds and one of `icons`; it carries no enum, pattern or url (spec §5). */
function iconCheck(maxLength: number, minLength: number | undefined, icons: ReadonlySet<string>): SchemaCheck {
  const lengthExpected =
    minLength === undefined
      ? `string of at most ${maxLength} characters`
      : `a string of ${minLength}–${maxLength} characters`;
  return (value, at, sink) => {
    if (typeof value !== "string") return reject(at, sink, `${lengthExpected}; a declared icon name`);
    if (!codePointsWithin(value, maxLength, minLength)) return reject(at, sink, lengthExpected);
    return icons.has(value) || reject(at, sink, iconExpected(value, icons));
  };
}

/** Each kept resource's kind, by name: what a handle without `of` may name (spec §10). */
export type ResourceKinds = ReadonlyMap<string, ResourceKind>;

/**
 * A handle value (spec §9, §10). A form with `of` takes only that resource, which the capabilities document has
 * already checked is of the form's kind. A form without `of` takes any resource of its kind in `resources`;
 * without `resources` it accepts nothing.
 */
function handleCheck(
  resource: ResourceKind,
  of: string | undefined,
  resources: ResourceKinds | undefined,
): SchemaCheck {
  const expected = handleExpected(resource, of);
  const declared = `a handle whose of names a declared ${resource} resource`;
  return (value, at, sink) => {
    if (!isHandleValue(value)) return reject(at, sink, expected);
    if (of !== undefined) return value.of === of || reject(at, sink, expected);
    const kind = resources?.get(value.of);
    if (kind === undefined) return reject(at, sink, declared);
    return kind === resource || reject(at, sink, `${declared}; ${value.of} is a ${kind} resource`);
  };
}

/**
 * Compiles an install-validated language schema; checks allocate only on failure. `urlHosts`, a deployment's
 * install-checked host list, narrows every `url` rule inside: a value must pass the rule and the list. `icons` is
 * the catalog's declared icon set; without it an `icon` form accepts nothing. `resources` is what a `handle` form
 * without `of` may name.
 */
export function compileSchema(
  schema: LanguageSchema,
  urlHosts?: readonly string[],
  icons?: ReadonlySet<string>,
  resources?: ResourceKinds,
): SchemaCheck {
  const check =
    schema.type === "string" && schema.icon
      ? iconCheck(schema.maxLength, schema.minLength, icons ?? new Set())
      : compileForm(schema, urlHosts, icons, resources);
  return schema.nullable === true ? (value, at, sink) => value === null || check(value, at, sink) : check;
}

function compileForm(
  schema: LanguageSchema,
  urlHosts: readonly string[] | undefined,
  icons: ReadonlySet<string> | undefined,
  resources: ResourceKinds | undefined,
): SchemaCheck {
  if ("discriminator" in schema) {
    const { discriminator } = schema;
    const entries = new Map(
      Object.entries(schema.mapping).map(([tag, entry]) => [
        tag,
        compileForm(
          {
            ...entry,
            properties: {
              ...entry.properties,
              [discriminator]: { type: "string", maxLength: 64, enum: [tag] } as const,
            },
          },
          urlHosts,
          icons,
          resources,
        ),
      ]),
    );
    const expected = `one of: ${[...entries.keys()].join(", ")}`;
    return (value, at, sink) => {
      if (value === null || typeof value !== "object" || Array.isArray(value)) return reject(at, sink, "an object");
      const tag = Object.hasOwn(value, discriminator) ? (value as Record<string, unknown>)[discriminator] : undefined;
      const check = typeof tag === "string" ? entries.get(tag) : undefined;
      return check ? check(value, at, sink) : missing(sink, at, discriminator, expected);
    };
  }
  switch (schema.type) {
    case "string": {
      const { maxLength, minLength } = schema;
      const choices = schema.enum ? new Set(schema.enum) : undefined;
      const pattern = schema.pattern ? new RegExp(schema.pattern, "u") : undefined;
      const lengthExpected =
        minLength === undefined
          ? `string of at most ${maxLength} characters`
          : `a string of ${minLength}–${maxLength} characters`;
      const enumExpected = `one of: ${schema.enum?.join(", ")}`;
      const patternExpected = `a string matching ${schema.pattern}`;
      const { url } = schema;
      const urlMessage = url && urlExpected(url);
      const narrowed = url && urlHosts && narrowUrl(url, urlHosts);
      const narrowedMessage = urlHosts && deploymentExpected(urlHosts);
      const typeExpected = `${lengthExpected}${choices ? `; ${enumExpected}` : ""}${pattern ? `; ${patternExpected}` : ""}${urlMessage ? `; ${urlMessage}` : ""}${narrowed ? `; ${narrowedMessage}` : ""}`;
      return (value, at, sink) => {
        if (typeof value !== "string") return reject(at, sink, typeExpected);
        let valid = true;
        const lengthFits = codePointsWithin(value, maxLength, minLength);
        if (!lengthFits) valid = reject(at, sink, lengthExpected);
        if (choices && !choices.has(value)) valid = reject(at, sink, enumExpected);
        if (lengthFits && pattern && !pattern.test(value)) valid = reject(at, sink, patternExpected);
        if (url && urlMessage && !checkUrl(value, url)) valid = reject(at, sink, urlMessage);
        else if (narrowed && narrowedMessage && !checkUrl(value, narrowed)) valid = reject(at, sink, narrowedMessage);
        return valid;
      };
    }
    case "number":
    case "integer": {
      const { minimum, maximum } = schema;
      const integer = schema.type === "integer";
      const typeExpected = `a finite ${schema.type}`;
      const minimumExpected = `a number >= ${minimum}`;
      const maximumExpected = `a number <= ${maximum}`;
      return (value, at, sink) => {
        if (typeof value !== "number" || !Number.isFinite(value) || (integer && !Number.isInteger(value)))
          return reject(at, sink, typeExpected);
        let valid = true;
        if (minimum !== undefined && value < minimum) valid = reject(at, sink, minimumExpected);
        if (maximum !== undefined && value > maximum) valid = reject(at, sink, maximumExpected);
        return valid;
      };
    }
    case "boolean":
      return (value, at, sink) => typeof value === "boolean" || reject(at, sink, "a boolean");
    case "array": {
      const { maxItems, minItems = 0, uniqueItems } = schema;
      const item = compileSchema(schema.items, urlHosts, icons, resources);
      const uniqueExpected = "an item not equal to an earlier item";
      const expected =
        schema.minItems === undefined
          ? `an array of at most ${maxItems} items`
          : `an array of ${minItems}–${maxItems} items`;
      return (value, at, sink) => {
        if (!Array.isArray(value)) return reject(at, sink, expected);
        let valid = (value.length >= minItems && value.length <= maxItems) || reject(at, sink, expected);
        for (let i = 0; i < value.length; i++) {
          if (!valid && sink.errors.length >= sink.maxErrors) return false;
          const start = sink.errors.length;
          if (!item(value[i], "", sink)) {
            valid = false;
            prefixErrors(sink, start, at, i);
          }
        }
        if (uniqueItems && valid) {
          const duplicate = firstDuplicate(value);
          if (duplicate !== -1) valid = reject(`${at}/${duplicate}`, sink, uniqueExpected);
        }
        return valid;
      };
    }
    case "object": {
      return objectCheck({
        properties: new Map(
          Object.entries(schema.properties).map(([key, child]) => [
            key,
            compileSchema(child, urlHosts, icons, resources),
          ]),
        ),
        required: schema.required.map((key) => ({
          key,
          expected: `the required property ${JSON.stringify(key)}`,
        })),
        expected: `a declared property (one of: ${Object.keys(schema.properties).join(", ") || "none"})`,
        objectExpected: `an object with declared properties: ${Object.keys(schema.properties).join(", ") || "none"}`,
      });
    }
    case "handle":
      return handleCheck(schema.resource, schema.of, resources);
  }
}
