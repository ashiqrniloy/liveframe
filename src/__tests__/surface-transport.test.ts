import { expect, spyOn, test } from "bun:test";
import {
  type Catalog,
  compileValidator,
  diffTrees,
  type Intent,
  type IntentOrigin,
  type Manifest,
  type UiTree,
} from "../index.ts";
import {
  createSurfaceCore,
  createTransport,
  type SurfaceFrame,
  type TransportOptions,
  type TransportReport,
} from "../surface/index.ts";
import agentHome from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import rawCatalog from "./fixtures/proof/catalog.json" with { type: "json" };

const catalog = rawCatalog as unknown as Catalog;
const manifest = agentHome as unknown as Manifest;
/** The validator the surface would use for `manifest`; the transport is handed the same object. */
const validator = compileValidator({ catalog, capabilities, manifest });
const tree = (revision: number, text = `r${revision}`, surfaceId = "s"): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId,
  revision,
  root: { id: "root", kind: "text", props: { text } },
});
const whole = (revision: number, surfaceId = "s", hash = "h"): SurfaceFrame => ({
  placementId: "inbox",
  revision,
  hash,
  tree: tree(revision, `r${revision}`, surfaceId),
  manifest,
});
function patch(from: number, to: number, hash = "h"): SurfaceFrame {
  const diffed = diffTrees(tree(from), tree(to));
  if (!diffed.ok) throw new Error("diff failed");
  return { placementId: "inbox", revision: to, hash, patch: diffed.value };
}

/** A transport over spies: every draw, request, post and report it makes. */
function harness(overrides: Partial<TransportOptions> = {}) {
  const drawn: UiTree[] = [];
  const requested: string[] = [];
  const reports: TransportReport[] = [];
  const posts: unknown[] = [];
  const transport = createTransport({
    placements: ["inbox"],
    send: (placementId, post) => posts.push({ placementId, post }),
    request: (placementId) => requested.push(placementId),
    draw: ({ tree }) => void drawn.push(tree),
    validator: () => validator,
    report: (entry) => reports.push(entry),
    ...overrides,
  });
  const shown = () => (drawn.at(-1)?.root.props as { text?: string } | undefined)?.text;
  return { transport, drawn, requested, reports, posts, shown };
}

test("a_patch_on_the_held_revision_applies_and_draws", () => {
  const { transport, shown } = harness();
  transport.receive(whole(1));
  transport.receive(patch(1, 2));
  expect(shown()).toBe("r2");
  expect(transport.accepted()).toEqual({ inbox: 2 });
});

test("dropped_frame_asks_for_one_whole_tree", () => {
  const { transport, drawn, requested, shown } = harness();
  transport.receive(whole(1));
  transport.receive(patch(2, 3));
  transport.receive(patch(3, 4));
  expect(requested).toEqual(["inbox"]);
  expect(drawn).toHaveLength(1);
  expect(transport.accepted()).toEqual({ inbox: 1 });
  transport.receive(whole(4));
  expect(shown()).toBe("r4");
  transport.receive(patch(4, 5));
  expect(shown()).toBe("r5");
  expect(requested).toEqual(["inbox"]);
});

test("design_worked_example_held_5_patch_on_6_then_tree_7", () => {
  const { transport, requested, shown } = harness();
  transport.receive(whole(5));
  transport.receive(patch(6, 7));
  expect(requested).toEqual(["inbox"]);
  expect(shown()).toBe("r5");
  transport.receive(whole(7));
  expect(shown()).toBe("r7");
});

test("a_settled_request_lets_a_later_gap_ask_again", async () => {
  let release = () => {};
  const { transport, requested } = harness({
    request: (placementId) => {
      requested.push(placementId);
      return new Promise<void>((resolve) => (release = resolve));
    },
  });
  transport.receive(whole(1));
  transport.receive(patch(2, 3));
  transport.receive(patch(2, 3));
  expect(requested).toHaveLength(1);
  release();
  await Bun.sleep(0);
  transport.receive(patch(2, 3));
  expect(requested).toHaveLength(2);
});

test("a_rejected_request_is_reported_and_contained", async () => {
  const { transport, reports } = harness({ request: () => Promise.reject(new Error("offline")) });
  transport.receive(whole(1));
  transport.receive(patch(2, 3));
  await Bun.sleep(0);
  expect(reports).toEqual([{ type: "request-failed", placementId: "inbox" }]);
});

test("reordered_frames_never_move_the_view_backwards", () => {
  const { transport, drawn, shown } = harness();
  transport.receive(whole(3));
  transport.receive(whole(2));
  transport.receive(patch(1, 2));
  transport.receive(whole(3));
  expect(drawn).toHaveLength(1);
  expect(shown()).toBe("r3");
});

test("a_tree_with_a_new_surface_id_replaces_the_view", () => {
  const { transport, drawn } = harness();
  transport.receive(whole(5));
  transport.receive(whole(1, "other"));
  expect(drawn.at(-1)?.surfaceId).toBe("other");
  expect(transport.accepted()).toEqual({ inbox: 1 });
});

test("a_new_package_hash_needs_a_whole_tree", () => {
  const { transport, requested, drawn } = harness();
  transport.receive(whole(1));
  transport.receive(patch(1, 2, "other"));
  expect(requested).toEqual(["inbox"]);
  expect(drawn).toHaveLength(1);
});

test("the_last_valid_view_survives_a_stopped_stream_and_a_malformed_frame", () => {
  const { transport, reports, shown } = harness();
  transport.receive(whole(1));
  for (const bad of [null, 7, "frame", [], { placementId: "inbox" }, { ...whole(2), revision: -1 }])
    transport.receive(bad);
  expect(shown()).toBe("r1");
  expect(transport.accepted()).toEqual({ inbox: 1 });
  expect(reports.every((entry) => entry.type === "frame-ignored" && entry.reason === "malformed")).toBe(true);
  expect(reports).toHaveLength(6);
});

test("frames_the_transport_refuses", () => {
  const { transport, reports, requested, drawn } = harness();
  transport.receive({ ...whole(1), placementId: "elsewhere" });
  expect(reports.pop()).toEqual({ type: "frame-ignored", reason: "unknown-placement", placementId: "elsewhere" });
  const { manifest: _, ...bare } = whole(1) as SurfaceFrame & { manifest: Manifest };
  transport.receive(bare);
  expect(reports.pop()).toEqual({ type: "frame-ignored", reason: "malformed", placementId: "inbox" });
  transport.receive({ ...whole(1), revision: 2 });
  expect(reports.pop()).toMatchObject({ type: "frame-ignored", reason: "malformed" });
  transport.receive(patch(1, 2));
  expect(requested).toEqual(["inbox"]);
  expect(drawn).toHaveLength(0);
});

test("a_patch_that_does_not_apply_is_reported_and_asks_for_the_tree", () => {
  const { transport, reports, requested, shown } = harness();
  transport.receive(whole(1));
  const broken = patch(1, 2) as SurfaceFrame & { patch: object };
  transport.receive({ ...broken, patch: { ...broken.patch, ops: [{ op: "remove", id: "missing" }] } });
  expect(reports[0]?.type).toBe("patch-failed");
  expect(requested).toEqual(["inbox"]);
  expect(shown()).toBe("r1");
});

test("a_patch_whose_tree_the_validator_rejects_is_reported_and_asks_for_the_tree", () => {
  const { transport, reports, requested, drawn, shown } = harness();
  transport.receive(whole(1));
  const invalid = { ...tree(2), root: { id: "root", kind: "text", props: { text: 42 } } } as unknown as UiTree;
  const diffed = diffTrees(tree(1), invalid);
  if (!diffed.ok) throw new Error("diff failed");
  transport.receive({ placementId: "inbox", revision: 2, hash: "h", patch: diffed.value });
  expect(reports).toMatchObject([
    { type: "patch-failed", placementId: "inbox", errors: [{ pointer: "/root/props/text" }] },
  ]);
  expect(requested).toEqual(["inbox"]);
  expect(drawn).toHaveLength(1);
  expect(shown()).toBe("r1");
});

test("a_patched_tree_is_drawn_without_a_second_walk", () => {
  const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
  const walk = spyOn(validator, "validateTree");
  try {
    const { transport } = harness({ draw: ({ tree }) => core.accept(tree).ok, limits: { nodes: 100 } });
    transport.receive(whole(1));
    // The surface walks the whole tree it is handed; the patched tree after it was accepted by the transport.
    expect(walk).toHaveBeenCalledTimes(1);
    transport.receive(patch(1, 2));
    expect(transport.accepted()).toEqual({ inbox: 2 });
    expect(walk).toHaveBeenCalledTimes(1);
    expect(core.snapshot().root?.props).toEqual({ text: "r2" });
  } finally {
    walk.mockRestore();
  }
});

test("a_tree_the_surface_rejects_does_not_advance_the_view", () => {
  let accept = false;
  const { transport } = harness({ draw: () => accept });
  transport.receive(whole(1));
  expect(transport.accepted()).toEqual({});
  accept = true;
  transport.receive(whole(2));
  accept = false;
  transport.receive(patch(2, 3));
  expect(transport.accepted()).toEqual({ inbox: 2 });
});

test("on_intent_posts_the_accepted_revisions_and_settles_with_send", async () => {
  let settle = (_: unknown) => {};
  const posts: unknown[] = [];
  const { transport } = harness({
    send: (placementId, post) => {
      posts.push({ placementId, post });
      return new Promise((resolve) => (settle = resolve));
    },
  });
  transport.receive(whole(4));
  const intent = { type: "action", name: "inbox.open", args: {} } as unknown as Intent;
  const origin = { surfaceId: "s", revision: 4, nodeId: "root", event: "press" } as unknown as IntentOrigin;
  let done = false;
  const sent = transport
    .onIntent("inbox")(intent, origin)
    .then((value) => {
      done = true;
      return value;
    });
  await Bun.sleep(0);
  expect(posts).toEqual([{ placementId: "inbox", post: { intent, origin, accepted: { inbox: 4 } } }]);
  expect(done).toBe(false);
  settle("answered");
  expect(await sent).toBe("answered");

  const failing = harness({ send: () => Promise.reject(new Error("refused")) });
  expect(failing.transport.onIntent("inbox")(intent, origin)).rejects.toThrow("refused");
  const throwing = harness({
    send: () => {
      throw new Error("sync");
    },
  });
  expect(throwing.transport.onIntent("inbox")(intent, origin)).rejects.toThrow("sync");
});

test("renderer_guide_transport_example_runs", async () => {
  const guide = await Bun.file(new URL("../../docs/renderer.md", import.meta.url)).text();
  const section = guide.slice(guide.indexOf("## Connect a surface to a host"));
  const block = section.slice(section.indexOf("```ts\n") + 6, section.indexOf("\n```", section.indexOf("```ts\n")));
  const body = block.replace(/^import .*\n/, "");
  const shown: unknown[] = [];
  const run = new Function(
    "createTransport",
    "postIntent",
    "loadSurface",
    "validatorFor",
    "show",
    "decodedFrames",
    body,
  );
  run(
    createTransport,
    () => Promise.resolve(),
    () => Promise.resolve(),
    () => validator,
    (placementId: string, shownTree: UiTree, _: Manifest, onIntent: unknown) =>
      shown.push({ placementId, revision: shownTree.revision, onIntent: typeof onIntent }),
    [whole(1), patch(1, 2)],
  );
  expect(shown).toEqual([
    { placementId: "inbox", revision: 1, onIntent: "function" },
    { placementId: "inbox", revision: 2, onIntent: "function" },
  ]);
});
