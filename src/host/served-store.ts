import { LiveframeFailure } from "../errors.ts";
import type { SessionRecord } from "../formats/served.ts";
import { codePointsWithin } from "../schema.ts";

/**
 * Where a host keeps its served surfaces between requests (spec §7.7): one `SessionRecord` per key the host builds,
 * for example `JSON.stringify([viewerSession, placementId, scope])`. It holds data, never authority; what comes out
 * is checked by `reviveServed`. Eviction, expiry and size limits are the app's.
 */
export interface ServedStore {
  get(key: string): Promise<SessionRecord | undefined>;
  /** Atomically within one key: writes only when the stored `version` equals `expected` (`undefined`: none stored). */
  put(key: string, expected: number | undefined, next: SessionRecord): Promise<boolean>;
  delete(key: string): Promise<void>;
}

/** A key is opaque host data of 1 to 512 code points; anything else rejects, never falls back to a shared record. */
export function assertServedKey(key: string): void {
  if (typeof key === "string" && codePointsWithin(key, 512, 1)) return;
  throw new LiveframeFailure([
    { kind: "invalid-document", pointer: "/key", message: "Expected a key of 1 to 512 code points" },
  ]);
}

const copy = (record: SessionRecord): SessionRecord => JSON.parse(JSON.stringify(record));

/** Ephemeral session records for tests and single-node hosts, isolated from caller mutation by JSON copies. */
export function memoryServedStore(): ServedStore {
  const records = new Map<string, SessionRecord>();
  return {
    async get(key) {
      assertServedKey(key);
      const record = records.get(key);
      return record && copy(record);
    },
    async put(key, expected, next) {
      assertServedKey(key);
      if (records.get(key)?.version !== expected) return false;
      records.set(key, copy(next));
      return true;
    },
    async delete(key) {
      assertServedKey(key);
      records.delete(key);
    },
  };
}
