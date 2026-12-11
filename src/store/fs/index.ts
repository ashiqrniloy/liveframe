import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { LiveframeFailure } from "../../errors.ts";
import type { WidgetPackage } from "../../formats/package.ts";
import type { Placement, PlacementOverride, StyleRecord } from "../../formats/records.ts";
import type { Json } from "../../formats/tree.ts";
import { queue } from "../../internal.ts";
import { sha256 } from "../../pack/hash.ts";
import { isRecord } from "../../schema.ts";
import { type Claims, claim } from "../claims.ts";
import { loadByReads } from "../compose.ts";
import { overrideScope, overrideScopes } from "../customize.ts";
import type { Store } from "../index.ts";
import { page, pageQuery } from "../page.ts";
import { checkOverrideIf, checkPlacementIf, historyKey, historyQuery, sameRevision } from "../revision.ts";
import { sameState } from "../same.ts";
import { assertScope } from "../scope.ts";

// Serialize package checks and writes across store instances in this writing process.
const packages = queue();
// Serialize state compare-and-set and intent claims, so a check and its write are never interleaved in this process.
const states = queue();
// Serialize placement compare-and-set and deletion, so a check, its history entry and its write are never interleaved.
const placementWrites = queue();

// A file name's encoded form, keeping "name.json" inside NAME_MAX (255 bytes).
const ENCODED_LIMIT = 200;

/** Every UTF-8 byte except lowercase letters, digits, `_` and `-` is escaped, so no key escapes `dir`. */
function segment(value: string): string {
  return [...Buffer.from(value, "utf8")]
    .map((byte) =>
      (byte >= 97 && byte <= 122) || (byte >= 48 && byte <= 57) || byte === 95 || byte === 45
        ? String.fromCharCode(byte)
        : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`,
    )
    .join("");
}

/**
 * A record file name for any id the formats allow. Ids that encode to at most
 * ENCODED_LIMIT bytes keep their readable, reversible name; longer ones (128 CJK
 * code points is already 384 bytes) become `~` + the SHA-256 of their UTF-8
 * bytes, which cannot collide with an escaped name because `~` is always escaped.
 */
function fileName(value: string): string {
  const encoded = segment(value);
  return Buffer.byteLength(encoded, "utf8") <= ENCODED_LIMIT ? encoded : `~${sha256(Buffer.from(value, "utf8"))}`;
}

/** The key a file name encodes, or `undefined` for a hashed name or one `fileName` would not have written. */
function keyOf(name: string): string | undefined {
  const bytes: number[] = [];
  for (let i = 0; i < name.length; i++) {
    const char = name[i] as string;
    if (/[a-z0-9_-]/.test(char)) bytes.push(char.charCodeAt(0));
    else if (char === "%" && /^[0-9A-F]{2}$/.test(name.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(name.slice(i + 1, i + 3), 16));
      i += 2;
    } else return undefined;
  }
  const key = Buffer.from(bytes).toString("utf8");
  return fileName(key) === name ? key : undefined;
}

type Identity = { id: string; version: string; hash: string };

/** A stored package's identity, never its body; a record without one is corrupt. */
async function identity(file: string): Promise<Identity | undefined> {
  const record = await read<WidgetPackage>(file);
  if (record === undefined) return undefined;
  if (
    !isRecord(record) ||
    !isRecord(record.manifest) ||
    typeof record.manifest.id !== "string" ||
    typeof record.manifest.version !== "string" ||
    typeof record.hash !== "string"
  )
    corrupt("package", file);
  return { id: record.manifest.id, version: record.manifest.version, hash: record.hash };
}

/** An override file, refused when its record names another placement or scope than its path. */
async function readOverride(file: string, id: string, scope: string): Promise<PlacementOverride | undefined> {
  const record = await read<PlacementOverride>(file);
  if (record !== undefined && (!isRecord(record) || record.placementId !== id || record.scope !== scope))
    corrupt("override", file);
  return record;
}

function corrupt(kind: string, file: string): never {
  throw new LiveframeFailure([{ kind: "invalid-document", pointer: "", message: `Invalid ${kind} record: ${file}` }]);
}

function missing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function read<T>(file: string): Promise<T | undefined> {
  let source: string;
  try {
    source = await readFile(file, "utf8");
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
  try {
    return JSON.parse(source);
  } catch {
    throw new LiveframeFailure([{ kind: "invalid-document", pointer: "", message: `Invalid JSON record: ${file}` }]);
  }
}

/** The record files of a directory, without their `.json` suffix; none when it does not exist. */
async function names(directory: string): Promise<string[]> {
  try {
    return (await readdir(directory)).filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5));
  } catch (error) {
    if (missing(error)) return [];
    throw error;
  }
}

/** The subdirectories of a directory; none when it does not exist. */
async function directories(directory: string): Promise<string[]> {
  try {
    return (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    if (missing(error)) return [];
    throw error;
  }
}

async function write(file: string, source: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, source, { flag: "wx" });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

/**
 * One JSON file per record, replaced atomically. Assumes one writing process; `putStateIf`, `claimIntent` and
 * `putPlacementIf` and `putOverrideIf` are atomic within it. A replaced placement's history lives at
 * `history/<id>/<revision>.json`, and an override at `overrides/<id>/<scope>.json`.
 */
export function fileStore(dir: string): Store {
  const path = (kind: string, ...keys: string[]) => join(dir, kind, `${keys.map(fileName).join("/")}.json`);
  const scoped = (kind: string, id: string, scope: string) => {
    assertScope(scope);
    return scope === "" ? path(kind, id) : path(kind, id, scope);
  };
  const statePath = (id: string, scope: string) => scoped("states", id, scope);
  return {
    putPackage(pkg) {
      const source = JSON.stringify(pkg);
      const { id, version } = pkg.manifest;
      const hash = pkg.hash;
      const file = path("packages", id, version);
      return packages(async () => {
        const stored = await read<WidgetPackage>(file);
        const tombstone = path("tombstones", id, version);
        const existing = stored ?? (await read<Identity>(tombstone));
        if (existing !== undefined) {
          if (existing.hash === hash) {
            if (stored === undefined) {
              await write(file, source);
              await rm(tombstone, { force: true });
            }
            return;
          }
          throw new LiveframeFailure([
            {
              kind: "version-conflict",
              pointer: "",
              message: `${id}@${version} already stored with another hash`,
              expected: "a new version for changed content",
            },
          ]);
        }
        await write(file, source);
      });
    },
    getPackage: (id, version) => read<WidgetPackage>(path("packages", id, version)),
    async listPackages(query) {
      const checked = pageQuery(query, 2, false);
      const root = join(dir, "packages");
      const candidates = (
        await Promise.all(
          (
            await directories(root)
          ).map(async (idName) =>
            Promise.all(
              (
                await names(join(root, idName))
              ).map(async (versionName) => {
                const file = join(root, idName, `${versionName}.json`);
                const id = keyOf(idName);
                const version = keyOf(versionName);
                const known = id !== undefined && version !== undefined ? { id, version } : await identity(file);
                return known && { ...known, file };
              }),
            ),
          ),
        )
      )
        .flat()
        .filter((candidate) => candidate !== undefined);
      return page(
        candidates,
        ({ id, version }) => [id, version],
        async ({ id, version, file }) => {
          const found = await identity(file);
          if (found !== undefined && (found.id !== id || found.version !== version)) corrupt("package", file);
          return found;
        },
        checked,
      );
    },
    async listVersions(id) {
      const directory = join(dir, "packages", fileName(id));
      const versions: { version: string; hash: string }[] = [];
      for (const name of await names(directory)) {
        const file = join(directory, `${name}.json`);
        const found = await identity(file);
        if (found === undefined) continue;
        if (found.id !== id) corrupt("package", file);
        versions.push({ version: found.version, hash: found.hash });
      }
      return versions.sort((a, b) => (a.version < b.version ? -1 : a.version > b.version ? 1 : 0));
    },
    deletePackage(id, version) {
      const file = path("packages", id, version);
      return packages(async () => {
        const existing = await identity(file);
        if (existing === undefined) return;
        await write(path("tombstones", id, version), JSON.stringify(existing));
        await rm(file, { force: true });
      });
    },
    putPlacement: (placement) => write(path("placements", placement.id), JSON.stringify(placement)),
    getPlacement: (id) => read<Placement>(path("placements", id)),
    deletePlacement(id) {
      return placementWrites(async () => {
        await rm(path("placements", id), { force: true });
        await rm(join(dir, "history", fileName(id)), { recursive: true, force: true });
        await rm(join(dir, "overrides", fileName(id)), { recursive: true, force: true });
        await rm(path("states", id), { force: true });
        await rm(join(dir, "states", fileName(id)), { recursive: true, force: true });
        await rm(path("claims", id), { force: true });
        await rm(join(dir, "claims", fileName(id)), { recursive: true, force: true });
      });
    },
    async putPlacementIf(next, expected) {
      const checked = checkPlacementIf(next, expected);
      const file = path("placements", checked.id);
      const source = JSON.stringify(checked);
      return placementWrites(async () => {
        const stored = await read<Placement>(file);
        if (!sameRevision(stored, expected)) return false;
        // The replaced record goes to history before the write, so a crash between them loses no revision.
        if (stored !== undefined) await write(path("history", checked.id, String(expected)), JSON.stringify(stored));
        await write(file, source);
        return true;
      });
    },
    async placementHistory(id, query) {
      const checked = historyQuery(query);
      const directory = join(dir, "history", fileName(id));
      const candidates = (await names(directory))
        .filter((name) => /^(0|[1-9][0-9]{0,15})$/.test(name) && Number(name) <= Number.MAX_SAFE_INTEGER)
        .map((name) => ({ revision: Number(name), file: join(directory, `${name}.json`) }));
      return page(
        candidates,
        ({ revision }) => [historyKey(revision)],
        async ({ revision, file }) => {
          const record = await read<Placement>(file);
          if (record !== undefined && (!isRecord(record) || record.id !== id || (record.revision ?? 0) !== revision))
            corrupt("placement history", file);
          return record;
        },
        checked,
      );
    },
    async putOverrideIf(next, expected) {
      const checked = checkOverrideIf(next, expected);
      const file = path("overrides", checked.placementId, checked.scope);
      const source = JSON.stringify(checked);
      return placementWrites(async () => {
        if (!sameRevision(await readOverride(file, checked.placementId, checked.scope), expected)) return false;
        await write(file, source);
        return true;
      });
    },
    async getOverrides(id, scopes) {
      const found = await Promise.all(
        overrideScopes(scopes).map((scope) => readOverride(path("overrides", id, scope), id, scope)),
      );
      return found.filter((override) => override !== undefined);
    },
    async deleteOverride(id, scope) {
      const file = path("overrides", id, overrideScope(scope));
      await placementWrites(() => rm(file, { force: true }));
    },
    async listPlacements(query) {
      const checked = pageQuery(query, 1, true);
      const directory = join(dir, "placements");
      const placement = async (file: string) => {
        const record = await read<Placement>(file);
        if (record !== undefined && (!isRecord(record) || typeof record.id !== "string")) corrupt("placement", file);
        return record;
      };
      // Sort by the id each name encodes; only a hashed name is read to learn its id.
      const candidates = await Promise.all(
        (await names(directory)).map(async (name) => {
          const file = join(directory, `${name}.json`);
          const id = keyOf(name) ?? (await placement(file))?.id;
          return id === undefined ? undefined : { id, file };
        }),
      );
      return page(
        candidates.filter((candidate) => candidate !== undefined),
        ({ id }) => [id],
        async ({ id, file }) => {
          const record = await placement(file);
          if (record !== undefined && record.id !== id) corrupt("placement", file);
          return checked.slot === undefined || record?.slot === checked.slot ? record : undefined;
        },
        checked,
      );
    },
    async putState(id, scope, state) {
      await write(statePath(id, scope), JSON.stringify(state));
    },
    async getState(id, scope) {
      return read<Json>(statePath(id, scope));
    },
    putStateIf(id, scope, expected, next) {
      const file = statePath(id, scope);
      const source = JSON.stringify(next);
      return states(async () => {
        if (!sameState(await read<Json>(file), expected)) return false;
        await write(file, source);
        return true;
      });
    },
    claimIntent(id, scope, intentId, revision) {
      const file = scoped("claims", id, scope);
      return states(async () => {
        const next = claim(await read<Claims>(file), intentId, revision);
        if (next) await write(file, JSON.stringify(next));
        return next !== undefined;
      });
    },
    putStyle: (style) => write(path("styles", style.kind, style.id, style.version), JSON.stringify(style)),
    getStyle: (kind, id, version) => read<StyleRecord>(path("styles", kind, id, version)),
    load(requests) {
      return loadByReads(this, requests);
    },
  };
}
