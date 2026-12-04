import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { LiveframeFailure } from "@arnilo/liveframe";
import type { ServedStore, SessionRecord } from "@arnilo/liveframe/host";

/** A key is 1 to 512 code points; anything else is refused, never mapped onto some file. */
function checkKey(key: string): void {
  const length = [...key].length;
  if (length >= 1 && length <= 512) return;
  throw new LiveframeFailure([
    { kind: "invalid-document", pointer: "/key", message: "Expected a key of 1 to 512 code points" },
  ]);
}

/**
 * The demo's `ServedStore`: one JSON file per key under `dir`, so a placement's served revision survives a restart.
 * It must: `fileStore` keeps intent claims with the revision they were made at, and refuses a claim at an older
 * one. Revisions that restarted at 1 would turn every intent after a restart into a `duplicate`.
 *
 * One process only: compare-and-set is atomic because each key's operations run one after another here. Replicas
 * sharing records need a database with a conditional write (`servedSuite()` proves one).
 */
export function fileServedStore(dir: string): ServedStore {
  const pathOf = (key: string) => join(dir, `${new Bun.CryptoHasher("sha256").update(key).digest("hex")}.json`);
  const queues = new Map<string, Promise<unknown>>();
  /** Run `work` after every earlier operation on `key`. */
  function serialized<T>(key: string, work: () => Promise<T>): Promise<T> {
    checkKey(key);
    const next = (queues.get(key) ?? Promise.resolve()).then(work, work);
    const settled = next.catch(() => {});
    queues.set(key, settled);
    void settled.then(() => {
      if (queues.get(key) === settled) queues.delete(key);
    });
    return next;
  }
  const read = async (key: string): Promise<SessionRecord | undefined> => {
    const file = Bun.file(pathOf(key));
    return (await file.exists()) ? ((await file.json()) as SessionRecord) : undefined;
  };
  return {
    get: async (key) => serialized(key, () => read(key)),
    put: async (key, expected, next) =>
      serialized(key, async () => {
        if ((await read(key))?.version !== expected) return false;
        await mkdir(dir, { recursive: true });
        // Write a whole new file and rename it into place, so a crash never leaves half a record.
        const temporary = `${pathOf(key)}.${crypto.randomUUID()}.tmp`;
        await Bun.write(temporary, JSON.stringify(next));
        await rename(temporary, pathOf(key));
        return true;
      }),
    delete: async (key) => serialized(key, () => rm(pathOf(key), { force: true })),
  };
}
