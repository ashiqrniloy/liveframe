import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyPatch, type Result, type UiTree } from "@arnilo/liveframe";
import {
  createSession,
  type HostEvent,
  memoryServedStore,
  type ServedStore,
  type SessionRecord,
  toServedRecord,
} from "@arnilo/liveframe/host";
import type { SurfaceFrame } from "@arnilo/liveframe/surface";
import { memoryStore } from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import { KEY, packageOf, posted, renderArgs, seed, value, wiringOf } from "./fixtures/session-process.ts";

const errorsOf = (result: Result<unknown>) => {
  if (result.ok) throw new Error("Expected a failure");
  return result.errors;
};

/** A memory host and session; `note` is what the source answers next, so a render can be made to change. */
async function fixture(served: ServedStore = memoryServedStore()) {
  const store = memoryStore();
  await seed(store);
  let note = "a";
  const events: HostEvent[] = [];
  const wiring = { ...wiringOf(store, () => note), onEvent: (event: HostEvent) => events.push(event) };
  return {
    store,
    served,
    events,
    wiring,
    session: createSession(wiring, served),
    setNote: (next: string) => (note = next),
  };
}

/** Records every successful `put` (its key's version and the tree's revision) of the store it wraps. */
function recording(inner: ServedStore, { delayGet = 0 } = {}) {
  const writes: { version: number; revision: number }[] = [];
  const store: ServedStore = {
    async get(key) {
      const record = await inner.get(key);
      if (delayGet) await Bun.sleep(delayGet);
      return record;
    },
    async put(key, expected, next) {
      const wrote = await inner.put(key, expected, next);
      if (wrote) writes.push({ version: next.version, revision: next.served.revision });
      return wrote;
    },
    delete: (key) => inner.delete(key),
  };
  return { store, writes };
}

const isPatch = (frame: SurfaceFrame | undefined): frame is Extract<SurfaceFrame, { patch: unknown }> =>
  frame !== undefined && "patch" in frame;
const isTree = (frame: SurfaceFrame | undefined): frame is Extract<SurfaceFrame, { tree: unknown }> =>
  frame !== undefined && "tree" in frame;

async function child(mode: "render" | "intent", dir: string, input?: string): Promise<string> {
  const script = new URL("./fixtures/session-process.ts", import.meta.url).pathname;
  const proc = Bun.spawn(["timeout", "20s", process.execPath, "--conditions", "liveframe:source", script, mode, dir], {
    stdin: input === undefined ? "ignore" : "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  if (input !== undefined && proc.stdin) {
    proc.stdin.write(input);
    await proc.stdin.end();
  }
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  expect(exitCode, stderr).toBe(0);
  return stdout;
}

test("two_processes_continue_one_patch_chain", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-session-"));
  try {
    await seed(fileStore(dir));
    // Process A renders and stores its record; process B, with none of A's objects, handles the next intent.
    const record = JSON.parse(await child("render", dir)) as SessionRecord;
    expect(record.version).toBe(1);
    const { frame, tree } = JSON.parse(await child("intent", dir, JSON.stringify(record))) as {
      frame: SurfaceFrame;
      tree: UiTree;
    };
    if (!isPatch(frame)) throw new Error(`Expected a patch frame, got ${JSON.stringify(frame)}`);
    expect(frame.patch.base).toBe(record.served.revision);
    expect(frame.revision).toBe(record.served.revision + 1);
    expect(value(applyPatch(record.served.tree, frame.patch))).toEqual(tree);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 30000);

test("concurrent_renders_for_one_key_write_one_revision_each", async () => {
  const { store, writes } = recording(memoryServedStore(), { delayGet: 5 });
  const f = await fixture(store);
  let reads = 0;
  // Every read answers something new, so no render is skipped and every writer must land its own revision.
  const session = createSession(
    wiringOf(f.store, () => `n${++reads}`),
    store,
  );
  const all = await Promise.all([1, 2, 3].map(() => session.render({ ...renderArgs, key: KEY })));
  for (const result of all) value(result);
  expect(writes.map((w) => w.version)).toEqual([1, 2, 3]);
  const revisions = writes.map((w) => w.revision);
  expect(new Set(revisions).size).toBe(3);
  expect([...revisions].sort((a, b) => a - b)).toEqual(revisions);
  expect((await store.get(KEY))?.version).toBe(3);
});

test("a_compare_lost_four_times_is_version_conflict_with_nothing_written", async () => {
  const inner = memoryServedStore();
  let puts = 0;
  const losing: ServedStore = {
    ...inner,
    get: inner.get,
    delete: inner.delete,
    put: async () => {
      puts++;
      return false;
    },
  };
  const f = await fixture(losing);
  const result = await f.session.render({ ...renderArgs, key: KEY });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "version-conflict", pointer: "/key" })]);
  expect(puts).toBe(4);
  expect(await inner.get(KEY)).toBeUndefined();
});

test("a_lost_compare_never_dispatches_twice", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const tree = first.rendered.served.tree;
  let dispatched = 0;
  const { origin, intent } = posted(tree, "button", "intent-0000000001");
  const answered = value(
    await f.session.intent({
      key: KEY,
      origin,
      intent,
      viewer: "alice",
      context: {},
      accepted: tree.revision,
      authorize: async () => true,
      // While the operation runs, another replica renders and wins the record.
      dispatch: async () => {
        dispatched++;
        f.setNote("b");
        value(await f.session.render({ ...renderArgs, key: KEY }));
        return { ok: true };
      },
    }),
  );
  expect(dispatched).toBe(1);
  const stored = (await f.served.get(KEY)) as SessionRecord;
  // The call's outcome was overlaid on the winner's record and rendered against it.
  expect(stored.version).toBe(3);
  expect(stored.actions["tasks.claim"]).toEqual({ status: "ok", action: "tasks.claim" });
  expect(stored.served.revision).toBe(tree.revision + 2);
  expect(answered.handled.served.revision).toBe(stored.served.revision);
  // The client still holds the first tree, so the answer cannot be a patch from the winner's revision.
  expect(isTree(answered.frame)).toBe(true);
});

test("an_unrevivable_record_renders_afresh_above_the_clients_revision", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const tampered = toServedRecord(first.rendered.served);
  const forged = { ...tampered, package: { ...tampered.package, hash: `sha256-${"0".repeat(64)}` } };
  await f.served.put(KEY, 1, { version: 2, served: forged, actions: {} });

  const drawn = value(await f.session.render({ ...renderArgs, key: KEY, accepted: 9 }));
  expect(drawn.rendered.skipped).toBe(false);
  expect(drawn.rendered.served.revision).toBe(10);
  expect(isTree(drawn.frame)).toBe(true);
  expect((await f.served.get(KEY))?.version).toBe(3);
  const event = f.events.find((e) => e.type === "session-unrevivable");
  expect(event).toMatchObject({
    placementId: "p1",
    errors: [{ kind: "hash-mismatch", pointer: "/served/package/hash" }],
  });

  // A record for another placement under this key is not used either.
  await f.served.put(KEY, 3, {
    version: 4,
    served: { ...toServedRecord(drawn.rendered.served), placementId: "p2" },
    actions: {},
  });
  const again = value(await f.session.render({ ...renderArgs, key: KEY, accepted: 10 }));
  expect(again.rendered.served.revision).toBe(11);
});

test("a_skipped_render_answers_no_frame", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const revision = first.rendered.served.revision;
  const same = value(await f.session.render({ ...renderArgs, key: KEY, accepted: revision }));
  expect(same.rendered.skipped).toBe(true);
  expect(same.frame).toBeUndefined();
  expect((await f.served.get(KEY))?.version).toBe(1);
  // A new client, or one that is behind, still gets the tree of an unchanged render.
  const fresh = value(await f.session.render({ ...renderArgs, key: KEY }));
  expect(fresh.rendered.skipped).toBe(true);
  expect(isTree(fresh.frame) && fresh.frame.revision).toBe(revision);
});

test("a_client_behind_the_patch_base_gets_the_whole_tree", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const base = first.rendered.served.revision;
  f.setNote("b");
  const ahead = value(await f.session.render({ ...renderArgs, key: KEY, accepted: base }));
  if (!isPatch(ahead.frame)) throw new Error("Expected a patch");
  expect(ahead.frame.patch.base).toBe(base);
  f.setNote("c");
  // This client never took revision base + 1, so a patch from it would not apply.
  const behind = value(await f.session.render({ ...renderArgs, key: KEY, accepted: base }));
  expect(isTree(behind.frame)).toBe(true);
  expect(behind.frame?.revision).toBe(base + 2);
});

test("a_new_package_hash_sends_the_tree_and_manifest", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const next = packageOf("1.0.1", "Tasks, renamed");
  await f.store.putPackage(next);
  await f.store.putPlacement({ id: "p1", slot: "main", widget: { id: "tasks", version: "1.0.1" }, params: {} });
  const drawn = value(await f.session.render({ ...renderArgs, key: KEY, accepted: first.rendered.served.revision }));
  // The render could diff (same surface), but the client holds the old package's manifest.
  expect(!drawn.rendered.skipped && drawn.rendered.patch).toBeTruthy();
  if (!isTree(drawn.frame)) throw new Error("Expected a tree frame");
  expect(drawn.frame.hash).toBe(next.hash);
  expect(drawn.frame.manifest).toBe(drawn.rendered.served.manifest);
});

test("an_intent_without_a_record_is_not_found_and_dispatches_nothing", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const other = JSON.stringify(["viewer-session-2", "p1", "u-42"]);
  let effects = 0;
  const { origin, intent } = posted(first.rendered.served.tree, "button", "intent-0000000002");
  const result = await f.session.intent({
    key: other,
    origin,
    intent,
    viewer: "mallory",
    context: {},
    authorize: async () => {
      effects++;
      return true;
    },
    dispatch: async () => {
      effects++;
      return { ok: true };
    },
  });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "not-found", pointer: "/key" })]);
  expect(effects).toBe(0);
  expect(errorsOf(await f.session.render({ ...renderArgs, key: "" }))[0]).toMatchObject({
    kind: "invalid-document",
    pointer: "/key",
  });
});

test("published_frames_are_stored_before_they_are_sent_and_drop_removes_the_record", async () => {
  const f = await fixture();
  const first = value(await f.session.render({ ...renderArgs, key: KEY }));
  const tree = first.rendered.served.tree;
  const frames: { frame: SurfaceFrame; stored: SessionRecord | undefined }[] = [];
  const { origin, intent } = posted(tree, "button", "intent-0000000003");
  const answered = value(
    await f.session.intent({
      key: KEY,
      origin,
      intent,
      viewer: "alice",
      context: {},
      accepted: tree.revision,
      authorize: async () => true,
      dispatch: async () => ({ ok: true }),
      publish: async (frame) => frames.push({ frame, stored: await f.served.get(KEY) }),
    }),
  );
  // `pending`, then the result: each one a patch from the frame before it, each one already in the store.
  expect(frames.map(({ frame }) => frame.revision)).toEqual([tree.revision + 1, tree.revision + 2]);
  expect(frames.map(({ frame }) => isPatch(frame) && frame.patch.base)).toEqual([tree.revision, tree.revision + 1]);
  expect(frames.map(({ stored }) => stored?.served.revision)).toEqual([tree.revision + 1, tree.revision + 2]);
  expect(frames[0]?.stored?.actions["tasks.claim"]).toMatchObject({ status: "pending" });
  // Everything was published, so the answer carries no frame and nothing is written twice.
  expect(answered.frame).toBeUndefined();
  expect((await f.served.get(KEY))?.version).toBe(3);

  await f.session.drop(KEY);
  expect(await f.served.get(KEY)).toBeUndefined();
});
