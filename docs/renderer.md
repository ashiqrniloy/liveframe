# Render validated trees with React

`@arnilo/liveframe/react` draws a UI tree with your app's primitive implementations.
It ships no primitives, behaviour library or visual style. Widget code runs on the
backend; the browser receives JSON trees and intent data. Use React and React DOM
matching the package's peer requirements (`^19.0.0`).

Your host supplies a catalog, implementations for every kind, the widget's manifest
and app capabilities, and theme/design-system CSS. Read [the model](model.md) for
ownership and [styling](styling.md) for generating and loading the three sheets.

Use the [conformance guide](conformance.md) to test your implementations with
server and browser cases, including the app-owned page and required fixtures.

## Build a renderer and mount a surface

This example uses your app's `vocabulary.json`, the token vocabulary shared by its
catalog and design systems (see [styling](styling.md)). The remaining documents are
small enough to show in full. In a real host, load the installed catalog,
capabilities and manifest, and receive `tree` from your backend. The literal tree
here shows the wire format without running a widget in the browser.

```tsx
import {
  type Catalog,
  compileValidator,
  defineComponent,
  type Intent,
  type IntentOrigin,
  obj,
  str,
  type UiTree,
} from "@arnilo/liveframe";
import { createRenderer, implement } from "@arnilo/liveframe/react";
import vocabulary from "./vocabulary.json" with { type: "json" };

export const button = defineComponent({
  kind: "button",
  description: "Requests an operation.",
  props: obj({ label: str({ maxLength: 80 }) }),
  children: "none",
  variants: ["default"],
  defaultVariant: "default",
  slots: ["root", "label"],
  events: { onPress: { carries: "none", description: "Pressed." } },
  styleProps: [],
  a11y: { role: "button", name: "label" },
});
export const catalog = {
  format: "liveframe-catalog/1",
  catalogId: "acme.ui@1",
  description: "App primitives.",
  vocabulary,
  definitions: [button],
} as const satisfies Catalog;
export const capabilities = {
  format: "liveframe-capabilities/1",
  sources: {},
  actions: { "tasks.claim": { description: "Claim a task.", args: obj({ id: str({ maxLength: 128 }) }) } },
};
export const manifest = {
  format: "liveframe-manifest/1",
  id: "claim",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({}),
  context: obj({}),
  initialState: {},
  sources: {},
  actions: ["tasks.claim"],
};

const Button = implement(button, ({ props, slot, style, emit }) => (
  <button type="button" className={slot("root")} style={style} onClick={() => emit("onPress")}>
    <span className={slot("label")}>{props.label}</span>
  </button>
));
const { Surface } = createRenderer({ catalog, implementations: [Button] });
export const validator = compileValidator({ catalog, capabilities, manifest });
export const tree: UiTree = {
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "claim-panel",
  revision: 1,
  root: {
    id: "root",
    kind: "button",
    props: { label: "Claim" },
    events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } },
  },
};
export const identity = { id: "acme", version: "1.0.0" };

export function GuideSurface({
  tree,
  onIntent,
}: {
  tree: unknown;
  onIntent: (intent: Intent, origin: IntentOrigin) => void;
}) {
  return (
    <Surface
      tree={tree}
      validator={validator}
      theme={identity}
      designSystem={identity}
      onIntent={onIntent}
      fallback={<p>Unavailable</p>}
    />
  );
}
```

Create the renderer once, outside React rendering. It validates the catalog and
checks the entire registry at startup. Every catalog kind needs exactly one
binding. A missing or duplicate binding, a kind outside the catalog, or a binding
whose definition differs from the catalog throws a `RendererError`. Its `errors`
array contains `LiveframeError` entries with `kind`, JSON-pointer `pointer` and
`message`; registry discrepancies use `catalog-mismatch`. Invalid catalogs retain
the catalog validator's errors. Object key order does not affect comparison.
`RendererError` is a runtime export from `@arnilo/liveframe/react` that extends
`LiveframeFailure`, so `instanceof` works and the host catches it with the same
handler as every other install failure; report `error.errors`.

`compileValidator({ catalog, capabilities, manifest })` validates those documents
and compiles the arrival checks. Reuse it while the installed documents stay the
same. Use the same catalog as the renderer and replace the validator when the
widget's manifest or capabilities change. A validator works only with the library
copy that compiled it: a wrapper object, or a validator from a second bundled copy,
makes `<Surface>` and `createSurfaceCore` report `catalog-mismatch` at `/validator`
("Expected a validator compiled by this copy of `compileValidator`") and
`checkOffered` return `invalid-prop` at the same pointer. **Send the manifest to the browser**
alongside the catalog and capabilities so it can independently re-check arrivals.
Before transfer, use `capabilitiesFor(capabilities, manifest)` from the root
export and send its successful `value` as the capabilities document. It removes
operations the manifest does not name while preserving validator behaviour;
handle its typed errors before sending. See [capability pruning](formats.md#capabilities).
Backend validation does not replace browser validation: the transport is untrusted.

For patch streaming, accept each patch with `validatePatched` in the browser host and
pass the resulting whole tree to `Surface`. When the current tree was accepted by the
same validator, only what the patch touched is checked against it, and `Surface` does
not walk the result again; any other tree is validated whole, on arrival or by
`validatePatched` itself. Keep served
trees immutable: a patched tree shares untouched nodes, and `Surface` reuses their
contexts and React elements. Unchanged primitives can still update their own local
state; their events name the currently accepted revision. Replacing the validator,
or turning diagnostics on or off, resets the node cache. The portal container's
mount, a new `fallback` element or a new `diagnostics` array does not, so an inline
`fallback={<p>…</p>}` is fine.

A host may pass a new `tree` inside `startTransition`. `Surface` validates and builds
it while rendering but applies it only when React commits that render, so an urgent
update that interrupts the transition still draws the committed tree, keeps its
local state, and its events name the committed revision.

Whole-tree transport gets the same reuse without a patch. After validation,
`Surface` replaces every subtree whose value is unchanged since the accepted tree
of the same `surfaceId` with that tree's node, so React skips it. Children are
matched by `id` within their parent, so inserting, removing or reordering rows
keeps reuse for the rows themselves. Send fresh node objects and let this run;
nothing changes on the wire. A node whose implementation
threw is retried on the next arrival instead of being reused, together with its
ancestors, so an error clears as soon as the implementation recovers. Reuse only
substitutes deep-equal values, so the drawn tree is always the validated arrival.

```ts
import { type TreePatch, type UiTree, validatePatched } from "@arnilo/liveframe";

function receivePatch(current: UiTree, patch: TreePatch) {
  // `validator` is the one passed to <Surface>, so the accepted tree is not walked again.
  const result = validatePatched(current, patch, validator);
  if (!result.ok) return requestWholeTree();
  setTree(result.value); // host state passed to <Surface tree={...} />
}
```

Here `requestWholeTree` and `setTree` are host callbacks. Keep using
`checkOffered` against the accepted served tree before dispatching any intent.
`createTransport` does these revision and gap rules for you, as
[Connect a surface to a host](#connect-a-surface-to-a-host) shows.

If your backend raises validation `limits` (for example `{ nodes: 10_000 }` on `render`
or `renderPlacement`), pass the same `limits` to `<Surface>` and to any host-side
`validator.validateTree(tree, { limits })` call so the browser does not reject a
tree the backend accepted:

```tsx
const limits = { nodes: 10_000 };
<Surface {...surfaceProps} tree={tree} limits={limits} />;
```

`limits` is read when a tree arrives and never comes from the tree itself; changing it
applies to the next arrival without resetting local state.

`initialLocal` (on `<Surface>` and `/dom`'s `mount`) seeds local state instead of the manifest's
`initialLocal` when a surface starts or its `surfaceId` changes. It is how a preview capture opens an overlay
bound to a local key. Each entry passes the same check as a local write. An entry that fails, or names an
undeclared key, is dropped and reported as an `invalid-local` event without its value. Seeding sends no intent.

```tsx
<Surface {...surfaceProps} tree={tree} initialLocal={{ menuOpen: true }} />;
```

Mount `<GuideSurface tree={tree} onIntent={sendIntent} />` in your app's React root;
`sendIntent` is your host transport, described below. Load the matching CSS before
displaying it. The example's server markup includes:

```html
<button type="button" class="lf_button_default_root"><span class="lf_button_default_label">Claim</span></button>
```

`Surface` surrounds that root with its own wrapper and adds a sibling empty portal
container. Both carry `lf_surface`, `data-lf-theme="acme@1.0.0"` and
`data-lf-ds="acme@1.0.0"`; the portal also carries `data-lf-portal=""`.
`transparency="reduced"` adds `data-lf-transparency="reduced"` to both, which
forces opaque backgrounds, drops backdrop filters and restores unmodified theme
colours without waiting for OS support (see [styling](styling.md#preferences-and-platform));
leaving it unset or `"auto"` removes the attribute. Changing it runs the same
no-transition switching sequence as a theme change. When the catalog declares
`vocabulary.densities`, `density` accepts any declared name (throwing
`RendererError` for an undeclared one): omitting it or passing the default
density (index 0) writes no attribute, while any other declared name sets
`data-lf-density` on both wrapper and portal and switches through the same
no-transition sequence without re-rendering any widget.
Responsive trees add `lf_container` to the wrapper only; the portal never takes
it (see [overlays](#overlay-responsive-values-follow-the-surface)). Node slots and
parents of responsive nodes do not gain container classes. Mount multiple surfaces
as siblings; a surface nests in another only inside a slot node, through `fill`
([fill a layout's slots](#fill-a-layouts-slots)).

Use `wrapperProps` and `portalProps` to fit the two containers into your host:

```tsx
<Surface {...surfaceProps} tree={tree}
  wrapperProps={{ className: "widget-body", style: { blockSize: "100%", minBlockSize: 0 } }}
  portalProps={{ className: "widget-overlays" }} />
```

Each prop accepts only `className` and React `style`. Host classes append to the
library classes; inline styles apply to that container. Other fields are ignored,
so scope attributes and `data-lf-portal` remain the library's. These are trusted
host props; widget trees cannot supply them.

## Fill a layout's slots

A catalog may declare one slot kind (`"slot": true`, spec §5), so a page layout can
be an ordinary widget: its tree names slots and nothing else. Give the slot kind an
implementation that draws `fill`, and give the layout's `<Surface>` a `fill` that
returns your own surfaces for a slot's name:

```tsx
const Region = implement(definitions.region, ({ fill, props, slot, style }) => (
  <div className={slot("root")} style={style}>{fill?.({ name: props.name })}</div>
));

<Surface {...surfaceProps} tree={layout.tree} validator={validatorFor(layout.manifest)}
  onIntent={post(layout.id)}
  fill={({ name }) => placementsIn(`home.${name}`).map((p) => (
    <Surface key={p.id} {...surfaceProps} tree={p.tree} validator={validatorFor(p.manifest)} onIntent={post(p.id)} />
  ))} />
```

- Only the slot kind receives `fill`. Without one, a slot node is an empty box with
  its style props; `<Preview>` labels it with its name.
- Each nested `<Surface>` is yours and independent: its own tree, validator,
  `onIntent` and fallback. An invalid slotted tree draws that surface's fallback
  only; an intent raised inside it never reaches the layout's `onIntent`, and its
  origin names the slotted surface. A nested surface never sees the outer `fill`.
- A slot node's `name` is local to the layout. Map it to your own placements (the
  demo maps `main` to the placements whose slot is `home.main`) and draw one slot's
  placements by `(order ?? 0, id)`.
- Focus continuity and shortcuts stay within each surface: the layout never takes
  focus into, or hears a chord from, a surface in its slots.
- Server rendering draws the layout and its slotted surfaces in one pass, and
  hydration keeps them.
- **What a move costs.** A slot node's id is its key path. A new layout that puts a
  slot node elsewhere remounts the surfaces under it: widget state, which your host
  stores, survives; renderer-local state (local state, focus, scroll) does not.
- Project the nested sheets on a page that nests surfaces:
  `baseCss(catalog, { nested: true })`, `structureCss(catalog, { nested: true })`
  when the catalog has a `structure` table, and `designSystemCss(system, { catalog, registry, nested: true })`
  ([styling](styling.md#nest-a-surface-in-a-slot)).

With `/dom`, pass `fill: ({ name }) => Node | null` to `mount`. Keep one holder
element per name and mount the slot's surfaces into it once: `draw` calls the
filler again whenever it draws the slot node, and `set({ fill })` draws only the
slot nodes again.

## Draw two catalog majors on one page

A host that serves widgets packed against `acme.ui@1` and `acme.ui@2` passes both
catalogs to one renderer:

```tsx
const { Surface } = createRenderer({
  catalogs: [
    { catalog: v1, implementations: implementationsV1 },
    { catalog: v2, implementations: implementationsV2 },
  ],
});

<Surface {...props} validator={validatorV1} tree={treeV1} />
<Surface {...props} validator={validatorV2} tree={treeV2} />
```

The registry check runs for each catalog (error pointers start `/catalogs/<n>`),
and `createRenderer({ catalog, implementations })` keeps working. One
implementation may appear under several catalogs when its definition equals each
catalog's definition of that kind; a kind whose definition changed between majors
needs one implementation per major. A `<Surface>` draws with the catalog its
`validator` was compiled with. A tree that names another catalog draws the
fallback and raises `arrival-rejected` with a `catalog-mismatch` error at
`/catalogId`; a validator compiled for no registered catalog does the same at
`/validator`. Give surfaces of different majors different design-system identities
([styling](styling.md#two-catalog-majors-on-one-page)).

## Keep focus in the surface when a row disappears

An update can remove the element the user is on. `<Surface>` keeps keyboard focus
inside the surface by default:

```tsx
<Surface {...surfaceProps} tree={tree} />
```

While focus is inside the wrapper or portal container, the surface records the
32 elements on each side of it that the Tab key may reach, in document order,
immediately before the update. If the focused element is gone after it, focus moves
to the next of those that is still connected and still tabbable after the update,
else the closest previous one. When an update removes every one of them and more
lay beyond, focus moves to the first tabbable element in or after the nearest
ancestor that survived, else the last one before it. Else it moves to the wrapper.
Candidates come from the surface only: focus never moves to a host element before
or after it. The snapshot reads no style or layout and walks only as far as those
candidates, so neither a large host page nor a long surface adds cost. Style is
read only when focus was actually lost, and only for the candidates tried. The wrapper carries
`tabIndex={-1}` in this mode only, so it can take focus without joining the tab
order, and every move uses `focus({ preventScroll: true })` so the page does not
jump. Focus the host or a primitive has already placed elsewhere is never taken
back.

Set `focusContinuity={false}` to opt out: no snapshot, added attribute, `tabIndex`
or listener, preserving 0.2.3 behaviour. Moving focus emits no intent.

### Move focus to a node the widget names

A widget can say where focus goes next: it sets `focus` on one element, and the tree carries that node's id.

```tsx
<TextField focus={state.adding} label="New task" onCommit={action("tasks.add", {}, { bind: "title" })} />
```

After the commit that draws an accepted revision whose mark differs from the previous accepted revision's,
`<Surface>` calls `focus({ preventScroll: false })` on the element whose `id` is the node's `domId`, so the node
scrolls into view. Nothing moves on the first tree a surface draws (or the first after its `surfaceId` changes),
when a revision repeats the mark, when the mark is removed, or on a rejected arrival, so a mark that stays true
never pulls focus back from where the user went. The id resolves only inside this surface's wrapper and portal.
Focus continuity runs first in the same commit.

A primitive that can take focus should put `domId` on its focusable element, as it does for references. When no
such element exists, or it does not take focus and focus is not already inside it, nothing moves and `onEvent`
receives `focus-missed`. Moving focus emits no intent.

Preview surfaces pass an optional `diagnostics` array of `LiveframeError`s. This
adds a `display: contents` wrapper per node with `data-lf-node`, and
`data-lf-error` when an error names that node. Ordinary surfaces omit this prop.
Diagnostic wrappers add no layout box, but remain elements for CSS child
selectors; host structural CSS must account for them when using preview.

Every new tree is checked before any field, including its revision, is read.
An invalid tree displays only `fallback` inside the wrapper; none of its nodes
reach implementations. For a valid tree with the same `surfaceId`, a lower
`revision` is ignored. A different surface replaces the current one. Nodes are
keyed by `id`, preserving focus, scroll and local state when their React identity
and ancestry remain stable. Replace tree objects when data changes: validation is
memoized on tree and validator identity, so mutating an existing tree is unsupported.

### Keep the last tree on screen when an arrival is rejected

An agent that streams revisions may send one malformed frame. By default that
frame blanks the surface to `fallback`, dropping focus, scroll and typed input.
Pass `invalid="keep-last"` to keep the last accepted tree mounted instead:

```tsx
<Surface {...surfaceProps} tree={tree} invalid="keep-last" fallback={<Unavailable />} />
```

After a rejected arrival the drawn nodes stay as they are, the wrapper carries
`data-lf-stale` and `aria-busy="true"`, and the kept tree raises nothing: `emit`
sends no intent and writes no local state while the surface is invalid, so your
`onIntent` never receives an intent from a frame you have replaced.
`arrival-rejected` still reaches `onEvent`. No node of the rejected tree is ever
drawn. The next accepted arrival clears both attributes. With no accepted tree
yet, the surface draws `fallback`. Liveframe ships no style for the mark; dim
the kept tree with your own CSS if you want, for example
`.lf_surface[data-lf-stale] { opacity: 0.6; }`.

## Write primitive implementations

`implement(definition, Component)` creates an opaque binding for `createRenderer`.
With a literal `defineComponent` definition, TypeScript infers props from its
schema, slot names from `slots`, and event names and values from `events`.
JSON-loaded definitions use `Record<string, Json>` props and string names; an
explicit `implement<Definition, MyProps>` type argument can narrow their props.
For inference instead, generate literal definitions with
`liveframe gen catalog.json --implementations --out ui.definitions.gen.ts` and
import those: `as const` exports make `implement()` infer props, slots, events and
carry value types exactly as a hand-written `defineComponent` does. Runtime
arrival validation still establishes the contract either way.

| Input | What your component does with it |
| --- | --- |
| `props` | Read validated data; produce accessible native elements or app behaviour components. |
| `slot(name)` | Attach its stable recipe class to that slot. An undeclared name throws. The root slot also includes style-prop classes. |
| `style` | Forward the projected inline declarations to the primitive root. These contain token-constrained layout, not arbitrary widget CSS. |
| `emit(event, value?)` | Report the declared event with its carried value; do not invent or dispatch an action yourself. When `onIntent` returns a promise, it returns a `Promise<void>` that settles when the host's does (the host's value is dropped, and a rejection is contained, so it never becomes an unhandled rejection); otherwise it returns `undefined`. A primitive can set `aria-busy` until that promise settles. |
| `announce(message, options?)` | Speak text through the surface's live region (`priority`: `polite` by default, or `assertive`); see [Announcements](#announcements). Never an intent. |
| `events` | Read offered event metadata: `{ type, confirm, irreversible }`. Keys follow the definition's events; absent offers have no entry. Both flags are false for `setState`. No action names, arguments or host `meta` are exposed. |
| `domId` | Put it on the element this node renders (`<p id={domId}>`), so another node's reference can name it. Stable across re-renders, unique per `<Surface>` instance. |
| `children` | Render the already rendered child nodes once for an ordinary container. |
| `items` | For collections, use each child's context: `id`, `domId`, `kind`, `variant`, `props`, `slot`, `style`, `events`, `children`, `emit` and `render()`. Metadata belongs to that child. |
| `portal` | Only with `implement(definition, Component, { portal: true })`: this surface's scoped overlay container after mount, initially `undefined`. The props type is then `PortalProps`; an undeclared implementation has no `portal`. |

`props`, `style` and `events` are read-only. Nodes share them where their values are
equal: every node without style gets one frozen empty `style`, and every node without
events one frozen empty `events`. Build a new object to change one; never assign into it.

A collection can call `item.render()` to draw the child's implementation, or use
its slots, props and rendered children to build collection-specific parts such as
a tab and its panel. Use `item.id` as the key for parts you map yourself, and
`item.emit(...)` for that item's event. Drawing both `children` and `items.map(item
=> item.render())` would duplicate the children.

A catalog's `refProps` ([node references](sdk.md#node-references)) arrive already rewritten:
`props.describedBy` holds the target's `domId`, not its key-path id. The renderer adds no
wrapper element, so the target's implementation must render its own `domId`, and the
referring one passes the prop to the matching ARIA attribute:

```tsx
implement(Hint, ({ props, slot, domId }) => <p id={domId} className={slot("root")}>{props.text}</p>);
implement(TextField, ({ props, slot, domId }) => (
  <input id={domId} aria-describedby={props.describedBy} className={slot("input")} />
));
```

Validation checks that the target is in the tree, not that its implementation renders the
id: a target that renders no element leaves the relation inert in the browser, as a bad
`aria-describedby` is today. `rendererSuite` checks that every reference resolves to an
element. Two surfaces of one tree on a page never collide, because each `domId` carries
that surface's `useId` prefix.

Forward `slot("root")` and `style` to the primitive root; attach other slot classes
to their corresponding elements. Keep classes unchanged across states, themes and
design systems. Colours and typography come from theme roles and recipes, not
widget props or ad hoc CSS. App CSS may provide primitive structure; see
[the styling contract](styling.md#renderer-contract).

Expose states through native semantics or this selector table, shared with the
styling contract:

| State | Matching selectors |
| --- | --- |
| hover | `:hover` on hover-capable devices; `[data-hovered]` on any device |
| active | `:active`, `[data-pressed]` |
| focus | `:focus-visible`, `[data-focus-visible]`, `:has(:focus-visible)` |
| open | `[open]`, `[data-open]`, `[data-expanded]`, `[aria-expanded=true]`, `:popover-open` |
| selected | `[data-selected]`, `[aria-selected=true]`, `[aria-checked=true]` |
| current | `[aria-current]:not([aria-current=false])`, `[data-current]` |
| mixed | `[aria-checked=mixed]`, `[aria-pressed=mixed]`, `:indeterminate`, `[data-mixed]` |
| pending | `[aria-busy=true]`, `[data-pending]` |
| readonly | `[aria-readonly=true]`, `[readonly]`, `[data-readonly]` |
| invalid | `:user-invalid`, `[data-invalid]`, `[aria-invalid=true]` |
| disabled | `:disabled`, `[data-disabled]`, `[aria-disabled=true]` |

Presence attributes such as `data-disabled` must be absent when false: the string
`"false"` still matches. ARIA attributes must describe the actual accessible
state. Keep the root class on the primitive root so states reach descendant slots.
State precedence is
`rest < hover < focus < active < open < selected < current < mixed < pending < readonly < invalid < disabled`.
A pending root suppresses hover and press like a disabled one, once the system
styles `pending`.
A behaviour library can handle accessibility and state attributes; Liveframe does
not supply that behaviour.

## Handle intents at the host boundary

There are three interaction tiers. Typing drafts, opening menus and other local
primitive state stay inside the implementation without calling `emit`. A committed
`setState` requests a widget re-run. An action requests an app operation. One event
carries at most one intent.

To centralise UI confirmation, pass `confirm` to `Surface`:

```tsx
<Surface {...surfaceProps} tree={tree} onIntent={sendIntent}
  confirm={(intent, meta) => showConfirmation(intent, meta.irreversible)} />
```

The hook returns `Promise<boolean>` and receives the completed frozen intent and
readonly `{ confirm, irreversible }`. It runs only for actions whose capability
sets `confirm: true`. False, a throw or a rejected promise raises nothing. While
it is pending, further confirmation-requiring emits on that surface are dropped;
other actions and `setState` still emit. Approval after unmount is discarded.
Otherwise `onIntent` receives the origin captured at emit time, even if a newer
tree arrived meanwhile, with `confirmed: true` added. The host must reject a stale
origin with `checkOffered`. Without the hook, a confirm-required action is refused:
`onIntent` is not called, no compound `local` write is applied, and `onEvent`
receives `emit-rejected` with reason `no-confirm`. Mount every surface that can
offer such an action with `confirm`. `irreversible: true` alone does not gate
emission: primitives can use `events.onPress?.irreversible` to label their control,
as the proof button does with an “(irreversible)” suffix.

### Navigate with the app's router

A widget whose manifest has `navigate: true` may offer `{ type: "navigate", to }`,
and the validator has already checked `to` against your capabilities' `navigation`
rule. The surface hands it to `onNavigate(to, origin)`; call your router there.
It never reaches `onIntent` or `confirm`, is never held behind an in-flight emit or
delayed by an event's rate, and is never sent to the host:

```tsx
<Surface tree={tree} validator={validator} onIntent={post} onNavigate={(to) => router.navigate(to)} … />
```

`/dom`'s `mount` takes the same `onNavigate` option. Without it, a navigation is
dropped and `onEvent` receives `emit-rejected` with reason `no-navigate`; a throw or
a rejected promise from `onNavigate` is reported as `intent-failed`. An
implementation reads `events.onPress?.type === "navigate"` to draw a link.

Confirmation in the renderer is UI convenience. The host still re-checks the
offered intent, argument schema, confirmation policy and authorisation on dispatch.

`emit` only raises an intent present on that node's event map; an absent event is
a no-op. For an offered event, its value must match `carries`: no value for `none`,
a string for `string`, a boolean for `boolean`, a finite number for `number`,
or a finite integer for `integer`. `NaN` and infinities throw and raise no
intent. `implement()` requires a TypeScript `number` for either numeric event.
A mismatch throws and raises nothing. Event-handler exceptions are implementation
bugs and are not caught by React render error boundaries.

For `carries: { object: schema }`, `emit` checks the whole payload against a
schema compiled once per definition event in the renderer factory. `implement()`
infers the payload type from that schema. Keep drafts local and collect all current
field values on submit; no earlier `setState` is needed.

For `carries: { array: { items, maxItems } }`, `emit` checks the value against
`{ type: "array", items, maxItems }`, compiled the same way: a non-array, too many
items or an item outside `items` throws and raises nothing. `implement()` types the
value as `readonly Infer<items>[]`, so a multi-select emits
`emit("onChange", ["t1", "t2"])`. The emitted array is copied before freezing.

`onIntent(intent, origin)` receives a fresh, frozen, complete intent and a frozen
`{ surfaceId, revision, nodeId, event, intentId }` from the accepted tree. This also
identifies the child for collection `items[i].emit` and events inside portals.
`intentId` is fresh for every emit: 22 characters from `crypto.getRandomValues` in
`/react` and `/dom`, and from `SurfaceCoreOptions.intentId` when you build on the bare
core (its default uses `Math.random`, which is not unpredictable). After an approved
confirmation the origin also carries `confirmed: true`. Both are claims the host
re-checks, never grants. Existing one-argument callbacks keep working:

- `{ type: "setState", key: "reason" }` emitted with `"Ready"` becomes
  `{ type: "setState", key: "reason", value: "Ready" }`. An explicit value is preserved.
- `{ type: "action", name: "tasks.escalate", args: { id: "t1" }, bind: "reason" }`
  emitted with `"Ready"` becomes
  `{ type: "action", name: "tasks.escalate", args: { id: "t1", reason: "Ready" } }`.
  `bind` is removed.
- An action with `bindAll: true` merges the emitted object into its literal
  `args` and removes `bindAll`. The validator rejects literal/event key overlap
  and incompatible property types or required fields before the tree renders.
  Object `setState` replaces the whole key. Delivered objects are copied before
  freezing, so the primitive's local payload remains editable.

Send both values in your transport:

```tsx
onIntent={(intent, origin) => sendIntent({ intent, origin })}
```

At the backend, use the current served tree and its compiled validator:

```ts
import { checkOffered } from "@arnilo/liveframe";

const offered = checkOffered(servedTree, request.origin, request.intent, validator);
if (!offered.ok) return reject(offered.errors);
// Now authorize the operation for the authenticated user before dispatch.
```

The helper rejects stale surfaces/revisions, unknown nodes/events, changed literals,
unexpected filled keys and schema-invalid values with typed errors and pointers.
It validates and indexes the tree on first use and caches by tree/validator; treat
served trees as immutable and replace objects when changing them. The validator
supplies the catalog, manifest and capability schemas that JSON trees do not carry.

Your transport should associate the intent with the authenticated placement,
surface and accepted revision. **The host re-checks every intent on dispatch**:
reject stale revisions and intents not offered by the current tree; check the
manifest's state keys and action allowlist, the filled value/argument schemas,
and the user's authorization. Browser checks grant no authority. Keep the origin captured at emit time when
queueing transport requests; never rewrite its revision to the latest one.

The surface sends host emits one at a time. Return a promise from `onIntent` and
resolve it after the answering frame has been passed to the surface (`update`,
`<Surface tree>` or `core.accept`), or once the refusal or error is known: until
then, later host emits are held in order (at most 16; `emitQueue: 0` on a bare
core holds none). When the promise settles, the surface sends the next held emit
from the tree it shows by then, with the new `revision` and the same `intentId`,
but only if the same node still offers an equal intent for that event. Otherwise
it reports `emit-dropped` and sends nothing, so a toggle whose offer flipped never
sends the opposite of what the user pressed. Only the surface does this, because
only it knows what the user now sees. An `onIntent` that returns no promise sends
every emit at once.

An event whose catalog definition declares `debounceMs` sends its host intent once
the user pauses for that long, with the last value; `throttleMs` sends the first
value at once and the last value at the end of each window. The delayed send keeps
the `intentId` of the act that supplied its value, is taken against the tree shown
when it fires (like a held emit), and asks `confirm` then if the action needs it.
`setLocal` and compound `local` writes are never delayed. Unmounting drops a pending
send with `emit-dropped` (`unmounted`). `<Surface>` and `mount()` use the platform's
timers; a bare core takes `timers` and, without them, sends at once.

For `setState`, the host updates placement state, re-runs the widget on the backend,
and returns a validated tree with a newer revision. Pass that new object to
`Surface`. For an action, authorize and dispatch through the app's capability
handler; refresh data and return a new tree only if needed. Never execute widget
code or privileged operations in the renderer.

## Connect a surface to a host

`createTransport` from `@arnilo/liveframe/surface` is the browser half of a host
session (`createSession` in [the host guide](host.md#several-replicas)). It
takes the `SurfaceFrame`s your app decodes, keeps their revision order, asks for
a whole tree once after a gap, and posts intents with the revisions drawn:

```ts
import { createTransport } from "@arnilo/liveframe/surface";

const transport = createTransport({
  placements: ["inbox"],
  send: (placementId, post) => postIntent(placementId, post), // resolves once its frames are received
  request: (placementId) => loadSurface(placementId), // its frames come back through transport.receive
  validator: ({ manifest }) => validatorFor(manifest), // the same validator `show` gives the surface
  draw: ({ placementId, tree, manifest }) => show(placementId, tree, manifest, transport.onIntent(placementId)),
});
for (const frame of decodedFrames) transport.receive(frame);
```

Here `postIntent`, `loadSurface`, `show`, `validatorFor` and the decoding are
yours: the transport has no `fetch`, DOM or wire encoding. `show` renders
`<Surface>` (or `/dom`'s `mount`) with the tree, `validatorFor(manifest)` and
the `onIntent` the transport gives it. `validatorFor` returns one validator per
manifest object, compiled once, so the transport and the surface hold the same
object. Pass `limits` as well when the surface has its own.

- A frame is untrusted. One that is not a frame, a tree without its manifest, or
  a frame for a placement you did not list is ignored and passed to `report`.
- A frame at or below the drawn revision of the same surface is ignored, so
  reordered frames never move the view back. A tree with a new `surfaceId`
  replaces the view.
- A patch applies only when its base is the drawn revision and its `hash` the
  drawn package's. It is accepted with `validatePatched` and the validator you
  return, so only what it touched is checked against the drawn tree, and the
  surface does not validate the result again. Otherwise, or when it does not
  apply or gives an invalid tree, the transport reports it, calls `request` once
  and ignores that placement's patches until a tree arrives or the request
  settles. The last valid view stays drawn.
- `draw` may return `false` when the surface rejected the tree; the transport
  then keeps counting from the last tree it drew. The surface still validates
  every arrival (law 2), and the last valid view stays drawn.
- `onIntent` posts `{ intent, origin, accepted }` and settles when `send` does,
  so the surface holds the next emit until the answer is in. Resolve `send`
  after its frames are received, and reject it on a refusal.

## Report action results

The renderer draws what the widget returns; it cannot know that an action is
running or failed. The host tells the widget, as the `actions` input, and
re-renders each time the status changes:

```ts
// onIntent handler on the backend, after checkOffered passed:
const key = intent.type === "action" ? (intent.resultKey ?? intent.name) : "";
const set = (status: ActionStatus) => rerender({ ...inputs, actions: { ...inputs.actions, [key]: status } });

set({ status: "pending", action: intent.name });          // 1. widget draws "Claiming…"
const outcome = await dispatch(intent, viewer);           // 2. authorised as the viewer
set(outcome.ok                                            // 3. ok / failed / refused
  ? { status: "ok", action: intent.name, value: outcome.value }
  : { status: "failed", action: intent.name, reason: outcome.message });
```

Send the new tree like any re-run. `refused` is for an intent that
`checkOffered` or your authorisation rejected; `failed` is for an operation that
ran and failed. Omit an entry from a later render to expire it: the library
keeps no timers or history. `actions` is validated before the widget runs, so a
`value` must match the action's capability `result` schema, and `renderKey`
includes it. The status is data the widget reads and nothing else: it grants no
authority.

## Watch what the surface rejects

A surface drops bad input silently: an invalid tree draws the fallback, a stale revision is ignored, a failing
node draws the node fallback. `onEvent` tells the host when that happens, so it can log or count it:

```tsx
<Surface {...surfaceProps} tree={tree} onEvent={(event) => logger.warn("liveframe", event)} />
```

Each event is frozen and has a `type`:

| `type` | When | Fields besides `type` |
| --- | --- | --- |
| `arrival-rejected` | A tree failed validation (a tree for another catalog is `catalog-mismatch` at `/catalogId`) | `surfaceId?` (the surface on screen, if any), `errors` |
| `stale-revision` | A lower revision of the same surface arrived and was ignored | `surfaceId`, `revision`, `current` |
| `emit-rejected` | An implementation called `emit` with a value its event does not carry, a `setLocal` / intent `local` write failed the local schema, nobody can confirm a confirm-required action, or nobody can navigate | `nodeId`, `event`, `reason` (`invalid-value`, `invalid-local`, `no-confirm` when a confirm-required action is emitted on a surface without `confirm`, or `no-navigate` when a `navigate` is emitted on a surface without `onNavigate`) |
| `implementation-failed` | An implementation threw | `nodeId`, `kind` |
| `binding-failed` | A `when` or `bind` failed to evaluate, or a bound value failed its prop schema | `nodeId`, `prop?`, `errors` |
| `confirm-dropped` | A confirmation-requiring emit was dropped (another is pending, or approval came after unmount) | `nodeId` |
| `emit-dropped` | An emit held while another was in flight, or delayed by its event's rate, was not sent: the tree no longer offers an equal intent there (`not-offered`), another surface replaced it (`surface-replaced`), the hold was full (`queue-full`), or the surface unmounted (`unmounted`) | `nodeId`, `event`, `reason` |
| `intent-failed` | The host's `onIntent` or the app's `onNavigate` threw or its promise rejected, with or without a confirmation. `emit` still never throws for it and its promise still resolves | `nodeId`, `event` |
| `resource-rejected` | A page for a handle prop failed its check; the node draws its fallback until its handle changes | `nodeId`, `prop`, `errors` |
| `resource-failed` | The app's fetcher threw or rejected, or the surface has no `resources` | `nodeId`, `prop` |
| `view-rejected` | An implementation's `view.set` value did not fit the kind's `viewState`, or the map's bounds | `nodeId` |
| `view-dropped` | A stored view-state value did not fit its node's kind, the kind declares none, or the map was over its bound | `nodeId`, `errors` |
| `upload-rejected` | An upload failed: the resource is not a kept file resource, the surface has no `uploads`, the uploader threw or rejected, or it did not answer a handle of the requested resource | `nodeId` |
| `invalid-local` | An `initialLocal` entry failed its key's local schema, or names no declared key, and was dropped | none |
| `focus-missed` | A changed `focus` mark found no element with the node's `domId` in the surface (`no-element`), or the element did not take focus (`not-focusable`) | `nodeId`, `reason` |

Events carry ids, kinds, event names, revisions and `LiveframeError`s, never prop, state or local values, which
may be user data. A `LiveframeError` holds a JSON Pointer and the expected shape, not the offending value.
Handle the types you know and ignore the rest: later releases may add more. A handler that throws, or returns a
rejected promise, is contained and never breaks rendering. With no `onEvent` the surface builds no event at all.

`onEvent` is read when it is used, so an inline arrow needs no memoising. The core reports an arrival while the
framework may be rendering (`accept` is idempotent, so one input reports once); keep the handler free of state
updates, and queue them if you need one.

## Switch themes and design systems

Preload and cache the next theme and design-system sheets using
[the CSS helpers](styling.md#generate-three-independent-sheets). Pass their
`{ id, version }` identities as new `theme` and/or `designSystem` props to the same
`Surface`. Both identities can change in one render.

`Surface` marks the wrapper and portal with `data-lf-switching`, changes both
scope attributes before paint, resolves the new styles, then clears the markers
on the next animation frame. Transitions are suppressed during the switch.
An open overlay switches with its surface. Node identities, slot classes and
widget output stay the same; no widget code runs. Keep the tree, validator,
callback and fallback identities stable for style-only updates. The host still
owns theme selection and loading the corresponding sheets.

## Enter, exit and reorder motion

Motion comes from the design system, never from the widget: a kind whose root
rest recipe sets `motion` ([styling guide](styling.md#motion-enter-exit-and-reorder))
fades in when a later revision adds it, fades out before it is removed, and
slides when its siblings change. `Surface` takes no option for it. It:

- marks the wrapper and portal with `data-lf-motion` in an animation frame
  once a frame has styled the first tree, reading no style in the commit, so
  the first tree (and the first after a new `surfaceId`) never animates in. A
  revision drawn before the mark is part of the first draw and plays no enter
  either; a surface without animation frames is marked at once;
- keeps a removed element, `inert` and `aria-hidden`, until it has faded out,
  and slides moved siblings over the recipe's own duration and easing, in the
  frame after the commit and before it is painted;
- finds elements only by `domId` inside the surface, so an implementation that
  wants motion puts `domId` and `slot("root")` on the same element.

A commit that also switches the theme or design system plays no motion, and
reduced motion plays none. A design system without `motion` costs one cached
style read per surface, on its first update, from the style the last frame
computed.

## Map layout semantics to elements

A layout primitive's `semantics` value picks its element or role. The reference
mapping is `form` → `<form aria-label={label}>` with native submit prevented,
`group` → `role="group"`, `figure` → `<figure>`, `status` → `role="status"` and
`alert` → `role="alert"`. A `form` is exposed as a landmark only with a `label`;
the validator does not require one.

Live regions must stay mounted: a screen reader announces a change inside an
existing `status` or `alert`, not a region that appears with its text.
Id-keyed reconciliation keeps a node mounted while its `id` and ancestry are
stable, so change the text of the same node rather than replacing it with one
that has a new id. Do not wrap such an implementation in a conditional that
unmounts the region.

## Keep overlays scoped and accessible

An overlay may use the browser's top layer while retaining DOM ancestry, or
portal into the supplied `portal` element. Do not portal into `document.body`:
it loses the surface's theme, typography and responsive scope. For portals,
declare the use with `implement(definition, Component, { portal: true })`,
return no overlay until `portal` exists, and pass it to your app's behaviour
library or React's `createPortal(content, portal)`. The container exists only
after mount.

```tsx
implement(
  Popover,
  ({ props, slot, style, children, portal }) => (
    <div className={slot("root")} style={style}>
      <Aria.DialogTrigger>
        <Aria.Button className={slot("trigger")}>{props.label}</Aria.Button>
        <Aria.Popover {...(portal ? { UNSTABLE_portalContainer: portal } : {})} className={slot("content")}>
          <Aria.Dialog aria-label={props.label}>{children}</Aria.Dialog>
        </Aria.Popover>
      </Aria.DialogTrigger>
    </div>
  ),
  { portal: true },
);
```

The base sheet gives the portal `position: fixed; inset: 0; pointer-events: none`
and its direct children `pointer-events: auto`. It takes no grid track or flex
gap, leaves clicks through an empty container, and lets overlay content receive
clicks. These defaults use zero-specificity selectors, so a host class can
override them. Load the base sheet for this behavior.

### Overlay responsive values follow the surface

The portal keeps a fixed, viewport-sized box for positioning, but it is not a
query container. For a responsive tree the renderer observes the wrapper's width
with one `ResizeObserver` and writes the breakpoints it reaches to `data-lf-bp`
on the portal, only when that set changes. The design-system sheet repeats the
responsive values for portal content keyed by that attribute, so an overlay in a
400px surface draws the narrow value even in a 1,400px window, as the surface's
own content does. Before 0.5.0 the portal was its own query container and overlay
values followed the **viewport**. A `container: "inline"` node inside an overlay
still resolves its descendants against its own width. Below a nested container
whose responsive `container` is `none` at the current width, portal content
draws its base value. An ancestor with `transform`, `filter` or layout/paint
`contain` can make itself the fixed portal's containing block; host layout must
account for that.

Keep backdrop and overlay content as siblings. No backdrop ancestor may set
opacity below 1 or a filter that creates a backdrop root and prevents the
backdrop sampling the page behind it.
This also applies to classes and styles supplied through the host hooks; the
portal defaults set neither opacity nor a filter.

Your implementation owes the complete lifecycle: accessible naming, keyboard
operation, focus management and restoration, scroll locking, an inert background
while modal, exit motion and delayed unmounting until that motion finishes.
Reduced motion must skip the animation and still complete cleanup. Entry styling
from recipes does not implement exit handling.

`openOverlay` from `@arnilo/liveframe/dom` pays most of it, with no behaviour
library and no React. Draw the overlay layer (backdrop and content) into
`portal`, then open it:

```ts
import { openOverlay } from "@arnilo/liveframe/dom";

const overlay = openOverlay(layer, { initialFocus: dialog, onDismiss: () => emit("onClose") });
// When the overlay should go:
await overlay.close(); // resolves after the exit motion; then remove `layer`
```

It moves focus in (the first `[autofocus]`, else the first tabbable element,
else the layer) and traps Tab while modal. It locks page scroll and makes the
portal's siblings and other children inert, except live regions. Escape and a
press outside the layer call `onDismiss` for the top overlay only. It never
closes or emits by itself. `close()` releases the lock, inertness and listeners
at once, returns focus to the opener or, if the closing revision removed it,
its nearest surviving neighbour, marks the layer `data-lf-exiting`, and
resolves when its finite animations and transitions end, or at once under
reduced motion. Pass `modal: false` for a popover, `restoreFocus` to name the
element focus returns to, and `dismiss: { escape, outsidePress }` to turn a
gesture off. Locks and inertness are counted, so overlays nest, and both
adapters release any overlay still open when the surface unmounts, through
`disposeOverlays(portal)`; call it yourself only if you remove a portal outside
an adapter. It finds its
root with `getRootNode()`. It never calls `showModal()`; a `<dialog>` inside the
layer is fine.

Your implementation still owes the accessible name and role of the overlay and
the trigger's `aria-expanded`. A behaviour library such as React Aria remains a
good choice; the starter keeps it. Either way, verify the lifecycle in a browser
with the renderer conformance suite.

## Announcements

Every implementation receives `announce(message, { priority })`. It queues text
(1 to 256 code points) for the surface's polite or assertive live region:
`polite` (the default) waits for the user, `assertive` interrupts. Messages are
spoken in order, each cleared after 150 ms with a 150 ms gap before the next, so
a repeated message is spoken again. At most 8 wait; a full queue drops the
oldest and raises `{ type: "announcement-dropped", nodeId, reason: "queue-full" }`
through `onEvent`, without the text. A bad message throws `RendererError`. An
announcement is never an intent and reaches no host.

```tsx
implement(Toast, ({ props, announce, slot }) => {
  useEffect(() => announce(props.message, { priority: "polite" }), [props.message]);
  return <div className={slot("root")}>{props.message}</div>;
});
```

The visible toast stays a primitive you write; the queue is the accessible half
it shares. The renderer draws the two regions (`[data-lf-live]`, `aria-atomic`,
visually hidden by the base sheet) as the portal's first children once the
portal mounts, and speaks from the frame after. A modal inerts the wrapper, so
regions there would go silent; `openOverlay` never inerts them, and they carry
`data-live-announcer` so React Aria's modals leave them audible too. A behaviour
library that hides everything outside a modal some other way must exempt
`[data-lf-live]`; the conformance case `announcement_is_spoken_once_in_order`
checks it. The server draws no regions, and messages queued before they exist
wait for them.

## Keyboard shortcuts

A node declares its shortcuts as data (`keys`, spec §9), and the surface
dispatches them: a chord raises the node's own event through the same `emit` a
click calls, so confirmation, the emit queue and the host's `checkOffered` apply
unchanged. Both adapters listen for `keydown` on the surface's wrapper and portal
only. A chord does nothing while the user is composing text or holding a key
down, a bare chord (no `mod`, `ctrl` or `alt`) typed into a text input belongs
to the input, and a chord whose node's element is disabled, `aria-disabled`,
inert or missing raises nothing. So put `domId` on the focusable element of every
primitive that may carry `keys`, and say what it does with `aria-keyshortcuts`:

```tsx
import { applePlatform } from "@arnilo/liveframe/dom";
import { ariaKeyShortcuts } from "@arnilo/liveframe/surface";

implement(Button, ({ props, domId, keys, emit, slot }) => (
  <button
    id={domId}
    aria-keyshortcuts={ariaKeyShortcuts(keys, { apple: applePlatform() })}
    className={slot("root")}
    onClick={() => emit("onPress")}
  >
    {props.label}
  </button>
));
```

A server render knows no platform: read `applePlatform()` through
`useSyncExternalStore` with a server value of `false`, as the starter does, so
hydration matches and the client corrects `Control` to `Meta` after.

A `"node"` shortcut fires only while focus is in its node or beneath it; a
`"surface"` shortcut fires with focus anywhere in the surface, and the first in
tree order wins. The validator refuses two always-rendered nodes holding one
surface chord; when two gated nodes that both render hold one, the first raises
and `onEvent` receives `{ type: "shortcut-conflict", key, nodeIds }` once per
accepted tree.

The surface core's `snapshot().shortcuts` lists every shortcut on screen, in
tree order, so an app can draw a shortcut sheet itself (with `/dom`, `update()`
also returns the snapshot):

```tsx
const sheet = core.snapshot().shortcuts.map(({ nodeId, key, label }) => (
  <li key={`${nodeId} ${key}`}>
    <kbd>{key}</kbd> {label ?? nodeId}
  </li>
));
```

The library adds no document-level listener. For a chord that should work with
focus outside the surface, listen yourself and hand it over:

```ts
document.addEventListener("keydown", (event) => {
  const key = chordOf(event, { apple: applePlatform() });
  if (key && core.shortcut(key)) event.preventDefault();
});
```

## Drag, drop and reorder

The tree declares what may move (spec §5, §9): a `draggable` kind's `drag`
payload, a `drop` target and the types it accepts, and a node that offers a
reorder event. The gesture stays in your primitive, which calls three helpers
from `/dom` (re-exported from `/react`). They hold behaviour only: Pointer
Events for mouse, touch and pen, a keyboard model, and one `emit` at the drop,
so the core's and the host's checks apply as they do to a click.

```tsx
import { childKey, dragSource, dropTarget, reorderable } from "@arnilo/liveframe/react";

function Board(input: ImplementationProps<typeof Stack>) {
  const list = useRef<HTMLDivElement>(null);
  const latest = useRef(input);
  latest.current = input;
  const children = input.items.map((item) => item.id).join(" ");
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    // Raise through the latest props, so a re-render does not cancel a drag in progress.
    const node = {
      domId: latest.current.domId,
      emit: (event: string, value: Json) => latest.current.emit(event, value),
      announce: (message: string) => latest.current.announce(message),
    };
    const items = () =>
      [...element.querySelectorAll<HTMLElement>(":scope > [data-key]")].map((item) => ({
        key: item.dataset.key ?? "",
        element: item,
      }));
    return reorderable(element, { node, event: "onReorder", items, describe: (step) => messages[step.type] });
  }, [children]);
  return (
    <div ref={list} className={input.slot("root")}>
      {input.items.map((item) => (
        <div key={item.id} data-key={childKey(item.id)} tabIndex={0}>
          {item.render()}
        </div>
      ))}
    </div>
  );
}
```

- **Reorder.** `reorderable(container, { node, event, items, describe })`
  sends `{ moved, before }` once, at the drop: child keys (`childKey(item.id)`),
  `before` empty when the item moves to the end. Items take
  `touch-action: none` when the helper is called, so set it up again when the
  children change. Moving an item keeps its element, so focus stays on it when
  the next revision draws the new order.
- **Drag and drop.** `dragSource(element, { node, describe, handle? })` on a
  node with `drag`, and `dropTarget(element, { node })` on a node with `drop`.
  A source reaches only targets of its own surface that accept its type; a drop
  raises the target's drop event with the source's payload.
- **Keyboard.** Make each item and source focusable. Space or Enter lifts;
  arrow keys move the item, or the source between accepting targets; Space or
  Enter drops; Escape, Tab or blur cancels. Nothing is sent until the drop, and
  a drop where the item started sends nothing.
- **Announcements.** Each step (`lifted`, `moved`, `over`, `dropped`,
  `cancelled`) goes to your `describe(step)`; what it returns is spoken through
  the node's `announce`. The library ships no strings.
- **Styling.** The helpers set `data-drag-lifted` on the lifted element and
  `data-drag-over` on the target under it. Declare them as app states
  (`vocabulary.states`: `dragLifted`, `dragOver`) and style them in recipes;
  the helpers set no style but the `transform` that follows the pointer and
  `touch-action`.

Pass a node whose `emit` is the current one: `/dom`'s is stable per node id;
in React, read the latest props through a ref, as above and in the starter.
The helpers do not scroll the page at its edges during a pointer drag.

## Read pages of a handle

A tree holds at most 5,000 nodes, so a primitive that shows a long collection reads it beside the tree. The
widget's source answers a handle to a declared `collection` resource (see the host guide), the tree passes it to
a handle prop, and the primitive reads pages through `resource(prop)`. The app supplies the fetcher, which runs
with the viewer's own session and authorises every page:

```tsx
const fetchPage: ResourceFetcher = async ({ handle, cursor, limit }) => {
  const response = await fetch("/api/pages", {
    method: "POST",
    body: JSON.stringify({ handle, cursor, limit }),
  });
  if (!response.ok) throw new Error("page failed");
  return response.json(); // { rows, next?, total? }
};

<Surface {...surfaceProps} tree={tree} resources={fetchPage} />;
```

```tsx
implement(PagedRows, ({ props, resource, slot }) => {
  const [rows, setRows] = useState<readonly Json[]>([]);
  const [next, setNext] = useState<string>();
  const reader = resource("rows"); // the same reader while the node's handle is unchanged
  const load = useCallback(
    (cursor?: string) =>
      reader.read({ ...(cursor ? { cursor } : {}), limit: 100 }).then(
        (page) => {
          setRows((drawn) => (cursor ? [...drawn, ...page.rows] : page.rows));
          setNext(page.next);
        },
        () => {}, // a failed fetch is the primitive's to show
      ),
    [reader],
  );
  useEffect(() => void load(), [load]);
  return (
    <div className={slot("root")} aria-label={props.label}>
      {rows.map((row) => <Row key={String((row as { id: string }).id)} row={row} />)}
      {next && <button onClick={() => load(next)}>More</button>}
    </div>
  );
});
```

- `limit` is clamped to the resource's `maxPage`, and `cursor` is at most 512 characters.
- Before `read` resolves, the surface checks the page: only `rows`, `next` and `total`, every row fitting the
  resource's declared `row`, and at most `pageBytes` of JSON (default 1 MiB, from 1 KiB to 16 MiB on `<Surface>`
  and `mount`). The implementation gets a frozen copy of a page that passed, never one that failed.
- A page that fails rejects the read, draws the node fallback until the node's handle changes, and raises
  `resource-rejected`. A fetcher that throws, or a surface without `resources`, rejects the read and raises
  `resource-failed` without the error's text; the node keeps drawing, so show the failure in the primitive.
- No read raises an intent. The surface keeps no page cache, retry or timer: the implementation keeps its rows,
  and a node whose id and handle are unchanged across revisions keeps the same reader. A read whose node has left
  the tree, or whose surface was replaced or unmounted, rejects and its late answer is discarded.
- The server fetches nothing: read in an effect, as above, and draw the empty or loading state on the server.
  `/dom` implementations call `node.resource(prop)` the same way, after `draw` has returned the element.

The starter's `dataTable` (`packages/starter/src/data-table.tsx`) is a complete primitive on this contract: it
reads as the user scrolls, draws only the rows near the viewport, and keeps select-all as "every row except these"
over rows it has not read, so a bulk action sends the handle and a small selection.

## Save view state per user

A primitive that remembers something for the viewer, such as resized column widths, declares `viewState` in its
definition. The surface validates the value both ways and the app stores it, keyed by node id, wherever it keeps
per-user settings. The widget never sees it and no intent carries it.

```tsx
const [saved, setSaved] = useState(() => loadViewState(user, placement));

<Surface
  {...surfaceProps}
  tree={tree}
  viewState={saved}
  onViewState={(next) => {
    setSaved(next);
    saveViewState(user, placement, next); // debounce here if you like: the library has no timer
  }}
/>;
```

```tsx
implement(DataTable, ({ view, slot }) => {
  const widths = view?.value?.widths ?? defaultWidths;
  const resize = (column: number, width: number) =>
    view?.set({ widths: widths.map((w, i) => (i === column ? width : w)) });
  // …
});
```

- `view` is present when the kind declares `viewState`. `view.value` is the stored value once it fits, or
  `undefined`. `view.set(next)` takes a whole value and returns `false`, with `view-rejected`, when it does not fit;
  an accepted write redraws only that node and calls `onViewState` with the whole next map.
- A stored value is checked when its node is drawn. One that does not fit, or whose node now has another kind, is
  dropped with `view-dropped`, so a schema change never reaches an implementation as a bad value. Entries for nodes
  not in the tree are kept.
- The map holds at most 256 entries and 64 KiB of JSON; entries past that are dropped in map order.
- Passing back the map `onViewState` gave you changes nothing. Pass a different map, such as one loaded later, and
  the nodes whose value changed are drawn again. Without `viewState`, the surface keeps the map while it is mounted.
- `/dom` takes `viewState` and `onViewState` as mount options, `set({ viewState })` passes a new map, and `draw`
  reads `node.view`.

## Upload a file through the app

A primitive that takes a file hands its bytes to the app's uploader and raises the handle it gets back. The bytes
never pass through widget code, the tree or an intent. Declare a `file` resource in the capabilities (with `accept`
and `maxBytes`, which the primitive shows and your uploader enforces), an action whose argument is a handle of it,
and an event that carries `{ handle: "file" }`:

```tsx
<Surface
  {...surfaceProps}
  tree={tree}
  uploads={async (file, { resource }) => {
    const answer = await fetch(`/uploads/${resource}`, { method: "POST", body: file }); // as the viewer
    if (!answer.ok) throw new Error("Upload failed");
    return answer.json(); // { $handle, of: resource }
  }}
/>;

implement(FilePicker, ({ upload, emit, props }) => (
  <FileTrigger
    acceptedFileTypes={props.accept}
    onSelect={(files) => {
      const [file] = files ?? [];
      if (file) upload(file, { resource: "documents.upload" }).then((handle) => emit("onUpload", handle), showError);
    }}
  />
));
```

- `upload(file, { resource })` resolves only a handle whose `of` is `resource`. A resource that is not a kept file
  resource of the manifest, a surface without `uploads`, an uploader that throws, or any other answer rejects with
  `RendererError` and raises `upload-rejected`, which carries neither the file nor your error text.
- The tree binds the event into the action: `{ onUpload: { type: "action", name: "documents.attach", args: {},
  bind: "file" } }`. `emit` refuses a value that is not a handle of a kept file resource (`emit-rejected`,
  `invalid-value`).
- The host trusts the handle only after your `verifyHandle` ([host guide](host.md#handle-an-intent)): check that
  your uploader issued that token to this viewer.
- Your upload endpoint checks the type and size as the bytes arrive; `accept` and `maxBytes` are not enforced by
  the library.
- `/dom` takes `uploads` as a mount option, and `draw` calls `node.upload(file, { resource })`.

## Text input bounds count code points

Schema `maxLength` counts Unicode code points. Native HTML `maxlength` counts
UTF-16 code units: a non-BMP character such as many emoji uses two units. Relying
on it alone rejects valid strings early. Use a controlled local draft and check
`Array.from(nextValue).length <= limit` before accepting changes, then emit the
committed string on your definition's commit events. Preserve composition/IME
behaviour and avoid splitting surrogate pairs. Three emoji fit a code-point
limit of three; a fourth does not. Grapheme clusters may contain multiple code
points. The host independently checks the committed string against its schema.

## Server rendering and hydration

Use the same implementations, installed documents, tree, identities and fallback
on the server and first client render. Implementations must render without DOM
access. `portal` is `undefined` during server rendering and the first,
hydrating client render, so portal overlays wait until mount. Hydration draws
each implementation once, as the server did; after mount, only the
implementations declared with `{ portal: true }` draw again, with `portal` set,
and nothing else re-renders. Content an implementation draws into `portal` is
therefore not in the server's markup. A client mount that does not hydrate
(`createRoot`) commits the wrapper and portal container first and then draws
the tree once with `portal` already set, before the browser paints, so each
implementation renders once and a declared one never sees `portal` undefined.

On the server, React's error boundaries do not catch implementation failures.
Catch around `renderToString` and supply fallback markup:

```tsx
import { renderToString } from "react-dom/server";

let html: string;
try {
  html = renderToString(<GuideSurface tree={tree} onIntent={() => {}} />);
} catch (error) {
  reportError(error); // Your server's error reporter.
  html = renderToString(<p>Unavailable</p>);
}
```

`reportError` is host-owned. Insert `html` into your app's root using its normal
HTML response path. Transfer the tree and validator documents with your framework's
safe JSON serialization, and load the matching styles. For a successful server
render, the client hydrates that root:

```tsx
import { hydrateRoot } from "react-dom/client";

hydrateRoot(container, <GuideSurface tree={tree} onIntent={sendIntent} />, {
  onRecoverableError: reportError,
});
```

`container`, `sendIntent` and `reportError` belong to your host. Successful renders
and invalid-tree fallbacks hydrate with matching markup. If an implementation
threw on the server and you substituted the bare fallback, hydrating `Surface`
can report a recoverable mismatch and switch to client rendering. Do not treat
that replacement path as mismatch-free hydration. On the client, an implementation
render failure shows `fallback` at that node; healthy siblings remain visible.

### Stream the server render

`Surface` also renders with React's streaming server APIs, `renderToPipeableStream`
on Node and `renderToReadableStream` on Bun, Deno, edge runtimes and the browser,
and inside a `<Suspense>` boundary. It never suspends: it validates and draws the
tree as it renders, so its boundary is complete in the shell, and the streamed
markup is what `renderToString` gives for the same boundary. An invalid tree
streams the fallback and calls no implementation.

```tsx
import { Suspense } from "react";
import { renderToPipeableStream } from "react-dom/server";

const { pipe } = renderToPipeableStream(
  <Suspense fallback={null}>
    <GuideSurface tree={tree} onIntent={() => {}} />
  </Suspense>,
  { bootstrapModules: ["/client.js"], onShellReady: () => pipe(response), onError: reportError },
);
```

Hydrate with the same boundary around the surface. Each boundary hydrates on its
own, so the surface answers intents while a sibling boundary is still waiting for
the server, and a tree that arrives then is validated once and drawn; its revision
is the one intents carry. Keep the tree's state inside the surface's boundary.
State held above a sibling that is still pending re-renders that sibling, and
React drops its server markup and renders it on the client instead.

The surface can answer early only if the client's code runs before the response
ends. `bootstrapModules` and `bootstrapScripts` load the client as an external async
script. WebKit, Safari's engine, runs such a script only once the document has
finished loading (checked with the WebKit build Playwright runs), so there every
boundary hydrates at the end of the response. An inline script runs as it arrives
in every engine: pass the client's entry as `bootstrapScriptContent`, built as a
classic script (an IIFE bundle), when a surface must answer beside a pending
boundary in Safari too.

A streaming server changes how an implementation that throws is reported. Outside
any boundary it fails the shell (`onShellError`); inside one, React calls `onError`,
streams that boundary's fallback, and renders the boundary on the client, where
the node fallback shows at the failing node. `renderToString` still throws, as
above.

What the server's markup holds of an overlay depends on where the implementation
draws it. Content an implementation draws into `portal` is not in the server's
HTML: `portal` is undefined there, and the content appears after mount. An
overlay the implementation keeps in the DOM tree, such as an always-rendered
dialog element or a popover that the top layer shows, is in the server's HTML
like any other node.

React documents [error-boundary limitations](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)
and [matching hydration output](https://react.dev/reference/react-dom/client/hydrateRoot#caveats).
The executable example is [renderer-guide.tsx](https://github.com/ashiqrniloy/liveframe/blob/main/src/__tests__/fixtures/renderer-guide.tsx);
its test checks that this page includes it verbatim, validates its tree and checks
server markup and invalid-tree fallback. Existing renderer browser tests exercise
hydration, streamed hydration beside a pending boundary, state retention, overlays
and switching.

## What a surface costs

[The model's cost table](model.md#what-a-surface-costs-in-the-browser) sets `<Surface>`
and `/dom` beside hand-written React components that draw the same DOM: the mount, a
one-row update and the heap per node, at 675 nodes and at the 4,994-node limit.
What a surface adds grows with the nodes it holds, so what your app controls is:

- **Nodes on screen.** Draw the rows around the visible range, not the whole list
  ([lists longer than the node limit](sdk.md#lists-longer-than-the-node-limit)), and mark
  long repeated content `deferOffscreen` so the engine skips its layout and paint while
  it is offscreen.
- **Patches, not whole trees.** Pass `validatePatched`'s result to the surface. Only the
  touched path is visited, where a whole tree is walked and compared node by node.
- **One renderer per page.** Call `createRenderer` once, at startup, and draw every
  surface with its `Surface`: the implementations are checked once, and a renderer made
  during a render is a new component type, which mounts its tree again. Pass the same
  catalog object everywhere: each kind's event checks and slot classes are cached per
  catalog object.

## Render without a framework

`@arnilo/liveframe/dom` draws a surface with plain DOM: no React, no JSX, no templates. It sits on the same
framework-free core as `/react` (spec §11, "The DOM adapter") and is client-only: it has no server rendering or
hydration. Implementations are the app's compiled code, as with `/react`.

### Implement each kind

`implement(definition, draw, hooks?)` binds a kind to a function that draws it. `draw(node, element?)` creates the
node's element when `element` is undefined and otherwise updates the element it returned last time, then returns
it. The adapter calls it only for a node whose context changed, so an unchanged row keeps its element, its focus,
its scroll and its typed input; returning a different element replaces the old one. Each kind of the catalog needs
one implementation, or `createDomRenderer` throws `RendererError` with `/react`'s `catalog-mismatch` errors.

```ts
const Stack = implement(stackDefinition, (node, element) => {
  const el = element ?? document.createElement("div");
  el.id = node.domId; // so another node's reference can name it
  el.className = node.slot("root");
  el.removeAttribute("style");
  for (const [name, value] of Object.entries(node.style)) (el as HTMLElement).style.setProperty(name, value);
  place(el, node.children); // keeps the children already in place and moves only the rest
  return el;
});

const Text = implement(textDefinition, (node, element) => {
  const el = element ?? document.createElement("p");
  el.id = node.domId;
  el.className = node.slot("root");
  el.textContent = String(node.props.text);
  return el;
});

const Button = implement(buttonDefinition, (node, element) => {
  const el = (element as HTMLButtonElement | undefined) ?? document.createElement("button");
  if (!element) {
    el.type = "button";
    // Added once: `emit` is stable for the node and raises through its current context.
    el.addEventListener("click", () => node.emit("onPress"));
  }
  el.id = node.domId;
  el.className = node.slot("root");
  el.textContent = String(node.props.label);
  el.disabled = node.props.disabled === true;
  return el;
});
```

`node` carries what `/react`'s props carry: `props` (validated, with `bind` applied), `domId`, `slot(name)`,
`style` (keyed by CSS property name, ready for `style.setProperty`; see below), `events`, `emit`, `announce`, the drawn `children`, the
child `items` (each with `render()`) for a collection that wraps each child itself, and `portal`, the surface's
scoped overlay container. `emit` is stable for the node id, so a listener added when the element is created stays
right. `hooks.dispose(element)` runs once when the node leaves the tree or its element is replaced: remove what
the implementation added outside its element there, such as an overlay in `portal`.

`style` holds longhands for padding, margin and grid placement (`padding-block-start`, not `padding`), and no two of
them set the same side. An implementation that overrides a side writes the longhand, not `padding`: a shorthand beside
its longhands can draw differently after an update than on a fresh page. This holds for `/react`'s `style` prop too. An
implementation that writes only what changed must also remove the names that are gone.

`place(parent, nodes)` makes `parent`'s children exactly `nodes`. It keeps the longest run already in order and
moves only the rest, using `moveBefore` where the engine has it (focus and other state survive the move) and
`insertBefore` otherwise. An element still playing its exit motion (`data-lf-exiting`) stays until the adapter
removes it.

### Mount a surface

```ts
const { mount } = createDomRenderer({ catalog, implementations: [Stack, Text, Button, ...others] });

const surface = mount(app, {
  validator, // the host's compiled validator: every arrival is checked again
  theme,
  designSystem,
  onIntent: (intent) => send(intent), // complete intents only; `setLocal` never arrives here
  fallback: () => Object.assign(document.createElement("p"), { textContent: "Unavailable" }),
});

const drawn = surface.update(tree); // validates, then draws before it returns
if (!drawn.ok) console.warn(drawn.errors); // the fallback is on screen
surface.set({ theme: dark }); // runs the switching sequence on the wrapper and the portal
```

`mount(container, options)` appends a wrapper and a sibling portal container, both carrying the scope attributes.
It takes `/react`'s options: `validator`, `theme`, `designSystem`, `transparency`, `density`, `onIntent`, `confirm`,
`onEvent`, `limits`, `fallback`, `invalid`, `focusContinuity` and `initialLocal`, plus host-only `wrapperClass` and
`portalClass`, and `isolation` with `sheets` (below). `fallback` is a function that returns a new element each call. It returns:

- `update(tree)`, which validates the arrival through the core and draws before it returns. An invalid arrival
  draws only `fallback()`, or keeps the last tree with `data-lf-stale` and `aria-busy` under `invalid:
  "keep-last"`. A lower revision of the same surface is ignored; a different `surfaceId` replaces the surface.
- `set(partial)`, which changes any option but `validator`, `isolation` and `initialLocal`. A new theme, design system, transparency or density runs the
  switching sequence of spec §6.4 on the wrapper and the portal together, and plays no motion. Passing an undeclared
  `density` to `mount` or `set` throws `RendererError`.
- `snapshot()`, which returns the surface's current `SurfaceSnapshot` (including the `shortcuts` currently on screen).
- `shortcut(key, focusedNodeId?)`, which dispatches a shortcut chord through the surface with the same element guards as a `keydown`.
- `dispose()`, which disposes every drawn node and removes both containers.

The rest of this guide holds for `/dom` as it does for `/react`:

- A `draw` that throws draws `fallback()` at that node only, raises `implementation-failed` and is retried on the
  next arrival.
- Focus continuity, the focus mark and design-system motion follow the same rules and the same code (see "Keep
  focus in the surface when a row disappears" and "Enter, exit and reorder motion").
- Local state, `setLocal`, compound `local` writes and `fromLocal` are applied in the core; `onIntent` receives
  complete intents only. An `add`, `remove` or `toggle` write is resolved to the next whole array before it is
  checked, so an `add` past `maxItems` is `emit-rejected` (`invalid-local`) and changes nothing.

### Keep the page's CSS out

A surface on someone else's page meets their CSS: a universal reset, `div { display: none !important }`, a font
on `body`. Mount it in shadow mode and pass the sheets the surface needs:

```ts
const surface = mount(app, {
  ...options,
  isolation: "shadow",
  sheets: [base, primitiveCss, themeSheet, designSystemSheet], // CSS text or constructed CSSStyleSheets
});
```

`mount` attaches an open shadow root to `app` and draws the wrapper and the portal inside it. The root adopts an
isolation sheet, `:host{all:initial!important;display:block!important}`, then `sheets` in order; text is built
into a constructed sheet once per renderer and shared by every surface. Nothing is added to the document, so do
not also insert these sheets there. Page selectors cannot match inside the root, and an `!important` rule in the
shadow tree beats the page's, so neither page rules nor inherited page typography and colour reach the surface.
Focus continuity, the focus mark, motion, shortcuts, overlays and the drag helpers all work inside the root:
they look elements up through the wrapper's root node, never the document.

Isolation is fixed at mount; `set({ sheets })` adopts a new list, for example after loading another design
system. Four things still cross the boundary, by design: `rem` follows the page's root font size (a user's
font-size preference), fonts must be loaded by `@font-face` in the document, `dir` inherits from the page, and
`--lf-m` is registered for the whole document with `CSS.registerProperty`, because a shadow tree ignores
`@property`. Nested surfaces are not isolated from each other. A closed shadow root is not offered: it would
stop conformance drivers and assistive-technology tooling, and protects nothing against page script.

### Wrap it in a custom element

`@arnilo/liveframe/dom/element` ships `defineSurfaceElement(renderer, defaults?)`, a thin shell over `mount` in its own
subpath so an app that never registers an element bundles none of it. Importing the module registers nothing; call
`defineSurfaceElement` to register the tag (default `lf-surface`, default isolation `"shadow"`). A taken or invalid tag
throws `RendererError`.

```ts
const renderer = createDomRenderer({ catalog, implementations: [Stack, Text, Button, ...others] });
defineSurfaceElement(renderer); // registers <lf-surface>; importing the module registers nothing

const el = document.createElement("lf-surface") as SurfaceElement;
el.options = {
  validator,
  theme,
  designSystem,
  themes: [theme, dark],
  onIntent: send,
  fallback: () => Object.assign(document.createElement("p"), { textContent: "Unavailable" }),
  sheets: [], // CSS text or constructed CSSStyleSheets adopted into the shadow root
};
el.tree = tree; // kept and drawn on connect; setting an invalid tree draws the fallback
```

Object inputs are properties: `options` (everything `mount` takes, plus optional `themes` and `designSystems` lists the
attributes pick from) and `tree` (validated and drawn through `update`, or kept until connect). Properties set before
the element upgrades are promoted in the constructor. String inputs are attributes: `theme`, `design-system`
(`id@version` from the installed list; unknown values are ignored and the current one stays), `transparency` and
`isolation` (`"shadow"` or `"none"`, re-mounting on change). Connecting mounts, disconnecting disposes, and moving the
element re-mounts with local state reset. The element exposes `snapshot()` and `shortcut()` so the embedding page can
draw a shortcut sheet or forward chords.

Prove a DOM registry — on a plain page or inside `<lf-surface>` with `domConformancePage({ ..., element: true })` — with
`@arnilo/liveframe/conformance/dom` ([conformance guide](conformance.md)).

### Writing another renderer

`@arnilo/liveframe/react` and `/dom` are thin adapters over `@arnilo/liveframe/surface`, the framework-independent
core. The core validates arrivals, applies the revision rules, builds a context for each node, completes and gates
intents, and keeps the surface's local state. It imports no framework and touches no DOM, so an adapter for Solid
or another framework is written on it.

```ts
import { createSurfaceCore, type NodeContext } from "@arnilo/liveframe/surface";

const core = createSurfaceCore({
  catalog, // the validated catalog the validator was compiled with
  validator,
  onIntent, // read when it is used, so a host may pass accessors
  confirm,
  domIdPrefix: "surface-1", // unique per surface on the page
  onEvent: (event) => logger.warn("liveframe", event), // optional; see "Watch what the surface rejects"
});
const detach = core.attach(); // mounted: a confirmed intent may still dispatch

function draw() {
  const { valid, root } = core.snapshot();
  if (!valid) return show(fallback); // an invalid arrival: the whole surface
  show(root ? element(root) : nothing);
}
core.subscribe(draw); // local-state changes: a new snapshot, with unchanged contexts kept
core.accept(tree);
draw();
```

Rules for the adapter:

- Draw `NodeContext`s, never the raw tree. A context holds the effective `props` (with `bind` applied and
  re-validated), the recipe classes from `slot(name)`, the `recipe` name that `resolveDesign(…).part` takes, the
  root's `style`, `events`, `emit(event, value?)`,
  `announce(message, options?)` and the `items` that render (a node whose `when` is false is not among them).
- Reuse an element while its context is the same object. The core keeps a context's identity until the node or a
  local value it reads changes, so identity is the cheapest "has this changed" test.
- Draw the node fallback when `context.fault` is set, and call `core.fail(context.node)` when your own
  implementation of a node throws, so the next arrival retries it instead of reusing it. `fail` is also what
  raises the `implementation-failed` event.
- Call `core.accept(tree)` for every arrival; it is cheap for an input it already holds and never notifies
  subscribers. It changes the core at once, so call it while your framework renders only if every render is
  committed; if renders can be discarded, call it when the frame commits, or the core (and the origin `emit`
  reports) runs ahead of the screen. Draw from `core.snapshot()`.
- Put each context's `domId` on the element you render, so `refProps` references resolve.
- Draw the live regions as the portal's first children and pass their writer to `core.speak(speaker)` a frame
  after they are in the page; the returned function stops speaking and keeps the rest queued.
- Focus continuity, overlays, scope attributes, theme switching (§6.4) and motion (§11) are the adapter's: the
  core knows nothing about the page.

`/dom` is written on this API alone. A browser test draws every proof scenario with it and with `/react`
(`src/__tests__/surface-dom-parity.test.ts`) and compares the `data-lf-node` structure, slot classes and bound
props.

### Draw without a browser

A client can draw a surface with its own toolkit, in any language, if it embeds a JavaScript engine for the
validator and the surface core. The library ships the parts that must be the same everywhere: the
[bundle](packages.md#draw-without-a-browser), the design as values, and a
[suite](conformance.md#prove-a-renderer-without-a-browser) that judges the result. It ships no native renderer. `/preview` shows
the web drawing, so what an author sees there can differ from your window.

The client does these itself: text shaping and measuring, layout, focus order, overlays,
scrolling, motion, accessibility objects, images and files.

The repository has a small complete example, its test renderer
([`plain-renderer.ts`](https://github.com/ashiqrniloy/liveframe/blob/main/src/__tests__/fixtures/plain-renderer.ts)):
it draws plain records and passes the suite inside QuickJS. It applies no style props; the functions for those are in
[`plain-style.ts`](https://github.com/ashiqrniloy/liveframe/blob/main/src/__tests__/fixtures/plain-style.ts).

#### Run the core in an engine

Load `surface.bundle.js` once as an ES module, with your own small module beside it that
takes and answers JSON. An engine resolves no package names, so its module loader maps them: give the bundle's text
for `@arnilo/liveframe`, and `export * from "@arnilo/liveframe";` for `@arnilo/liveframe/surface`. Two copies of the
bundle do not know each other's validators.

```ts
import { compileValidator, resolveDesign } from "@arnilo/liveframe";
import { createSurfaceCore } from "@arnilo/liveframe/surface";

const validator = compileValidator({ catalog, capabilities, manifest });
const design = resolveDesign(system, { catalog, registry: {} });
const core = createSurfaceCore({
  catalog,
  validator,
  onIntent(intent, origin) { queue.push({ intent, origin }); }, // the host drains the queue
  confirm: async (intent) => ask(intent),
  timers, // { setTimeout, clearTimeout } from the host
  intentId, // from the host's random source
});
core.attach();
```

- **Validate in the client.** Pass each arrival to the engine as text, cap its length first, and parse it there. An
  object made in another context is refused. Text nested too deeply throws inside the engine, which then goes on
  working; give the engine a small stack (the tests use 128 KiB), because a large one can overflow the host's own. Without
  this validation a faulty host decides what your client draws and which actions it offers (law 2).
- **Run pending jobs** after every call into the engine and every timer. A confirmed intent, and one held behind an
  unanswered `onIntent` promise, are sent only then. An `onIntent` that returns nothing holds nothing back.
- **Pass `timers`.** Without them a rated event is sent at once, every time, and announcements are spoken without the pause
  that lets a reader hear a repeat.
- **Pass `intentId`.** It returns 16 to 64 characters of `A–Z a–z 0–9 _ -`, new each time, and must not throw. The
  default is built on `Math.random`, so its ids can be guessed.
- **Call `attach()`** when the window shows. A confirmation answered on a detached surface sends nothing.
- **Redraw after `accept`** and in `subscribe`, and look at `snapshot().valid` first: when it is false, draw the fallback and
  no node. Apply a patch with `validatePatched(tree, patch, validator)`, then `accept` its value.
- **Follow the focus mark.** After each `accept`, compare `snapshot().focus` with the last one you saw. When it is set and
  has changed, move the focus to that node, once.
- Never keep a context after the next snapshot, and copy only the fields you draw to the host. A context holds
  functions and its whole subtree.

#### Look up what a part looks like

`context.recipe` names the node's entry in both tables, so no class name has to be read. Pass
the states of the part and those of its root:

```ts
const { recipe, structure } = design.part(context.recipe, "label", ["hover"], ["selected"]);
```

- `states` hold on the part itself. `rootStates` hold on the node's root, and on any root around it with the same
  `recipe`. The function knows the order, and what `disabled` and `pending` cancel.
- A part has the state `focus` while it, or something inside it, has the focus and the focus should show: the user
  reached it by keyboard, or it takes text. A button that was just clicked does not have it. `alternate` is a root at an even
  place among its siblings.
- Each part has one slot. Draw one `root` for a node.
- The [structure table](formats.md#the-structure-table) says what each word of `structure` means. `left` and `right`
  mean the start and the end of a line everywhere, so they change sides in right-to-left text.
- Colours are theme roles. The drawn alpha is the theme colour's alpha times the one stated with the role, and for
  `backgroundColor` alone also times `backgroundOpacity`. When the user asks for reduced transparency, keep only the theme
  colour's alpha and draw no backdrop blur or saturation.
- `animation` names an entry of `design.motions`. Under reduced motion draw no animation, no transition and no
  `translateY`: the part looks as its recipe says, not as the last keyframe.
- What a typography role leaves out is: letter spacing 0, no text transform, font stretch 100, no size adjustment.
  Border style is `solid` unless stated, and `radius: "full"` is 9999 px. A structure track of `1fr` does not
  shrink below its content's longest word.
- Text colour, type, text alignment and the single line of `lines` are inherited from the part around, unless a recipe,
  the table or a style prop states them.

#### Apply style props

`context.node.style` is the validated value, with names and breakpoints in it; `context.style` is CSS text and of no
use here. A value is a name, a literal, or a record of those by breakpoint. These functions pick the value and
its order, and a test compares them with the sheets in three browsers:

```ts
import { type Catalog, type ResolvedDesign, styleProps } from "@arnilo/liveframe";

const isResponsive = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);

/** The breakpoints a container reaches, narrowest first. `width` is its content width and `rem` the root font size. */
export function reached(catalog: Catalog, { values }: ResolvedDesign, width: number, rem: number): string[] {
  const pixels = (name: string, root: number) => {
    const { value, unit } = values[name] as ResolvedDesign["values"][string];
    return unit === "rem" ? value * root : value;
  };
  // The order counts 1rem as 16px whatever the root size; the comparison does not.
  const order = [...catalog.vocabulary.breakpoints].sort(
    (a, b) => pixels(a, 16) - pixels(b, 16) || a.localeCompare(b),
  );
  const last = order.filter((name) => width >= pixels(name, rem)).at(-1);
  return last === undefined ? [] : order.slice(0, order.indexOf(last) + 1);
}

/** The props in the order they apply, so a later one wins where two set the same side. */
export function styleAt(style: Readonly<Record<string, unknown>>, breakpoints: readonly string[]): [string, unknown][] {
  const names = ["base", ...breakpoints];
  const responsive = styleProps.filter((prop) => isResponsive(style[prop]));
  const plain = Object.keys(style).filter((prop) => !isResponsive(style[prop]));
  return [
    ...responsive.map((prop): [string, unknown] => {
      const stated = style[prop] as Readonly<Record<string, unknown>>;
      return [prop, stated[names.filter((name) => Object.hasOwn(stated, name)).at(-1) as string]];
    }),
    ...plain.map((prop): [string, unknown] => [prop, style[prop]]),
  ];
}
```

- Names of space, radius and size are in `design.values`. `surface` and `fill` are colour roles of the theme, `tone` maps
  to one through `catalog.vocabulary.tones`, `textStyle` is a typography role of the theme, and `layer` is a place in
  `catalog.vocabulary.layers`, higher over lower.
- A `1fr` track in the style props `columns` and `rows` may shrink below its content, as `minmax(0, 1fr)` does.
- The container is the nearest ancestor whose own `container` is `inline` at its width, else the surface. A node's own
  `container` does not affect the node.
- Overlay content starts again from the surface, wherever its node is in the tree. One exception is in today's sheets: inside
  an overlay, what is below a node that states any `container`, even `none`, does not see the surface's width.
- A style prop is drawn on the root and wins over the recipe and the structure in every state.
- Keep the key order of the JSON: it decides between `padding` and `paddingTop`.

#### What it costs

Measured in the repository's QuickJS (Bellard's, as WebAssembly) on a 16-CPU Linux machine at load 30, with the
proof's 679-node surface. A native engine build will differ.

| Step | Time | Engine memory after it |
| --- | --- | --- |
| Load the bundle | 229 ms | 1.2 MiB |
| Compile the validator | 88 ms | 2.0 MiB |
| Accept the tree and draw it once | 137 ms (accept only) | 2.6 MiB |
| Apply a one-node patch | 2 ms | |

If starting a window must take less, start the engine before it, or keep one engine for several surfaces. A host that
validates elsewhere saves this time only where the client and that validator are one trusted program.

**Long sessions.** That engine does not free what `WeakMap` entries hold while the map lives. The same surface
grows by about 12 KiB a patch: 48 MiB after 4,000. QuickJS-NG stays flat, so prefer it for a surface that stays open. Otherwise
replace the core now and then: read `snapshot().local`, call the `detach` that `attach()` returned, create a core with the same
validator, your `viewState` and that record as `initialLocal`, `accept` the current tree, then `attach`, `subscribe` and `speak`
again. Set `initialLocal` back to `undefined` in the options right after that `accept`. The core reads it for each new
`surfaceId`, so a draft from this surface would otherwise appear in the next one.

Replace it only right after accepting a new revision, with no confirmation open, no `onIntent` promise unanswered and no
rated event waiting. The new core does not know the old one's pending work: a value set `until: "revision"` would stay for
good, and a waiting intent would be dropped.

The engine's memory limit is not a hard cap: it counts allocations, not their size. Where the engine runs as WebAssembly, give
its memory a `maximum`; elsewhere, limit the process.
