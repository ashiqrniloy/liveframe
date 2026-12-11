import { join } from "node:path";
import {
  checkValue,
  decodeUrlState,
  encodeUrlState,
  type Handle,
  type Intent,
  type IntentOrigin,
  type Json,
  type LiveframeError,
  LiveframeFailure,
} from "@arnilo/liveframe";
import {
  createSession,
  type DispatchResult,
  dependents,
  type HostEvent,
  type IntentContext,
  linked,
  type SourceCall,
  type SourceResult,
} from "@arnilo/liveframe/host";
import {
  classifyPackageChange,
  pack,
  rebindDependencies,
  verifyPackage,
  type WidgetPackage,
} from "@arnilo/liveframe/pack";
import { createPreview } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { rebasePlacement, validatePlacement, verifiedPackages } from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import type { SurfaceFrame } from "@arnilo/liveframe/surface";
import { capabilities, catalog } from "./app.ts";
import { previewRoutes } from "./preview.ts";
import { fileServedStore } from "./served-store.ts";
import { readDraft } from "./widgets/draft.ts";

const page = await Bun.file(new URL("./page.html", import.meta.url)).text();
const embedPage = await Bun.file(new URL("./embed.html", import.meta.url)).text();
// The browser gets this bundle and the validated tree. Widget code never reaches it (law 1).
const clientBundle = Bun.build({
  entrypoints: [new URL("./client.tsx", import.meta.url).pathname],
  target: "browser",
}).then((build) => {
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "Client build failed");
  return bundle;
});
const embedBundle = Bun.build({
  entrypoints: [new URL("./embed-client.ts", import.meta.url).pathname],
  target: "browser",
}).then((build) => {
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "Embed client build failed");
  return bundle;
});
// The first render also starts the worker, so the demo allows more than the 100 ms default.
const timeoutMs = 5000;
const documents = { catalog, capabilities };
const dataDirectory = new URL("./.data/", import.meta.url).pathname;

type Request<P extends string> = Bun.BunRequest<P>;
type ActionRecord = { readonly placement: string; readonly name: string; readonly args: Json };
/** Whoever the request is for. The library never looks inside: it hands it to `resolve`, `authorize` and `dispatch`. */
type Viewer = { readonly name: string; readonly may: ReadonlySet<string> };

/** The state scope. One viewer, so one scope; a multi-user host would use the user id. */
const scope = "";
/** The demo has one signed-in viewer. A real host takes this from its session. */
const viewer: Viewer = {
  name: "ada",
  may: new Set(["demo.notify", "tasks.claim", "selection.select", "tasks.export"]),
};

/**
 * Law 4: the host decides. This is a placeholder for the app's policy: it allows an action only when the viewer
 * may use it, and lets a viewer write their own state. `handleIntent` has already checked the tree offered the
 * intent, asks this for an action and a `setState` alike, and treats anything but `true` (including a throw) as a refusal.
 */
const mayWriteState = (_who: Viewer) => true;
const authorize = (intent: Intent, who: Viewer) =>
  intent.type === "action" ? who.may.has(intent.name) : mayWriteState(who);

const tasks: readonly { id: string; title: string }[] = [
  { id: "t1", title: "Review the release notes" },
  { id: "t2", title: "Reply to the design thread" },
  { id: "t3", title: "Triage new issues" },
  { id: "t4", title: "Update the roadmap" },
  { id: "t5", title: "Pair on the importer" },
  { id: "t6", title: "Write the migration guide" },
  { id: "t7", title: "Check the nightly build" },
  { id: "t8", title: "Rotate the API keys" },
  { id: "t9", title: "Plan the next sprint" },
  { id: "t10", title: "Archive old placements" },
  { id: "t11", title: "Tidy the backlog" },
  { id: "t12", title: "Sync with support" },
];

/**
 * What an action changes, by source name. After it settles the host asks `dependents` which placements read those
 * sources and re-renders them: widgets coordinate through capabilities, never through each other.
 */
const affects: Record<string, readonly string[]> = {
  "tasks.claim": ["tasks.page", "selection.current", "tasks.digest"],
  "selection.select": ["selection.current"],
};

/** How many entries the task log holds: far more than a tree may draw, so a table reads it a page at a time. */
const LOG_SIZE = 1_000_000;
const logEntry = (i: number) => ({ id: `l${i}`, title: `Log entry ${i}`, owner: tasks[i % tasks.length]?.id ?? "" });

const error = (message: string, status: number) => Response.json({ error: message }, { status });
const isRecord = (value: unknown): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const integer = (value: Json | undefined, fallback: number) => (typeof value === "number" ? value : fallback);

/** The HTTP status for a failed intent: what the sender got wrong is 4xx, what the host could not do is 500. */
function failure(errors: readonly { kind: string; pointer: string }[]): number {
  const kinds = new Set(errors.map((entry) => entry.kind));
  if (kinds.has("version-conflict")) return 409;
  if (kinds.has("limit-exceeded")) return 429;
  const hostFault = errors.some(
    (entry) =>
      entry.kind === "render-failed" ||
      entry.kind === "hash-mismatch" ||
      (entry.kind === "not-found" && !entry.pointer.startsWith("/origin")),
  );
  return hostFault ? 500 : 400;
}

export async function startHost({
  dataDir = dataDirectory,
  port = 3300,
  latencyMs = 0,
  digestMs = 300,
}: {
  dataDir?: string;
  port?: number;
  /** Delay `tasks.claim`, so a browser can show the pending state. */
  latencyMs?: number;
  /** How long the slow `tasks.digest` read takes; until it lands its readers see `pending`. */
  digestMs?: number;
} = {}) {
  const bundle = await clientBundle;
  const embedded = await embedBundle;
  const store = fileStore(dataDir);
  const runner = workerRunner();
  // The preview page uses the production runner, so what an author sees is what a viewer gets.
  const session = createPreview({ ...documents, runner });
  const drafted = session.update(await readDraft(new URL("./widgets/hello/", import.meta.url).pathname));
  if (!drafted.ok) throw new AggregateError(drafted.errors, "The preview draft does not pack");
  const draftPackage = drafted.value;

  // The host's own state. The library keeps none: each served surface and its action statuses live in the
  // `ServedStore` the session is given, so any replica could take the next request. It is on disk beside the
  // `fileStore`, whose intent claims are tied to served revisions: both must survive a restart, or neither.
  const actions: ActionRecord[] = [];
  const events: HostEvent[] = [];
  const servedStore = fileServedStore(join(dataDir, "served"));
  /** One viewer, so one record per placement and scope. A real host puts its viewer session in the key. */
  const keyOf = (id: string) => JSON.stringify(["demo-viewer", id, scope]);
  /** The placements rendered so far, for `dependents`. */
  const placed = new Set<string>();
  /**
   * The last revision of a placement that was replaced, so its next tree is not mistaken for a stale one, and its
   * intents are not refused by claims made at the old revisions. Kept on disk for the same reason as the records.
   */
  const floorsFile = join(dataDir, "floors.json");
  const floors = new Map<string, number>(
    Object.entries(
      (await Bun.file(floorsFile)
        .json()
        .catch(() => ({}))) as Record<string, number>,
    ),
  );
  const saveFloors = () => Bun.write(floorsFile, JSON.stringify(Object.fromEntries(floors)));
  // The host's data. A widget only asks for it by name; `resolve` reads it as the viewer.
  const owners = new Map<string, string>();
  const selected = new Map<string, string>();

  const withOwner = (task: { id: string; title: string }) => ({ ...task, owner: owners.get(task.id) ?? "" });
  /**
   * The handles this host issued, by token, to the viewer they were issued to. A token is opaque to the library: the
   * host issues it with a source's answer, and checks it on every page (`/resources`) and in every intent
   * (`verifyHandle`). One token per viewer and query, so an unchanged render is still skipped. A host with replicas
   * signs its tokens instead of keeping them.
   */
  const issued = new Map<string, string>();
  const issue = (who: Viewer): Handle<"collection", "tasks.log"> => {
    const token = [...issued].find(([, name]) => name === who.name)?.[0] ?? `log.${crypto.randomUUID()}`;
    issued.set(token, who.name);
    return { $handle: token, of: "tasks.log" } as Handle<"collection", "tasks.log">;
  };
  const issuedTo = (handle: unknown, who: Viewer) =>
    isRecord(handle) && handle.of === "tasks.log" && issued.get(String(handle.$handle)) === who.name;
  const reads: Record<string, (params: Record<string, Json>, who: Viewer) => Json> = {
    "demo.tasks": () => [...tasks],
    "tasks.page": ({ cursor, limit }) => {
      const start = integer(cursor, 0);
      const end = start + integer(limit, 5);
      return { items: tasks.slice(start, end).map(withOwner), more: end < tasks.length };
    },
    "tasks.log": (_params, who) => ({ rows: issue(who) }),
    "selection.current": (_params, who) => {
      const task = tasks.find((entry) => entry.id === selected.get(who.name));
      return task ? withOwner(task) : { id: "", title: "Nothing selected", owner: "" };
    },
  };
  /**
   * Slow reads. `resolve` answers `pending` for one until its value lands, and the host then renders its readers again
   * (`settle`). The source declares the variant with `sourceOutcome(result, { pending: true })`. The demo's slow sources
   * take no params, so the source name is the cache key; a real host keys by source and params, and by viewer if the
   * value depends on who reads it.
   */
  const slowReads: Record<string, () => Json> = {
    "tasks.digest": () => ({ summary: `${tasks.length - owners.size} of ${tasks.length} tasks open` }),
  };
  const landed = new Map<string, Json>();
  /** Reads started and not yet followed by a render of their readers; `settle` removes each one. */
  const reading = new Map<string, Promise<void>>();
  function slowAnswer(source: string, read: () => Json): SourceResult {
    // An outcome source's value is its whole envelope.
    if (landed.has(source)) return { ok: true, value: { status: "ok", value: landed.get(source) as Json } };
    if (!reading.has(source))
      reading.set(
        source,
        Bun.sleep(digestMs).then(() => {
          landed.set(source, read());
        }),
      );
    return { ok: false, reason: "pending" };
  }

  /** Read every source of one render as the viewer, by each call's `id`. An unoffered source is `unavailable`. */
  const resolve = async (calls: readonly SourceCall[], who: Viewer): Promise<Record<string, SourceResult>> =>
    Object.fromEntries(
      calls.map(({ id, source, params }) => {
        const read = reads[source];
        const slow = slowReads[source];
        const answer: SourceResult = slow
          ? slowAnswer(source, slow)
          : read
            ? { ok: true, value: read(isRecord(params) ? params : {}, who) }
            : { ok: false, reason: "unavailable" };
        return [id, answer];
      }),
    );

  // Test wiring for `hostSuite()`: how many operations started, and a gate the next one waits on.
  let started = 0;
  let gate: Promise<void> | undefined;
  /** The host's operations, run as the viewer after `checkOffered` and `authorize`. Add a timeout to real ones. */
  const operate = async (intent: Intent, who: Viewer, { placementId }: IntentContext): Promise<DispatchResult> => {
    started++;
    const wait = gate;
    gate = undefined;
    await wait;
    if (intent.type !== "action" || !isRecord(intent.args)) return { ok: false };
    const { id, message } = intent.args;
    if (intent.name === "demo.notify") console.log(`demo.notify: ${String(message)}`);
    else if (intent.name === "selection.select") selected.set(who.name, String(id));
    else if (intent.name === "tasks.export") console.log(`tasks.export: ${LOG_SIZE} entries for ${who.name}`);
    else if (intent.name === "tasks.claim") {
      if (latencyMs) await Bun.sleep(latencyMs);
      if (owners.has(String(id))) return { ok: false, reason: "Already claimed" };
      owners.set(String(id), who.name);
    } else return { ok: false };
    actions.push({ placement: placementId, name: intent.name, args: intent.args });
    return intent.name === "tasks.claim" ? { ok: true, value: { owner: who.name } } : { ok: true };
  };
  /**
   * Each operation's result by viewer and `idempotencyKey`, kept as long as the state the operation changed: here, in
   * memory. Intent claims stop one post dispatching twice, but only within a revision; the key leaves the revision
   * out, so one emit runs its operation once even when its origin is posted again at a newer revision.
   */
  const results = new Map<string, Promise<DispatchResult>>();
  const dispatch = (intent: Intent, who: Viewer, context: IntentContext): Promise<DispatchResult> => {
    if (context.idempotencyKey === undefined) return operate(intent, who, context);
    const key = JSON.stringify([who.name, context.idempotencyKey]);
    const result = results.get(key) ?? operate(intent, who, context);
    results.set(key, result);
    return result;
  };

  // Injected once, spread into every call (spec §7.7).
  const wiring = {
    store,
    runner,
    installs: { [catalog.catalogId]: documents },
    resolve,
    verified: verifiedPackages(),
    runOptions: { timeoutMs },
    onEvent: (event: HostEvent) => {
      events.push(event);
      if (events.length > 200) events.shift();
    },
  };

  const surfaces = createSession(wiring, servedStore);
  /** After a placement names another widget or version. */
  const replaced = async (id: string, pkg: WidgetPackage) => {
    // The next tree is a different widget's: forget the old frame, but keep counting revisions from it.
    const last = await servedStore.get(keyOf(id));
    floors.set(id, last?.served.revision ?? floors.get(id) ?? 0);
    await saveFloors();
    await surfaces.drop(keyOf(id));
    // A new placement starts from the widget's initial state; an existing one keeps its state.
    if ((await store.getState(id, scope)) === undefined) await store.putState(id, scope, pkg.manifest.initialState);
  };
  /** What each rendered placement reads, from its stored record: which surfaces a change makes stale. */
  const readers = async () =>
    (await Promise.all([...placed].map((id) => servedStore.get(keyOf(id))))).flatMap((record) =>
      record ? [record.served] : [],
    );

  /**
   * Render a placement as the viewer would see it now. The frame is a patch when the client holds its base, the whole
   * tree otherwise, and absent when an unchanged render meets a client that already holds it.
   */
  async function surface(id: string, accepted: Map<string, number>) {
    const held = accepted.get(id) ?? floors.get(id);
    const drawn = await surfaces.render({
      key: keyOf(id),
      placementId: id,
      catalogId: catalog.catalogId,
      scope,
      viewer,
      context: {},
      ...(held === undefined ? {} : { accepted: held }),
    });
    if (drawn.ok) {
      placed.add(id);
      if (floors.delete(id)) await saveFloors();
      const { rendered } = drawn.value;
      // A placement moved to a new widget version: the library mapped its old state (`migrateState`); keeping it is ours.
      if (!rendered.skipped && rendered.migrated) await store.putState(id, scope, rendered.served.state);
    }
    return drawn;
  }

  /** A placement's URL-bound state keys (spec §7.1) are named `<placement id>.<key>` in the page's query. */
  const urlPrefix = (id: string) => ({ prefix: `${id}.` });
  /**
   * Take the page URL's bound state into the stored state before a render. The query is the viewer's input: decoding
   * checks it against the widget's state schema, and the policy that allows a `setState` must allow this write too.
   */
  async function applyUrlState(id: string, query: URLSearchParams): Promise<readonly LiveframeError[] | undefined> {
    const placement = await store.getPlacement(id);
    const pkg = placement && (await store.getPackage(placement.widget.id, placement.widget.version));
    if (!pkg?.manifest.urlState) return undefined;
    const current = (await store.getState(id, scope)) ?? pkg.manifest.initialState;
    const next = decodeUrlState(pkg.manifest, query, current, urlPrefix(id));
    if (!next.ok) return next.errors;
    if (!mayWriteState(viewer)) return [{ kind: "invalid-prop", pointer: "/state", message: "Not allowed" }];
    await store.putState(id, scope, next.value);
    return undefined;
  }
  /** The query pairs for a placement's served state, so the page URL can follow a `setState`. */
  async function urlStateOf(id: string) {
    const served = (await servedStore.get(keyOf(id)))?.served;
    const pkg = served && (await store.getPackage(served.package.id, served.package.version));
    if (!served || !pkg?.manifest.urlState) return undefined;
    return encodeUrlState(pkg.manifest, served.state, urlPrefix(id));
  }

  /** The session's frame with this demo's action log, one JSON line on the wire; `accepted` is updated as frames go. */
  function frame(next: SurfaceFrame, accepted: Map<string, number>) {
    accepted.set(next.placementId, next.revision);
    return { ...next, actions: actions.filter((entry) => entry.placement === next.placementId) };
  }
  /** Send a render's frame, if it has one. */
  function emitDrawn(emit: (line: unknown) => void, id: string, accepted: Map<string, number>) {
    return (drawn: Awaited<ReturnType<typeof surface>>) => {
      if (!drawn.ok) emit({ placementId: id, error: "Surface unavailable" });
      else if (drawn.value.frame) emit(frame(drawn.value.frame, accepted));
    };
  }
  /**
   * Wait for the slow reads in flight, then render again every placement that reads one (`dependents`) and send its
   * frame. Each of those renders has a new key, so none is skipped.
   */
  async function settle(emit: (line: unknown) => void, accepted: Map<string, number>) {
    while (reading.size) {
      const sources = [...reading.keys()];
      await Promise.all(reading.values());
      for (const source of sources) reading.delete(source);
      const current = await readers();
      for (const id of new Set(sources.flatMap((source) => dependents(current, { source }))))
        emitDrawn(emit, id, accepted)(await surface(id, accepted));
    }
  }

  const revisionsFrom = (value: unknown): Map<string, number> =>
    new Map(
      isRecord(value)
        ? Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === "number")
        : [],
    );

  /**
   * The installed library packages a draft imports (`liveframe:lib/<id>@<version>`), with theirs in turn, so
   * `pack` can pin them by hash. A library that is not installed is simply not supplied, and `pack` says so.
   */
  async function librariesFor(sources: Iterable<string>): Promise<WidgetPackage[]> {
    const found = new Map<string, WidgetPackage>();
    const pending = [...sources].flatMap((text) => [...text.matchAll(/liveframe:lib\/([^@"'\s]+)@([^"'\s]+)/g)]);
    const wanted = pending.map((match) => [match[1] as string, match[2] as string] as const);
    for (let next = wanted.shift(); next; next = wanted.shift()) {
      const [id, version] = next;
      if (found.has(`${id}@${version}`)) continue;
      const library = await store.getPackage(id, version);
      if (!library) continue;
      found.set(`${id}@${version}`, library);
      for (const pin of library.manifest.dependencies ?? []) wanted.push([pin.id, pin.version]);
    }
    return [...found.values()];
  }

  // Records live in one directory with one writing process, so mutations run one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };

  const mutation =
    <P extends string>(work: (request: Request<P>) => Promise<Response>) =>
    (request: Request<P>) =>
      serialized(() => work(request));

  /**
   * Run `work` in turn and send each frame it emits as a line of JSON, as it happens: a claim's `pending` frame
   * reaches the client before the operation finishes. Until the first frame, `work` can still answer with a plain
   * response, which is how a refused intent gets its status code.
   */
  function streamed(work: (emit: (line: unknown) => void) => Promise<Response | undefined>): Promise<Response> {
    return new Promise((resolve) => {
      const encoder = new TextEncoder();
      let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
      const emit = (line: unknown) => {
        const bytes = encoder.encode(`${JSON.stringify(line)}\n`);
        if (controller) return controller.enqueue(bytes);
        resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              start(opened) {
                controller = opened;
                opened.enqueue(bytes);
              },
            }),
            { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } },
          ),
        );
      };
      serialized(() => work(emit)).then(
        (answer) => (controller ? controller.close() : resolve(answer ?? new Response(null, { status: 204 }))),
        (cause) => {
          console.error(cause);
          if (controller) controller.error(cause);
          else resolve(error("Host failed to process the request", 500));
        },
      );
    });
  }

  /**
   * The page fetcher's endpoint: one page of the collection a handle names, read as the viewer. The surface validates
   * every page against the resource's `row` before a primitive reads it; this checks who may read, on every page.
   */
  async function readPage(request: Request<"/resources">) {
    const body: unknown = await request.json().catch(() => undefined);
    if (!isRecord(body) || !issuedTo(body.handle, viewer)) return error("Not allowed", 403);
    const from = body.cursor === undefined ? 0 : Number(body.cursor);
    const limit = Number(body.limit);
    if (!Number.isInteger(from) || from < 0 || from > LOG_SIZE || !Number.isInteger(limit) || limit < 1 || limit > 200)
      return error("Bad page request", 400);
    const to = Math.min(LOG_SIZE, from + limit);
    const rows = Array.from({ length: to - from }, (_, i) => logEntry(from + i));
    return Response.json(to < LOG_SIZE ? { rows, next: String(to), total: LOG_SIZE } : { rows, total: LOG_SIZE });
  }

  /** One intent from the client. Its answer is a stream of frames (see `streamed`). */
  async function sendIntent(request: Request<"/placements/:id/intents">) {
    const id = request.params.id;
    const body: unknown = await request.json().catch(() => undefined);
    if (!isRecord(body) || !isRecord(body.intent) || !isRecord(body.origin))
      return error("Expected { intent, origin }", 400);
    const { intent, origin } = body as { intent: Intent; origin: IntentOrigin };
    const accepted = revisionsFrom(body.accepted);
    const held = accepted.get(id);
    return streamed(async (emit) => {
      // After a state write, the page URL follows the bound keys: the frame carries them, the client's router writes them.
      const send = async (next: SurfaceFrame) => {
        const query = intent.type === "setState" ? await urlStateOf(id) : undefined;
        emit({ ...frame(next, accepted), ...(query ? { query } : {}) });
      };
      // Check, then authorise, then act: the library fixes that order (law 4). Every frame it renders is stored, then
      // pushed as it is made, so `pending` is seen before the operation finishes.
      const answered = await surfaces.intent({
        key: keyOf(id),
        origin,
        intent,
        viewer,
        context: {},
        ...(held === undefined ? {} : { accepted: held }),
        authorize,
        // A handle in an intent is the page's word: only a token this host issued to this viewer passes.
        verifyHandle: (handle, who) => issuedTo(handle, who),
        dispatch,
        publish: send,
      });
      if (!answered.ok) {
        if (answered.errors.some((entry) => entry.kind === "not-found" && entry.pointer === "/key"))
          return error("Load the surface before sending an intent", 404);
        return Response.json({ errors: answered.errors }, { status: failure(answered.errors) });
      }
      if (answered.value.frame) await send(answered.value.frame);
      // The action may have changed what other placements read: re-render exactly those.
      if (intent.type === "action") {
        const changed = affects[intent.name] ?? [];
        for (const source of changed) landed.delete(source);
        const current = await readers();
        const stale = new Set(changed.flatMap((source) => dependents(current, { source })));
        stale.delete(id);
        for (const other of stale) emitDrawn(emit, other, accepted)(await surface(other, accepted));
      }
      // A state write may change what other placements bind (spec §7.4): `linked` names them, and each renders again.
      // The two surfaces share nothing in the browser; the host reads the state and checks it against their params.
      if (intent.type === "setState")
        for (const other of linked((await store.listPlacements()).items, { placementId: id }))
          emitDrawn(emit, other, accepted)(await surface(other, accepted));
      await settle(emit, accepted);
      return undefined;
    });
  }

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    maxRequestBodySize: 1048576,
    routes: {
      ...(await previewRoutes({ session, package: () => draftPackage })),
      "/": () =>
        new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }),
      "/client.js": () => new Response(bundle, { headers: { "Content-Type": "text/javascript" } }),
      "/embed": () =>
        new Response(embedPage, {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        }),
      "/embed-client.js": () => new Response(embedded, { headers: { "Content-Type": "text/javascript" } }),
      "/widgets": {
        POST: mutation(async (request: Request<"/widgets">) => {
          const draft: unknown = await request.json().catch(() => undefined);
          if (!isRecord(draft)) return error("Expected a JSON draft", 400);
          const files = isRecord(draft.files) ? Object.values(draft.files).map(String) : [];
          const libraries = await librariesFor(files);
          const packed = pack(draft as Parameters<typeof pack>[0], { ...documents, libraries });
          if (!packed.ok) return Response.json({ errors: packed.errors }, { status: 422 });
          const verified = verifyPackage(packed.value, documents);
          if (!verified.ok) return Response.json({ errors: verified.errors }, { status: 422 });
          try {
            await store.putPackage(verified.value);
          } catch (cause) {
            if (cause instanceof LiveframeFailure && cause.errors.some((entry) => entry.kind === "version-conflict"))
              return error("That widget version exists with different content", 409);
            throw cause;
          }
          const { id, version } = verified.value.manifest;
          return Response.json({ id, version, hash: verified.value.hash }, { status: 201 });
        }),
      },
      // A new version of a widget on new versions of the libraries it pins, without its source: the code is the
      // same bytes except the version in each library's header line (spec §7.3).
      "/widgets/:id/:version/rebind": {
        POST: mutation(async (request: Request<"/widgets/:id/:version/rebind">) => {
          const body: unknown = await request.json().catch(() => undefined);
          if (!isRecord(body) || typeof body.version !== "string" || !Array.isArray(body.libraries))
            return error("Expected { version, libraries: [{ id, version }] }", 400);
          const pkg = await store.getPackage(request.params.id, request.params.version);
          if (!pkg) return error("That widget version is not installed", 404);
          const libraries: WidgetPackage[] = [];
          for (const wanted of body.libraries) {
            const library = isRecord(wanted)
              ? await store.getPackage(String(wanted.id), String(wanted.version))
              : undefined;
            if (!library) return error("Install that library version first", 404);
            libraries.push(library);
          }
          const rebound = rebindDependencies(pkg, { libraries, version: body.version });
          if (!rebound.ok) return Response.json({ errors: rebound.errors }, { status: 422 });
          const verified = verifyPackage(rebound.value, { ...documents, libraries });
          if (!verified.ok) return Response.json({ errors: verified.errors }, { status: 422 });
          try {
            await store.putPackage(verified.value);
          } catch (cause) {
            if (cause instanceof LiveframeFailure && cause.errors.some((entry) => entry.kind === "version-conflict"))
              return error("That widget version exists with different content", 409);
            throw cause;
          }
          const { id, version } = verified.value.manifest;
          return Response.json({ id, version, hash: verified.value.hash }, { status: 201 });
        }),
      },
      "/placements/:id": {
        PUT: mutation(async (request: Request<"/placements/:id">) => {
          const body: unknown = await request.json().catch(() => undefined);
          if (!isRecord(body)) return error("Expected a JSON placement", 400);
          const placement = validatePlacement({ ...body, id: request.params.id });
          if (!placement.ok) return Response.json({ errors: placement.errors }, { status: 422 });
          const { widget, params } = placement.value;
          const pkg = await store.getPackage(widget.id, widget.version);
          if (!pkg) return error("Install that widget version first", 404);
          // Bound keys are read at each load, which checks the merged params then; without `bind`, check them now.
          const checked = placement.value.bind ? undefined : checkValue(pkg.manifest.params, params);
          if (checked && !checked.ok) return Response.json({ errors: checked.errors }, { status: 422 });
          await store.putPlacement(placement.value);
          await replaced(placement.value.id, pkg);
          return Response.json({ id: placement.value.id });
        }),
      },
      // The upgrade loop (spec §7.3, §7.4): classify what the new version asks for, check the placement and the
      // placements bound to it against it, and write only on the operator's approval. "Fits" is not approval.
      "/placements/:id/upgrade": {
        POST: mutation(async (request: Request<"/placements/:id/upgrade">) => {
          const body: unknown = await request.json().catch(() => undefined);
          if (!isRecord(body) || typeof body.version !== "string") return error("Expected { version, approve? }", 400);
          const placement = await store.getPlacement(request.params.id);
          if (!placement) return error("No such placement", 404);
          const prev = await store.getPackage(placement.widget.id, placement.widget.version);
          const next = await store.getPackage(placement.widget.id, body.version);
          if (!prev || !next) return error("Install both widget versions first", 404);
          const change = classifyPackageChange(prev, next, capabilities);
          if (!change.ok) return Response.json({ errors: change.errors }, { status: 422 });
          const placements = (await store.listPlacements()).items;
          const readerIds = linked(placements, { placementId: placement.id });
          const bound = placements.filter(({ id }) => readerIds.includes(id));
          const rebased = rebasePlacement(placement, next, { readers: bound });
          const report = { change: change.value, ...rebased };
          if (!rebased.fits) return Response.json(report, { status: 409 });
          if (body.approve !== true) return Response.json(report);
          // The caller bumps the revision; a concurrent write of the placement makes this one write nothing.
          const expected = placement.revision ?? 0;
          const wrote = await store.putPlacementIf?.({ ...rebased.placement, revision: expected + 1 }, expected);
          if (!wrote) return error("The placement changed meanwhile; check it again", 409);
          await replaced(placement.id, next);
          return Response.json({ ...report, written: true });
        }),
      },
      // What a page of slots needs: every placement's id, slot and order. The client maps a layout's slot names to
      // these slots; the layout widget never names a placement (law 4).
      "/placements": async () =>
        Response.json(
          (await store.listPlacements()).items.map(({ id, slot, order }) => ({
            id,
            slot,
            ...(order === undefined ? {} : { order }),
          })),
        ),
      "/resources": {
        POST: readPage,
      },
      "/placements/:id/intents": {
        POST: sendIntent,
      },
      // A stream of JSON lines like an intent's answer: the frame, then, if a source answered `pending`, a frame for
      // each placement that reads it once its value lands.
      "/surfaces/:id": (request: Request<"/surfaces/:id">) => {
        const id = request.params.id;
        const search = new URL(request.url).searchParams;
        const base = Number(search.get("base"));
        const accepted = new Map(Number.isInteger(base) && base > 0 ? [[id, base] as const] : []);
        // `url` is the page's own query, sent by a client that routes: its bound keys set the state. Without it the
        // stored state is used as it is.
        const page = search.get("url");
        return streamed(async (emit) => {
          if (page !== null) {
            const refused = await applyUrlState(id, new URLSearchParams(page));
            if (refused) return Response.json({ errors: refused, error: "Bad URL state" }, { status: 400 });
          }
          const drawn = await surface(id, accepted);
          if (!drawn.ok) return Response.json({ errors: drawn.errors, error: "Surface unavailable" }, { status: 404 });
          emitDrawn(emit, id, accepted)(drawn);
          await settle(emit, accepted);
          return undefined;
        });
      },
    },
    error(cause) {
      console.error(cause);
      return error("Host failed to process the request", 500);
    },
  });
  return {
    url: server.url,
    actions,
    events,
    /** How many operations `dispatch` started. */
    dispatched: () => started,
    /** The next dispatch waits until the returned release is called. */
    hold() {
      let release = () => {};
      gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
    async stop() {
      await server.stop(true);
      runner.close();
    },
  };
}

if (import.meta.main) {
  const host = await startHost({ latencyMs: 600 });
  console.log(`Liveframe demo host: ${host.url}`);
}
