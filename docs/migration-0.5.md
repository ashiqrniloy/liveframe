# Migrating to 0.5.0

0.5.0 was released on 2026-12-22. Under the [compatibility policy](compatibility.md#the-050-gate), this minor may break the public API, but no stored document. Every break is registered against the 0.4.1 baseline and gets a heading below with a before, an after, a sample that CI parses, and an adopter checklist. The [adopter notes](adopters-0.5.md) map each request to the API that answers it and that API's limit.

## Checking and migrating stored documents

Before an upgrade, check what you have stored against the catalog and capabilities you will install. A failure names the file, the pointer and, for a registered break, the heading below that fixes it:

```sh
liveframe check ./data --catalog catalog.json --capabilities capabilities.json
```

When a heading below names a record migration, preview it and then apply it:

```sh
liveframe migrate ./data --to 0.5.0 --catalog catalog.json --capabilities capabilities.json
liveframe migrate ./data --to 0.5.0 --catalog catalog.json --capabilities capabilities.json --write
```

The first command changes nothing and exits 1 when there is work. The second validates every rewritten document before it writes any of them, then checks the directory. Packages are never rewritten: repack them. No record migration is registered, so both commands print "nothing to migrate". A host that stores records in its own database applies the same functions:

```ts
import type { Json } from "@arnilo/liveframe";
import { recordMigrations } from "@arnilo/liveframe/store";

declare const format: string; // the record's format, such as "liveframe-theme/1" or "placement"
declare const doc: Json;
let current = doc;
for (const migration of recordMigrations) {
  if (migration.format === format) current = migration.migrate(current) ?? current;
}
```

## Breaking changes

Each break registered against the 0.4.1 baselines has a heading below. Plain additions are listed in the [changelog](../CHANGELOG.md).

### Capture blocks requests off the preview page's origin

Before: `capture()`, `liveframe preview capture` and the `capture_preview` tool
let a captured page fetch from any host.

After: the reference Playwright backend aborts every request, subframe and
WebSocket connection that leaves the preview page's origin, and blocks service
workers, so a draft cannot use capture to reach your network. Nothing about the
call changes, but a preview page that loads images, fonts or scripts from another
host now captures them broken. List each host the page must reach:

```sh
liveframe preview capture http://localhost:3000/preview --out captures --allow-host cdn.example.com,*.img.example.com
```

Adopter checklist:

- [ ] For each preview page that loads from another host, list that host with
  `--allow-host`, `allowHosts` on `capture()`, or `captureAllowHosts` in a
  `liveframe mcp` config or `createAuthoring()`.
- [ ] Make a custom `CaptureBackend` refuse what
  `captureRequestAllowed(url, request, allowHosts)` refuses; it now receives
  `open(url, { allowHosts })`.

### liveframe mcp needs a runner or trustDrafts

Before: a `liveframe mcp` config with no `runner` started, ran agent-written
drafts in `workerRunner()` with the server's permissions, and said so only on
stderr.

```ts
import type { AuthoringConfig } from "@arnilo/liveframe/preview";

declare const catalog: unknown;
declare const capabilities: unknown;

export default { catalog, capabilities } satisfies AuthoringConfig;
```

After: that config exits 2 with `invalid-document` at `/runner`, naming both
options, before any runner starts. Name the runner production uses, or say
that you trust the agent with this process's permissions. Only exactly `true`
counts.

```ts
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";

declare const catalog: unknown;
declare const capabilities: unknown;

export default { catalog, capabilities, runner: await quickjsRunner() } satisfies AuthoringConfig;
// or, for an agent you trust:
// export default { catalog, capabilities, trustDrafts: true } satisfies AuthoringConfig;
```

`createAuthoring()` is unchanged: its `runner` was already required.

Adopter checklist:

- [ ] Give every `liveframe mcp` config a `runner`, or `trustDrafts: true` if
  the agent may run code with the server's permissions.
- [ ] Use the same runner in the config as in production.

### A confirm-required action needs `confirm`

Before: a surface mounted without a `confirm` hook sent an action whose
capability sets `confirm: true` straight to `onIntent`, with no prompt, and
applied its compound `local` writes.

```tsx
<Surface {...props} onIntent={send} />
```

After: that emit sends nothing and writes nothing. `onEvent` receives
`{ type: "emit-rejected", nodeId, event, reason: "no-confirm" }`. Pass `confirm`
to every surface (`<Surface>`, `mount()` in `/dom`, or `createSurfaceCore`) that
can offer such an action. After approval the origin carries `confirmed: true`,
and every origin now carries a fresh `intentId`. `irreversible: true` alone still
gates nothing.

```tsx
<Surface {...props} onIntent={send} confirm={(intent, meta) => ask(intent, meta.irreversible)} />
```

Adopter checklist:

- [ ] Pass `confirm` to every surface whose capabilities hold an action with
  `confirm: true`, or remove `confirm: true` from actions that need no prompt.
- [ ] Send the whole origin to the host, `intentId` and `confirmed` included; a
  transport that rebuilds it from four fields drops them.
- [ ] Watch `onEvent` for `emit-rejected` with reason `no-confirm` in development.

### The host refuses an unconfirmed action

Before: an offered action with `confirm: true` could reach `authorize` without
confirmation in its origin.

After: `handleIntent` checks the offer, then requires `origin.confirmed === true`
for a confirm-required action. A missing flag raises `intent-refused` with reason
`unconfirmed` before `authorize` or `dispatch`. Forward the whole renderer origin
in the request body.

When your store implements `claimIntent` (`memoryStore` and `fileStore` do),
`handleIntent` also refuses any origin without `intentId`, for `setState` as
for an action: `invalid-prop` at `/origin/intentId`. A 0.4 client still
running during a rolling upgrade, or server code that builds its own origins,
sends none and is refused.

```ts
import type { Intent, IntentOrigin } from "@arnilo/liveframe";

function intentBody(intent: Intent, origin: IntentOrigin): string {
  return JSON.stringify({ intent, origin });
}
```

Adopter checklist:

- [ ] Upgrade the host and its clients together.
- [ ] With a claiming store, give every origin your own code builds a fresh
  `intentId` (16 to 64 characters of `[A-Za-z0-9_-]`), tests included.
- [ ] Forward the original renderer origin on approval. Use the full origin in
  test fixtures for approved actions and check for `unconfirmed` in host telemetry.
- [ ] Keep any server-side approval checks in `authorize`. [Host example](host.md#handle-an-intent).

### A pending action refuses a second run

Before: an action whose result key was already `pending` in the `actions` you
passed in ran again, and its new `pending` entry replaced the first.

After: `handleIntent` raises `intent-refused` with reason `busy` before
`authorize` or `dispatch`, and returns the `served` and `actions` you passed in,
with the pending entry unchanged. Only a host that stores the map published by
the `pending` frame sees this; a host that serialises calls per placement and
stores each returned `actions` is unaffected.

```ts
const handled = await handleIntent({ ...host, served, origin, intent, viewer, context, actions, authorize, dispatch });
if (handled.ok) actions = handled.value.actions; // a settled key can run again
```

Adopter checklist:

- [ ] Store the `actions` every call returns, including after a failed dispatch.
- [ ] Handle `busy` if you switch on refusal reasons.
- [ ] Do not leave an entry `pending` after a crash: drop it from the next `actions`, or pass
  `dispatchTimeoutMs` so a hung dispatch settles as `failed`.

### Emits are sent one at a time

Before: every emit called `onIntent` at once. Two fast emits from one revision
raced, and after the first changed state the host refused the second as stale.

After: while the promise an `onIntent` call returned is pending, the surface
holds the next host emits, in order (up to `emitQueue`, default 16). When that
promise settles, it sends the next held emit with the tree it has accepted by
then: the new `revision`, the same `intentId` and `confirmed`. It sends it only
if the same node still offers an equal intent for that event. Otherwise it drops
the emit and reports `emit-dropped` (`not-offered`, `surface-replaced`,
`queue-full` or `unmounted`). Confirmation and `local` writes still happen when
the user acts. An `onIntent` that returns no promise is unaffected. On a bare
core, `emitQueue: 0` sends every emit at once, as before.

```ts
const onIntent = async (intent: Intent, origin: IntentOrigin) => {
  const frame = await post("/intent", { intent, origin });
  surface.update(frame); // accept the answer before the promise resolves
};
```

Adopter checklist:

- [ ] Resolve `onIntent`'s promise after the answering frame has been passed to the surface.
- [ ] Resolve or reject it on a refusal or transport error too, or the queue waits.
- [ ] Handle `emit-dropped` if you log surface events.

### The renderer suites need a queue fixture

Before: `rendererBrowserSuite()` and `domRendererBrowserSuite()` checked no part
of the intent boundary, and `BrowserFixtures` had no field for it.

After: both suites run four more cases. `held_emit_is_sent_at_the_newer_revision`
always runs and needs the new `queue` fixture: `{ tree, act(page), intents }`,
where `act` raises one host intent. Without it the case fails with "Missing queue
fixture". `confirm_required_action_without_confirm_raises_nothing` and
`approved_emit_carries_confirmed_and_an_intent_id` need a `confirmation` fixture
only when your capabilities mark an action `confirm: true`.
`debounced_event_sends_once` needs a `debounced` fixture only when a catalog
event declares `debounceMs`. `conformancePage()` and `domConformancePage()`
gain `configure(settings)` and `release()`, which the cases drive.

Keyboard shortcuts (LF-46) add four cases that always run and need a
`shortcuts` fixture, `{ tree, focus(page), input(page), conflict }` (see the
[conformance guide](conformance.md)). A shortcut fails closed when its node's
element has no `domId`, so the primitives that may carry `keys` put it on their
focusable element.

A case-insensitive live filter (LF-53) adds
`live_filter_ignores_case_without_a_host_intent`, which always runs and needs a
`filter` fixture, `{ tree, act(page), match(page), miss(page) }`: `tree` holds a
text field that writes a local string and rows whose `when` lowers both sides with
`$lower`, `act` types text in another case than the rows (and commits it, if your
field writes on blur), `match` locates a row that matches it and `miss` one that
does not. The case fails if `miss` is drawn, `match` is not, or an intent reaches
the host.

```ts
import type { BrowserFixtures } from "@arnilo/liveframe/conformance/react";

const save = (page: Page) => page.getByRole("button", { name: "Save" }).click();
export const fixtures: BrowserFixtures = {
  ...existing,
  queue: { tree, act: save, intents: [{ type: "action", name: "notes.save", args: {} }] },
};
```

Adopter checklist:

- [ ] Add a `queue` fixture whose `act` raises one host intent.
- [ ] If an action sets `confirm: true`, add a `confirmation` fixture that raises it.
- [ ] If an event declares `debounceMs`, add a `debounced` fixture that raises it several times inside the window.
- [ ] If you replace the page API, implement `configure` and `release`.
- [ ] Add a `shortcuts` fixture, and put `domId` on the focusable element of each primitive that may carry `keys`.
- [ ] Add a `filter` fixture: a text field writing local text, and rows gated on `$lower` of both sides.

### A skipped render returns no patch

Before: `renderPlacement` resolved a `Served` that carried the call's `patch`,
`reset` and `migrated`. A skipped render returned `previous` itself, with the
`patch` of the render that produced it, so a host that forgot to compare
`result.value !== previous` resent a patch the client had already applied. The
manifest a client needs to draw a whole tree had to be looked up by hash.

After: `renderPlacement` resolves a `Rendered`. A skipped render is
`{ served: previous, skipped: true }` and nothing else; a render that ran is
`{ served, skipped: false, patch?, reset?, migrated? }`. `Served` no longer has
`patch`, `reset` or `migrated`, and gains `manifest`, the verified package's
frozen manifest. `handleIntent` returns `{ served, actions, patch? }`, and
`publish` receives a `Rendered` (always `skipped: false`); a render that changed
nothing is not published.

```ts
// Before (0.4):
// if (result.ok && result.value !== previous) {
//   servedByPlacement.set(placementId, result.value);
//   send(client, result.value.patch ?? result.value.tree, manifestByHash.get(result.value.package.hash));
// }

// After (0.5)
const result = await renderPlacement({ ...host, placementId, catalogId, scope, viewer, context, previous });
if (result.ok && !result.value.skipped) {
  servedByPlacement.set(placementId, result.value.served);
  send(client, result.value.patch ?? result.value.served.tree, result.value.served.manifest);
}
```

Adopter checklist:

- [ ] Store `result.value.served` where you stored `result.value`, and hand it back as `previous` and `served`.
- [ ] Replace the `result.value !== previous` check with `result.value.skipped`.
- [ ] Read `patch`, `reset` and `migrated` from the `Rendered`, `handled.value.patch` from `handleIntent`, and
  `frame.patch` and `frame.served` in `publish`.
- [ ] Drop any `hash → manifest` lookup: use `served.manifest`.
- [ ] If you persist `Served` fields, stop persisting `patch`, `reset` and `migrated`.

### `listPlacements` returns a page

Before: `Store.listPlacements()` resolved every placement as a `Placement[]`
sorted by id, with no filter and no way to page, so a store with many
placements read them all.

After: `listPlacements(query?)` takes `{ slot?, cursor?, limit? }` and resolves
a `Page<Placement>`, `{ items, next? }`, still sorted by id. `slot` filters by
exact name, `limit` is an integer from 1 to 1,000, and `next` is an opaque
cursor present only when more remain. A bad `limit` or `cursor` rejects with
`invalid-document` at `/limit` or `/cursor`. With no query, every placement is
one page. `Store` also gains the optional `listPackages`, `listVersions` and
`deletePackage` (a store without them is still a `Store`).

```ts
import { memoryStore } from "@arnilo/liveframe/store";

const store = memoryStore();

// Before (0.4):
// const placements = await store.listPlacements();

// After (0.5)
const placements = (await store.listPlacements()).items;
const main = await store.listPlacements({ slot: "home.main", limit: 50 });
```

Adopter checklist:

- [ ] Read `(await store.listPlacements()).items` where you read the array; a custom store returns `{ items, next? }`.
- [ ] In a custom store, accept `{ slot?, cursor?, limit? }`, page by the last id returned rather than an offset, and
  run `storeSuite()` again: it now covers paging, the slot filter and the bounds.
- [ ] Where you list a slot's placements, pass `slot` and follow `next` instead of filtering every placement.

### streamElements: push reports a change, take builds the tree

Before: `ElementStream.push(chunk)` returned a new `Result<UiTree>` each time the
nodes completed so far changed, and `undefined` when they did not. It built a
whole tree per change, about one per closed node, whether or not the host drew
it.

After: `push(chunk)` builds no tree. It returns `Result<{ changed }>`, where
`changed` is true when the nodes that can be drawn changed since the last
`take()`; a malformed document or a reached limit is the failure, from then on,
as before. The new `take()` builds the tree of the nodes completed so far,
numbered one above the last taken tree (the first is `revision + 1`), or returns
`undefined` when nothing changed, nothing can be drawn yet, or the stream
failed. `end()` is unchanged. After a successful `end()`, one more `take()`
returns the final tree when it differs from the last taken one. A take after
every push gives exactly the trees the 0.4 `push` returned. Each take after the
first also carries `patch`, the patch from the last taken tree, so a host that
sent `diffTrees(previous, next)` sends `frame.patch` instead, and the tree when a
take has no patch.

```ts
import { streamElements } from "@arnilo/liveframe/sdk";

const stream = streamElements({ validator, surfaceId: "chat-42" });

// Before (0.4):
// for await (const chunk of llm) {
//   const next = stream.push(chunk);
//   if (!next) continue;
//   if (!next.ok) break;
//   draw(next.value);
// }

// After (0.5)
for await (const chunk of llm) {
  const pushed = stream.push(chunk);
  if (!pushed.ok) break;
  if (pushed.value.changed && frameIsDue()) {
    const frame = stream.take();
    if (frame) draw(frame.tree);
  }
}
if (stream.end().ok) {
  const final = stream.take();
  if (final) draw(final.tree);
}
```

Adopter checklist:

- [ ] Replace `stream.push(chunk)?.ok` and `next.value` with `stream.push(chunk).ok` and `stream.take()?.tree`.
- [ ] Take at the rate you draw or send, such as once per frame, not after every push.
- [ ] After `end()`, call `take()` once more instead of sending `end()`'s tree whole, so the last update can be a patch.
- [ ] If you counted trees by `push` results, count `take()` results.
- [ ] Send `frame.patch` where you called `diffTrees` on the last sent tree, and `frame.tree` when `patch` is absent.

### implement: declare portal use

Before: every `/react` implementation received `portal`, the surface's scoped
overlay container. A hydrating `<Surface>` drew the whole tree twice: once with
`portal` undefined, to match the server's markup, and again after mount with
`portal` set. A 679-node surface made 1,358 implementation renders.

After: only an implementation declared with `implement(definition, Component,
{ portal: true })` receives `portal`, typed by the new `PortalProps`. Every
other implementation's props have no `portal`, so reading it no longer
compiles; collection `items` carry none either. A hydrating `<Surface>` draws
each implementation once, as the server did, and after mount draws again only
the declared ones, with `portal` set. A client mount that does not hydrate is
unchanged: each implementation draws once, declared ones with `portal` already
set. `/dom`'s `implement` and its `node.portal` do not change.

```tsx
import { implement, type PortalProps } from "@arnilo/liveframe/react";

// Before (0.4): every implementation received `portal`.
// implement(Popover, ({ props, slot, children, portal }) => (
//   <Aria.Popover {...(portal ? { UNSTABLE_portalContainer: portal } : {})}>{children}</Aria.Popover>
// ));

// After (0.5): declare it where you draw into it.
implement(
  Popover,
  ({ props, slot, children, portal }) => (
    <Aria.Popover {...(portal ? { UNSTABLE_portalContainer: portal } : {})} className={slot("content")}>
      {children}
    </Aria.Popover>
  ),
  { portal: true },
);

// A component declared on its own takes `PortalProps`.
function DialogView({ portal, children }: PortalProps<typeof Dialog>) {
  return portal ? createPortal(<div role="dialog">{children}</div>, portal) : null;
}
implement(Dialog, DialogView, { portal: true });
```

Adopter checklist:

- [ ] Find every implementation that reads `portal` (the compiler now lists them) and pass `{ portal: true }` as `implement`'s third argument.
- [ ] Type a component written apart from its `implement` call as `PortalProps<typeof Definition>` instead of `ImplementationProps`.
- [ ] Remove `portal` from implementations whose overlays use the top layer, or that never draw an overlay.
- [ ] A wrapper that rebuilds bindings from another binding (a test harness that counts renders) must keep the declaration.
- [ ] Count on one draw per implementation during hydration: an implementation that relied on a second draw after mount to read the DOM should read it in an effect.

### Overlay responsive values follow the surface

Before: the portal container was its own query container, a viewport-sized box,
so a responsive value inside an overlay followed the **window** width. A dialog
in a 400px preview cell of a 1,400px window drew its widest value.

After: the portal keeps its fixed, viewport-sized box for positioning but is no
longer a query container. For a responsive tree the renderer observes the
surface wrapper with one `ResizeObserver` and writes the breakpoints it reaches
to `data-lf-bp` on the portal; the design-system sheet repeats the responsive
values for portal content keyed by that attribute. Overlay content now draws
what the surface's own content draws. A `container: "inline"` node inside an
overlay still resolves its descendants against its own width. Nothing in the
tree, the catalog or the design system changes; regenerate the design-system
sheet with 0.5.0's `designSystemCss`.

```ts
import { designSystemCss } from "@arnilo/liveframe/css";

// The 0.5.0 sheet holds the portal copy of the responsive values.
const sheet = designSystemCss(system, { catalog, registry: {} });
```

Adopter checklist:

- [ ] Regenerate design-system sheets with 0.5.0, and load them where the surface draws.
- [ ] Check overlays whose responsive values were tuned to the window width: they now follow the surface's width.
- [ ] If you draw a portal container yourself instead of using `<Surface>` or `mount`, drop `lf_container` from it and write `data-lf-bp` from the wrapper's width.

### Runners pass libraries to a template package

Before: a template package could not depend on a library, so a runner rendered
a template from the package alone, and `runnerSuite()` checked libraries only
for code packages.

After: a template package may pin template libraries and `$use` their exported
components as `<libraryId>/<Component>` ([template libraries](packages.md#share-template-components-between-widgets)).
A runner that renders template packages hands the libraries the host supplies
in `options.libraries` (as `loadPlacement` returns them) to
`renderTemplatePackage`, after checking each pin as for a code package. The
reference runners and the QuickJS runner do. `runnerSuite()` runs three more
`runner_loads_libraries` probes of kind `template`, so a runner that renders
templates without its libraries fails them with `not-found`.

```ts
import { renderTemplatePackage } from "@arnilo/liveframe/runner-kit";

const tree = renderTemplatePackage(pkg.template, inputs, {
  ...options,
  manifest: pkg.manifest,
  libraries: verifiedLibraries,
});
```

Adopter checklist:

- [ ] Pass `options.libraries` to `renderTemplatePackage` when your runner renders a template package.
- [ ] Check each pin's hash before rendering, as for a code package's libraries.

## Other changes to check

These are not registered breaks, but code that relied on the old behaviour notices them:

- **An implementation's empty `style` and `events` are shared and frozen.** Every node without style receives one
  frozen empty `style`, and every node without events one frozen empty `events`, in `/react`, `/dom` and on a bare
  `NodeContext`; event metas are shared too, as are the `emit` of a node without events and the `resource` of a
  kind without a handle prop, which behave as before. Values are unchanged. An implementation that assigned into
  `style` (for example `style.width = "100%"`) now throws `TypeError` in strict mode: spread it into a new object
  instead (`{ ...style, width: "100%" }`). `props`, `style` and `events` were always meant read-only
  ([implementations](renderer.md#write-primitive-implementations)).

- **`data-lf-motion` arrives a frame or two after the first tree.** The adapters used to set the mark in the first
  commit, after reading the wrapper's computed style, which styled the whole new tree inside that commit. They now
  set it in an animation frame once a frame has styled the first tree, and read no style in the first commit. A
  revision drawn before the mark plays no enter motion, as the first tree never did. A test that reads the mark
  synchronously after mounting waits for it instead ([motion](renderer.md#enter-exit-and-reorder-motion)).

- **`<Surface>` mounts one component fewer per node.** The pass-through component between a node's error boundary
  and its implementation is gone: an implementation that declares no portal is drawn directly, with the node's item
  as its props. Props and markup are unchanged. In a development build React freezes an element's props, so an item
  a parent reads from `items` is frozen there too; code that wrote into one copies it instead. A test that looked
  for the pass-through in React DevTools or a test renderer's tree finds the implementation under the boundary.

- **`render()` returns a deeply frozen tree.** A successful `render()`, template build or reference runner render
  freezes the tree it returns, including arrays and objects a widget passed as props, and the host no longer walks
  it again at R9 (LF-31). A widget that keeps a prop container and changes it after returning, for example a
  module-level array it refills on the next render, now throws `TypeError`: build a new container per render.
  Code that edited a rendered tree in place builds a changed copy, or a patch, instead
  ([spec §7.2](spec.md#72-the-sdk)).
- **`starter.ui@2` declares its icon names.** Its `icon.name`, `button.icon` and `menuItem.icon` take only the
  eleven names its glyphs draw (`vocabulary.icons`: `check`, `close`, `plus`, `minus`, `alert`, `info`, `search`,
  `chevron-down`, `chevron-right`, `arrow-right`, `refresh`); any other name is `invalid-prop` at the prop, where
  `starter.ui@1`, which keeps every prop type it had, draws a `◇` placeholder. An app that drew its own names through the starter
  and moves to `@2` builds its own catalog from `catalog.v2.json` with its own `catalogId`, lists its names in
  `vocabulary.icons`, binds its icon registry in the `icon`, `button` and `menuItem` implementations, and
  regenerates `ui.gen.ts` ([icon strings](spec.md#5-component-definitions)).
- **`SourceCall` gains `id` and `placementId`.** `resolve` answers under each call's `id`. For `renderPlacement`,
  `id` equals `alias`, so a resolver keyed by `alias` keeps working. Under `renderPlacements`, `id` is unique within
  the page and a resolver keyed by `alias` gets every call `failed`: answer by `id`
  ([render a page](host.md#render-a-page)). Code that builds a `SourceCall` itself, such as a test fake, adds both
  fields.
- **`fileStore` lists by the ids its file names encode.** A placement file whose record id is not the one its name
  encodes now fails `listPlacements` with `invalid-document` when the page reaches it, where 0.4 listed the record's
  own id; the new `listPackages` and `listVersions` hold package files to the same rule. `fileStore` always writes
  matching names, so only a file copied or renamed by hand is affected: delete it and put the record again
  ([package guide](packages.md)).
- **`TreeIntent` gains `navigate`.** A tree's event may now hold `{ type: "navigate", to }`, which the renderer
  hands to the app's `onNavigate` and never to `onIntent` ([navigate with the app's router](renderer.md#navigate-with-the-apps-router)). Code
  that narrows a `TreeIntent` by ruling out `setLocal` alone, such as
  `intent.type === "setLocal" ? … : intent.key`, no longer compiles: rule out `"navigate"` too. `EventMeta.type`
  and `Events<D>` gain `"navigate"` in the same way, and every event prop of a generated `ui.gen.ts`, the starter's
  `./ui` included, accepts `navigate(to)`. `Intent`, the type `onIntent` and the host receive, is unchanged.
- **`LanguageSchema` gains the `handle` form.** A schema may now be `{ type: "handle", resource, of? }` ([handles](formats.md#resources-and-handles)). Code that walks a language schema with a `switch` over `schema.type` ending in an exhaustive `never` check no longer compiles: add a case for `"handle"`, whose value is a closed `{ $handle, of }` object. No stored document changes: a 0.4.x validator rejects a document that uses the form.
- **An event's `carries` gains `{ handle: "file" }`.** Code that walks `Definition["events"][string]["carries"]`
  by ruling out each object form, such as `"object" in carries ? … : "selection" in carries ? … : carries.array`,
  no longer compiles: test `"handle" in carries` too ([upload a file](renderer.md#upload-a-file-through-the-app)).
  The `intent-refused` reason gains `handle`, raised only for an action whose capability `args` declare a handle
  form, so a 0.4 app sees it only once it declares one; such an app passes `verifyHandle` to `handleIntent`.
- **`SurfaceEvent` gains `intent-failed`.** When the host's `onIntent` throws or its promise rejects, `onEvent`
  receives `{ type: "intent-failed", nodeId, event }`, which carries neither the intent nor the error. A `switch`
  over `event.type` that ends in an exhaustive `never` check no longer compiles: add a case for it. The
  `emit-rejected` reason gains `no-confirm` ([a confirm-required action needs `confirm`](#a-confirm-required-action-needs-confirm)).
- **The starter gains `dataTable`, `meter` and `upload`.** Both `starter.ui@1` and `starter.ui@2` add the three
  kinds as a minor catalog change, so stored trees stay valid. A custom design system for a starter catalog needs a
  `rest` recipe for each of their slots, `dataTable.*.{root,viewport,column,resizer,row,cell,check,status}`,
  `meter.*.{root,label,output,track,fill}` and `upload.*.{root,trigger,hint,status}`, and a `focus` overlay on a
  slot of `dataTable` and of `upload`, which raise events; until then `validateDesignSystem` reports each missing key
  as `incomplete-design-system`. A host that serves `styles()` or `primitiveCss` needs nothing more; one that copied
  the 0.4 sheet adds the new rules (see the starter's README).
- **`alternate` is a library state.** It styles even rows (`:nth-child(even)` on the kind's root) and sits directly
  after `rest`. A catalog whose `vocabulary.states` lists its own `alternate` is now `invalid-document`: rename
  that state, and the recipe keys that name it, before upgrading, then run `liveframe check` on the stored catalogs
  and design systems ([styling](styling.md)).
- **`@arnilo/liveframe-starter`'s React peers are now optional.** Because `@arnilo/liveframe-starter/dom` runs without
  React, `react`, `react-dom`, `react-aria-components` and `@internationalized/date` are marked optional in
  `peerDependenciesMeta`. The root `@arnilo/liveframe-starter` entry still needs all four: a host that imports the
  root React implementations and relied on its package manager to auto-install required peer dependencies now lists
  `react`, `react-dom`, `react-aria-components` and `@internationalized/date` in its own dependencies.
