# Projecting and loading styles

`@arnilo/liveframe/css` turns a catalog, theme and design system into CSS strings
and gives renderers plain attributes, classes and style declarations. It has no
DOM dependency and inserts nothing into the page. The host loads the sheets and
draws validated trees with its own primitive implementations.

The package is pre-1.0. The CSS projection is implemented, and the public
React renderer ships in `@arnilo/liveframe/react`. See the [format guide](formats.md#theme) for theme,
design-system and vocabulary formats, and [spec §6.4](spec.md#64-how-styling-reaches-the-screen)
for the normative projection contract.

Run the [conformance kit](conformance.md) against your installed styles and app
CSS, then prove styled-state reachability with your primitive implementations.

## Generate three independent sheets

A catalog with a [`structure` table](formats.md#the-structure-table) has a fourth, from
`structureCss(catalog)`; see [App primitive CSS](#app-primitive-css).

Use the same installed catalog for every theme and design system on a page.
The host supplies `catalog`, `theme` and `designSystem`; `registry` is a plain record of
installed design systems keyed by `id@version`, used to resolve inheritance.
It can be empty when the system has no parent.

```ts
import type { Result } from "@arnilo/liveframe";
import { baseCss, designSystemCss, themeCss } from "@arnilo/liveframe/css";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const sheets = {
  base: value(baseCss(catalog)),
  theme: value(themeCss(theme, catalog)),
  designSystem: value(designSystemCss(designSystem, { catalog, registry })),
};
```

All three functions return `Result<string>`, validating inputs before emitting
anything. Invalid inputs return typed errors with no partial sheet. Identical
inputs, including inputs with reordered object keys, produce identical bytes.

Declare required contrast pairs in the catalog vocabulary (see the
[theme format](formats.md#theme)). `validateTheme`, `themeCss` and the conformance
kit's `every_theme_installs` case check every supplied theme, including alpha
compositing and optional upper bounds/orderings. A failure returns
`insufficient-contrast`; a translucent background without an opaque declared
`contrastBase` is invalid theme data. These checks run when installing/generating
styles; cache installed inputs and sheets to avoid repeating them per render.

Vocabulary pairs are declared by hand, so they miss pairs only the recipes create:
`textColor` on a `backgroundColor`, a `placeholderColor`, a border or a focus
outline. `auditContrast({ theme, designSystem, catalog, registry?, minimums? })`
from `@arnilo/liveframe` closes that gap. It resolves every `(kind, variant,
slot, state)` through the same cascade and reports each pair below its
threshold: text and placeholder colours against the effective background
(the slot's, else its kind's root slot's, else the vocabulary's `contrastBase`)
at 4.5:1, or 3:1 for large text from the resolved typography role (18 pt, or
14 pt at weight 700 or more, WCAG 2.2 §1.4.3); and, for kinds that declare
events, `borderColor` at rest and `outlineColor` at focus at 3:1 (WCAG 2.2
§1.4.11). Alpha composites the way §6.5 defines it — theme alpha, role alpha
and `backgroundOpacity` once each — and a pair whose background cannot be
resolved is reported as `unresolved-background` rather than measured against a
guess. Each finding names the recipe key, both roles, the ratio to two decimals
and the threshold. It is an install-time audit, never part of a render, and it
grants nothing: it reads the theme's roles and introduces no colour.

```ts
const audit = auditContrast({ theme, designSystem, catalog, registry });
if (!audit.ok) report(audit.errors); // the same typed errors the install validators give
else for (const finding of audit.value) report(finding); // key, foreground, background, ratio, minimum
```

Opt in to failing on findings with the conformance kit:
`designSystemSuite({ catalog, themes, designSystems, contrast: true })`, or
`contrast: { minimums: { text, largeText, nonText } }` to override thresholds.

| Sheet | Contents | Regenerate when |
| --- | --- | --- |
| Base | Generic reset, surface typography, optional containment, preference and switching overrides | The catalog changes |
| Theme | Colour and typography variables, `color-scheme` | The theme or catalog changes |
| Design system | Design-value variables, recipes, ordered states, container breakpoints, forced-colour cues | The system, an inherited system or catalog changes |

For a fixed catalog, N themes and M design systems need N + M + 1 sheets.
Generate and cache them by input, including inherited systems, rather than per
widget render. Treat installed inputs as immutable. A theme change does not
require regenerating a design-system sheet.

The host can serve each string as a CSS file with a `<link rel="stylesheet">`,
or set a `<style>` element's `textContent` to the string. Load base, theme and
design-system sheets before displaying a surface; preload alternate sheets
before a switch. Sheets use surface scopes and can coexist on one page.
They are emitted outside cascade layers; the host chooses any layer policy.
The reset affects surface descendants, so unrelated host markup stays outside
its scope. Host CSS can still override rules through the normal cascade.

The host authorizes sheet loading through its CSP: allow the stylesheet URL or
use the appropriate nonce for a `<style>` element. Server-rendered layout uses
inline style attributes, which require `style-src-attr 'unsafe-inline'`. A sheet
nonce does not authorize those attributes; an atomic-class alternative is not
provided. A surface rendered only in the browser needs no such allowance: React
and `/dom` implementations that apply `style` through `element.style` write
through the CSSOM, which `style-src-attr` does not govern, while a hydrated
surface keeps its blocked server attributes.

## Isolate a surface from the page

A surface drawn with `/dom`'s `mount(container, { isolation: "shadow", sheets })` lives in an open shadow root
that adopts `sheets` (base, primitives, themes, design systems, in that order) after one isolation sheet,
`:host{all:initial!important;display:block!important}`. Page selectors, `!important` resets and inherited page
typography do not reach it, and none of its sheets enter the document. The sheets are unchanged: every rule
hangs off `[data-lf-ds]` or `[data-lf-portal]`, which match inside the root as they do outside
([renderer guide](renderer.md#keep-the-pages-css-out)).

The base sheet sets `--lf-alpha`, `--lf-motion` and each declared extension variable to `initial` on the scope
elements, in both modes, so a page's `--lf-*` value does not inherit into a surface; the theme, design-system
and responsive rules set the other families where they are read. The limits are these:

- `rem` resolves against the page's root font size, inside a shadow root too. That is how a user's font-size
  preference reaches the surface; a design system that must ignore the page's size uses `px`.
- `@font-face` is ignored inside a shadow tree: load fonts in the document.
- `dir` inherits from the page, as the spec expects.
- `@property` is ignored inside a shadow tree, so shadow mode registers `registeredProperties` from `/css`
  (`--lf-m`) for the whole document with `CSS.registerProperty`.

A light-DOM reset cannot stop a page rule marked `!important`; only shadow mode does. Inline style attributes and
the CSP rules above are unchanged by isolation.

## Nest a surface in a slot

A layout widget's slot nodes (spec §5) are places the host fills with other surfaces. By default a nested
surface is not isolated: the outer design system's descendant rules reach it, and every property its own
system leaves unset leaks in. A host that nests surfaces projects the nested sheets instead:

```ts
const base = value(baseCss(catalog, { nested: true }));
const structure = value(structureCss(catalog, { nested: true })); // for a catalog with a `structure` table
const system = value(designSystemCss(rack, { catalog, registry, nested: true }));
const theme = value(themeCss(rackTheme, catalog)); // no option: its rules match only the root
```

Each descendant rule then sits in `@scope (<root>) to ([data-lf-ds])`, so it stops at any element that
carries `data-lf-ds`: a nested surface's root and its portal. Nothing else changes for the host: the same
scope attributes, the same switching sequence, and each surface keeps its own theme, design system,
transparency and density whatever surrounds it. Inherited `--lf-*` variables need no reset, because each
surface's own sheets set every one its rules read.

Two things to know before turning it on:

- **The floor rises for the nested output.** `@scope` is Baseline 2025 (Firefox 146). A host that must stay on
  the 2024 floor leaves `nested` off and mounts each nested surface with `/dom`'s shadow mode in the slot.
- **One cascade change.** Scope proximity ranks before order of appearance, so a scoped surface rule now wins
  over an unscoped host rule of equal specificity, even one that comes later. A host rule that must win over
  a surface needs higher specificity, or the host imports the surface sheets into a cascade layer below its
  own rules (layers rank before specificity and proximity). In the structure sheet only state rules are
  scoped, so one class of app CSS still wins over a part's `rest` structure, but not over its states.

Sibling surfaces draw the same with or without `nested`. The sheets grow by about 3% for the proof systems.

## Two catalog majors on one page

A design system is compiled for one catalog, so generate each major's sheets from
its own catalog and give the two design systems different `id@version` identities:

```ts
const v1Sheet = value(designSystemCss(acmeV1, { catalog: catalogV1, registry }));
const v2Sheet = value(designSystemCss(acmeV2, { catalog: catalogV2, registry })); // id "acme-ds-v2"
```

Each sheet is scoped under `:where([data-lf-ds="<id>@<version>"])`, so the two never
meet on a page. Draw both with one renderer from `createRenderer({ catalogs })`
([renderer](renderer.md#draw-two-catalog-majors-on-one-page)). The base and theme
sheets may come from either catalog when both majors share the vocabulary.

App primitive CSS and the structure sheet name slot classes only, so they cannot tell
one major's `button` from the other's. Load one structure sheet when both majors have the
same table. When the tables differ, draw one major in a shadow root
(`isolation: "shadow"`) with its own sheets.

## Scope a surface and project a node

```ts
import { slotClass, styleDeclarations, surfaceAttributes } from "@arnilo/liveframe/css";

const attributes = surfaceAttributes({ theme, designSystem, tree });
// { class: "lf_surface lf_container", "data-lf-theme": "acme@1", "data-lf-ds": "rack@1" }

const root = slotClass("button", "primary", "root");
const label = slotClass("button", "primary", "label");
const layout = styleDeclarations(tree.root.style ?? {}, catalog);
// layout: { style: Record<string, string>, classes: readonly string[] }
```

Apply `attributes` to the surface root. Its `class` always includes `lf_surface`;
`lf_container` appears only if the tree contains responsive style values.
`data-lf-theme` and `data-lf-ds` select `id@version` sheets independently. Surfaces
nest only inside a slot node, through `fill`, with the nested sheets
([below](#nest-a-surface-in-a-slot)). Put this scope
container above the rendered tree root: a size query styles descendants, so a
responsive tree root cannot use itself as its query container.

Apply each node's `layout.classes` alongside its root slot class and set every
entry of `layout.style` through the renderer's style object. Ordinary property
names use camel case, such as `paddingInlineStart`; responsive custom properties
keep their `--lf-r-*` names. Padding, margin and grid placement are always
longhands: `padding` arrives as `paddingBlockStart`, `paddingBlockEnd`,
`paddingInlineStart` and `paddingInlineEnd`, `paddingTop` as
`paddingBlockStart`, and `placeArea` as the four grid lines. No two of them set
the same side, so a renderer may write only the ones that changed. To override a
side in your implementation, write its longhand, not `padding`. A DOM host
assigns ordinary properties on `element.style` and uses `element.style.setProperty(name, value)` for custom
properties. React accepts this shape as its `style` prop.
`styleDeclarations` expects a validated node's style and an installed catalog;
it throws for unknown props or invalid values. It does not replace tree
validation or per-kind style-prop permission checks.

Responsive values use the surface's named inline-size container `lf`, rather
than the viewport, with breakpoint widths from the selected design system.
Overlay content in the portal follows the same width: the renderer names the
breakpoints the wrapper reaches in the portal's `data-lf-bp`, and the sheet
repeats the responsive values keyed by it.
A value holds at wider breakpoints until another value replaces it. Left/right
padding, margin and border widths project to logical inline start/end and mirror
under `dir="rtl"`. Top and bottom are the physical sides in horizontal text. In
vertical text (`writing-mode`) a plain `paddingTop` or `marginTop` sets the block
start, while a responsive one still sets the physical top; the bottom props
follow the same rule.
`minHeight` and `maxHeight` take the same values as `minWidth` and `maxWidth` and
project to `min-height` and `max-height`, as `height` projects to `height`. A
percentage height resolves only against a parent with a definite height; with an
auto-height parent it behaves as `auto`, so prefer a `size.*` value there.
A fraction (`2fr`) on `width`, `height`, `minWidth`, `maxWidth`, `minHeight` or `maxHeight`
is rejected as `invalid-prop`, including inside responsive values. Use `grow={2}`
with `basis={0}`, or put the fraction in the parent's `columns` or `rows`. Fractions in `columns` and `rows` tracks are unchanged.
`deferOffscreen` marks long repeated content, such as list rows, that the
engine may skip while it is offscreen. It takes a `space.*` or `size.*` value
and projects to `content-visibility: auto` plus
`contain-intrinsic-block-size: auto var(--lf-v-…)`; the value is the
placeholder height until the element first renders, after which the engine
remembers the rendered size. A design-system switch then restyles and lays
out only what is on screen, which keeps a long surface's switch inside
16.67 ms. Each marked element clips its overflow, becomes the containing
block for absolutely positioned descendants, becomes a stacking context that
paints above earlier `z-index: auto` positioned siblings, and loses its
baseline, so mark
self-contained blocks only. Keep focus rings inset, and render overlays
through the portal. Its content stays focusable, in tab order and findable;
reading geometry from a skipped node forces it to render. Engines without
`content-visibility` ignore it.
`position` takes `static`, `relative` or `sticky`. `insetLeft` and `insetRight`
take `space.*` and project to `inset-inline-start` and `inset-inline-end`, so a
sticky edge pinned with `insetLeft` follows `dir="rtl"`. `layer` takes a name
from the catalog's `vocabulary.layers` and projects `z-index` as the name's
1-based place in that ladder. A catalog that declares `layers` adds
`isolation: isolate` to `.lf_surface` in its base sheet, so the ladder stacks
inside the surface and never over the host's own chrome; portal content is
outside it. `overflow` takes `visible` or `clip` only. `clip` clips without
creating a scroll container, so sticky descendants still stick to the nearest
real scroller; scrolling belongs to the `scroll` kind. `placeArea` places a
grid child in a named area (all four grid lines take the name) matching the area-name
pattern (at most 64 characters, rejecting `auto`, `span` and CSS-wide keywords
case-insensitively). `columnSpan` and `rowSpan` take an integer from 1 to 12
and set the start line of their axis to `span N` and its end line to `auto`. `basis` accepts a
finite number from 0 to 100 (unchanged `px`), or `space.*`, `size.*`, `fill`,
or bounded `ch` / `%` (0–100); `fit` and `fr` are rejected. `container` takes
`none` or `inline` (with class `lf_query`) and projects `container-type`
(`normal` or `inline-size`) and `container-name` (`none` or `lf`), so responsive
values on descendants follow the nearest `container: "inline"` ancestor rather
than the surface; give a `container: "inline"` node its width from its parent
(stretch, `fill`, a track or `basis`), because `width: "fit"` collapses under
inline-size containment.

When the catalog declares `vocabulary.densities` (2 to 4 unique names, index 0
default), a design system may overlay any non-default density with
`densities: { "<name>": { values?, recipes? } }`. The design-system sheet emits
`:where([data-lf-ds="…"][data-lf-density="…"])` variable overrides for changed
`space.*`, `radius.*` and `size.*` tokens and, directly after each default
`(class, state)` rule, one scoped rule for every `(class, state)` whose resolved
declarations differ. A declared density a design system does not cover falls
back to the default; a system without `densities` projects unchanged bytes.
`surfaceAttributes` accepts optional `density` (checked against the vocabulary
name grammar) and emits `data-lf-density`; the adapters validate against
`vocabulary.densities` and omit the attribute for the default density.
When a system mixes `px` and `rem` breakpoint units, ordering currently assumes
a 16px root font size; use one unit for consistent ordering at other root sizes.

## Renderer contract

For React bindings, arrival validation, intents, overlays and server rendering,
see [Render validated trees with React](renderer.md). The app's implementations
deliver the interaction and overlay lifecycle described here.

Every rendered slot carries exactly one recipe class from
`slotClass(kind, variant, slot)`, such as `lf_button_primary_label`. It stays the
same under every state, theme and design system. Keep the root class on the
primitive root so its state reaches descendant slots. Every text slot needs a
typography role in its recipes; the surface root uses `vocabulary.surfaceTypography`.

Expose state through native semantics or the following attributes. Presence
attributes such as `data-disabled` must be removed when false, rather than set
to the string `"false"`. ARIA attributes retain their accessibility semantics.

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

Precedence is
`rest < hover < focus < active < open < selected < current < mixed < pending < readonly < invalid < disabled`,
with [app states](#app-states) between `invalid` and `disabled`. Recipe selectors have one class of specificity; source order decides between
states. Equal-to-rest states emit no extra rule. Disabled roots suppress hover
and active on themselves and their slots; once a system styles `pending`, a
pending root suppresses them the same way. A system with no `pending` recipe
projects exactly the CSS it did in 0.2.1. A behaviour library can provide the
state attributes; the projection supplies no interaction or accessibility logic.

Keep overlays inside the surface's scope. A top-layer dialog or popover can
retain its DOM ancestry; a portal needs a container with the same scope
attributes and `lf_surface`, but never `lf_container`; a hand-built portal
writes `data-lf-bp` itself for responsive overlay values. Include
all such containers in switches. The backdrop and overlay content must be
siblings, with no backdrop ancestor setting opacity below 1 or a filter that
forms a backdrop root and prevents sampling the page behind it.

An open recipe that differs from rest receives `@starting-style` entry rules,
using its declared transition. Exit motion, delayed unmounting, scroll locking
and making the background inert remain renderer responsibilities.

## Motion: enter, exit and reorder

A design system gives a kind motion with the `motion` recipe property on its
root slot's rest recipe. Durations and easings are the recipe's own:

```ts
recipes: {
  "box.plate.root.rest": { /* … */ transitionDuration: "motion.fast", transitionTiming: "ease-out", motion: "fade-move" },
}
```

| Value | When a later revision inserts the node | When it removes the node | When its siblings change |
| --- | --- | --- | --- |
| `fade` | fades in from `opacity: 0` | fades out, then goes | jumps |
| `move` | appears | goes at once | slides from its old box |
| `fade-move` | fades in | fades out; siblings close the gap | slides |
| `none` | as without motion: lets a variant switch a wildcard off | | |

`motion` is valid only on a `root` slot's `rest` recipe, and a resolved motion
other than `none` needs a `transitionDuration`; otherwise the design system is
`invalid-document` at `/recipes/<key>/motion`. Widget code cannot ask for motion:
there is no style prop for it, and the tree carries nothing new.

For such slots only, the sheet adds a `--lf-m` marker to the rest rule, a
`@starting-style` enter rule and a `[data-lf-exiting]` exit rule, all scoped by
the design system and by `data-lf-motion`, which the renderer sets on the
wrapper and portal container once a frame has styled the first drawn tree (a
revision drawn before then does not enter either). A design system that
sets no `motion` projects byte-identical CSS. A host that uses `<Surface>` needs
nothing else: the renderer keeps a removed element (inert and `aria-hidden`)
until it has faded out and slides moved siblings (spec §11). Reduced motion and
the switching sequence compute a zero duration, so nothing plays.

### Named keyframe motions

A design system may declare up to 16 typed keyframe motions under `motions` and
reference them from any slot and state with the `animation` recipe property:

```ts
motions: {
  working: {
    keyframes: [{ at: 0, opacity: 0.4 }, { at: 100, opacity: 1 }],
    duration: "duration.slow",
    easing: "easing.standard",
    iterations: "infinite",
  },
},
recipes: {
  "progress.default.indicator.pending": { animation: "working" },
}
```

Keyframes accept only compositor-friendly fields (`opacity`, `translateX`,
`translateY`, `scale` and `rotate` in degrees) with strictly increasing `at`
percentages from `0` to `100` (2–8 frames). `iterations` is an integer 1–16 or
`"infinite"`. A resolved `root` `rest` recipe cannot combine `animation` with a
preset `motion` other than `none`.

The projection emits one `@keyframes` rule per used motion under a generated
name `lf_k_<digest>_<i>` (hashed from `id@version` and sorted index, never
author text) and adds a scoped `@media (prefers-reduced-motion:reduce)` rule
setting `animation:none !important` in the design-system sheet. Unused motions
emit nothing, and systems without named motions keep byte-identical base and
design-system sheets.

## Switch without re-rendering

After the next theme and design-system sheets have loaded, update all scope
containers for that surface together:

1. Set `data-lf-switching` on each scope container.
2. Change `data-lf-theme` and/or `data-lf-ds` synchronously to the selected `id@version`.
3. Ensure the browser computes the new styles while the switching marker is
   present, then remove it on the next animation frame.

For a single DOM scope, the host can use:

```ts
scope.setAttribute("data-lf-switching", "");
scope.setAttribute("data-lf-theme", `${nextTheme.id}@${nextTheme.version}`);
scope.setAttribute("data-lf-ds", `${nextSystem.id}@${nextSystem.version}`);
void scope.offsetWidth; // Commit the switch while transitions are suppressed.
requestAnimationFrame(() => scope.removeAttribute("data-lf-switching"));
```

The host owns these DOM operations. Slot classes, node identities and widget
output stay the same, and no widget code runs. Keep alternate sheets loaded;
removing a sheet still used by another surface would unstyle that surface.

Recipe `backgroundColor`, `borderColor` and `outlineColor` accept `"none"` to
clear paint inherited through the recipe cascade. They emit `transparent`,
including when `backgroundOpacity` is set. Omitting a property inherits it.
`textColor` and shadow colours exclude `none`; an empty shadow array
clears shadows. The exact colour-role name `none` is reserved in vocabularies.
In forced colours, an explicit rest background of `none` with no positive border
width retains the inward 1px OS-colour outline; an absent background adds no edge.

Recipe colours, shadow layer colours and `backgroundGradient` stops also accept `{ role, alpha }`, for
example `{ "role": "border.hairline", "alpha": "opacity.subtle" }`. Alpha is
a number in [0, 1] with at most four decimal places, or an `opacity` design
value name with the same precision. The projection emits
`color-mix(in oklab, var(--lf-c-border_hairline) N%, transparent)`; intrinsic
theme alpha is multiplied. On `backgroundColor` this composes with `backgroundOpacity`,
so neither modifier replaces or doubles the other; `backgroundOpacity` does not
apply to gradient stops. Plain roles keep their direct variable references.

`backgroundGradient` takes `{ type: "linear", angle, stops }` (2–8 stops in
non-decreasing `at` order from 0 to 100) and projects
`background-image: linear-gradient(<angle>deg, …)` from `var()`, `transparent`
and `color-mix()` references only, so a theme switch recolours the gradient.
Under forced colours the sheet emits `background-image: none` for the slot while
keeping its `backgroundColor`. `auditContrast` checks text against every stop
and reports the recipe key and 0-based `stop` index on each miss.

The structural state `alternate` sits directly after `rest` in source order so
every interactive, app and `disabled` state beats it. It matches
`:nth-child(even)` on the kind's root element; non-root slots are reached
through the root only (`:where(<root>:is(:nth-child(even))) <slot>`), never by
their own sibling position. Parity follows DOM position: a windowed collection
keeps the pattern by starting its drawn window at an even index and drawing no
leading spacer sibling. `alternate` adds no forced-colours cue and is exempt
from the renderer conformance suite's state-fixture requirement.

## Preferences and platform

The projection handles reduced motion by setting transition durations to zero,
removing the pressed offset and (in design-system sheets that use named keyframe
motions) setting `animation: none !important`. Reduced transparency forces the background-opacity
multiplier to 1, removes backdrop filters and restores unmodified theme-role references
for colour and shadow modifiers, even alpha 0. Theme-intrinsic alpha and explicit
no-paint stay unchanged. It applies either when the OS asks for it
(`prefers-reduced-transparency: reduce`, a progressive enhancement) or when the host
renders `<Surface transparency="reduced">`; the latter sets `data-lf-transparency="reduced"`
on the scope containers and the sheets emit the same forcing and recovery rules under
that attribute, so a modifier resolves identically with or without OS support.
Forced-colours mode keeps `forced-color-adjust: auto` and adds OS
system-colour state cues and outlines for background-only edges and fill shapes.
Real Windows and assistive-technology auditing remains an open manual gate.

The browser suite runs in Chromium, Firefox and Playwright WebKit. Two
headless-engine limitations are recorded rather than treated as library
defects: Playwright WebKit 27.2 on Linux reports `(forced-colors: active)` but
does not apply the UA forced-colour mapping, so its forced-colour-only checks
are skipped; Chromium and Firefox prove those rules. Headless WebKit and Firefox accept `backdrop-filter` and
report its computed value, but do not paint it in screenshots, so the pixel
comparison runs in Chromium and the computed-style check runs in all three.
`scrollbar-color`, `::placeholder`, `color-mix()`, reduced-transparency recovery,
container queries, `:user-invalid`, `:popover-open`, `@starting-style`,
`font-size-adjust` and `text-wrap: balance` are checked in all three.

The host chooses light, dark and high-contrast themes, including any response
to `prefers-color-scheme` or `prefers-contrast`. Each theme sheet sets its own
`color-scheme`, which also styles native controls and scrollbars.

Recipes style two native parts with theme roles, `"none"` or `{ role, alpha }`.
`placeholderColor` goes on the slot you attach to the input or textarea and
projects `::placeholder { color; opacity: 1 }`; it honours every state.
`scrollbarThumbColor` and `scrollbarTrackColor` go on the scrolling slot and
project to `scrollbar-color: <thumb> <track>`. Declare both, and only in rest
recipes: a state that declares either is rejected at install, and states inherit
the rest pair. Thumb hover and press are the OS's. Safari before 26.2 and
WebKitGTK before 2.52.3 keep their native scrollbars, and no `::-webkit-scrollbar`
fallback is emitted. In forced colours the sheet sets `scrollbar-color: auto` and
a `GrayText` placeholder, leaving both to the OS.

The platform floor is Baseline 2024: custom properties, `:is`/`:where`/`:has`,
`color-mix()`, `oklch()` and `color()`, container queries, `:user-invalid`,
`:popover-open`, `@starting-style`, CSS nesting, unprefixed `backdrop-filter`, `font-size-adjust`
and `text-wrap: balance`. The nested projection alone needs Baseline 2025 (`@scope`;
see [Nest a surface in a slot](#nest-a-surface-in-a-slot)). Shadow-DOM isolation and vertical
writing modes are outside this contract.

## Variant axes

A kind that varies by two independent things, such as a button that is `primary` or
`ghost` and `neutral` or `critical`, does not need a variant per pair. Declare the
second choice as an **axis**, an enum prop the catalog marks:

```jsonc
// catalog.json, the button definition
"props": { "properties": { "label": { "type": "string", "maxLength": 80 },
  "tone": { "type": "string", "maxLength": 12, "enum": ["neutral", "critical"] } } },
"variants": ["primary", "ghost"],
"axes": { "tone": { "default": "neutral" } }
```

A widget writes `<Button variant="ghost" tone="critical" label="Delete" />`. The
design system gives each axis value an overlay recipe, and an overlay can **alias
colour roles** so one entry recolours every variant:

```jsonc
// design-system.json
"button.primary.root.rest": { "backgroundColor": "accent.fill", "textColor": "accent.on-fill" },
"button.ghost.root.rest":   { "backgroundColor": "none", "textColor": "accent.text" },
"button.tone:neutral.root.rest":  { "roles": { "accent": "status.neutral" } },
"button.tone:critical.root.rest": { "roles": { "accent": "status.critical" } }
```

Two alias entries give the four colour pairs: `primary` + `critical` fills with
`status.critical.fill` and `status.critical.on-fill`, `ghost` + `critical` keeps no
fill and reads `status.critical.text`, and so on. `accent` matches `accent.fill`
and `accent.text` on dot boundaries, never `accented.fill`; the rewrite happens
once, when the recipes resolve, so the CSS is one rule set per combination and
nothing remaps variables at runtime. Every role an alias produces must be declared
in the vocabulary, so a target family must cover each suffix the variants use.

- **Classes.** A kind with axes adds its axis values after the variant, defaults
  filled in: `lf_button_primary__critical_root`. Call `slotClass(kind, variant,
  slot, axes)` with the values in declared axis order, or use the `slot()` you
  receive from `<Surface>`, which reads them from the node's props. Kinds without
  axes keep their classes and CSS bytes.
- **Cascade and compound overlays.** For each state: wildcard, variant, single-axis
  overlays in declared order, then compound overlays (`axis:value+axis:value` or
  three parts, axes in declared order, two-part before three-part) — rest overlays
  first, then state overlays. A state always beats rest; a later-declared axis
  beats an earlier one; a compound overlay beats single-axis overlays of the same
  layer and may carry `roles` (merged after the layer's single-axis maps).
  Single-axis and compound overlays are optional and add no class or combination,
  so a new axis value never makes an installed design system incomplete.
- **Cost.** The table holds one entry per combination, so a kind with 2 variants and
  a 3-value axis has three times the entries of one without the axis. At most three
  axes, 16 values each and 256 combinations per kind, and 512 combinations across
  the whole catalog (about 8 KB of CSS each, so a catalog at the limit adds a few MB).
- **Audit and conformance.** `auditContrast` checks every combination and names it
  by its resolved key (`button.ghost__critical.root.rest`). `catalogSuite` needs an
  example per axis value; the styled-state fixtures need each non-default value one
  axis at a time, keyed by the class position (`button.primary__critical.hover`).
- **Adopting.** Making an existing prop an axis changes that kind's class names
  (`lf_button_primary_root` becomes `lf_button_primary__neutral_root`), so search
  host CSS and tests for `.lf_<kind>_` selectors. Adding an axis or a value is a
  minor catalog change; removing an axis or changing its default is major.

## App states

The twelve library states are fixed, but an app can add its own to
`vocabulary.states` without a library release:

```jsonc
"states": { "dragOver": { "attribute": "data-drag-over", "description": "A drag is over it." } }
```

A recipe then keys the state like any other (`"box.default.root.dragOver"`, and
axis overlays such as `"box.tone:critical.root.dragOver"`), and states stay optional
overlays on `rest`, so a design system that ignores it stays complete. The
projection matches **only** the attribute's presence, `[data-drag-over]`, so your
primitive sets and removes it; nothing else (no ARIA attribute, no pseudo-class)
selects it, and `attribute` must be `data-` plus the name in kebab case. An app
state sits after `invalid` and before `disabled` in the precedence list above, in
the order you declared them, so a later one beats an earlier one and `disabled`
beats all of them. It does not suppress hover or press. Inside forced colours an
app state that differs from rest gets the cue `hover`, `active` and `open` share, a
1px `Highlight` outline. A catalog without app states projects exactly the CSS it
did before.

`rendererBrowserSuite` needs a state fixture for each app state a design system
styles, keyed `<kind>.<variant>.<state>` like the library states; its target must
carry the slot class and match the attribute selector. `auditContrast` checks app
states like library states.

## App semantics

`vocabulary.semantics` adds `semantics` values to the library's sixteen:

```jsonc
"semantics": { "toolbar": { "role": "toolbar", "description": "A set of controls." } }
```

The `role` is one of the root export's `ariaRoles`. Your catalog's `semantics` enum
may then contain `toolbar`; an enum value that is neither a library value nor
declared is rejected on install. The library renders no element: your layout
primitive maps the value to its element and applies the declared role.

## Extension properties

The recipe property list is fixed by the library. An app that needs a look it does
not name, such as an ornament colour or a corner-notch size, declares an
**extension** in its catalog vocabulary and lets each design system supply the
value:

```jsonc
// catalog.json, vocabulary
"extensions": {
  "sheen": { "type": "colour", "description": "Highlight along the top edge." },
  "notch": { "type": "value", "kind": "size" }
}
// design-system.json
"button.primary.root.rest": {
  "backgroundColor": "accent.fill",
  "extensions": { "sheen": "accent.highlight", "notch": "size.notch" }
}
```

The projection adds one declaration per extension to the slot's rule, after the
fixed declarations and sorted by name:

```css
.lf_button_primary_root{background-color:var(--lf-c-accent-fill);--lf-p-notch:6px;--lf-p-sheen:var(--lf-c-accent-highlight)}
```

Trusted app primitive CSS reads it with a fallback, so a design system that does
not set the extension still renders:

```ts
import { extensionVar } from "@arnilo/liveframe/css";

const primitiveCss = `
  .app-button { box-shadow: inset 0 1px 0 var(${extensionVar("sheen")}, transparent); }
`;
```

- A `colour` extension is a theme role or `none` (`transparent`); a `value` is a
  design-value name or bounded literal of its declared kind. Widgets cannot set an
  extension: the values live in the design system, so law 3 holds.
- Extensions merge **by name** through `extends` and the cascade, so a variant can
  set `notch` without erasing a wildcard's `sheen`. They are optional overlays; a
  new extension never makes an installed design system incomplete.
- Custom properties inherit: a root slot's extension reaches descendant slots that
  do not set their own, so read the variable on the slot that declares it. The
  projection adds no reset rule.
- A colour extension has no alpha modifier, so reduced transparency has nothing to
  recover; the variable is declared once. Forced colours are unchanged: the OS
  overrides whatever your CSS paints from it.
- `auditContrast` ignores extensions. The library cannot know which background
  your CSS paints one against, so audit those pairs yourself.
- A design system that sets no extension projects byte-identical CSS.
- Adding an extension to the catalog is a minor change; removing one or changing
  its type or kind is major.

## App primitive CSS

The library knows no app kinds and supplies no visual components or design
system. How a part is built (a heading's wrapping, a control's minimum height, an
icon's box, a backdrop's placement) belongs to the catalog's optional
[`structure` table](formats.md#the-structure-table). `structureCss` writes its CSS under
the slot classes your implementations already draw:

```ts
import { baseCss, structureCss } from "@arnilo/liveframe/css";

const sheets = [value(baseCss(catalog)), value(structureCss(catalog)), primitiveCss, theme, designSystem];
```

The order matters. Structure comes after the base sheet and before app primitive CSS,
so app CSS of one class can add to an entry or override it. Recipes keep the look and set
none of the same properties. A node's style prop is inline and wins over all of them.
The sheet is empty for a catalog without the table.

- **States** use the recipe selectors. A state writes only the words it names, so two
  states that hold at once combine, and the later one in the state order wins. Words that
  say one thing together, such as `place` and `top`, are stated again together. State
  `arrange` at `rest` on a part whose states change `hug` or `rows`.
- **Hidden parts** stay hidden: the sheet ends with a rule for `[hidden]` that beats any
  `arrange`. `hidden="until-found"` still lets find-in-page reveal the part.
- **`value`** is the share an element holds. Its implementation sets `--lf-value` on the
  element's root, or on the part, as a percentage with its unit, such as
  `style={{ "--lf-value": "40%" }}`. Unset it is `0%`. A number without a unit is invalid
  CSS, and the browser then ignores the size.
- **`overflow: "clip"`** is CSS `overflow: hidden`, which also stops a `pinned` part inside
  it from following an outer scroller.
- **An element with two slot classes** should be described under one of them; words from two
  slots do not combine.
- **Nested elements of one kind:** a state on an outer element's root reaches the same parts
  of an element inside it, as recipe states do.

Two renderer rules are your implementation's work, not the sheet's. Something that opens
over the page is drawn after the page, which the portal does. A field's single line of
text sits in the middle of its height, which a native `<input>` does.

App primitive CSS adds what the table has no word for: a pointer's shape, a transform, a
layer, an overlay's distance from its trigger, table layout, container queries.
It can refer to installed roles and values with the exported name helpers:

```ts
import { colourVar, valueVar } from "@arnilo/liveframe/css";

const primitiveCss = `
  .app-swatch { padding: var(${valueVar("space.1")}); color: var(${colourVar("text.primary")}); }
`;
```

These example names must exist in the app's vocabulary. `colourVar`, `valueVar`
and `slotClass` encode installed identifiers; they do not validate arbitrary
input. Dots encode as `_`, so `space.2` becomes `--lf-v-space_2`.

Law 3 constrains widget code and installed style data. App primitive CSS is
trusted host code; it must never interpolate widget strings as CSS. Installed
themes, recipes and style props pass validation and escaping through the
projection, so no installed data is accepted as raw CSS text.

The proof host demonstrates this split: `proof/catalog/structure.ts` holds the table,
`proof/renderer/primitives/base.ts` the four rules it has no word for, and
`proof/css/sheets.ts` builds the sheets from the installed fixtures.
Colour-authority tests scan widget and design-system inputs; trusted app primitive
CSS is outside that boundary and uses `colourVar` for any theme colour reference.
