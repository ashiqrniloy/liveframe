# The host pipeline

A host that serves widgets at request time does the same things in the same order
every time: load the placement, read its data **as the viewer**, run the widget,
**validate the tree it returns**, and send the client what changed. Swapping two
of those steps breaks a law without failing a test, so `@arnilo/liveframe/host`
fixes the order and leaves everything else to you.

It is a function, not a framework. `renderPlacement` keeps no object, map, cache
or timer between calls; it is a function of its arguments and the effects you pass
in. The normative rules are [spec §7.7](spec.md#77-the-host-pipeline). `handleIntent`, below, is the
intent half, and `dependents` tells you which other placements an action affects.

## Wire it once

```ts
import { renderPlacement, type Served } from "@arnilo/liveframe/host";

// Built once, spread into every call. Nothing here is a service the library starts.
const host = {
  store,                       // a Store (memoryStore, fileStore or yours)
  runner,                      // your Runner: the sandbox is yours (spec §7.5)
  installs: { "acme.ui@1": { catalog, capabilities } },
  resolve,                     // (calls, viewer) => Promise<Record<call.id, SourceResult>>
  verified: verifiedPackages(), // supply in production: a hit compares the stored record instead of re-verifying it
  onEvent: (event) => log(event.type, event),
};

const previous = servedByPlacement.get("tasks"); // what you stored last time, if anything
const result = await renderPlacement({
  ...host,
  placementId: "tasks",
  catalogId: "acme.ui@1",   // the catalog this client speaks; the manifest's own is checked against it
  scope: session.userId,    // the state scope
  viewer: session.user,     // opaque: handed to `resolve` as given
  context: { locale: "en" },
  previous,
});
if (result.ok && !result.value.skipped) { // a skipped render has nothing new to send
  servedByPlacement.set("tasks", result.value.served);
  send(client, result.value.patch ?? result.value.served.tree);
}
```

Supply `verified: verifiedPackages()` in production. Without it, every request
runs full `verifyPackage` (shape, Acorn parse, scenario checks and `packageHash`)
and hands a fresh package object to the runner, which hashes it again; with it, a
cache hit confirms the stored record equals the cached frozen package (`sameJson`)
and returns that same frozen object so the runner skips re-hashing too. On the
200 KiB `agent-home` code package (`bench/host.bench.ts`), supplying `verified`
with deeply frozen `catalog` and `capabilities` cuts `loadPlacement` from 12.1 ms
to 1.3 ms CPU (`fileStore`: 11.1 ms to 0.81 ms; Task 1 baseline under load 16:
27.1 ms / 15.8 ms) and a full `renderPlacement` from 29.7 ms to 7.9 ms (skipped:
2.9 ms), and on the 8 KB template package `loadPlacement` drops from 0.79 ms to
0.033 ms. Deeply freeze `catalog` and `capabilities` so the installation part of
the cache key is canonicalised once per pair rather than on every load.

`resolve` gets every source read of the render at once, so you can batch. Answer
each call under its `id`: for `renderPlacement` it equals the call's `alias`, and
for a page ([Render a page](#render-a-page)) it is unique across the page.

```ts
const resolve = async (calls, viewer) =>
  Object.fromEntries(
    await Promise.all(
      calls.map(async ({ id, source, params }) => {
        if (!allowed(viewer, source)) return [id, { ok: false, reason: "unauthorized" }];
        return [id, { ok: true, value: await read(source, params, viewer) }];
      }),
    ),
  );
```

A value must fit the source's `result` schema. A failure (`unauthorized`,
`unavailable`, `stale` or `failed`, with an optional `message`) reaches the widget
as its `sourceOutcome` envelope, so it can draw "unavailable" instead of
crashing; a source that does not declare the envelope fails the render at
`/data/<alias>`. If `resolve` itself throws, every call counts as `failed` and
the error text is never copied. A source value with a lone surrogate raises
`source-failed` with reason `invalid-result` and uses the alias's `failed` envelope
when its schema accepts it. Without an envelope, the render returns `render-failed`
at `/data/<alias>`. A lone surrogate in the render's params, state or context
returns `render-failed` at that input's pointer.

## Answer a slow source with `pending`

A source declared with `sourceOutcome(result, { pending: true })` lets `resolve`
answer `{ ok: false, reason: "pending" }` instead of waiting. The widget sees
`{ status: "pending" }` and draws a placeholder for that region while the rest of
the surface renders. Start the read, and when it lands, render the readers again:

```ts
const cache = new Map<string, Json>();
const reading = new Map<string, Promise<void>>();

const resolve = async (calls, viewer) =>
  Object.fromEntries(
    calls.map(({ id, source, params }) => {
      const key = `${source}:${canonicalJson(params)}`;
      if (cache.has(key)) return [id, { ok: true, value: { status: "ok", value: cache.get(key) } }];
      if (!reading.has(key))
        reading.set(
          key,
          slowRead(source, params, viewer).then(async (value) => {
            cache.set(key, value);
            reading.delete(key);
            // The value landed: re-render whoever reads it and send each patch.
            for (const id of dependents([...servedByPlacement.values()], { source, params })) await rerender(id);
          }),
        );
      return [id, { ok: false, reason: "pending" }];
    }),
  );
```

- **One status, no text.** A pending answer carries no `message`, and one that
  also carries a `value` counts as `failed`, so nothing but the status reaches
  the widget.
- **Declared sources only.** A source without the variant fails the render at
  `/data/<alias>`, as any undeclared failure does.
- **The next render is never skipped.** `{ status: "pending" }` and the resolved
  value give different `renderKey`s, so the render after the value lands runs
  and produces a patch.
- **It raises `source-pending`**, not `source-failed`.
- **The wait is yours.** The library adds no timer, queue or subscription: you
  choose when to read, how long to cache, and how the second frame reaches the
  client. `examples/demo-host/server.ts` streams it on the same response as the
  first frame (`tasks.digest`, `settle`).

## Answer a handle to a paged collection

A source whose `result` holds a handle form (`handle({ resource: "collection", of: "audit.rows" })`)
answers with a token your app issues for this viewer and this query, inside an ordinary `ok` value:
`{ ok: true, value: { rows: { $handle: issueFor(viewer, params), of: "audit.rows" } } }`.

- **The rows stay with you.** The widget receives `{ $handle, of }` in `data` and passes it to a prop.
  It never sees a row; the browser fetches pages from your endpoint through the surface's fetcher, and
  the endpoint authorises every page as the viewer. The token is opaque to the library: it never parses,
  signs, expires or compares it beyond equality.
- **The value is checked like any other.** A token outside 1 to 512 characters, an `of` other than the
  declared resource, or an extra member is the source's `invalid-result`.
- **Issue the same token for the same query and viewer.** `renderKey` hashes the handle as data, so a
  fresh token on every read defeats the skip of an unchanged render and a shared render.
- **No event carries it.** Host events carry no source data, so a token never reaches `onEvent`.
- **A handle that comes back is checked again.** When the widget puts the handle in an action's arguments,
  the host trusts it only after your `verifyHandle` ([handle an intent](#handle-an-intent)).
- **A bulk action names the collection, not its rows.** Select-all over a handle-backed table sends the
  handle and a selection such as `{ mode: "exclude", keys: ["a4012", "a4019"] }`. `checkOffered` checks
  the selection against the capability's `args`, `verifyHandle` checks the token, and `dispatch` resolves
  "every row of this collection except these" as the viewer. The library never expands it.
- **Check on every page, not only the first.** The endpoint behind the surface's fetcher receives the
  handle, a cursor and a limit with every read. Refuse a token you did not issue to this viewer, a limit
  over the resource's `maxPage` and a cursor you did not hand out. The demo host's `log` widget is a
  worked example: `tasks.log` answers a token per viewer, `POST /resources` reads a million-entry log as
  the viewer, and `tasks.export` passes `verifyHandle` (`examples/demo-host/server.ts`).

## Narrow URL hosts per deployment

An install entry may carry `urlHosts`, the hosts this deployment lets URL props reach. The catalog
stays the same document everywhere, so its id and stored packages still verify:

```ts
const installs = { "app.ui@1": { catalog, capabilities, urlHosts: ["assets.tenant-a.example"] } };
```

- **What it does.** Every `url` rule the host's validator compiles, in catalog props and the manifest's
  schemas, also requires a value with a scheme to name a listed host. A rule's own `hosts` is intersected,
  never widened. `[]` allows no absolute URL; relative references follow the rule's `relative`. A tree with
  an off-list host is `tree-rejected`.
- **The runner gets it.** `RunnerOptions.urlHosts` carries the list, so a runner's own check matches. The
  host's check is the authority either way.
- **The browser compiles with the same list.** Pass `urlHosts` to the `compileValidator` call behind
  `<Surface>`, so a tree the host accepted is accepted there and nothing else is. Previews and authoring
  take the same option (`createPreview({ urlHosts })`, `createAuthoring({ urlHosts })`).
- **It is data you supply.** A widget or a catalog author cannot widen it. Absent, nothing changes.
- **It narrows navigation too.** A `navigate` target must pass `capabilities.navigation` and this list.

## Let widgets navigate

A widget can offer a link or a row that changes your app's route: `{ type: "navigate", to }`. Your router
performs it in the browser; the host never sees it.

- **Declare where.** Put a `url` rule at `capabilities.navigation`. Start with
  `{ "schemes": [], "relative": true }`: relative targets only, so no widget can send the viewer, or viewer
  data in a URL, to another host. Add `schemes` and `hosts` only for hosts you trust. Absent, no widget
  navigates.
- **Approve who.** A manifest opts in with `navigate: true`; installing it under capabilities with no rule
  is `unknown-name` at `/navigate`. Review that flag as you review a widget's actions.
- **Handle it in the browser.** Pass `onNavigate={(to) => router.navigate(to)}` to `<Surface>` (or `/dom`'s
  `mount`). `to` was checked against your rule, narrowed by `urlHosts`, before it was drawn.
- **Nothing to do on the host.** `checkOffered` refuses a posted `navigate` (`invalid-prop` at `/type`), so
  `handleIntent` never authorises or dispatches one. Routes, history and pages stay yours.

## Accept only offered drops

A drop target raises its drop event with a drag source's payload (`drag` and `drop`,
[formats](formats.md#definitions-and-catalogs)). The payload comes from the browser, so `checkOffered`
does not trust it:

- **The value must be on screen.** When the origin event is the node's `drop.event` and the intent
  forwards the event's value (`bind`, `bindAll` or a value-less `setState`), the value must equal the
  `drag.value` of a node in the served tree whose `drag.type` the target accepts. Anything else is
  `invalid-prop` at the value's pointer, before `authorize`.
- **A gated source counts.** The host cannot evaluate `when`, so a payload of a hidden source passes here;
  the browser's surface core refuses it, and every payload is still one the widget put in the tree.
- **One index per served tree.** The first drop checked against a served tree builds an index of its
  payloads from the walk's record; later drops reuse it. A tree with no drop pays nothing.
- **Then the usual checks.** The value is an argument like any other: the capability's `args` schema and
  your `authorize` and `dispatch` still decide what the action does with it.

A reorder is checked the same way. When the origin event has the reorder role and the intent forwards its
`{ moved, before }`, `moved` must be the key of a direct child of the origin node in the served tree and
`before` `""` or the key of a different child; anything else is `invalid-prop` at the value's pointer. A gated
child counts. Apply the move to your own order: put `moved` before `before`, or last.

## Bind state to the URL

A link can open a widget's view, such as a tab, a filter or a page, when its manifest lists those state
keys in `urlState`. The library gives you a codec; your router owns the URL.

- **Read the URL before the render.** Decode the page query against the stored state, authorise it as you
  would a `setState` (it is the viewer's input and a state write), store it, then render:

  ```ts
  import { decodeUrlState, encodeUrlState } from "@arnilo/liveframe";

  const stored = (await store.getState(placementId, scope)) ?? pkg.manifest.initialState;
  const next = decodeUrlState(pkg.manifest, [...url.searchParams], stored, { prefix: `${placementId}.` });
  if (!next.ok) return Response.json({ errors: next.errors }, { status: 400 });
  if (!mayWriteState(viewer, placementId, scope)) return forbidden(); // your `authorize` policy for setState
  await store.putState(placementId, scope, next.value);
  const rendered = await renderPlacement({ ...host, placementId, catalogId, scope, viewer, context, previous });
  ```

  A value the state schema refuses, a scalar key given twice or unparseable text is `invalid-prop` at
  `/state/<key>`, and nothing is stored. Pairs that name no bound key are ignored. A bound key missing from
  the URL takes its `initialState` value, so back to a clean URL resets the view.
- **Write the URL after a `setState`.** `encodeUrlState(pkg.manifest, served.state, { prefix })` gives the
  bound keys as ordered pairs, omitting any still at its initial value. Send them with the frame and let the
  client's router push them (`history.pushState`, or your framework's router). Percent-encoding is your
  query serialiser's (`URLSearchParams` does it).
- **One prefix per placement on a page.** A prefix is 0 to 32 characters of `[A-Za-z0-9._~-]`.

The demo host does all three: `/surfaces/:id?url=<page query>` decodes, a `setState` frame carries `query`,
and the client pushes it and reloads on back and forward.

## Admit packages

`admit` is your approval check, run on every pipeline load. It receives the verified identity of the
package and of each library it pins, `{ id, version, hash }`, plus the viewer, never the manifest or the
code, after verification and before any runner call, state write or `dispatch`:

```ts
const approved = new Set(await db.approvedHashes());  // the hashes you reviewed
const revoked = new Set(await db.revokedHashes());    // the hashes you pulled

const host = {
  store, runner, installs, resolve, verified,
  admit: async ({ hash }) => approved.has(hash) && !revoked.has(hash),
};
```

- **Only `true` admits.** `false`, any other value, a rejection or a throw refuses the load as
  `not-admitted`, at `/widget` for the package and at `/manifest/dependencies/<i>` for a library (the root
  pin it is reached through), with a `load-failed` event that carries no text from your hook.
- **Calls.** One per package and library per load, the package first. `renderPlacement` loads once.
  `handleIntent` loads once for a `setState`, and for an action loads and admits the stored package before
  `authorize` and `dispatch`, then again for the re-render. Key any cache by `hash`.
- **Signatures, allowlists, revocation and approval stay yours.** The library ships no signature check:
  `admit` is where yours goes. Without `admit`, nothing changes.

## What a call returns

`renderPlacement` resolves a `Rendered`: `{ served, skipped }`, plus, for a render
that ran, the call's own `patch` against `previous` when one can be computed and its
`reset` or `migrated` state report. `served` (`Served`) holds the validated `tree`,
its `revision`, the `key` it was rendered from, the `package` identity, the `state`
it was rendered from, the `bound` source calls and the verified package's
`manifest` (the same frozen object, so a client that needs the manifest to draw the
tree gets it without a lookup). Store `served` per placement and scope and hand it
back as `previous`.

- **Unchanged inputs are skipped.** When the `renderKey` of the new inputs equals
  `previous.key` (same surface, placement and scope), you get
  `{ served: previous, skipped: true }`, with a `render-skipped` event. No runner,
  validation or diff runs, and there is no `patch`: send nothing.
- **Send the patch only to a client that can take it.** `patch.base` is
  `previous.revision`. Send it to a client whose last accepted revision is
  `base`; send the whole `tree` to anyone else.
- **Finer patches are opt-in.** With `finePatches: true` on the wiring, the
  patch changes one prop or splices one array (`prop` and `splice`) where that
  is smaller than replacing the node, and inserts adjacent children in one
  operation. A client older than 0.5.0 rejects those operations: leave the
  option off, or send such a client the whole `tree`, until every client is on
  0.5.0 or later.
- **A revision floor.** If you can lose `previous` while a client stays connected
  (a restart), pass `revision: Date.now()` or a persisted counter on every call
  so the client does not ignore the first tree as stale (spec §11). With
  `previous` given, the revision is `max(revision ?? 0, previous.revision + 1)`,
  so a lagging floor never moves it backwards. A new page load needs nothing.
- **`validator` and `manifest` are process-local.** Persist the rest as a
  `ServedRecord` (below) and revive it, rather than the object itself.

### Keep a surface across processes

A host with several replicas, or one that restarts, keeps `served` as JSON and
revives it where the next request lands:

```ts
import { reviveServed, toServedRecord } from "@arnilo/liveframe/host";

await db.put(key, JSON.stringify(toServedRecord(rendered.value.served)));

const stored = await db.get(key);
const revived = stored === undefined ? undefined : await reviveServed(JSON.parse(stored), host);
const previous = revived?.ok ? revived.value : undefined; // a failed revive: render without `previous`
```

`toServedRecord` returns a plain JSON copy with `format: "liveframe-served/1"`
(`schemas/served.json`). The record is untrusted: `reviveServed` checks its
structure, requires the install for `tree.catalogId`, reads the package by
`(id, version)` from your `Store` and requires the record's `hash` (so content
swapped under that version is refused), compiles the validator from that
verified manifest, never from anything in the record, and validates the tree at
the record's revision. Any failure is a typed error with a pointer into the
record; render without `previous`, with a revision floor, which is always safe.
Revive runs no `admit` and reads no source; the next `renderPlacement` and every
`handleIntent` load still admit. A revived `Served` renders the same skip and
patch as the original, accepts the same intents, and its validator is reused by
the next render for the same install object and package.

Revive costs about one store read, one validator compile and one tree
validation (about 6 ms for a 679-node tree; `bench/host.bench.ts`). Give it your
`verified` cache. Key records per viewer session, placement and scope so two
viewers never share one; the record never comes from the browser.

`db` above can be a `ServedStore` from `@arnilo/liveframe/host`: `get(key)`,
`delete(key)`, and `put(key, expected, next)`, a compare-and-set that writes only
when the stored `version` equals `expected` (`undefined` for none) and otherwise
resolves `false` without overwriting. It holds a `SessionRecord`
`{ version, served: toServedRecord(served), actions }`, so the action statuses
move with the tree; `version` is 1 for the first write, then `expected + 1`.
Build the key as `JSON.stringify([viewerSession, placementId, scope])` (1 to 512
code points). `memoryServedStore()` serves tests and a single node; for several
replicas, implement the interface on your database and run `servedSuite()`
([conformance](conformance.md)). Eviction, expiry and size limits are yours.

### Several replicas

`createSession(host, servedStore)` does the read, revive, render and write for
you, and answers each client a frame it can take:

```ts
import { createSession } from "@arnilo/liveframe/host";

const session = createSession(host, servedStore); // once, beside `host`
const key = JSON.stringify([viewerSession, placementId, scope]);

const drawn = await session.render({ key, placementId, catalogId, scope, viewer, context, accepted });
if (drawn.ok && drawn.value.frame) send(drawn.value.frame);

const answered = await session.intent({ key, origin, intent, viewer, context, accepted, authorize, dispatch, publish: send });
if (answered.ok && answered.value.frame) send(answered.value.frame);
```

`accepted` is the revision the client last drew for this placement (none for a
new client). A frame (`SurfaceFrame` from `@arnilo/liveframe/surface`) carries
`placementId`, `revision` and the package `hash`, and either a `patch`, when the
client holds its base under the same package, or the whole `tree` with its
`manifest`. A skipped render answers no frame to a client that already holds the
tree, and the tree to one that is behind. `publish` gets each frame of an intent
(`pending`, then the result) only after it is stored; the call's answer then has
no frame left to send. On the client,
[`createTransport`](renderer.md#connect-a-surface-to-a-host) applies these
frames and sends `accepted` with each intent.

The session keeps nothing between calls: two replicas serialise on the store's
compare-and-set, and a lost compare is read again and retried, at most four
times, then `version-conflict` at `/key`. An intent never runs twice for that:
only the render and the write are retried, with the action's outcome laid over
the winner's statuses. Exactly-once dispatch across replicas is your `Store`'s
`claimIntent`; without it, two replicas that read one record can both dispatch
one intent, so `dispatch` must tolerate a repeat. A record that fails to revive,
or one for another placement or scope, raises `session-unrevivable` and the
surface renders afresh above `accepted`. An intent for a key with no record is
`not-found` at `/key` and runs nothing: the client loads the surface again. Call
`session.drop(key)` when you replace, delete or disable a placement.
`renderPlacement` and `handleIntent` stay public: the session is optional.

## Handle an intent

On the client, resolve `onIntent`'s promise after the answering frame has been
passed to the surface, or once a refusal or transport error is known. The surface
holds later emits until it settles and then sends them from the new tree
([renderer](renderer.md)), so a promise that resolves before the frame lands sends
a stale origin, and one that never settles holds every later emit.

`handleIntent` checks the intent against the `served` frame it came from. It then
checks confirmation for actions and calls `authorize` before any state write or dispatch.

For an action whose capability sets `confirm: true`, the renderer adds `confirmed: true`
to the origin after its confirmation hook approves. Send the whole origin. The
flag is a browser assertion that a caller can forge. To enforce server-side
approval, mint a short-lived token after your app approves the specific operation.
Pass it separately from the Liveframe intent and verify and consume it atomically
in `authorize`, bound to the viewer and the intent's context: placement, scope, offered
event and idempotency key.

Both callbacks get a third argument, the frozen `IntentContext`: the checked `origin`,
`placementId`, `scope`, `package` (`id`, `version`, `hash`), an action's offered `resultKey`, and
`idempotencyKey` when the origin has an `intentId`. It is read from your `served` record, never from
the post. A callback that takes two arguments still works.

```ts
const handled = await handleIntent({
  ...host,
  served,                     // exactly what you sent the client, at its revision
  origin, intent,             // what the client posted
  viewer: session.user,
  context: { locale: "en" },
  actions: actionsByPlacement.get("tasks"), // the statuses you stored last time
  authorize: async (intent, viewer, { placementId, scope, origin, idempotencyKey }) => {
    if ((await policy.allows(viewer, intent)) !== true) return false;
    if (!policy.requiresApproval(intent)) return true;
    return consumeApprovalToken(approvalToken, { viewer, placementId, scope, origin, intent, idempotencyKey });
  },
  dispatch: async (intent, viewer, { idempotencyKey }) => {
    const task = await claim(intent.args.id, viewer, idempotencyKey); // the same key on a retry of one emit
    return { ok: true, value: { owner: task.owner } }; // or { ok: false, reason: "Taken" }
  },
  publish: (frame) => { // optional: push hosts only; a skipped render is never published
    send(client, frame.patch ?? frame.served.tree);
    servedByPlacement.set("tasks", frame.served);
  },
});
if (handled.ok) {
  servedByPlacement.set("tasks", handled.value.served);
  actionsByPlacement.set("tasks", handled.value.actions);
} else if (handled.actions) {
  actionsByPlacement.set("tasks", handled.actions);
}
```

- **A stale intent is refused, never rewritten.** An origin from another revision is a
  `version-conflict`; refetch the surface. Nothing was written.
- **A confirm-required action needs `origin.confirmed: true`.** Without it, the host
  raises `intent-refused` (`unconfirmed`) before `authorize`. It records `refused`
  (`"Not confirmed"`) under the offered result key and re-renders when that slot has
  no recorded status. `irreversible` alone is a presentation flag.
- **`setState`** asks `authorize` first (a viewer who may not write gets the `served` frame back, nothing
  loaded or written, and an `intent-refused` event), then re-checks `{ ...storedState, [key]: value }` against
  the manifest (`invalid-prop` at `/value`), writes it, and renders it. With a store that implements
  `putStateIf`, the write is a compare-and-set against the state it read: when another writer got there
  first, it re-reads, re-applies the one key and tries again, at most four attempts, then returns
  `version-conflict` at `/state` with an `intent-refused` (`conflict`) event. Without the method it writes
  with `store.putState`, and two concurrent writes to one placement and scope can lose one of them. `setLocal`
  never reaches the host. Your `authorize` therefore sees both `action` and `setState` intents.
- **`authorize` fails closed.** `false`, a throw or a rejection records `refused` (`"Not allowed"`) for an
  action and runs nothing. Your policy's error text is never copied. The same refusal sent again, with the
  `actions` you stored, costs no store read, source read or render.
- **`dispatch`** runs as the viewer. A throw becomes `failed` with the fixed reason
  `"The action failed"`. A `value` reaches the widget only when the action's capability declares a `result`
  schema and the value fits it; otherwise it is dropped (or, when it does not fit, the action is `failed`).
- **Bound `dispatch` with `dispatchTimeoutMs`.** A positive integer of milliseconds, up to 2,147,483,647.
  A dispatch still unsettled by then is recorded `failed` (`"The action timed out"`), raises
  `action-failed` with `error: "TimeoutError"`, and the call re-renders and returns. The operation is not
  cancelled: it keeps running and its late result is ignored, so make it idempotent (honour the context's
  `idempotencyKey`). Without the option no timer is set.
- **A pending action is not run twice.** When the `actions` you pass in hold a `pending` entry under the
  action's result key, the call raises `intent-refused` (`busy`) before `authorize` and returns the `served`
  and `actions` you gave, untouched. Store the `actions` each call returns: a settled key runs again.
- **Pending needs a `publish`.** With `publish`, the widget first gets a `pending` frame; without it nobody
  could see one, so none is rendered. A request/response host uses the returned `served`; a push host uses
  `publish`. Use one or the other to avoid sending a frame twice.
- **Resolve a selection as the viewer.** An argument built with `selectionSchema` arrives as
  `{ mode, keys }`, re-checked against the capability: `include` names the rows, `exclude` means every row of
  *your* collection except those. The library never expands it and gives it no authority, so `dispatch`
  resolves it against what the viewer may see and act on, and an `exclude` never reaches rows the viewer
  cannot.
- **Verify every handle with `verifyHandle`.** When an action's capability `args` declare a handle form, the
  call runs `verifyHandle(handle, viewer, context)` once for each handle in the arguments, after the busy check
  and before `authorize`: `verifyHandle: (handle, viewer) => issuedTo(handle.$handle, viewer)`. Return `true`
  only for a token your app issued to this viewer, from a source answer or an upload. A handle in an intent is
  the viewer's word: widget code can write one, and an upload's handle is filled in by the browser. Anything
  but `true`, a throw included, raises `intent-refused` (`handle`) and records `refused` (`"Not allowed"`);
  nothing is authorised or dispatched. Without `verifyHandle`, every such action is refused. Actions without a
  handle argument never call it.
- **An offered action that fails the check** (changed arguments, a forged `resultKey`, or a `bind` / `fromLocal` value outside the capability's `args` schema) is recorded
  `refused` under the key *your tree* offered, and the surface re-renders. If that key already has a recorded
  status, the call returns the supplied frame and actions without rendering.
- **At most 64 results.** The oldest settled ones make room; if all 64 are `pending`, the call fails with
  `limit-exceeded` at `/actions` before `authorize` or `dispatch`. You decide when an entry expires by leaving
  it out of the next `actions`.
- **If the re-render fails** the call returns its errors (`ok: false`) and, when an action outcome or
  refusal was recorded, the updated `actions` alongside them (`handled.actions`); store `actions` so the
  outcome is not lost, and leave `served` unchanged.

## Coordinate placements

One widget's action can change what another widget shows (select a task in a list, and the detail
panel follows), with no widget-to-widget channel. Declare the shared data as a capability: a
`selection.current` **source** and a `selection.select` **action**. Both placements bind the source in their
manifests; the list offers the action. Your `dispatch` stores the selection; the detail widget reads it
through `resolve`, as the viewer, like any other source.

`dependents` answers the one question the library can: which placements read this source?

```ts
import { dependents, handleIntent, renderPlacement } from "@arnilo/liveframe/host";

const handled = await handleIntent({ ...host, served: servedByPlacement.get("list"), /* … */ });
if (handled.ok) {
  servedByPlacement.set("list", handled.value.served);
  // The action changed `selection.current`: re-render whoever reads it.
  const readers = [...servedByPlacement.values()]; // each Served carries `placementId` and `bound`
  for (const id of dependents(readers, { source: "selection.current" })) {
    const previous = servedByPlacement.get(id);
    const next = await renderPlacement({ ...host, placementId: id, catalogId, viewer, context, previous });
    if (next.ok && !next.value.skipped) {
      servedByPlacement.set(id, next.value.served);
      send(id, next.value.patch ?? next.value.served.tree);
    }
  }
}
```

- **`change.params` narrows the match.** `{ source: "task.read", params: { id: "7" } }` matches only
  placements whose bound call has equal params (canonical JSON: key order does not matter). Leave
  `params` out to match every use of the source.
- **It is a pure scan.** One pass over the `bound` entries each `Served` already holds (`Served.bound`), in
  input order, each id once: about 0.06 ms for 1,000 placements. There is no registry or subscription;
  you decide when to call it (after an action settles, on a message from your own bus) and what to do with
  the ids. Serialise the re-renders per placement like any other call.
- **Authority does not move.** The widgets still only read and offer what their manifests declare, and
  `resolve`, `authorize` and `dispatch` are yours. A skipped render (unchanged `renderKey`) makes
  re-rendering a placement that did not really change cheap.

## Render a page

A page of several placements costs one round of reads and one `resolve` call with `renderPlacements`:

```ts
import { renderPlacements } from "@arnilo/liveframe/host";

const page = await renderPlacements({ ...host, viewer: session.user }, placements.map((id) => ({
  placementId: id,
  catalogId: "acme.ui@1",
  scope: session.userId,
  context: { locale: "en" },
  previous: servedByPlacement.get(id),
})));
for (const [i, result] of page.entries()) {
  if (!result.ok || result.value.skipped) continue;
  servedByPlacement.set(placements[i], result.value.served);
  send(placements[i], result.value.patch ?? result.value.served.tree);
}
```

- **One request per placement, one result per request, in order.** A request takes `renderPlacement`'s
  per-placement arguments; the wiring and `viewer` are the page's. At most 64 requests: more fails every
  entry with `limit-exceeded` at `/requests`.
- **One round of reads.** With `Store.load`, the store answers every placement in one call; without it, each
  placement's reads start together. A request with its own `state` is read separately, as in `renderPlacement`.
- **One `resolve` call.** It receives every source call of the page, each with its `placementId` and an
  opaque `id` that is unique across the page, so two placements that bind the same alias get their own
  data. Answer by `id`: a resolver that answers by `alias` gets `failed` for every call of the page.
  Answers under an `id` the page did not ask for are ignored.
- **Each entry fails alone.** A placement that fails to load, read, render or validate is that entry's error.
  A `resolve` that rejects fails every call of the page, with no text copied, as it does for one render.
  A store that rejects (an I/O failure, not a typed refusal) rejects the call, as `renderPlacement` does.
- **Each `served` is what `renderPlacement` would return** for the same arguments, tree, key, patch and
  events included.
- **One runner call when the runner takes a batch.** A runner with `renderMany` (spec §7.5), such as
  `quickjsRunner()`, gets every placement the render cache (if any) did not answer as one batch; one without it
  gets a `render` per placement, as before. The host validates each tree itself either way.

### Render a layout page

A page layout can be a widget (spec §5, §11): a placement of a layout package whose tree holds slot nodes. Render
it like any placement, list its slots with `slotNames(tree, catalog)`, and render the placements you map to each
slot beside it. The layout names slots only; which placement fills which slot is yours. Draw one slot's placements
by `(order ?? 0, id)`: a placement's optional `order` is an integer from 0 to 2,147,483,647, and
`listPlacements` still sorts by id. Replacing the layout is a placement write to a new layout package: the next
render draws the new arrangement with no deployment, and each slotted placement keeps its stored state. See
[fill a layout's slots](renderer.md#fill-a-layouts-slots) and `examples/demo-host` (`?layout=page`).

### Link placements

One surface can drive another through the host: a selection in a queue opens a task in an inspector. Put `bind` on
the reader's placement, beside `params` (spec §7.4):

```ts
import { linked, renderPlacement } from "@arnilo/liveframe/host";

await store.putPlacement({
  id: "inspector",
  slot: "home.side",
  widget,
  params: {},
  bind: { taskId: { placement: "queue", state: "selectedId", default: null } },
});

// After a state write to "queue" (an accepted `setState`), render again the placements that read it.
for (const id of linked(placements, { placementId: "queue" }))
  await renderPlacement({ ...host, placementId: id, scope, viewer });
```

- **The host reads, the reader's schema decides.** `loadPlacement` reads the source's stored state in the reader's
  scope (one `getState` per distinct source, started with the package read), walks `state` through object
  members, and checks the merged params against the reader's params schema. A value that does not fit fails the
  load as `invalid-prop` at `/params/<key>`, like any params value.
- **No state is not an error.** A missing source placement, no stored state, or a path that yields nothing takes
  `default`; without one the key is left out and the schema decides whether that is allowed.
- **Up to 16 keys, never the placement's own state.** A key set in both `params` and `bind` is `invalid-document`
  at `/bind/<key>`; a binding to the placement itself is `invalid-document` at `/bind/<key>/placement`.
- **`linked` is a pure scan, like `dependents`.** It returns the ids of the placements whose `bind` reads a
  placement, in input order, each once. `renderKey` covers the resolved params, so a reader whose source value is
  unchanged is skipped. The browser holds no link between the two surfaces, and the reader gets no way to write
  the source's state. `examples/demo-host` binds a summary's `open` to the hello widget's `count`.

## Share a render across viewers

Many viewers of one placement often see the same thing: an operator board, a shared dashboard. Put a
`renderCache()` on the wiring and the widget runs once for all of them:

```ts
import { renderCache, renderPlacement } from "@arnilo/liveframe/host";

const host = { store, runner, installs, resolve, renderCache: renderCache({ maxEntries: 256 }) };
await renderPlacement({ ...host, placementId, catalogId, viewer: alice, context }); // runs the widget
await renderPlacement({ ...host, placementId, catalogId, viewer: bob, context }); // equal inputs: reuses it
```

- **Sharing is decided by the inputs, after each viewer's own reads.** Each call still loads, admits and
  resolves its sources as its viewer. Two calls share a render only when their `renderKey`s are equal
  (package, catalog id, params, state, resolved data, context and action statuses), under the same install
  object and the same `runOptions` limits and `debug`. Viewers whose data differs never share a tree.
- **Each viewer gets its own frame.** The shared tree body comes back with the caller's `surfaceId` and
  `revision`, a `render-shared` event, and a `patch` against that caller's own `previous`. The host's
  validator accepted the body once; each frame is checked again on its own fields only.
- **Concurrent callers wait for one render.** A call that arrives while the render is in flight takes its
  result. A failure is never kept: every caller of a failed render receives it, and the next call runs the
  widget again.
- **Bounded and in-process.** At most `maxEntries` renders, least recently used evicted first. Replacing
  `installs[catalogId]` with a new object starts afresh. The cache is not shared between processes.
- **Keep viewer-specific values in the inputs.** A widget sees only its inputs, so anything that must differ
  between viewers has to reach it through `data`, `context` or `params`. A shared render is faster than a fresh
  one, so response timing can tell a viewer that another viewer had equal inputs.

## What stays yours

The library never holds these, on purpose. The [security checklist](security-checklist.md) lists every duty, with what the library checks beside it.

- **Concurrency.** Serialise calls per placement and scope, or use
  [`createSession`](#several-replicas), which serialises them through your `ServedStore`'s
  compare-and-set. A stateless function
  cannot tell two callers holding the same stale `previous` apart. In a host with
  several processes, give your `Store` an atomic `putStateIf` (a conditional
  update in your database): then concurrent `setState` calls keep each other's
  keys. A store without it is safe only when one process writes each placement's
  state, which is what `fileStore()` assumes.
- **Placement writes.** Two editors who read one placement and both call `putPlacement` lose one update. Give
  each write a `revision` and use `putPlacementIf(next, current)` (spec §7.4): it writes only when the stored
  revision is still `current`, and resolves `false` otherwise, so the loser reads again. Both reference stores
  implement it, and `placementHistory` with it, which keeps each record a `putPlacementIf` replaced, newest first,
  for an audit or a [rollback](packages.md#integrity-versions-and-rollback). A store without the methods is safe
  only when your host serialises placement writes itself and keeps its own history. Check a custom store's
  history page with `validatePlacementHistory(id, page)` before you act on it. A revision grants nothing: who
  may write, and which earlier record to restore, is your approval.
- **Override scopes.** An override (spec §7.4, [overrides](packages.md#overrides-for-one-scope)) applies only
  when its scope is in the chain you pass to `loadPlacement`, or as `chain` to `renderPlacement`,
  `renderPlacements`, `handleIntent` and a session's `render` and `intent`. Build the chain on the server from the
  viewer's session, most general first; never take it from a widget or the browser. `Served` does not keep it, so
  pass the same chain to `handleIntent` that you rendered with. Writing an override, like writing a
  placement, is your approval, and `putOverrideIf` keeps two editors of one scope from losing an update.
- **Upgrades.** Before you move placements to a new widget version, run `classifyPackageChange` and then
  `rebasePlacement` for each placement, with its overrides and the placements bound to it
  ([upgrading](packages.md#checking-placements-against-the-new-version)). Write the ones that fit with
  `putPlacementIf` once you approve; "fits" is not approval.
- **Double submits.** Every emit carries a fresh `origin.intentId`. When your `Store` implements
  `claimIntent` (both reference stores do), `handleIntent` claims that id before `authorize`: the same post
  sent twice, in sequence or at once, dispatches once, and the duplicate gets back the `served` and `actions`
  you passed in with an `intent-refused` (`duplicate`) event. An origin without `intentId` is then refused,
  so forward the whole origin. In your own store, `claimIntent` is an atomic insert-if-absent keyed by
  placement, scope and id. The reference stores keep claims for the newest revision only, and refuse a claim at
  an older revision, also as `duplicate`. So keep served revisions as long as your `Store` keeps claims. A host
  with claims on disk (`fileStore`) and its `ServedStore` in memory starts its revisions at 1 again after a
  restart, and every intent is then refused until the revision passes the stored one. When you drop a replaced
  placement's `served`, start its next revision above the old one (`accepted` on the next render). The claim is
  also per revision: the same id posted with its origin moved to a newer revision is claimed afresh and
  dispatched again, so only the `idempotencyKey` below, which leaves the revision out, holds across revisions.
  This is at most once, not exactly once: if your process dies between the claim and
  `dispatch`, the retry is a duplicate and the user acts again. An operation with external effects should
  still honour the context's `idempotencyKey`: the SHA-256 of placement, scope, package hash, node, event
  and intent id, so a retry of one emit gets the same key and the next emit a new one. It holds no viewer:
  where one scope is shared between viewers, combine it with your own subject before you store a result
  under it. A store without `claimIntent` behaves as before: nothing stops the same
  action arriving twice, so make `dispatch` idempotent or de-duplicate on your side.
- **`served` is trusted.** `handleIntent` checks an intent against the frame you hand back and, for an
  action, reads no store before `authorize` unless you give `admit`. When you replace, delete or disable a placement, drop its
  `served` (and revoke what it offered) so a stale tab cannot act on the old tree.
- **Read de-duplication.** `renderPlacements` hands a page's reads to `resolve` in one call, but two
  placements that read the same source still make two calls in it: de-duplicate them there.
- **The wire, the viewer's session, identity, tenancy, approval.** `createSession` and `createTransport` are
  helpers over data you carry: you choose the protocol and encoding, build each session key from the viewer's
  session, and own the `ServedStore` behind it. Approval includes pinning: put the approved package's
  `hash` on each placement's `widget.hash`, so `renderPlacement` refuses a package swapped under the same
  `id@version` (`hash-mismatch` at `/widget/hash`) before any runner call. Revocation goes in
  [`admit`](#admit-packages).
- **Caching beyond `renderKey`.** A `verified` cache hit still reads the stored
  records and compares the package record with the cached frozen copy, and a
  [shared render](#share-a-render-across-viewers) still loads, resolves and hashes the
  inputs per viewer; for a very hot path, cache the `Served`.

## Events

`onEvent` receives frozen objects: `render-skipped`, `render-shared`, `state-reset`, `state-migrated`, `source-failed`
(with `reason` `unauthorized`, `unavailable`, `stale`, `failed` or `invalid-result`), `source-pending`,
`tree-rejected`, `load-failed` and `render-failed`, and from `handleIntent` `intent-refused`
(with `reason` `stale`, `not-offered`, `unconfirmed`, `duplicate`, `busy`, `handle`, `unauthorized`, `invalid-state`, `limit` or `conflict`),
`action-failed` and `publish-failed`. They carry ids, kinds, reasons
and `LiveframeError`s, never source data, so never a handle token. Default render failure diagnostics omit thrown widget text. A handler
that throws or rejects is contained, and nothing is built when you pass none.
Ignore a `type` you do not know, or an `intent-refused` `reason` you do not know: either set may grow in a
minor release.

Prove your endpoint with `hostSuite()` from `@arnilo/liveframe/conformance`: it posts the refusals above
through your own transport and session lookup, and checks that nothing was dispatched
([conformance guide](conformance.md#prove-your-intent-endpoint)). A minor release may add a case.

For a private diagnostic session, set `runOptions: { debug: true }` on `renderPlacement` or `handleIntent`.
The render failure and its `onEvent` notification can then include up to 1,000 characters of untrusted
exception text in `error.debug`. That text may contain state, params, source data or action values.
Keep debug off for client responses and shared logs. See [Runners and preview](spec.md#75-runners-and-preview).
