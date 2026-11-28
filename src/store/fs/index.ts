import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { LiveframeFailure } from "../../errors.ts";
import type { WidgetPackage } from "../../formats/package.ts";
import type { Placement, StyleRecord } from "../../formats/records.ts";
import type { Json } from "../../formats/tree.ts";
import { queue } from "../../internal.ts";
import { sha256 } from "../../pack/hash.ts";
import { isRecord } from "../../schema.ts";
import { type Claims, claim } from "../claims.ts";
import { loadByReads } from "../compose.ts";
import type { Store } from "../index.ts";
import { sameState } from "../same.ts";
import { assertScope } from "../scope.ts";

// Serialize package checks and writes across store instances in this writing process.
const packages = queue();
// Serialize state compare-and-set and intent claims, so a check and its write are never interleaved in this process.
const states = queue();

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
 * One JSON file per record, replaced atomically. Assumes one writing process; `putStateIf` and `claimIntent` are
 * atomic within it.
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
        const existing = await read<WidgetPackage>(file);
        if (existing !== undefined) {
          if (existing.hash === hash) return;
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
    putPlacement: (placement) => write(path("placements", placement.id), JSON.stringify(placement)),
    getPlacement: (id) => read<Placement>(path("placements", id)),
    async deletePlacement(id) {
      await rm(path("placements", id), { force: true });
      await rm(path("states", id), { force: true });
      await rm(join(dir, "states", fileName(id)), { recursive: true, force: true });
      await rm(path("claims", id), { force: true });
      await rm(join(dir, "claims", fileName(id)), { recursive: true, force: true });
    },
    async listPlacements() {
      const directory = join(dir, "placements");
      let files: string[];
      try {
        files = await readdir(directory);
      } catch (error) {
        if (missing(error)) return [];
        throw error;
      }
      const records: Placement[] = [];
      for (const file of files.filter((file) => file.endsWith(".json"))) {
        const record = await read<Placement>(join(directory, file));
        if (record === undefined) continue;
        if (!isRecord(record) || typeof record.id !== "string")
          throw new LiveframeFailure([
            { kind: "invalid-document", pointer: "", message: `Invalid placement record: ${join(directory, file)}` },
          ]);
        records.push(record);
      }
      return records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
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
