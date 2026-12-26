# Liveframe — Specification

Published on npm as `@arnilo/liveframe`: one package, with subpath exports for each part (§13).

The normative core is §1–§5: purpose, the four laws, responsibilities, terms and definitions. Feature contracts are §6–§11. §12 records the primitive proof requirements and performance budgets; §13 defines distribution and conformance; §14–§15 record boundaries and settled decisions.

Each section starts with numbered rules. Contract details, tables and examples retain the same authority; rationale explains the rules. Release history lives in `CHANGELOG.md` and `docs/compatibility.md`.

---

## 1. Purpose

**Rules**

1. The app ships a small set of trusted **primitive components** and a **design system**.
2. A new primitive is the only thing that needs a deployment.

**Contract and examples**

Everything above that is ordinary TSX code, written by people or agents and installed at runtime:

- panels, widgets, cards, queues and whole screens
- the reusable components inside them

That happens only when the browser must *do* something new (a code editor, a chart engine). Drag and drop, reorder and shortcuts are data the tree declares (§5, §9) and the host re-checks (§8); the gesture itself stays in the app's primitive, built on the library's helpers (§11).

**Rationale**

A library for apps whose UI must change **at runtime** — by users, organisations or AI agents — **without a deployment**, while staying safe and looking exactly like the rest of the app.

## 2. The model

**Rules**

1. Widget code never runs in the browser. Only the app's compiled primitives run there.
2. The UI tree is data, and it is validated before the renderer reads it.
3. Widget code never sets colours or raw CSS. Look comes from the design system; layout comes from token-constrained style props.
4. A widget never holds authority. Data is resolved and actions are run by the app, as the viewer.

**Contract and examples**

```
 widget code (TSX, written by a human or an agent)
        │  runs on the app's server / backend, in the app's sandbox
        ▼
 element tree  ──validate against the component definitions──►  UI tree (JSON)
                                                                   │
 browser / webview                                                 ▼
   renderer draws the tree with the app's primitive React components,
   styled by the active design system (recipes → CSS custom properties)
        │
        └── interactions: local (no round trip) · setState (re-run widget) · action (app operation)
```

**Rationale**

There are four rules, and none of them is optional.

The validated tree separates backend widget execution from trusted browser primitives and interaction handling.

## 3. What the library ships, and what the app provides

**Rules**

1. The library ships **no components, no visual style, no isolation sandbox, no storage backend, no authorisation and no layout shell**.

**Contract and examples**

| The library ships | The app provides |
|---|---|
| The format for component definitions (props, children, events, variants, slots, style props) | Its primitive set: definitions plus React implementations |
| The format for themes and design systems (values, recipes), with a resolver and a CSS projection | Its themes and design systems |
| The TSX SDK: JSX runtime, intent helpers, a codegen CLI for typed components | Where widget code runs: its sandbox, plugged in as a runner (§7.5) |
| Template widgets: element JSON plus a bounded expression language, evaluated by the library (§7.6) | Nothing for isolation: a template runs no author code, so it needs no sandbox |
| The validator for widget output | Its capabilities (§7.1): data sources, resolved as the viewer, and actions, each declared with schemas |
| The React renderer and the interaction plumbing | Actions, authorised and executed by the app |
| `pack()`, the record formats, the `Store` interface and two reference stores (§7.3–§7.4) | Its storage backend (database, tenancy, encryption), or a reference store |
| The preview: runners, preview sessions, `<Preview>` and `liveframe preview capture` (§7.5), plus the authoring MCP server `liveframe mcp` (§13) | A preview page that mounts `<Preview>` |
| A conformance test kit | Approval and placement of widgets |
| The slot kind flag (§5) and `fill` on both adapters (§11), so a page layout can be a widget | Its layouts, its routes and its shell, and which placement fills which slot |

**Rationale**

The division of responsibilities keeps app authority and trusted implementations with the host.

## 4. Concepts

**Rules**

1. The terms in the table define the contracts used throughout this specification.

**Contract and examples**

| Term | Meaning |
|---|---|
| **Primitive** | A component implemented in the app's renderer, compiled in. Small and composable (box, text, button, menu…) |
| **Definition** | The data contract of a primitive: props, children, events, variants, slots, style props |
| **Catalog** | The app's versioned set of definitions and its vocabulary (`catalogId`, for example `acme.ui@1`) |
| **Vocabulary** | The names the app declares for colour roles, typography roles, tones and design values (§6.5) |
| **Capabilities** | The app's declared actions and data sources, with descriptions and schemas (§7.1) |
| **Widget** | A manifest plus either a TSX module, a pure function `(params, state, data, context) → element tree`, or a **template**: element JSON with expressions that the library evaluates (§7.6) |
| **Composed component** | A plain TSX function built from primitives and imported by widgets. Not a catalog entry |
| **UI tree** | The validated JSON tree the renderer draws |
| **Intent** | What an interaction asks for: `setState` or `action`; `setLocal` is the renderer's own write to local state, and `navigate` a target the app's router opens (§8) |
| **Theme** | The only source of colour roles and typography roles |
| **Design system** | Geometry, material and motion values, plus **recipes** that map each primitive's variant, slot and state to styles |
| **Package** | An installed widget version: its manifest and either compiled code or a template, immutable and identified by a SHA-256 hash (§7.3) |
| **Placement** | One package version placed in one host slot, with its params. Each placement has its own state |
| **Layout widget** | A widget whose tree holds nodes of the catalog's slot kind (§5). The host fills each slot node with the surfaces of the placements it maps to the node's name (§11) |
| **Store** | Where a host keeps packages, placements, state and installed styles across launches (§7.4) |
| **Scenario** | A named set of fixture inputs a package carries, such as `default`, `empty` or `failed`. Every package has at least one (§7.3) |
| **Runner** | Where widget code executes. The app's sandbox is one; preview and production use the same runner (§7.5) |

**Rationale**

Shared terms connect authoring, installation and rendering without prescribing app-specific primitives.

## 5. Component definitions

**Rules**

1. A definition is pure data.
2. The **primitive set is per app**: a catalog is the app's contract, and portability comes from the formats, not from one mandated set (`decision-logs/2026-10-22-1905-phase-1-format-scope.md`).
3. **No product-shaped components in the catalog.**

**Contract and examples**

```ts
export const Button = defineComponent({
  kind: "button",
  description: "Runs one intent when pressed.",           // read by agents and generated docs
  props: {
    label: str({ maxLength: 80 }),
    icon: optional(iconName()),
  },
  variants: ["default", "primary", "danger", "ghost"], // recipe axis
  defaultVariant: "default",
  slots: ["root", "label", "icon"],                     // recipe targets
  events: { onPress: { carries: "none", description: "Pressed by pointer, Enter or Space." } },
  styleProps: ["width", "grow"],                         // author-settable layout props
  children: "none",
  a11y: { role: "button", name: "label" },
});
```

A definition declares:

- **`description`**: what the primitive is for, in one or two sentences. Agents and generated docs read it.
- **`props`**: a closed schema per prop, in the schema language below. Data only: no functions, no React nodes.
- **`children`**: `none`, `any`, or a list of allowed kinds with min/max counts.
- **`parents`** (optional): the kinds a node of this kind may be a direct child of, 1 to 256 unique declared kinds; absent means any parent. A table cell says `parents: ["tableRow"]`, which a `stack` with `children: "any"` cannot say for it. An undeclared kind is `unknown-name` and a duplicate, or a parent whose `children` is `none` or whose child rules do not admit the kind, is `invalid-document`, each at `/definitions/<i>/parents/<j>`. A node whose tree parent is not listed is `invalid-children` at the node's own pointer, `expected` `a child of <kinds>`, and so is a root node of a kind with `parents`. The tree parent is the one checked: a `when`-gated node is checked against it, a node drawn into a portal keeps it, and template expansion and fragment flattening check the effective parent. `classifyCatalogChange` calls adding `parents` to a kind, or removing an entry, major (fewer trees are valid), and removing `parents`, or adding an entry, minor.
- **`events`**: the events the primitive can raise, what value each carries (`none` — the only events a node's keyboard shortcut may raise, §9 — `string`, `boolean`, `number`, `integer`, `{ object: ObjectSchema }`, `{ array: { items, maxItems } }`, `{ selection: { items, maxItems } }` or `{ handle: "file" }`) and a description. Each event takes exactly one intent. An event may set `role: "drop"`: a drop target raises it with a drag source's payload (§9), so it must carry `string`, `number`, `integer` or `boolean`, else `invalid-document` at its `carries`.
- **The reorder role.** An event may set `role: "reorder"`: the node's children move, and the event carries exactly `{ object: { type: "object", properties: { moved: { type: "string", maxLength: 128 }, before: { type: "string", maxLength: 128 } }, required: ["moved", "before"], additionalProperties: false } }` (`required` in either order), else `invalid-document` at its `carries`. Both are child keys, the last segment of a direct child's id, decoded: `moved` is the child that moved and `before` the child it now precedes, or `""` when it moved to the end. A key stays meaningful when another revision inserts a row; an index would not. A node that offers a reorder event is reorderable.
- **`draggable`** (optional): `true` lets a node of the kind carry `drag` (§9), offering a payload to drop targets. `classifyCatalogChange` calls removing `draggable` or an event's role (drop or reorder) major (trees that use them break), and adding either minor.
- **`slot`** (optional): `true` makes the kind a **slot kind**. A node of it names a place the host fills with other surfaces, so a page layout can be an ordinary widget (§3, §11).
- **Slot kind rules.** A slot kind holds a name and nothing else: the definition has `children: "none"` and `events: {}`, and its `props` are exactly `{ type: "object", properties: { name: <string> }, required: ["name"], additionalProperties: false }`, where the string is not nullable, has `minLength` at least 1 and `maxLength` at most 128, and may have an `enum`, but no `icon` or `url`. It sets no `refProps`, `viewState` or `draggable`; it may set `parents`, `styleProps`, `slots`, `variants` and `a11y` as any kind does. Each violation is `invalid-document` at the definition's pointer for that field. A catalog has at most one slot kind: a second is `invalid-document` at `/definitions/<i>/slot`. The kind's name is the app's (§15); the library ships no slot kind. `classifyCatalogChange` calls adding a slot kind minor, and removing one or flipping `slot` on a kind major.
- **Object and array carries.** An object carry is closed, not top-level nullable, and has at most 32 properties, each a scalar (`string`, `boolean`, `number` or `integer`, each optionally nullable) or a bounded array of one scalar form (`items` a scalar form, `maxItems` 1 to 256, optionally `uniqueItems: true`); strings require `maxLength`. Nested objects, and arrays of arrays or of objects, inside an object carry are rejected. An array carry holds one scalar schema in `items` (`string` with `maxLength`, `boolean`, `number` or `integer`, each optionally nullable and with that form's bounds) and an integer `maxItems` from 1 to 256; any other item schema, a missing bound or an extra field is `invalid-document` at the event's `carries`. A multi-select declares `carries: { array: { items: { type: "string", maxLength: 64 }, maxItems: 50 } }`.
- **Selection carries.** A selection is "these keys" or "every key except these", so "select all" over a paged collection is one small value, never the collection: `{ mode: "include" | "exclude", keys: [...] }` with distinct keys. A selection carry declares `{ selection: { items, maxItems } }`: `items` is a non-nullable `string` with `maxLength` at most 256 or a non-nullable `integer`, and `maxItems` is 1 to 256; anything else is `invalid-document` at the event's `carries`.
- **Selection form.** The root export's `selectionSchema(items, maxItems)` builds the closed schema a selection is checked against: `mode` a string `enum` of the two values, `keys` an array of `items` with that `maxItems` and `uniqueItems: true`. A schema is in **selection form** when it has exactly that structure (description annotations allowed, `nullable` not); a capability argument, a state key and a `local` key in selection form receive a selection (§8).
- **Handle carries.** `{ handle: "file" }` is the only handle carry: the value is a handle whose `of` is a kept `file` resource of the manifest (§7.1), as the app's uploader answered it (§11). Any other `handle` member is `invalid-document` at the event's `carries`. The carry fills only a `file` handle form; at the host, the completed argument is checked against the form's `of`.
- **A selection is resolved by the app.** The library never expands a selection: `exclude` means something only against a collection the app defines, and the action's `dispatch` resolves it as the viewer, against what the viewer may see (law 4).

  **Event rates.** An event may also declare one rate for its host intent, `debounceMs` or `throttleMs`: an integer from 16 to 5,000 that the renderer applies (§11). Both together, a value out of bounds, or a rate on an event that carries `none` (it has no later value to keep) is `invalid-document` at the field. The rate belongs to the primitive, which knows how it fires; the tree, patches and the host see nothing of it. Adding, changing or removing a rate is not a catalog change: it changes when an offered intent is sent, never what is offered.
- **`variants`** and **`defaultVariant`**: the closed variant axis that recipes key on, and the variant a node without one gets. The app chooses each kind's variants; a `box` may declare look variants such as `plate` or `rule` so that borders and rules stay recipe data.
- **`axes`** (optional): at most three extra look choices beside `variant`, each naming an enum string prop of the definition and the value an absent prop takes: `axes: { tone: { default: "neutral" } }`. An axis name that is not an enum string prop is `unknown-name` at `/definitions/<i>/axes/<name>`; a default outside the enum, an axis value that is not a name (`^[a-z][A-Za-z0-9-]*$`), more than 16 values on an axis, or more than 256 `variants` × axis-value combinations is `invalid-document`. The combinations of all kinds with axes together are at most 512 (`invalid-document` at `/definitions`), because the resolver expands each into table entries and the projection into one rule set per slot and state (about 8 KB of CSS each in the proof design systems). The axis value is an ordinary prop: the tree, patches, the SDK and generated types carry it unchanged, and validation guarantees it is a member of its enum. Recipes address it with `axis:value` overlays (§6.2).
- **`slots`**: the named parts of the primitive that recipes style.
- **`styleProps`**: which token-constrained layout props an author may set (see §6.3).
- **`refProps`** (optional): at most eight unique string prop names that reference nodes in the same tree. A missing or non-string prop name is `unknown-name` at `/definitions/<i>/refProps/<j>`.
- **`a11y`**: the role, and which prop provides the accessible name.
- **`viewState`** (optional): what one node of the kind remembers for the viewer, such as column widths or a scroll anchor. It is a closed object schema in the `local` form (§7.1): at most 32 required properties, each a non-nullable scalar, an array of one such scalar with `maxItems` 1 to 256, or a selection, within the 65,536-character capacity. Unlike a `local` array, a `viewState` array may repeat members (`uniqueItems` is optional), because it is written whole. A nested object, a `url` rule, an `icon` form or a handle form is `invalid-document`, and a bound over its ceiling `limit-exceeded`, at its pointer under `/definitions/<i>/viewState`. The renderer validates it in both directions and the app stores it (§11); it is never a widget input, a prop, or part of a tree, patch or intent. Adding `viewState` to a kind is a minor catalog change, removing it is major, and a changed schema is classified as a prop schema is.
- **`deprecated`** (optional): why the primitive or a prop is deprecated and what replaces it.

**The structure table.** A catalog may carry an optional `structure` table beside its definitions. It says how each part of a primitive is built: arrangement, size, alignment, placement, overflow and line handling (`decision-logs/2026-12-26-1302-catalog-states-how-each-element-is-built.md`). It is the app's data, as the catalog is; widget code cannot write it.

- **Keys** are recipe keys, `<kind>.<variant | * | axis overlay>.<slot>.<state>`, with the cascade of §6.2. A later layer wins word by word, and a state adds to `rest`. No word can be unset.
- **`arrange`**: `row`, `column`, `grid`, `flow` or `text`. **`hug`**: `true`, only as wide as its content; inside a row, column or grid, the parent's `align` decides.
- **`align`**: `start`, `center`, `end`, `stretch` or `baseline`. **`justify`**: `start`, `center`, `end`, `between`, `around` or `evenly`. **`wrap`**: `wrap` or `nowrap`. **`textAlign`**: `start`, `center` or `end`.
- **`width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`**: a number with `px`, `rem`, `em`, `%`, `vw` or `vh`, or `fit` or `fill`. `width` and `height` also take `value`, the share the element itself holds.
- **`columns`, `rows`**: 1 to 12 tracks of `px`, `rem`, `em`, `fr` or `fit`. An `fr` track keeps its content's longest word. A grid without `rows` packs its rows at the start; one that states them shares spare height between its `fit` rows. **`spanColumns`, `spanRows`**: 1 to 12, or `all`.
- **`grow`, `shrink`**: 0 to 100. **`basis`**: `px`, what `grow` starts from; without it, the part's content.
- **`place`**: `over`, on top of the part around it and out of its line, or `pinned`, staying put while that part scrolls. **`top`, `right`, `bottom`, `left`**: a number with a unit, or `value`; `left` and `right` are inline start and end. **`holds`**: `true`, parts placed `over` are measured from this one.
- **`lines`**: `one`, never wraps, or `cut`, one line ending in "…" when it runs out of room; `cut` is for a part that holds text itself. **`overflow`**: `visible`, `clip`, `scroll` or `scrollX`. **`bar`**: `false`, scrolls without showing a bar.
- **`cover`**: `true`, over the whole window and above the page. **`balance`**: `true`, lines of about equal length. **`marginTop`, `marginBottom`**: a declared `space.*` name.
- **Bounds.** At most 4,096 entries, each with at least one word. A size has no sign or exponent, at most four decimals, and stays below 10,000 in `px` and 1,000 in any other unit; `fr` stays below 100.
- **Refusals.** A word outside this list, a value of another form (`calc()`, a URL, CSS text, a negative or oversize number, an empty track list, `null`) or an empty entry is `invalid-document` at its pointer under `/structure/<key>`. An undeclared kind, variant, slot, state, axis or axis value is `unknown-name` at the key, and an undeclared `space.*` name `unknown-name` at its word. An edge is `invalid-document` unless every part the entry reaches has `place`, at `rest` or in that state.
- **Words that need another word** say nothing without it and are not refused: `hug` needs `arrange` other than `text`; `align` and `justify` a `row`, `column` or `grid`; `wrap` a `row` or `column`; `columns` and `rows` a `grid`; `bar` a scrolling `overflow`. `cover` wins over `place` and `holds`, `place` over `holds`, and `lines: "cut"` over `overflow`.
- **What a renderer keeps.** A gap counts only in a `row`, `column` or `grid`. In a `flow`, parts that hug, and text, share a line, and any other part takes its own. A part gives way when space is short, but not below its longest word, and a part whose text is `cut` may shrink to nothing. A percentage of a parent that has no height of its own means nothing. A part the element hides stays hidden, whatever its `arrange` says. What opens over the page is drawn after it. A field's single line of text sits in the middle of its height. A catalog states what a browser would do by itself, such as a menu trigger that is a `flow` and hugs.
- **Versioning.** The table is optional: a catalog without it validates, generates and projects as before. No tree or package depends on it, so `classifyCatalogChange` calls any difference minor, with one reason per key. The look of installed widgets should be checked again after one. Generated types, digests, element schemas and the agent tools do not read it.

**The schema language.** Props, params, state, context, action arguments and data-source shapes all use one closed schema language based on JSON Schema 2020-12, with the discriminator form from JSON Type Definition (RFC 8927).

Its forms are `string` (with `maxLength` in code points, and optional `minLength`, `pattern`, `url` and string `enum`), `number` and `integer` (with optional `minimum` and `maximum`), `boolean`, `array` (with `maxItems`, optional `minItems` and optional `uniqueItems: true`) `object` (closed: `additionalProperties: false`, with `required`), and `handle` (with `resource` and, in a capabilities document only, `of`; see **Handles** below).

Every string and array is bounded: `maxLength` and `maxItems` are required. `uniqueItems` may only be `true`, and only on an array whose `items` is a `string`, `number`, `integer` or `boolean` form (`invalid-document` at `/uniqueItems` otherwise); a value with an item equal to an earlier one fails at that item's pointer. The check is one linear pass, and every checker of a language schema runs it: install, the tree validator, `checkOffered` and the host.

Length and item bounds are nonnegative integers; an omitted minimum is zero.

Install validation rejects a minimum above its maximum as `invalid-document` at the minimum keyword's pointer.

String bounds count Unicode code points in one pass.

Any schema may carry `description`, `deprecated` and a boolean `nullable`.

With `nullable: true`, `null` passes without checking the form; every other value must satisfy the form, including its enum and bounds.

Omitting `nullable` or setting it to `false` rejects `null`.

Nullability does not make a required property optional.

The discriminator form is `{ discriminator: "<prop>", mapping: { "<tag>": ObjectSchema } }`, without `type`.

It has 1–64 mapping entries, with string tags of at most 64 code points.

Each entry is a closed object schema that neither declares the discriminator property nor sets `nullable: true` (RFC 8927 §2.2.8); nullability belongs on the union.

Values require an own string tag property.

A missing, non-string or unknown tag fails at that property's JSON Pointer with `expected` listing the allowed tags.

A known tag selects only its entry through a precompiled Map; payload errors are rooted at the value.

`Infer` and `liveframe gen` produce readonly tagged unions.

Adding a tag is a minor catalog change; removing or narrowing one or changing the discriminator is major.

Published meta-schemas describe the structure; install validation enforces the tag-property exclusion.

Equivalent JSON Schema value validators use `oneOf` with a required `const` tag per closed object branch.

A schema outside the language is rejected at install.

**URL strings.** A `string` may carry `url: { schemes, relative?, hosts? }`: up to sixteen lowercase schemes (RFC 3986 `scheme`, at most 32 characters, unique), an optional `relative` flag and an optional host allowlist. An empty `schemes` is a relative-only rule and needs `relative: true`; without it the rule is `invalid-document` at `url/schemes`. `hosts` holds one to 64 unique entries of at most 253 characters, each a lowercase ASCII host of dot-separated letters, digits and hyphens (`cdn.example.com`, `127.0.0.1`) or a leading-wildcard form (`*.example.com`) that matches one or more labels below it and not the apex. A malformed entry is `invalid-document` at install.

The check is closed and linear, and uses no `URL` global.
It rejects any C0 control character or space anywhere in the value, which removes every input a browser strips or trims before it reads the scheme (`java\tscript:`).

It then reads a scheme (letters, digits, `+`, `-`, `.` before the first `:`, starting with a letter) and compares it to the allowlist ignoring ASCII case.
A value with a scheme passes only if the scheme is listed.
With `hosts`, it must also take the strict form `scheme://host[:port]` followed by `/`, `?`, `#` or the end, where `host` is dot-separated nonempty labels with one optional trailing dot, the port is one to five digits, and the host matches an entry ignoring ASCII case and that trailing dot.
Everything else with a scheme is rejected: userinfo, a backslash or a missing `//`, a percent-encoded, non-ASCII or empty host, an IPv6 literal, and an IPv4 literal not listed in the spelling the value uses.
An internationalised host is written in its `xn--` form in both the rule and the value.
What the strict grammar does not recognise is rejected, so a browser's more lenient parser cannot widen the rule.

A value without one is a relative reference and passes only with `relative: true`, whether or not `hosts` is set; a value that starts `//`, `/\` or `\` is never accepted, since a browser reads each as a host.
Failure is `invalid-prop` with `expected` naming the schemes and any hosts (for a relative-only rule, "a relative reference").

A deployment narrows every rule further with `compileValidator({ urlHosts })` (§10): it is deployment data, never part of a catalog or schema document.

`url` is a closed keyword, not a regular expression, so widget schemas keep it.
It may not appear beside `pattern` (`invalid-document` at `url`).
Published JSON Schemas and element schemas carry an equivalent anchored linear `pattern`.

**Icon strings.** A `string` in a catalog definition's `props` may carry `icon: true` (`str({ maxLength, icon: true })`): its value is one of the catalog's `vocabulary.icons` (§6.5). The keyword is allowed nowhere else: in an event's carried schema, a capabilities schema or a manifest it is `invalid-document` at `icon`, and a bare `checkValue` refuses it, because there is no vocabulary to name. It may not appear beside `enum`, `pattern` or `url` (`invalid-document` at `icon`), and a catalog that uses it without declaring `vocabulary.icons` is `invalid-document` at the form's `icon`. The validator compiles the set once and checks a value with one lookup and no pattern (§10). Generated types narrow the prop to a union of the declared names, element and template schemas carry them as an `enum`, and the digest lists them. The library ships no icons and no icon registry: the app's implementation draws each declared name.

**Handles.** `{ "type": "handle", "resource": "collection" | "file", "of"?: "<resource name>" }` names a resource kind and, in a capabilities document, the resource the app declares under `resources` (§7.1). `handle({ resource, of? })` builds it. Its value is exactly `{ "$handle": "<token>", "of": "<resource name>" }`: the token is a string of 1 to 512 characters that the app's resolver issues for the viewer, opaque to the library, which never parses, signs, expires or compares it beyond equality. No tree or template expression can build the value: object constructors refuse `$`-prefixed keys, and a `$lit` literal holding a `$handle` member cannot fill a handle form (§7.6). A handle grants nothing: the app's own endpoint authorises every page of a collection and every intent that carries one.

The form is allowed in three places:

- a capability source's `result` and a capability action's `args`, where `of` is required and names a declared resource of the form's kind; a missing `of`, one that names no resource and one that names a resource of another kind are `unknown-name` at the form's `of`;
- a catalog definition's `props`, where `of` is `invalid-document` at `of`: a catalog is validated without capabilities, so it says "a collection" and the deployment says which. A definition's handle prop takes any resource of its kind that the manifest's sources and actions name.

Anywhere else it is `invalid-document` at the form: a manifest's `params`, `state`, `context` and `local` (the app's placement code and the viewer's browser write those, so a handle there would reach the widget without a resolver), a resource's own `row`, a source's `params`, an action's `result`, and an event's carried schema. `Infer` maps the form to `Handle<K, N>`, `{ readonly $handle: string; readonly of: N }` branded with the kind at the type level only: a capability form gives `Handle<"collection", "audit.rows">`, a definition prop `Handle<"collection", string>`, and a file handle does not fit a collection prop. Changing a prop to or from a handle form, or changing its `resource`, is a major catalog change. An untyped string prop that an implementation passes to host context stays legal for a live primitive that reads no rows through the library.

**Widget schemas carry no `pattern`.** The three schemas a widget manifest declares — `params`, `state` and `context` — are matched against values the app does not author: what a user types, what an intent carries, and what storage holds.

A pattern there is widget code running on the host thread and in the browser, where one catastrophic backtrack on a short value costs seconds.

So a `pattern` anywhere inside them is `invalid-document` at the keyword (`/state/properties/evil/pattern`), rejected before any value is matched, by `validateManifest`, `validateManifestShape` and the published manifest schema alike.

Authors use `enum`, or ask the app for an action or source that checks the value where it is trusted.

Catalog definitions and capabilities are the app's own documents and keep `pattern`. Widget schemas may use `url`, which is a closed check and not a regular expression.

**The catalog.** A catalog is one document:

```ts
type Catalog = {
  format: "liveframe-catalog/1";
  catalogId: string;            // "acme.ui@1": a name and a major version
  description: string;
  vocabulary: Vocabulary;       // §6.5
  definitions: Definition[];
};
```

**Versioning.** A change that can break an existing widget or tree takes a new major `catalogId`: removing or renaming a kind, prop, variant, slot or event; narrowing a prop's type or bounds; making a prop required; changing an event's `carries`; or removing a vocabulary name. Adding a kind, an optional prop, a variant, a slot, an event or a vocabulary name keeps the id. The library classifies a change between two catalogs by these rules. The id protects widgets and trees, not design systems: every such addition except an optional prop can make a design system written for the catalog incomplete. A new kind or slot needs a rest recipe (a new variant too, unless a `<kind>.*.<slot>` recipe covers it), the first event on a kind needs a focus overlay, and a new `space`, `radius`, `size` or breakpoint name needs a value (§6.2). The release notes name what each design system must add.

**Primitive set.** The proof primitive set (§12, `proof/REPORT.md`) is:

- Layout: `box`, `stack`, `inline`, `grid`, `scroll`, `separator`
- Content: `text`, `heading`, `icon`, `image`, `link`
- Controls: `button`, `textField`, `select`, `checkbox`, `switch`
- Overlays: `menu` / `menuItem`, `popover`, `dialog`, `tooltip`
- Navigation: `tabs` / `tab`, `disclosure` (a summary label that expands its children locally, with `onToggle`)

This is the proof's set, not the library's: the core ships no components (§3). `@arnilo/liveframe-starter`'s list is the starter's own and grows with it; in 0.4.0 it adds `radioGroup` / `radio`, `slider`, `progress`, `dateField`, `richText`, `chart` and `table` / `tableRow` / `tableCell`, then `dataTable`, `meter` and `upload`, each because the browser must do something no composition of these kinds can (roving focus and a group name, pointer tracking, value semantics with a proportional fill, locale-ordered date segments, mixed emphasis and links in one text flow, geometry drawn from numbers, column layout with header association, grid focus over rows read as the user scrolls, a measurement's range semantics, a file picker).

The proof primitives also provide:

- **Semantics on layout primitives.** `box`, `stack`, `inline` and `grid` take an optional closed `semantics` prop (`section`, `article`, `aside`, `header`, `footer`, `nav`, `list`, `listItem`, `terms`, `term`, `detail`, `form`, `group`, `figure`, `status`, `alert`) and an optional accessible `label`. Landmarks, description lists, forms, groups, figures and live regions (`status`, `alert`) are structure, not styling. A live region must stay mounted for its text changes to be announced. An app adds values through `vocabulary.semantics` (§5), which maps each to an ARIA role.
- **Selection state on `button`.** `current` and `pressed` expose a selected row or toggle to assistive technology.

The icon glyph set is the app's: status marks and brand marks are icons, not primitives.

A queue, a metric card or a widget frame is a composed component written in TSX. If something can be built from primitives, it must be.

**Rationale**

The SDK types, the validator, the renderer and the agent-facing docs are all generated from the definition.

## 6. Styling (Clay's model)

**Rules**

1. Styling has three layers.
2. Each one is inert data, validated, and installable at runtime.

**Rationale**

The theme, design system and style props separate colour authority, look and structure.

### 6.1 Theme: the only colour source

**Rules**

1. Nothing outside the theme may introduce a colour.
2. The app declares the required role names (§6.5); a theme that misses one fails validation.
3. In forced-colours mode, OS system colours override everything.

**Contract and examples**

A theme defines **colour roles** (`surface.base`, `surface.hover`, `text.primary`, `text.muted`, `border.hairline`, `accent.fill`, `status.critical`…) and **typography roles** (`body`, `label`, `heading.2`, `mono`…). A typography role sets family, size, weight and line height, and optionally `letterSpacing` (a bounded `em` value), `textTransform` (`none` or `uppercase`), `fontStretch` (a bounded percentage, for a face with width variants such as a mono at 87.5%) and `fontSizeAdjust` (an `ex-height` factor that normalises a face whose x-height differs from the design's, as `font-size-adjust` does).

- A colour value is a DTCG 2025.10 colour object: `{ colorSpace, components, alpha?, hex? }`, in any colour space DTCG lists. The projection converts it to CSS. A typography role follows the DTCG `typography` composite (`fontFamily`, `fontSize`, `fontWeight`, `letterSpacing`, `lineHeight` as a multiplier), with dimensions in `px` or `rem` and `letterSpacing` also in `em`; the four fields above extend it.

- The vocabulary may declare contrast pairs (§6.5). Theme installation checks their WCAG 2.x ratios; violations return `insufficient-contrast` with the pair index, roles and measured ratio to two decimals. This is an install check with no per-render work.
- Light, dark and high-contrast are separate themes, or modes of one theme.

- The theme is the resolved set of roles. An app may assemble it from separate sources, such as a colour package and the user's own typography preferences. Whatever the sources, nothing outside the resolved theme introduces a colour or a typeface.

**Rationale**

Matching an approved design is often a matter of these four fields, not of new primitives.

### 6.2 Design system: values and recipes

**Rules**

1. **Not allowed:** raw CSS, selectors, scripts, or literal colours.
2. **Recipes own the look; style props own the structure.**
3. **Completeness:** a design system is valid only if, after `extends` and the cascade, every `(kind, variant, slot)` the catalog declares has a `rest` style, and every kind that declares an event has a `focus` overlay.

4. **Axes are overlays, never a product.** A kind's `axes` (§5) select among recipes the design system already owns; they add no colour, CSS or authority, and a design system that mentions no axis renders every axis value as the base look.

**Contract and examples**

A design system contributes:

- **Values**: typed, named design values, written as DTCG 2025.10 values: `dimension` (`px` or `rem`) for radius, border width, spacing, size, breakpoint and backdrop blur; `duration` (`ms` or `s`); `cubicBezier` for easing; `number` for opacity and saturation; and `shadow`, whose colour references a theme role with an optional alpha modifier, never a literal. `radius.control: 7`, `border.hairline: 1`, `motion.fast: 140`, `opacity.disabled: 0.5`, `blur.veil: 2`, `size.rail: 352`, plus a spacing scale `space.1…space.n`. Types include `radius`, `border-width`, `spacing`, `size`, `motion-duration`, `easing`, `opacity`, `backdrop-blur`, `shadow`, and `breakpoint` (container widths that responsive style values key on, §6.3). A `size` is a bounded length the design system owns, for a dimension no spacing step fits.
- **Declared names.** The app declares the design-value names style props may reference: the `space.*` scale, the `radius.*` names, the `size.*` names and the breakpoint names. This mirrors how §6.1 declares required colour and typography roles. A design system that misses a declared name fails validation.
- **Recipes**: keyed `<kind>.<variant>.<slot>.<state>`, each mapping to a typed style object. `<variant>` may be `*`, meaning every variant of the kind; `<axis>:<value>`, an overlay for one value of an axis the kind declares; or `<axis>:<value>+<axis>:<value>[+<axis>:<value>]`, a compound overlay for two or three axis values of the kind (below). `:` and `+` are not name characters, so a key is unambiguous. A key naming an axis or value the kind does not declare is `unknown-name` at `/recipes/<key>`; a compound key repeating an axis, listing axes out of the definition's declared order, or breaking the key grammar is `invalid-document` at `/recipes/<key>`.
- **Cascade.** The resolved style of `(kind, variant, axis values, slot, state)` merges, per property and in this order, a later entry winning: (1) `kind.*.slot.rest`; (2) `kind.variant.slot.rest`; (3) for each axis in the order the definition declares them, `kind.axis:value.slot.rest`; (3c) compound rest overlays matching the combination, two-part before three-part, then in the declared axis order of their parts; (4) `kind.*.slot.state`; (5) `kind.variant.slot.state`; (6) for each axis in the same order, `kind.axis:value.slot.state`; (6c) compound state overlays matching the combination, in the same order as (3c). A state always beats rest, a compound overlay beats single-axis overlays of its layer, an axis is more specific than the variant at its level, and a later-declared axis beats an earlier one. A kind without axes resolves through layers 1, 2, 4 and 5 exactly as before. Extensions take part by name.
- **Variant axes.** Axis overlays—single-axis and compound—are optional, so a new axis or value never makes an installed design system incomplete: the `rest` and `focus` completeness rules (above) apply to layers 1, 2, 4 and 5 only. A compound overlay (`kind.emphasis:ghost+intent:critical.root.hover`) names two or three declared axis values in declared axis order and applies to every variant key whose axis values include all of its parts; it adds no class, no combination and no completeness rule, and the 512-combination catalog limit is unchanged. The resolver expands the overlays into the flat table, one entry per `(variant, axis values, slot, state)`, keyed `<kind>.<variant>__<value>…<slot>.<state>` with the axis values in declared order and defaults filled in (`button.primary__critical.root.rest`); a kind without axes keeps `<kind>.<variant>.<slot>.<state>`. `auditContrast` checks every combination and names it by that key.
- **Role aliases.** An axis overlay—single-axis or compound (and only an axis overlay, at any state)—may carry `roles: { "<role-or-family>": "<role-or-family>" }`, which changes which theme roles the combination reads, so tone × emphasis needs no product variants. The rules:
  1. Keys and values are non-empty dot-separated colour-role names or prefixes (families) in the vocabulary's role grammar. `none`, literals, CSS and typography roles are not names. `roles` on a wildcard or variant recipe is `invalid-document` at `/recipes/<key>/roles`. A source or target that is not a declared role or a prefix of one is `unknown-name` at `/recipes/<key>/roles/<from>`, even when no recipe uses the entry.
  2. Maps merge by source: `extends` parent first, child last, then the cascade's alias maps in order (single-axis rest maps in declared axis order, then compound rest maps two-part before three-part in declared axis order, then single-axis state maps and compound state maps in the same order), a later entry winning. A state alias beats a rest alias for that state; rest aliases also rewrite a variant's `hover` snapshot. An identity entry restores a source to itself.
  3. A source `s` matches a role `r` only when `r` is `s` or starts with `s.`; the longest matching source wins and the suffix is kept: `accent` → `status.critical` maps `accent.fill` to `status.critical.fill`, never `accented.fill`.
  4. Rewriting is one step against the original role: `accent` → `status.critical` with `status.critical` → `status.neutral` maps `accent.fill` to `status.critical.fill`. There is no chaining.
  5. After the cascade and design-value references resolve, the rewrite applies to every colour property, the `role` of a `{ role, alpha }` object, each shadow layer's colour (a named shadow value is copied, never changed for another combination), each `backgroundGradient` stop's colour and each `colour` extension, keeping alpha and `none`. Typography, values and non-colour extensions are not rewritten.
  6. Every rewritten role must be a declared role: merely declaring `status.critical.fill` does not allow a rewrite to `status.critical.text`. A rewrite to an undeclared role is `unknown-name` at the winning entry's `/recipes/<key>/roles/<from>` (prefixed `/registry/<id>` for an entry inherited from a parent). No literal colour can enter through an alias (law 3).
  7. The output is flat: `roles` is stripped, and `resolveRecipes`, `resolveDesign`, the contrast audit and the projection use the same aliased table, one rule set per combination, with no runtime variable remapping.

  ```jsonc
  "button.primary.root.rest": { "backgroundColor": "accent.fill", "textColor": "accent.on-fill" },
  "button.ghost.root.rest":   { "backgroundColor": "none", "textColor": "accent.text" },
  "button.tone:neutral.root.rest":  { "roles": { "accent": "status.neutral" } },
  "button.tone:critical.root.rest": { "roles": { "accent": "status.critical" } }
  ```

  Two alias entries give `primary`/`ghost` × `neutral`/`critical` its four colour pairs (`status.critical.fill` with `status.critical.on-fill`; `none` with `status.critical.text`, and so on) with no product variants.

```json
"button.primary.root.hover": {
  "backgroundColor": "accent.fill.hover",
  "textColor": "text.on-accent",
  "borderColor": "border.hairline",
  "borderWidth": "border.hairline",
  "borderRadius": "radius.control",
  "padding": "space.2",
  "gap": "space.1",
  "transitionDuration": "motion.fast",
  "transitionTiming": "expo-out"
}
```

- **States**: `rest`, `alternate`, `hover`, `active`, `focus`, `disabled`, `selected`, `current`, `mixed`, `pending`, `readonly`, `invalid`, `open`. The library fixes these thirteen; an app adds its own through `vocabulary.states` (§5), each selected by one data attribute, and a recipe may style any of them. States, library or app, are optional overlays on `rest`, so a new state never makes an installed design system incomplete.

  `alternate` is a structural state ordered directly after `rest` whose condition is `:nth-child(even)` on the kind's root element, with parity by DOM position among all siblings (a windowed collection starts its drawn window at an even index and draws no leading spacer sibling). Non-root slots are reached through the root only, never by their own sibling position. `alternate` is valid on any kind, adds no completeness rule, and is exempt from the app styled-state fixture requirement (§13).

  An app state takes part in the cascade like a library state (all of the layers above, with the axis overlays, at its own key `kind.variant.slot.<name>`), and a recipe key whose state the catalog does not declare is `unknown-name`.
- **Recipe properties** are a closed, typed list fixed by the library: colours, linear background gradients (`backgroundGradient`), borders (width per side or all sides, style), outline, radius, padding, gap, typography role, opacity, shadow, backdrop blur and saturation, transition (a duration and an easing value), a pressed offset (a `translateY` dimension), motion (`none`, `fade`, `move`, `fade-move`: rest-only, root slot only, and requiring a transition duration), and named keyframe `animation`. Every property's value type is fixed. Product-specific names, such as an easing called `expo-out` or a transform preset, are design values, not recipe vocabulary.
- **Background gradients.** `backgroundGradient` takes `{ type: "linear", angle, stops }` (never a design-value name or CSS string): `angle` is a finite number in 0–360, and `stops` holds 2 to 8 `{ color, at }` entries with `at` in 0–100 in non-decreasing order (two equal `at` values make a hard edge). Each stop's `color` is a declared theme role, `"none"` or `{ role, alpha }`; a literal colour or CSS text is rejected at `/recipes/<key>/backgroundGradient/stops/<i>/color` as `colour-outside-theme`. It projects to `background-image: linear-gradient(<angle>deg, <c1> <at1>%, …)` using only `var()`, `transparent` and `color-mix()` colour references. `backgroundOpacity` does not apply to gradient stops; a stop's opacity is its own `alpha`. `auditContrast` checks text against every stop of a gradient the slot paints (compositing translucent or `none` stops over the underlying backdrop or contrast base) and names both the recipe key and 0-based `stop` index on each failing stop.
- **Extension properties.** An app may declare recipe properties of its own in `vocabulary.extensions` (§6.5) and a design system sets them in a recipe's nested `extensions` map: `"button.primary.root.rest": { "backgroundColor": "accent.fill", "extensions": { "sheen": "accent.highlight", "notch": "size.notch" } }`. They sit in their own map so a later library property can never collide with an app's name.

  A `colour` extension takes a declared theme role or `none`; the `{ role, alpha }` object is not offered. A `value` extension takes a design-value name of its declared kind, or a bounded literal of that kind, as the numeric properties do. A name the catalog does not declare is `unknown-name`, a colour that is not a theme role is `colour-outside-theme`, and a value of the wrong shape or kind is `invalid-document` or `unknown-name`, all at `/recipes/<key>/extensions/<name>`.

  Extensions merge **by name** through the cascade below and through `extends`, so a variant can set one name without erasing a wildcard's others. They are optional overlays: declaring one never makes an installed design system incomplete. The projection emits each as `--lf-p-<name>` for the app's trusted primitive CSS to read (§6.4); nothing in the tree or in a style prop can name one, so law 3 holds.
- A recipe never sets display mode, flex or grid layout, tracks, content alignment, size or position: those are style props (§6.3) chosen by the widget.
- **Structural defaults belong to the catalog, and app CSS may add what the table cannot say.** A heading's wrapping, an icon's box, a control's minimum height and a backdrop's placement are entries of the catalog's `structure` table (§5), or trusted app CSS in an app that has no table. App CSS keeps what has no word there: a pointer's shape, an overlay's distance from its trigger, a transform, layers, container queries. The library's base sheet supplies only a generic reset, surface typography, containment and environment overrides; it knows no app kinds. Law 3 constrains widget code and installed style data, not trusted app primitive CSS. A recipe never gains a structural field, and the table never gains a look: colour, padding and gap stay the recipe's (`decision-logs/2026-12-26-1302-catalog-states-how-each-element-is-built.md`).
- **Projection semantics.** `borderLeftWidth` and `borderRightWidth` mean inline start and inline end in left-to-right text and project to logical sides, mirroring under `dir="rtl"`; top and bottom remain physical.

  Vertical writing modes are out of scope.

  `translateY` uses CSS `translate`, preserving a primitive's own `transform`.

  `backdropBlur` and `backdropSaturate` compose into one `backdrop-filter`.

  `backgroundOpacity` multiplies the background colour's alpha through `--lf-alpha`, which environment overrides may force to 1.

  A role-alpha object projects as `color-mix(in oklab, var(--lf-c-…) N%, transparent)`, with at most two percentage decimal places and no trailing zeroes, including 0% and 100%.

  Plain roles keep direct `var()` references.

  The mix multiplies intrinsic theme alpha.

  With `backgroundOpacity`, its output feeds the existing background mix, so theme alpha × role alpha × background opacity applies exactly once.
- **Entry and exit motion.** A slot whose resolved `open` declarations differ from `rest` enters from its rest declarations through `@starting-style`, using its recipe transition. Equal states emit no entry rule. Exit motion of an overlay requires renderer-managed delayed unmounting (§11).

  A root slot whose resolved rest recipe sets `motion` enters from `opacity: 0` when a later revision inserts it (`fade`), exits to `opacity: 0` before it is removed (`fade`), and slides from its previous box when its siblings change (`move`), each over its recipe's own `transitionDuration`, `transitionTiming` and delay; `fade-move` is both and `none` switches a wildcard's motion off.

  `motion` on any other slot or state, a value outside the four, or a resolved motion other than `none` without a `transitionDuration` is `invalid-document` at `/recipes/<key>/motion`.

  The projection emits, only for such slots, the marker `--lf-m:<value>` in the rest rule (registered with `@property --lf-m{syntax:"*";inherits:false}`, so it never inherits), `--lf-motion:1` on the scope element, an enter rule `@starting-style{S C:where(:not([data-lf-stay],[data-lf-stay] *)){opacity:0}}` and an exit rule `S C:where([data-lf-exiting]){opacity:0}`, where `S` is `:where([data-lf-ds="<id>@<version>"][data-lf-motion])` and `C` the slot class. A design system without motion projects exactly what it did before.

  The renderer keeps an exiting element, inert and hidden from assistive technology, until its exit has played (§11). Widget trees cannot request, shape or time motion: the value is a closed keyword the design system sets.
- **Named keyframe motions.** A design system may declare up to 16 `motions`, keyed by names matching `^[a-z][a-zA-Z0-9]{0,31}$`. Each motion holds 2 to 8 `keyframes` with strictly increasing `at` values from 0 to 100 (first at 0, last at 100), a `duration` (`motion-duration` reference or literal), an `easing` (`easing` reference or literal) and `iterations` (an integer from 1 to 16, or `"infinite"`). Each keyframe may set only compositor-friendly fields: `opacity` (0–1), `translateX` and `translateY` (signed dimensions), `scale` (0–4) and `rotate` (−360 to 360 degrees); any other field is `invalid-document`, so no colour or layout property can enter. `extends` merges `motions` by name (child wins, still capped at 16).

  The `animation` recipe property names a declared motion and is valid in any slot and state, so a motion can run only while a state such as `pending` holds. Naming an undeclared motion is `unknown-name` at `/recipes/<key>/animation`. A resolved `root` `rest` recipe that sets both `animation` and a `motion` other than `none` is `invalid-document` at `/recipes/<key>/animation`.

  The projection emits one `@keyframes` rule per used motion, sorted by motion name, named `lf_k_<digest>_<i>` where `<digest>` is the 8-hex-character SHA-256 prefix of `<id>@<version>` and `<i>` is the sorted index, so document-global `@keyframes` names never collide across systems and never carry author text. Each recipe emits `animation:<name> <duration> cubic-bezier(…) <iterations|infinite>`. Unused motions emit nothing. When any motion is used, the design-system sheet adds `@media (prefers-reduced-motion:reduce){:where([data-lf-ds="<id>@<version>"]) *{animation:none !important}}`, leaving the base sheet unchanged.
- **Colour-typed properties accept theme roles.** `backgroundColor`, `borderColor` and `outlineColor` also accept `"none"`, which supplies no hue and projects to `transparent`.

  Omission inherits through the cascade; explicit `none` clears inherited paint, even with `backgroundOpacity`.

  `backgroundColor`, `textColor`, `borderColor`, `outlineColor` and shadow layer `color` also accept a closed `{ role, alpha }` object.

  `role` must name a declared theme role (never `none`); `alpha` is a finite number in [0, 1] with at most four decimal places, or a design-system `opacity` value name whose resolved number meets the same bound and precision.

  Other existing opacity values are not precision-restricted.

  Opacity names resolve through the inherited design values before projection.

  `textColor` and shadow colours exclude `none`.

  The exact colour-role name `none` is reserved in vocabularies; nested names such as `surface.none` remain valid.

  Other properties accept design values or bounded literals of the right type.
- **Native parts.** `placeholderColor`, `scrollbarThumbColor` and `scrollbarTrackColor` are colour-typed: a theme role, `none` or a `{ role, alpha }` object.

  `placeholderColor` styles the `::placeholder` of the element that carries the slot class and honours every state; the projection emits `opacity: 1` beside it, so the UA's own placeholder dimming does not multiply the alpha.

  The scrollbar colours target the scrolling slot, project to the standard `scrollbar-color: <thumb> <track>`, and are **rest-only**: a non-rest recipe that declares either is rejected at install, naming the property, and the thumb and track must resolve together at rest.

  States inherit the rest pair; container hover or press is not thumb hover or press, so native thumb interaction stays with the OS.

  Safari before 26.2 and WebKitGTK before 2.52.3 lack `scrollbar-color` and keep native scrollbars; the projection emits no `::-webkit-scrollbar-*` fallback.

- **Derivation:** a design system may `extends` another and override individual recipes or values.
- **Density overlays:** when the catalog declares `vocabulary.densities` (§6.5), a design system may declare optional `densities: { "<name>": { values?, recipes? } }` for any non-default density name. An undeclared density name is `unknown-name` at `/densities/<name>`; an overlay for the default density (index 0) is `invalid-document` at the same pointer. Overlay `values` and `recipes` follow the same literal schemas, theme-colour authority and reference checks as top-level `values` and `recipes`. Each covered density resolves as one more layer on top of the merged design system (after `extends`), values first then recipes. A declared density a design system does not cover falls back to the default. Density adds no class and does not count against the 512-combination axis limit.
- Other states are optional overlays on `rest`.

**Rationale**

Structure must survive a design-system switch; look must change with it (`decision-logs/2026-10-22-0850-recipes-own-look-style-props-own-structure.md`).

### 6.3 Style props: what authors may set

**Rules**

1. Widget authors never touch colour or recipes.
2. They choose a primitive's **variant** and set its declared **style props**.

**Contract and examples**

Style props are layout-only and token-constrained:

| Style prop | Accepts |
|---|---|
| `padding`, `gap`, `margin` (per side or axis) | `space.*` |
| `direction`, `align`, `justify`, `wrap`, `textAlign` | Enums (`align` on `button` places its content) |
| `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight` | `space.*`, `size.*`, `fill`, `fit`, or bounded `ch` / `%`. Fractions (`fr`) are rejected as `invalid-prop`; they belong only in grid `columns` / `rows` |
| `grow`, `shrink` | Bounded numbers (0–100) |
| `basis` | A bounded number (0–100, projected as `px`), or `space.*`, `size.*`, `fill`, or bounded `ch` / `%` (0–100); `fit` and `fr` are rejected as `invalid-prop` |
| `columns`, `rows`, `area` (grid) | Bounded track lists, or area names; each track a fraction, `space.*` or `size.*` |
| `placeArea`, `columnSpan`, `rowSpan` (grid child) | One area name (`^[a-zA-Z][a-zA-Z0-9_-]*$`, at most 64 characters, excluding `auto`, `span` and CSS-wide keywords, emitted as an identifier), or an integer from 1 to 12 (`span N`). They set the grid lines: `placeArea` all four, to the name; a span its axis's start line, with the end `auto` |
| `position` | `static`, `relative` or `sticky` |
| `insetTop`, `insetBottom`, `insetLeft`, `insetRight` | `space.*`; `insetLeft`/`insetRight` are logical inline start and end |
| `layer` | A declared layer name (§6.5); it projects `z-index` as the name's 1-based place in the ladder and stacks within the surface |
| `overflow` | `visible` or `clip`; it never creates a scroll container (use the `scroll` kind for that) |
| `container` | `none` or `inline`; marks a node as a nested inline-size query container (`container-type: inline-size; container-name: lf`, class `lf_query`) so responsive values on its descendants follow its inline size rather than the surface's. Because inline-size containment decouples width from content, a `container: "inline"` node needs a width from its parent (stretch, `fill`, a track or `basis`); `width: "fit"` collapses it |
| `deferOffscreen` | `space.*` or `size.*`: the placeholder block size while the element is offscreen |
| `surface` (box) | A theme surface role, such as `surface.raised` |
| `fill` (box) | A non-surface role the app declares fillable, such as a status or identity role, for small indicators |
| `radius` (box) | A declared `radius.*` name, or `full` |
| `textStyle`, `tone` (text) | A declared typography role; a declared tone, which the vocabulary maps to a colour role (§6.5) |

**Responsive values.** Any style prop may take an object keyed by the breakpoint names the app declares, `base` first, such as `columns={{ base: ["1fr"], "bp.md": ["2fr", "1fr"] }}`. Each value must be valid for that prop, and an unknown key is an error. A value set at one breakpoint **holds at every wider one**, so a prop needs only the breakpoints where it changes; the projection chains each value through all narrower breakpoints rather than letting a wider key's absence reset it. Breakpoints are design-system container widths, so the layout follows the container the widget is placed in, not the viewport.

**Deferred offscreen content.** `deferOffscreen` projects to `content-visibility: auto` and `contain-intrinsic-block-size: auto <value>`. The engine may skip layout and paint of the element's contents while it is offscreen, and it uses the value as the element's block size until the element first renders. Setting it is an author's choice for long repeated content, and it accepts these consequences:

- Paint containment clips overflow: focus rings with an outside offset, shadows, the pressed offset and unportaled overlays. Top-layer elements and Liveframe portals escape.
- The element is the containing block for absolute and fixed descendants, an independent formatting context and a stacking context, and it has no baseline. As a stacking context it paints above earlier positioned siblings that have `z-index: auto`.
- Placeholder and remembered sizes stay stale after a switch until the element renders.
- The work is deferred to scroll-in, not removed. WebKit still recalculates style for skipped content.
- Script geometry reads on skipped nodes force rendering.
- Content stays focusable, selectable, in tab order and findable.
- Engines without support ignore the property.

It is what keeps a long surface's switch inside the budget (§6.4, `decision-logs/2026-10-31-1438-webkit-switching-cost-remedies.md`).

`paddingLeft`/`paddingRight`, `marginLeft`/`marginRight` and `insetLeft`/`insetRight` mean inline start/end in left-to-right text and project to logical properties, mirroring under `dir="rtl"`. In horizontal text, top and bottom are the physical sides. In vertical text a plain `paddingTop`, `paddingBottom`, `marginTop` or `marginBottom` sets the block start or end, and a responsive one the physical side; `insetTop` and `insetBottom` are always physical. Field names stay unchanged.

**Inline declarations are longhands.** A plain `padding`, `margin` or grid-child value projects to one declaration per logical side or grid line (`padding-block-start`, `grid-column-end`), never to a shorthand, and no two style props write different properties for one side in horizontal text. A renderer may therefore write only the declarations that changed and draw what a fresh render draws. Where two plain props set the same side, the later key in `style` wins; a revision that only reorders keys changes nothing (§11). Responsive values are rules in the design-system sheet, applied in a fixed order (§6.4), and any plain value wins over them.

The validator enforces them again on the output tree.

**Rationale**

The SDK types enforce these values, so `gap="space.3"` compiles and `gap="13px"` doesn't.

### 6.4 How styling reaches the screen

**Rules**

1. Inputs are validated before output; invalid input produces typed errors and no partial sheet.
2. The same input, independent of object key order, produces identical bytes.
3. **Surfaces nest only inside a slot node (§5).** Isolation between a surface and the surfaces nested in it needs the nested projection, which uses `@scope` (Baseline 2025).
4. **A design system is compiled for one catalog** (`designSystemCss` takes it). Surfaces of two catalog majors on one page use distinct design-system identities (`id@version`), each with its own sheet, so a recipe for one major's `button` never styles the other's. The structure sheet has no such scope: two majors on one page whose `structure` tables differ mix, as app primitive CSS does, so give both the same table or draw one in a shadow root.

**Contract and examples**

`@arnilo/liveframe/css` provides pure, deterministic functions returning `Result<string>`: `baseCss(catalog, { nested? })`, `structureCss(catalog, { nested? })`, `themeCss(theme, catalog)` and `designSystemCss(designSystem, { catalog, registry, nested? })`. The output has four independent sheets, loaded in this order, with app primitive CSS after the structure sheet:

| Sheet | Contents and scope |
|---|---|
| Base | Generic box-sizing, zero margin/border reset and inherited control fonts under `:where([data-lf-ds]) *`; surface typography, optional containment, preference and switching overrides |
| Structure | How each part is built, from the catalog's `structure` table (§5), under `:where([data-lf-ds])`; empty for a catalog without one |
| Theme | Colour and typography role variables and `color-scheme` under `:where([data-lf-theme="<id>@<version>"])` |
| Design system | Design-value variables, recipe rules and container rules under `:where([data-lf-ds="<id>@<version>"])` |

**The structure sheet.** Each rule names one slot class at the specificity recipes and app CSS use, so order decides: structure, then app CSS, then the recipe, and a node's style prop, which is inline, last. State rules use the recipe state selectors in the recipe order, and a disabled or pending control answers neither hover nor press. A state writes the words it names, so states that hold at once combine and the later one wins; a value equal to `rest` is left out unless another state of that part sets it. Words that say one thing together (`arrange`, `hug` and `rows`; `cover`, `place`, `holds` and the four edges; `lines` and `overflow`) are written together: a state that names one states its group again from `rest` and its own words, whatever another state says. CSS cannot take back an earlier state's `display`, so a state that names `hug` or `rows` needs `arrange` in `rest`.

**The same rules as values.** The root export's `resolveDesign(system, { catalog, registry, density? })` gives a renderer without CSS what the sheets say. It validates the catalog and the system, and throws the install errors for either, or `unknown-name` at `/density` for an undeclared density. It returns:

- `values`: every declared `space.*`, `radius.*`, `size.*` and breakpoint name at that density. Breakpoints are the default density's, as in the responsive rules.
- `motions`: every declared motion, with its duration and easing names resolved.
- `part(recipe, slot, states?, rootStates?)`: `{ recipe, structure }`, the recipe and the words of one part while states hold. `recipe` is a node context's `recipe` (§11). `states` hold on the part and `rootStates` on any root around it with the same `recipe`, up to the surface. An undeclared part or state throws.

`part` reads the state order, the states that cancel hover and press, and the groups of words from the same definitions as the sheets. One look has no value: borders whose sides differ in style, which need a state that sets `borderStyle`, a later one that sets the width of one side, and no `borderStyle` in `rest`.

**Hidden parts and shares.** The sheet ends with the rules that keep a `[hidden]` part hidden whatever its `arrange` says; `hidden="until-found"` keeps its box and hides its content, so find-in-page can reveal it. `value` reads the custom property `--lf-value`, a percentage from `0%` to `100%` that the implementation sets on the element's root or on the part. Unset it means `0%`, and the sheet unsets it on each surface and on the root of each kind that uses it, so neither a page's property nor an outer element's reaches in.

Surface roots carry both scope attributes and `lf_surface`. Overlays follow §11's scope contract.

Every surface root sets the theme's base typography from the app's vocabulary, and every slot that draws text has a typography role. Nothing inherits the host page's fonts. Only a surface whose tree uses responsive values gains `lf_container`, a named inline-size container `lf`. Responsive rules use `@container lf` with literal design-system breakpoint widths; values chain through narrower breakpoints (§6.3). A responsive surface supplies its own container rather than relying on a host container or viewport fallback. A node with `container: "inline"` (§6.3) becomes the nearest `lf` container for its descendants, so responsive values below it follow its width without changing the responsive chain.

**Portal breakpoints.** The portal container is never a query container: it keeps a viewport-sized box for positioning. For a responsive tree the renderer observes the wrapper's width and writes the names of the breakpoints it reaches, space-separated, to `data-lf-bp` on the portal, only when that set changes (§11). The design-system sheet declares each breakpoint width as `--lf-v-<name>` on the scope and repeats every non-base responsive block for portal content after the `@container` blocks, keyed by that attribute: `:where([data-lf-ds=<id>][data-lf-portal][data-lf-bp~=<name>]) :not(:where(.lf_query *)){&.lf_r_<prop>{…}}`, ordered by width. The nested rule (CSS nesting, Baseline 2023) states the prelude once per breakpoint, and `&` adds no specificity. Overlay content therefore draws what the surface's content draws at the surface's width. A descendant of a nested `container` node keeps `@container` resolution; below a node whose responsive `container` is `none` at the current width, portal content draws its base value.

**Density overlays in the projection.** For each density a design system covers (§6.2), the design-system sheet emits `:where([data-lf-ds="<id>@<version>"][data-lf-density="<name>"]){…}` for every `space.*`, `radius.*` and `size.*` variable that differs from the default, and, for every `(class, state)` whose resolved declarations differ, one rule scoped by the same zero-specificity attribute selector placed directly after the default rule for that `(class, state)`. Because each differing state gets its own density rule, a density overlay survives state rules such as `:hover`. A design system without `densities` projects byte-identical CSS. Changing `data-lf-density` runs the switching sequence below and renders no widget.

**Classes and names.** Each slot carries one stable class, `lf_<kind>_<variant>_<slot>`, independent of theme, design system and state. A kind that declares axes adds its axis values in declared order after the variant, defaults filled in: `lf_<kind>_<variant>__<v1>__<v2>_<slot>`; the catalog fixes the positions, so no axis name is carried, and kinds without axes keep their classes and CSS bytes. `<Surface>` computes the class from the validated node's props and the definition's defaults, so implementations still call `slot("root")`. Dots in role/value names encode as `_`; `__` separates fixed suffixes. Vocabulary, catalog and id names contain no `_`, making the encoding injective. Variables are `--lf-c-<role>`, `--lf-t-<role>__<field>`, `--lf-v-<name>`, `--lf-p-<extension>` and `--lf-r-<prop>__<breakpoint>__<cssProperty>`. `slotClass(kind, variant, slot, axes?)`, `styleDeclarations`, `surfaceAttributes`, `colourVar`, `valueVar` and `extensionVar` provide classes, plain style objects, scope attributes and variable names without a DOM dependency. Installed strings are escaped and validated, never inserted as raw CSS.

**Extensions.** Each extension a resolved recipe sets adds one declaration to that recipe's rule, after the fixed declarations and sorted by name: a `colour` projects `var(--lf-c-<role>)` or `transparent`, a `value` its resolved literal (`6px`, `0.35`, `140ms`). An unset extension projects nothing, so the app's `var(--lf-p-sheen, <fallback>)` falls back, and a state whose declarations equal rest still emits no rule.

Custom properties inherit, so a root slot's value reaches descendant slots that do not set their own; the app's CSS reads the variable on the slot that declares it, and the projection adds no reset rule. Extensions are not registered with `@property`.

A `colour` extension carries no alpha modifier and no forced-colours rule: reduced transparency has nothing to recover (the variable is declared once, by the ordinary rule), and `forced-color-adjust` stays `auto`, so the OS overrides whatever the app's CSS paints from the variable. `auditContrast` ignores extensions, because the library cannot know which background the app paints one against. A design system that sets none projects byte-identical CSS.

**States and cascade.** Each recipe selector has specificity (0,1,0): the slot class contributes specificity, while scope, state and root qualifiers are inside `:where()`. Source order is `rest < alternate < hover < focus < active < open < selected < current < mixed < pending < readonly < invalid < <app states, in declared order> < disabled`. A state whose resolved declarations equal rest emits no extra rule. A root's state also reaches its slots; for `alternate`, a non-root slot is reached only through the root (`:where(<root>:is(:nth-child(even))) <slot>`), never by its own sibling position. Hover and active never apply to a disabled element, including a slot of a disabled root, and never to a pending one once the design system styles `pending`: a control that is waiting for the host takes no hover or press feedback. A system that declares no `pending` recipe gains no pending-state rules.

**App states in the projection.** An app state beats every library state except `disabled`, and a later declared one beats an earlier. An app state matches only its data attribute (`[data-dragging]`, wrapped in `:where()` like the library selectors) and is not part of the hover and press suppression; a catalog without app states projects the table unchanged.

| State | Matches |
|---|---|
| alternate | `:nth-child(even)` on the kind's root element (non-root slots reached through the root only) |
| hover | `:hover` only in `@media (hover: hover)`; `[data-hovered]` on every device |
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

**Preferences and switching.** Reduced motion sets transition durations to zero, removes the pressed offset and, in design-system sheets that use named keyframe motions, disables animations with `animation: none !important`. Reduced motion and switching remove every preset motion (§6.2), because each one is timed by the recipe's transition: a zero duration plays nothing.

Reduced transparency forces `--lf-alpha: 1`, disables `backdrop-filter` and reprojects recipe colour/shadow/gradient/native-part modifiers as their unmodified role references, including alpha 0.

The host may also ask for it explicitly with the surface's `transparency` prop: `<Surface transparency="reduced">` sets `data-lf-transparency="reduced"` on the scope element and its portal container, and the base sheet applies the same forcing under `:where([data-lf-transparency=reduced])`.

The design-system sheet emits, next to the media query block, an attribute block that carries exactly the same recovery rules scoped to `:where([data-lf-ds=…][data-lf-transparency=reduced])`, so a modifier recovers identically either way; a system with no alpha modifiers gains no attribute rules.

Intrinsic theme alpha and explicit `none` remain unchanged in both.

The media query is a progressive enhancement on supporting browsers; the attribute works everywhere.

Light, dark and high-contrast theme selection belongs to the host (§6.1); the theme sheet sets `color-scheme` from `theme.colorScheme`.

To switch, the host preloads sheets, sets `data-lf-switching` on the scope element, changes the theme/design-system/transparency attributes atomically, then removes `data-lf-switching` on the next animation frame.

While set, transitions are disabled on that element and its descendants.

Switching changes no node, slot class or widget output and runs no widget code.

The switch budget, 16.67 ms (§12), bounds **span A**: from the first switching attribute change through style and layout of the switch frame, forced once.

It excludes later per-element style reads and frame scheduling, which are logged but not budgeted.

A surface whose long repeated content is not marked `deferOffscreen` (§6.3) has no engine-independent bound: WebKit alone restyles and relays out about 1,000 font-changed nodes in 9–10 ms with no library CSS (`decision-logs/2026-10-31-1438-webkit-switching-cost-remedies.md`).

**Forced colours.** `forced-color-adjust` remains `auto`; the OS owns colours. Inside `@media (forced-colors: active)`, a generic state table restores cues only where a state's resolved recipe differs from rest, using the same precedence:

| State or cue | Override |
|---|---|
| selected | `Highlight` background, `HighlightText` text |
| mixed | `Highlight` background, `HighlightText` text |
| current | 2px solid `Highlight` outline |
| pending | 1px dashed `CanvasText` outline |
| readonly | `GrayText` border |
| disabled | `GrayText` text |
| focus | 2px solid `Highlight` outline |
| invalid | 2px dashed `CanvasText` outline |
| hover, active, open, and every app state | 1px `Highlight` outline |
| Explicit rest background (including `none`) with no positive border width | 1px `CanvasText` outline, offset inward |
| `fill` indicator (`lf_fill`) | 1px `CanvasText` outline, offset inward |

A slot with a `backgroundGradient` in any state gets `background-image: none` there while keeping its `backgroundColor` rule; `alternate` emits no forced-colours cue. A slot with a scrollbar pair gets `scrollbar-color: auto` there, and a slot with any `placeholderColor` gets `::placeholder { color: GrayText; opacity: 1 }`, so the OS owns both. System colours occur only in that media block. The projection never emits `forced-color-adjust: none`.

**Host coexistence and platform.** Sheets are emitted outside cascade layers; a host may import them into its own layer. The reset targets surface descendants, never a class substring such as `[class*=lf-]`. The platform floor is Baseline 2024: custom properties, `:is`/`:where`/`:has`, `color-mix()`, `oklch()` and `color()`, container queries, `:user-invalid`, `:popover-open`, `@starting-style`, CSS nesting, unprefixed `backdrop-filter`, `font-size-adjust`, `text-wrap: balance` and `text-wrap-style`. A non-CSS platform may implement the resolver output itself.

**Isolation.** `/dom`'s `mount` with `isolation: "shadow"` draws a surface in an open shadow root on its container, styled only by the sheets passed as `sheets`, which the root adopts as constructed sheets after one isolation sheet, `:host{all:initial!important;display:block!important}`. Page selectors do not match inside the root, and an `!important` declaration in the shadow tree wins over the page's, so neither page rules nor inherited page typography and colour reach the surface. The base sheet sets `--lf-alpha`, `--lf-motion` and every declared extension variable to `initial` on each scope element, so a page's custom property does not inherit in, light DOM or shadow; the other `--lf-` families are set by the theme, design-system and responsive rules on the elements that read them. No surface sheet enters the document.

**Isolation limits.** A shadow tree ignores `@property`, so shadow mode registers the projection's registered properties (`registeredProperties` from `/css`, today `--lf-m`) once per document with `CSS.registerProperty`. Not isolated: `rem` (the page's root font size, which is how a user's font-size preference reaches the surface), `@font-face` (fonts stay the document's), `dir`, and that global registration. Isolation from the page and isolation between nested surfaces are separate contracts.

**Nested projection.** A host that nests surfaces in slots passes `nested: true` to `baseCss`, `structureCss` and `designSystemCss`; without it each returns its ordinary bytes. With it, each descendant rule `:where(<root>) <selector>{…}` becomes `@scope (<root>) to ([data-lf-ds]){<selector>{…}}`, where `<root>` is the rule's scope prelude unchanged (the design-system attribute, alone or with `data-lf-density`, `data-lf-motion`, `data-lf-transparency` or the portal's `data-lf-bp`; the base sheet's `[data-lf-ds]`, `[data-lf-transparency=reduced]` and `[data-lf-ds][data-lf-switching]`). Rules inside `@media`, `@container` and `@starting-style` are rewritten inside their block. Rules that match only the scope element stay unscoped: the base reset of `--lf-alpha`, `--lf-motion` and the extension variables, surface typography and containers, the design system's variable blocks; `themeCss` takes no option, because each of its rules matches only the root. The limit is exclusive, so every element carrying `data-lf-ds` (a nested surface's root, and its portal, which carries the same attributes) ends the scope around it and starts its own.

The contract that follows: no rule of an outer surface's sheets matches an element of a nested surface, and none of the nested surface's matches the outer one, whether the two use the same design system or not; state attributes on the outer root (`data-lf-transparency`, `data-lf-motion`, `data-lf-density`, `data-lf-switching`, `data-lf-bp`) stop at the nested root; switching either surface leaves the other unchanged. A scope limit does not stop inheritance, and none is needed: a theme sets every colour and typography role on its root, a design system sets one variable per vocabulary value, and the base sheet resets `--lf-alpha`, `--lf-motion` and the extensions, so every `--lf-*` variable a nested surface reads comes from its own sheets. Responsive per-node values are reset by each `.lf_r_<prop>` element that reads them.

In the structure sheet only the state rules are scoped. A `rest` rule names its own class, which means the same in every surface, and scoping it would let it win over app primitive CSS by proximity. App CSS that overrides a structure **state** on such a page needs more than one class.

Specificity is unchanged (a scoped selector without `:scope` or `&` adds nothing), and within one sheet rules keep their order. The one cascade change: scope proximity ranks after specificity and before order of appearance, so a scoped rule now wins over an unscoped host rule of equal specificity, whatever their order. The nested output needs Baseline 2025 (`@scope`, Firefox 146); everything else stays on the 2024 floor. A host that must stay on the 2024 floor can isolate a nested surface by mounting it with `/dom`'s shadow mode in the slot instead.

**Outside this projection:** print styles, `::before`/`::after` decoration, background images (other than typed `backgroundGradient`), scrollbar thumb states and geometry, `prefers-contrast` selection and an atomic-class CSP route. Native controls use the theme's `color-scheme`; placeholder and scrollbar colours come from the native-part recipe properties (§6.2). Inline style attributes require a CSP allowing `style-src-attr 'unsafe-inline'`; hosts insert and authorize sheets themselves (§13).

**Rationale**

Design-system colours refer to theme roles through `var()`, so a fixed catalog needs N + M + 1 sheets for N themes and M design systems.

### 6.5 The declared vocabulary

**Rules**

1. The app declares the **names** its widgets, themes and design systems share.
2. The library fixes the **kinds** of name and their value types.

**Contract and examples**

```ts
type Vocabulary = {
  colourRoles: string[];                  // "surface.base", "text.muted", "accent.fill"…
  surfaceRoles: string[];                 // a subset: what `surface` accepts
  fillableRoles: string[];                // a subset: what `fill` accepts
  tones: Record<string, string>;          // tone name → colour role, for `tone`
  typographyRoles: string[];              // "body", "label", "heading.2", "mono"…
  surfaceTypography: string;              // one declared typography role for every surface root
  space: string[];                        // "space.0"…"space.7"
  radius: string[];
  size: string[];
  breakpoints: string[];
  contrast?: { foreground: string; background: string; minimum: number;
               maximum?: number; lessThan?: number; description?: string }[];
  contrastBase?: string;                  // declared surface role, opaque in the installed theme
  layers?: string[];                      // 1 to 8 unique names, lowest first, for `layer` (§6.3)
  densities?: string[];                   // 2 to 4 unique names, default first, for surface `density` (§6.2, §11)
  icons?: string[];                       // 1 to 1,024 unique names, ^[a-zA-Z0-9][a-zA-Z0-9._-]*$, ≤ 128 characters, for `icon` props (§5)
  extensions?: Record<string, { type: "colour"; description?: string }
                          | { type: "value"; kind: ExtensionKind; description?: string }>;
};                                        // app recipe properties (§6.2); at most 64, names [a-z][A-Za-z0-9-]*
type ExtensionKind = "spacing" | "radius" | "border-width" | "size" | "opacity"
                   | "motion-duration" | "saturation" | "backdrop-blur";
```

`vocabulary.states` and `vocabulary.semantics` (both optional, at most 16 entries each, names `^[a-z][a-zA-Z0-9]*$`) extend two lists the library otherwise fixes:

```ts
type VocabularyApp = {
  states?: Record<string, { attribute: string; description: string }>;
  // an app recipe state (§6.2); `attribute` is exactly `data-` plus the name in kebab case
  // (`dragOver` → `data-drag-over`), and is never one of the library states' attributes
  semantics?: Record<string, { role: AriaRole; description: string }>;
  // an app `semantics` value (§5); `role` is one of the published `ariaRoles`
};
type AriaRole = "alert" | "article" | "banner" | "complementary" | "contentinfo" | "definition" | "directory"
              | "document" | "feed" | "figure" | "form" | "group" | "list" | "listitem" | "log" | "main"
              | "marquee" | "math" | "navigation" | "none" | "note" | "presentation" | "region" | "search"
              | "separator" | "status" | "term" | "timer" | "toolbar";
```

A name that is a library state or a library `semantics` value is `invalid-document` at `/vocabulary/states/<name>` or `/vocabulary/semantics/<name>`; so is an `attribute` that is not the derived one (`/vocabulary/states/<name>/attribute`) or that a library state already selects on, and a `role` outside the allowlist. A `semantics` enum on a definition's props may hold the library values and the declared names only; any other value is `unknown-name` at that enum item. The allowlist holds the ARIA 1.2 landmark, document-structure and live-region roles that need no required state or accessible-name rule of their own; the library never renders an element, so an implementation decides which element and attributes carry a declared role.

Fixed by the library: the kinds above, the states (§6.2), the recipe properties (§6.2), the style props and their value rules (§6.3), and the `semantics` values (§5), each extended only by the app declarations above. A theme must define every declared role, a design system every declared value name, and a catalog carries its vocabulary.

**Layers.** `layers` is the app's stacking ladder, lowest first. A `layer` style prop takes one of its names and projects `z-index: <1-based place>`, an integer the library computes, so no tree text reaches it. An undeclared name is `invalid-prop` at `/style/layer`; without `layers` no `layer` value is valid. Declaring them adds `isolation: isolate` to every surface root in the base sheet, so the ladder stacks only inside the surface and never over host chrome; a catalog without `layers` keeps its base sheet. Portal content stacks on its own, outside this ladder. Removing a name is a major catalog change; adding or reordering names is minor.

**Densities.** `densities` is an optional list of 2 to 4 unique vocabulary names; index 0 is the default. A surface sets a declared density on its wrapper and portal (§11) without multiplying classes or counting against the 512-combination axis budget, and a design system may overlay `values` and `recipes` for any non-default density (§6.2, §6.4). Adding a density name is a minor catalog change; removing one or changing the default (index 0) is major.

**Icons.** `icons` is an optional list of 1 to 1,024 unique names, each matching `^[a-zA-Z0-9][a-zA-Z0-9._-]*$` and at most 128 characters. A definition prop declared `icon: true` (§5) takes one of them; a tree value outside the list is `invalid-prop` at the prop (§10), so an implementation can index its own icon registry with no fallback glyph that hides a typo. `classifyCatalogChange` calls adding a name minor and removing one major, and adding the `icon` form to an existing prop major. The library ships no icon set.

**Contrast declarations.** At most 256 pairs may name declared colour roles, with finite inclusive thresholds in [1, 21] and `maximum >= minimum`. Descriptions are at most 500 code points. `lessThan` is a zero-based integer pair index: dangling, self and cyclic references are invalid. It requires the measured ratio to be strictly less than the referenced pair's ratio. A supplied `contrastBase` must name a declared surface role and its theme colour must be opaque, even when no background needs it. Translucent pair backgrounds require that base; missing/nonopaque bases are `invalid-document`. Vocabularies without contrast declarations retain their existing behaviour.

**Contrast calculation.** Follow the accepted conversion contract (`decision-logs/2026-10-28-1123-styling-paint-alpha-contrast-native-parts.md` §3): convert all 14 DTCG spaces through XYZ D65 (Bradford-adapting D50), then to linear sRGB, clip channels to [0, 1], and encode sRGB.

Rec.2020 uses the approved piecewise inverse transfer, as in the [2025-04-24 CSS Color 4 sample](https://www.w3.org/TR/2025/CRD-css-color-4-20250424/#color-conversion-code).

Missing components (`"none"`) are zero, omitted alpha is 1, and `hex` is fallback metadata only.

Composite the background over the opaque base if needed, then foreground over background, using encoded-sRGB source-over (`a * source + (1-a) * destination`).

Linearize the resulting opaque channels using `c / 12.92` for `c <= 0.04045`, otherwise `((c + 0.055) / 1.055)^2.4`.

Luminance is `0.2126R + 0.7152G + 0.0722B`; ratio is `(max(Lfg,Lbg)+0.05)/(min(Lfg,Lbg)+0.05)`.

Compare unrounded values; round only diagnostics.

Nonfinite conversion results fail as invalid theme data.

Cache conversions per role and evaluate pairs/orderings in O(pairs).

This deterministic sRGB clipping policy does not claim to reproduce browser perceptual gamut mapping.

**Recipe-derived audit.** Declared pairs cover the theme in isolation; they cannot cover the pairs recipes create as they pair a `textColor`, `placeholderColor`, `borderColor` or `outlineColor` with a background per slot and state.

The root export's `auditContrast({ theme, designSystem, catalog, registry?, minimums? })` resolves every `(kind, variant, slot, state)` through the same cascade and returns the pairs below threshold: text and placeholder colours at 4.5:1, or 3:1 for large text from the resolved typography role (WCAG 2.2 §1.4.3), and, for kinds that declare events, `borderColor` at rest and `outlineColor` at focus at 3:1 (WCAG 2.2 §1.4.11).

The effective background is the slot's, else the kind's root slot's for the same state, else the vocabulary's `contrastBase`; a pair whose background cannot be resolved is reported as `unresolved-background`, never measured against a guess.

Each finding names the recipe key, both roles, the ratio to two decimals and the threshold.

The audit is opt-in, runs at install time and never on the render path, and it changes no installation: a design system that installs today still installs.

Changing the contrast contract or its base is conservatively classified as a major catalog change because it can invalidate installed themes. Adding an extension is a minor change; removing one, or changing its `type` or `kind`, is major because an installed design system that sets it would stop validating. A description-only change is ignored. Description-only changes are ignored; an omitted maximum is equivalent to 21.

**Rationale**

This settles portability without imposing one naming scheme (`decision-logs/2026-10-22-1905-phase-1-format-scope.md`).

## 7. Authoring and installing (Synapta's model)

**Rules**

1. Widgets, their SDK, packages, storage, preview and template widgets follow §7.1–§7.6.

**Rationale**

These feature contracts connect widget authoring to installation and host execution.

### 7.1 Widgets

**Rules**

1. A capability carries no authority.
2. The app still authorises every read and every action as the viewer.
3. The widget function is **pure and synchronous**.
4. The widget function returns **one root element**.

**Contract and examples**

```tsx
/** @jsxImportSource @arnilo/liveframe/sdk */
import { state, action, type WidgetProps } from "@arnilo/liveframe/sdk";
import { Stack, Inline, Text, Button, Tabs, Tab } from "./ui.gen"; // written by `liveframe gen` (7.2)
import { TaskCard } from "./task-card";            // a composed component: plain TSX

export default function QueueWidget({ state: s, data, context }: WidgetProps<Params, State, Data, Ctx>) {
  const rows = data.queue.rows.filter((r) => s.filter === "all" || r.owner === "me");
  return (
    <Stack gap="space.3">
      <Tabs value={s.filter} onChange={state.set("filter")}>
        <Tab key="all" value="all" label="All" />
        <Tab key="mine" value="mine" label="Mine" />
      </Tabs>
      {rows.map((r) => (
        <TaskCard key={r.id} task={r}
          onClaim={action("tasks.claim", { id: r.id })}
          onEscalate={action("tasks.escalate", { id: r.id })} />
      ))}
      {data.queue.nextCursor && (
        <Button variant="ghost" label="Load more"
          onPress={state.set("cursor", data.queue.nextCursor)} />
      )}
    </Stack>
  );
}
```

The app publishes its **capabilities**: what a widget may read and ask for.

```ts
type Capabilities = {
  format: "liveframe-capabilities/1";
  actions: Record<string, { description: string; args: ObjectSchema; result?: Schema; confirm?: boolean; irreversible?: boolean }>;
  sources: Record<string, { description: string; params: ObjectSchema; result: Schema }>;
  navigation?: UrlRule;   // where a widget may navigate (§8); absent ⇒ no widget navigates
  resources?: Record<string, Resource>; // what a handle may name (§5); absent ⇒ none
};
type Resource =
  | { resource: "collection"; row: ObjectSchema; maxPage: number; description?: string }   // maxPage 1–1,000
  | { resource: "file"; accept: string[]; maxBytes: number; description?: string };       // accept 1–32
```

`resources` holds at most 256 entries, keyed by a capability name. A collection's `row` is the object schema every row of every page must fit, with no handle form inside it, and `maxPage` bounds the rows of one page. A file's `accept` lists 1 to 32 unique media types (`type/subtype`, `type/*`) or extensions (`.pdf`), as the HTML `accept` attribute takes them, and `maxBytes` is a positive safe integer; both are data for the primitive to show and for the app's uploader, and the app enforces them where the bytes arrive. `capabilitiesFor` keeps the resources that the handle forms of the manifest's kept sources and actions name; a resource no kept form names is unreachable by that widget.

A source's `result` may hold handle forms, each naming its resource. The app's resolver issues the token for the viewer it is called with, inside an ordinary `ok` answer, and the host fits the answer to `result` like any other value (§7.7 R5), so a token outside 1 to 512 characters, an `of` other than the form's, or any other member is that source's `invalid-result`. The widget receives the handle in `data` and may pass it to a prop or put it in an action's arguments; it never receives rows, because none exist on this path. The resolver should issue the same token for the same query and viewer, so that `renderKey`, which hashes the handle as data, still skips an unchanged render and a shared render still shares.

`navigation` is a `url` rule (§5): its `schemes`, `relative` and `hosts` say which `navigate` targets the app's router accepts. `{ "schemes": [], "relative": true }` allows relative references only, the recommended default; an empty `schemes` without `relative: true` is `invalid-document` at `/navigation/schemes`. A deployment narrows it with `compileValidator({ urlHosts })` (§10), never widens it.

A source's `result` may be the `sourceOutcome` envelope (§7.3). `sourceOutcome(result, { pending: true })` adds a `pending` variant, `{ status: "pending" }`, with no value and no reason: the host answers `{ ok: false, reason: "pending" }` for a source it has not read yet, the widget draws a placeholder, and the host renders the placement again when the value arrives (`dependents`, §7.7). Without the option the envelope is unchanged.

An action's `result` is the optional shape of an `ok` action's reported `value` (§8). `confirm` and `irreversible` are independent optional booleans, defaulting to false. `irreversible` marks an action for the control's presentation; it does not force the renderer's confirmation hook. The host still owns confirmation and authorisation on dispatch.

A widget **manifest** declares:

- `id` and `version`
- the `catalogId` it targets
- schemas for `params` (set where the widget is placed), `state` (changed by `setState`) and `context` (host-provided, for example `size`), none of which may use `pattern` (§5)
- the **data sources** it reads: `sources: Record<dataKey, { source, params }>`. Each `source` names a declared capability, and each of its params is bound to a literal or to `{ from: "params" | "state" | "context", path }`, checked against the source's params schema. `data[dataKey]` holds the source's result. The root export's `bindSources(manifest, capabilities, { params, state, context })` performs that request-time evaluation: it returns each key's `{ source, params }`, omits an absent optional binding, reports an absent required one as `invalid-prop` at `/sources/<key>/params/<name>`, and resolves no data and runs no action
- the **actions** it may invoke, each a declared capability
- optional **navigation**: `navigate: true`, which lets the widget's tree hold `navigate` intents (§8), so installing a widget shows that it navigates. It needs `capabilities.navigation`: without one it is `unknown-name` at `/navigate`, as an undeclared action is
- optional **URL-bound state**: `urlState`, 1 to 32 unique names of top-level `state` properties that the page URL may carry, so a linked view renders on the first GET. A name that is not a state property is `unknown-name` at `/urlState/<i>`; a duplicate, or a property whose schema is not a scalar (`string`, including `enum`, `number`, `integer` or `boolean`, each optionally nullable) or a non-nullable array of non-nullable scalars, is `invalid-document`, as is a nullable string, or an array of strings, whose schema admits `""` (the empty text is reserved)
- its **codec**, the root export's `encodeUrlState(manifest, state, { prefix? })` and `decodeUrlState(manifest, pairs, current, { prefix? })`, pure and host-API-free: they exchange unescaped `[name, text]` pairs, and the app's query serialiser percent-encodes them and its router owns history. A string is itself, a number is `String(n)` (decoded only under the JSON number grammar, and finite), a boolean is `true` or `false`, `null` is the empty text, and an array is one pair per member in order, `[]` one pair with the empty text. Names are `prefix + key`; `prefix` is 0 to 32 characters of `[A-Za-z0-9._~-]` (else `TypeError`), so several placements on one page do not collide. Encoding omits a key equal to its `initialState` value, so a default view has a clean URL
- its **decoding**, which ignores pairs that name no bound key, takes each bound key from its pairs and a bound key with no pair from `initialState` (removed when `initialState` lacks it), copies every other key from `current`, and checks the whole next state against `state`: a scalar key given twice, unparseable text or a value the schema refuses is `invalid-prop` at `/state/<key>`, and nothing becomes state. Decoded state is an ordinary state write: the app authorises it as it does `setState` (§7.7). Round-trip holds for every state whose bound keys are present, or absent from both `state` and `initialState`
- the **initial `state`**, valid against its schema, used for a new placement and when a stored state no longer fits and cannot be migrated (§7.4)
- optional **state migration**: `migrateState`, at most 64 entries mapping a key of the `state` schema to a template expression (§7.6) whose only root is `previous`, the stored state. It runs only when a stored state fails the `state` schema (§7.4). Install checks each expression's shape and bounds like a template's, that `previous` is the only name it reads (so it cannot reach `params`, `data`, `context`, `actions`, a source or the host), and that each key exists in the `state` schema (`unknown-name` otherwise). The map is part of the manifest, so it is covered by the package hash
- optional **library fields**: `exports`, at most 64 unique names (a valid identifier, not `default`, not starting `__lf_`) that make the package a **library** (§7.3), and `dependencies`, at most 16 pins `{ id, version, hash }`, strictly ascending by `id`, that `pack()` records from the code's library imports or the template's library uses (§7.3). In a template package `exports` names components of its own template (`unknown-name` at `/manifest/exports/<i>` otherwise). Both are part of the manifest, so the package hash covers them
- optional **local state**: `local`, a closed object schema of at most 32 properties, every property required and named like a template name (`q`, `expanded`), and `initialLocal`, which must satisfy it. A property is a scalar (`boolean`, `integer`, `number` or `string`, each also nullable, strings of at most 256 characters or an `enum`; no `pattern`, `url` or objects) or a **local array**: `{ type: "array", items, maxItems, uniqueItems: true }`, not nullable, whose `items` is one non-nullable scalar of that same form and whose `maxItems` is 1 to 256 (`invalid-document`, or `limit-exceeded` for a bound over its ceiling, at the offending keyword; a missing `uniqueItems` is reported at the property itself), or a **local selection**: a property in selection form (§5) whose `keys` follow the local array rules.
- the **local capacity** of that `local`, Σ over properties of (`maxItems`, or 1 for a scalar; a selection's `keys` `maxItems`) × (the string's `maxLength`, or its longest `enum` value, or 16 for a non-string), is at most 65,536 (`limit-exceeded` at `/local`). Absent `local` means none (§8)

The widget function's rules:

- All inputs (`params`, `state`, `data`, `context` and `actions`) are frozen. Time and randomness come only through `context`. A module may not suspend while it evaluates: top-level `await`, `for await` and `await using` are rejected (§7.3), because a module that never settles would hold the runner. Inside functions they are ordinary async code, which the renderer never waits for.

- `actions` is the host's report on each action (§8). It is an input like `context`: the library stores none of it, and an absent `actions` is `{}`.
- **Locale, direction and time zone** reach a widget only through `context`, like time and randomness. The conventional keys are `locale` (a BCP 47 tag), `direction` (`"ltr"` or `"rtl"`) and `timeZone` (an IANA name); they are conventions the manifest's `context` schema declares if it wants them, not reserved names. A widget that calls `Intl` or `toLocale*` formats with the data of the runtime it runs on, which ECMA-402 leaves implementation-defined, so its output is deterministic only within one runtime build and a `renderKey` cache (§8) shared across runtimes is unsafe for it. The portable pattern is for the host to format and hand the text over as data (a source bound to `context.locale`), which keeps the tree a function of the inputs. Text direction is the host's: it sets `dir` on the surface, and logical-side projection (§6.2–§6.3) mirrors the layout.
- **Formatting is runtime-independent.** A template (§7.6) reads no runtime locale data: its formatting operators read a locale record from `data`, never the runtime's locale data, and dates format in UTC or at an offset the template supplies.
- It uses only catalog primitives and composed components. **Host elements are errors** (`<div>`, `<span>`), and so are function props, promises, async functions, and string `className` or `style`. Props are JSON at every depth: a composed component's props are walked before it runs, so a nested function or promise is rejected even if the component would discard it.
- Every element in a list needs a **`key`**. Node ids are key paths (`root/queue/row:4812/claim`), never positions, so the renderer keeps focus, scroll and local state across re-renders.
- **Long lists are paged, windowed or read through a handle.** A widget renders what a surface shows, and loads more through `setState`; a collection the widget only shows, and need not compute over, goes to a primitive as a collection handle whose pages the browser reads beside the tree (§11). Render cost grows with node count, and performance budgets are measured on these realistic sizes (pattern: [`docs/sdk.md`, "Lists longer than the node limit"](sdk.md#lists-longer-than-the-node-limit)).
- **Composed components are ordinary functions** in the same bundle, in shared modules, or in a library package the widget imports (§7.3). They are expanded when the widget runs, and the UI tree contains only primitives.

**Rationale**

Capabilities are how an author, person or agent, learns what exists, and what lets the validator check action arguments before they reach the dispatcher.

### 7.2 The SDK

**Rules**

1. `render()` copies inputs during its JSON check and gives widgets a deeply frozen envelope and nested values. Caller objects are never frozen or mutated; mutable inputs are checked on every render. Checked copies of deeply frozen inputs may be reused under the same schema.
   A successful build returns a deeply frozen tree, values the widget passed as props included, and records it as accepted by its validator, as `validateTree` does (§10), so the host does not walk it again. A widget that keeps a prop container cannot change the tree after it was checked.

2. The SDK runtime uses no host APIs (no `node:`, `bun:`, DOM or `require`), so it runs unchanged in any JS runtime and any sandbox the app chooses.
3. **Components come from a generated module.**

**Contract and examples**

- `jsx`, `jsxs` and `Fragment` under `jsxImportSource: "@arnilo/liveframe/sdk"`. Elements are frozen records keyed by primitive kind.
- `liveframe gen <catalog> --out <file>` writes a typed TypeScript module into the app, binding one component per definition with `primitive("<kind>")` from the SDK:

  ```ts
  export const Button = primitive<ButtonProps>("button");
  ```

  A widget imports it by relative path (`./ui.gen`, §7.1). Props are readonly, each declared event becomes a typed event prop, docs come from the definition,, and `liveframe gen --check` fails CI on drift. A kind with an event that carries `none` takes `keys?: Shortcuts<…>` (§9), typed so each chord is one the grammar accepts and each `event` one of those events: `<Button keys={{ "mod+s": { event: "onPress" } }} />`. A draggable kind takes `drag?: Drag` and a kind with a drop event takes `drop?: Drop<…>`, typed so `event` is one of its drop events. The element schema, the template schema and the digest describe `keys`, `drag` and `drop` the same way.
- **The emitters are also a host-side function.** `generate(catalog)`, `generateDefinitions(catalog)`, `generateElementsSchema(catalog, { local?, navigation?, strict?, depth? })`, `generateTemplateSchema(catalog, { manifest?, capabilities?, structuredSubset?, libraries?, bound?, strict?, depth? })` and `generateDigest(catalog, { capabilities?, local?, budget?, manifest?, bound?, kinds?, index? })` ship from `@arnilo/liveframe/sdk/gen`, byte-identical to the CLI's modes, so a host build service can generate any module without the CLI. The subpath is host-API-free and takes a validated `Catalog`.
- **Implementation definitions can be generated too.** `liveframe gen <catalog> --implementations --out <file>` writes a separate module of `as const satisfies Definition` exports, one per definition, so the app, when it implements a primitive itself, calls `implement()` (§11) on a JSON-loaded catalog and still infers props, slots, event names and carry value types as it does for a hand-written definition. Drift is checked the same way, and the generator neither imports the SDK nor generates a runtime implementation.
- `state.set(key, value?)` and `action(name, args, { bind?, bindAll? }?)` return frozen intent data. Without a value, `state.set(key)` sends the value the event produced. `bind` fills a scalar argument; `bindAll: true` fills several arguments from one object event (§8).
- **Agent element JSON.** `renderElements(json, { validator, surfaceId, revision, limits?, maxErrors? })` from `/sdk` builds a tree from an unpackaged surface an agent emitted as JSON: `{ kind, key?, $anchor?, variant?, props?, style?, events?, when?, bind?, keys?, drag?, drop?, focus?, children? }`, with intents in the `TreeIntent` shape. `when` and `bind` are the node fields of §8, checked as a TSX widget's are; `keys`, `drag` and `drop` are the fields of §9; `when`, `bind`, `keys`, `drag`, `drop` and `focus` are node fields only, so `props`, `style` or `events` carrying one is `invalid-prop` at that member. An element of the catalog's slot kind (§5) is `unknown-component`, in `renderElements` and `streamElements` alike: an ephemeral surface has no placements to fill a slot with. The element schema and the digest leave the slot kind out.

  It uses `render()`'s key-path ids, limits, validation and error kinds, uses one node walk plus deferred reference checks, and rewrites each error `pointer` to point into the JSON (`nodeId` stays the derived key-path id). A missing, empty or non-string `kind` is `unknown-component` at the element pointer. A non-array `children` is `invalid-children` at the `children` pointer.

  A `fragment` element groups keyed children without adding a node.

  The `Elements<Catalog>` type is its typed form.

  `ephemeralManifest({ catalogId, actions, state?, local?, initialLocal?, navigate?, sources? })` builds a manifest the browser's arrival check accepts; `state` is the initial value, and its schema is derived from it. `local` and `initialLocal` are the caller's (§8) and come together (`TypeError` otherwise, or when `initialLocal` does not fit `local`); `compileValidator` holds `local` to the §7.1 local rules (`invalid-document` under `/local`). A document cannot declare them: `local`, `initialLocal`, `state` or `manifest` on an element is `invalid-prop` at that field ("no such element field"). Without them an expression reads `self` and `shown` only, and a local key is `unknown-name`.

  `generateElementsSchema(catalog, { local })` (`liveframe gen --elements-schema --local <file>`) adds `when`, `bind` (a kind's bindable props, at most 16), the tree expression grammar with `$path` limited to the declared `local.<key>`s, `shown` and `self.<prop>`, `setLocal`, and the declared keys in compound `local` writes and `fromLocal`. Without `local` the schema is unchanged. `{ navigation }`, the app's `capabilities.navigation` rule (`--capabilities <file>`; the MCP server passes its own), adds the `navigate` intent with `to` held to that rule; without it the schema offers no `navigate`.

  Passing `{ strict: true, depth? }` (`liveframe gen --elements-schema --strict [--depth <n>]`, `depth` integer `1..12`, default `2`; and `{ strict: true, depth? }`, default `3`, on `generateTemplateSchema`) emits a non-recursive, closed, all-required strict structured-output schema accepted by both Anthropic Claude and OpenAI Structured Outputs.

  The strict form encodes trees of arbitrary nesting as a flat `nodes` table (`{ id, parent, kind, variant, props, style, events?, attrs }` plus template `directives` and `components`), open maps as `{ $entries: [{ key, value }] }`, and template expressions as uniform `{ $op, args }` calls bounded by `depth`. Outputs exceeding either provider's published limits fail with `limit-exceeded` at `/depth`.

  `normalizeStrictElements(input, catalog)` and `normalizeStrictTemplate(input, catalog, { bound? })` from `/sdk` convert strict documents back to the ordinary shape (refusing malformed parent graphs and `__proto__`, `constructor` or `prototype` keys). The schema guides generation; types, scope and validation stay the validator's (law 2).

  `generateDigest(catalog, { capabilities?, local?, budget?, kinds?, index? })`, and `liveframe gen <catalog> --digest [--capabilities <file>] [--local <file>] [--budget <chars>] [--index | --kinds <a,b,...>] --out <file>`, write a deterministic Markdown description of the catalog for an agent that writes element JSON without MCP: the element envelope and intents with an example built from the catalog's own kinds, the expression grammar and the `local` keys (only with `local`), style values, each kind's description, props with bounds, variants, axes, events and their carries, child rules and style props, and the declared actions and sources (only with `capabilities`), followed by the resources their handle forms name: each one's name and kind, a collection's row schema and `maxPage`, a file's `accept` and `maxBytes`, and its description. A resource no kept source or action names is not listed, so a document `capabilitiesFor` kept lists what one manifest reaches. A source's handle is typed in the widget's `data` as `Handle<K, N>` through `Infer` (§5).

  For larger catalogs, `index: true` (`--index`) emits a short index: the writing rules, optional expressions and bound data, style values, icons, one line per kind (`name`, description, child rule, and any `parents` or `deprecated` mark, with no per-kind props, variants, axes, events, `viewState` or style props) plus a pointer to request detail, and optional capabilities. `kinds: [...]` (`--kinds <a,b,...>`) emits only the header, `## Kinds` with the matching per-kind sections in catalog order (byte-identical to the whole digest's sections, including `viewState`, `handle<resource>`, `draggable`, `parents`, `axes`, `events` and `style`), and when `capabilities` is given, `## Resources` for any resource kind those kinds reference in their props or event carries. Combining `index: true` with `kinds` throws `LiveframeFailure` with `invalid-document` at `/index`; an empty `kinds` list throws `invalid-document` at `/kinds`; an unknown kind throws `unknown-component` at `/kinds/<index>` naming the declared kinds. Without `index` or `kinds`, the whole digest is unchanged.

  The digest's bytes depend only on the documents' content: kinds in catalog order, props, actions, sources and resources in sorted key order. Slots, recipes, theme and design-system values, file paths and capability `meta` are never included; the app leaves something out by passing a document without it.

  Over `budget` characters (string length) it throws `LiveframeFailure` with `limit-exceeded` at `/digest` and never truncates; the CLI exits 1. The digest grants nothing: a document written from it is validated like any other.

  Neither API stores anything: a persistent surface is a real package.
- **Data-bound ephemeral surfaces.** The caller declares an ephemeral surface's sources; a document cannot. `ephemeralManifest({ …, sources? })` takes the manifest's `sources` shape (`Record<alias, { source, params }>`, with literal params or `{ from: "state", path }`); the ephemeral `params` and `context` schemas stay empty, so a binding from either fails the manifest check. `compileValidator` checks the manifest against the capabilities as for every manifest, so a source the capabilities lack is `unknown-name` at `/sources/<alias>/source` and nothing is compiled.

  `renderBound(document, { data, state?, context? }, { validator, surfaceId, revision, limits?, maxErrors? })` from `/sdk` renders a bound document: one template node (§7.6) with `kind`, `key`, `props`, `children`, `when`, `bind`, intents and the directives `$let`, `$if` and `$each`, whose expressions read `data`, `state` and `context`. It has no `components`: a `$use` is `invalid-document` at its pointer, and a `sources` member, like any member the node schema does not name, is `invalid-document` there, so a document can never add or widen a source.

  The node is wrapped as `{ format: "liveframe-template/1", root }` and rendered by `renderTemplate` with the validator's manifest, `params: {}`, `state` defaulting to the manifest's `initialState`, and the slot-kind rule of element JSON. `data` is checked against each source's `result` schema before expansion (law 2), and a failed or pending source follows the `sourceOutcome` rules (§7.1). A `$path` into a source the manifest does not declare is `unknown-name` at that `$path` (`No property "<alias>" on "data"`). Error pointers point into the document; input errors point into the inputs (`/data/<alias>/…`). A plain element JSON document still renders only through `renderElements`, unchanged.

  The host loop is `bindSources(manifest, capabilities, { state })`, then the host's own resolver as the viewer, then `renderBound`, exactly as for an installed widget. The library resolves nothing, and the rows reach the tree without passing through the document's author (law 4). A handle a source answers is one more value of `data`.

  `streamElements({ …, bound: { data, state?, context? } })` streams a bound document with the same reader. Element nodes bind no names, so an open shell's own fields are evaluated in the root scope when they are in. A node with `$let`, `$if` or `$each`, and everything under it, waits until it closes, then expands through the template engine into zero or more nodes. The nodes of one stream share one step and node budget, and `end()` returns what `renderBound` returns for the whole text. The stream resolves nothing: the host resolves `data` once per stream and restarts the stream when it changes.

  The bound form is generated by `generateTemplateSchema(catalog, { manifest, capabilities, bound: true })`, whose top level is one node with no `components`, no `$use` and no slot kind, and `generateDigest(catalog, { capabilities, manifest, bound: true })`, which adds the directives, the `data` paths with their schemas and the expression grammar. In both, `$path` lists the manifest's paths, and no output holds a source's value. `generateElementsSchema` is unchanged: element JSON carries no expressions.
- **Streamed element JSON.** `streamElements({ validator, surfaceId, revision?, limits?, maxErrors?, onInvalid?, bound? })` from `/sdk` returns `{ push(chunk), take(), end() }` and draws an agent's element JSON while it is still arriving.

  It reads the JSON text incrementally (host-API-free, linear in the input, at most four times `limits.bytes` characters held). `push(chunk)` reads the chunk and returns `{ changed, errors?, lateMember? }`: `changed` is true when the nodes that can be drawn changed since the last `take()`, `errors` is present when the chunk dropped a node, and `lateMember` when it met a member after `children`. It builds no tree. `take()` returns `{ tree, patch? }`, the tree of the nodes completed so far and the `liveframe/tree-patch/1` patch from the last taken tree (none for the first), or `undefined` when nothing changed since the last take, nothing can be drawn yet, or the stream failed. The host takes at its own rate, such as once per frame; the stream has no clock.

  A tree holds every node whose object has closed and passed the checks `renderElements` makes, plus the shell of each node still open once its own fields are in (the members before its `children`), around the children completed so far. A half-written node and the siblings after it are left out. A shell the catalog's child rules do not yet accept (a kind that requires children, before its first child closes) is left out until it is valid.

  Every taken tree is a valid tree (law 2), numbered `revision + 1`, `revision + 2`, … in take order. Its size and expression nodes count the open shells it draws, its closing bracket and its revision's digits, so a take that would pass `limits.bytes` or the tree's expression bound (§8) returns `undefined`, and the limit is reported once the nodes holding it close. Taken trees are not recorded as accepted (§10): the stream build is not the arrival walk.

  A node that fails its checks is left out of the trees. The push whose chunk closed it (or completed its own fields, for an open shell) returns its errors: the conversion errors and the build's errors for that node, each with the kind, the JSON pointer into the whole text and the `nodeId` that `renderElements` (or `renderBound`, for a bound node whose expansion fails) gives the same node. A node under a dropped node is not checked, so its errors, and `not-found` for a reference that never resolves, come only from `end()`. At most `maxErrors` (default 20) errors are reported over the stream, then the bound marker once; the build keeps its own bound and fails the stream when it stops. Reporting never changes what is drawn and adds no work for a valid text.

  `onInvalid` (default `"continue"`) chooses what a report does: under `"continue"` the stream goes on drawing the valid nodes and `end()` is unchanged; under `"stop"` the first push that reports errors returns `{ ok: false, errors }` with them, and so does every later push and `end()`, as for malformed JSON.

  A node that holds a `$ref` or a reference prop naming a node is drawn once every node it names is drawn: the target closed and passed its checks, every ancestor of the target that is not an ancestor of the referencing node closed, and neither the target nor an ancestor carries a `when`. A backward reference therefore draws when its node closes, and a forward one when the subtree holding its anchor closes. An open shell's own references follow the same rule.

  A held node holds the siblings after it, so every tree adds to the last. Because the target's own ancestors have closed, an element whose close later fails removes the referencing node with the target, and no tree carries a dangling id. A reference that never resolves keeps its node out of every tree, and `end()` reports it.

  A `fragment` under an element opens once its `key` is in: its children are drawn as each closes, with the ids its key scopes. A root fragment draws when it closes, because only the whole fragment shows whether it is one root, and so does a fragment in a bound document. A member written after `children` stops further trees, the push that meets it returns that element's JSON pointer as `lateMember`, once, and `end()` is still exact.

  The stream supplies its own patches (§9.1). It only appends in document order, so every node left of the open path is the same object in both trees: the patch compares the last child of each node on that path and emits `insert` for new nodes and shells, `set` for a node whose own fields differ, and `remove` for a shell the child rules dropped. Its work per take is the nodes added since the last take plus the depth of the open path.

  Where two taken trees are not such an append (a member after `children`, the final tree rendered again from the text) it diffs them once with `diffTrees`, and gives no patch when that fails, so the host sends the tree. After `end()`, the final take carries its patch too, so a clean stream sends a whole tree only first. A stream patch is data: the client checks it with `validatePatched` against a base its own validator accepted.

  `end()` returns what `renderElements` returns for the whole text, with a revision one past the last taken tree. After a successful `end()`, one more `take()` returns that final tree when it differs from the last taken one.

  Malformed JSON is `invalid-document` at `/$stream/<offset>` (the character offset), reported as soon as the value containing it closes. A tree over the byte budget or the tree's expression bound (§8), too many errors, or too long a text is `limit-exceeded`. After either, `push` and `end` return that failure and `take` returns `undefined`.
- **`render(widget, inputs, { validator, surfaceId, revision, limits?, maxErrors? })`** runs the function, builds the tree with key-path ids, and validates during emission, deferring reference-bearing node checks until targets resolve (§10). `validator` is a `CompiledValidator` from `compileValidator`; `limits` bounds nodes, depth and bytes (§10); `maxErrors` is the error bound below.
  - It returns `Result<UiTree>`: `{ ok: true, value }` or `{ ok: false, errors }`, where `errors` is every error found, up to `maxErrors` (default 20, the bound §10 uses). Each is a `LiveframeError` (§10) whose `kind` is one of `host-element`, `unknown-component`, `invalid-prop`, `invalid-children`, `missing-key`, `duplicate-key`, `undeclared-event`, `undeclared-action`, `function-prop`, `async-render`, `render-failed`, `limit-exceeded`, `not-found`.
- **Node references.** `/sdk` exports `ref(anchor)`, returning a frozen `{ "$ref": anchor }` marker of root-export type `NodeRef`. Generated `refProps` accept `NodeRef`; element JSON uses the same marker. `$anchor` is a tree-unique string attribute on a primitive, excluded from its emitted props. A duplicate is `duplicate-key` at the second `$anchor`, expected `a tree-unique anchor`. After emission, pending references resolve to key-path ids; missing anchors are `not-found` at the referencing prop, with the anchor name in `expected`. The resulting string must satisfy the catalog prop schema. Byte limits count resolved strings exactly. Nodes are walked once; only pending references and their node checks are deferred.
  An input that fails its manifest schema is `invalid-prop`, with a pointer into the inputs (`/state/filter`) and no `nodeId`.

**Rationale**

The generated component module is source, not a `.d.ts`, so an unpacked widget still runs, and `pack()` bundles it like a composed component (§7.3).

### 7.3 Packages

**Rules**

1. `pack()` and `verifyPackage()` return owned, deeply frozen packages, including manifests and scenarios. `outcomeScenarios()` returns deeply frozen scenario copies. Runners cache hash verification only for deeply frozen packages; mutable transport packages are rehashed.

2. **`pack()` never runs widget code.**
2. **A package is immutable.**
3. An `(id, version)` names exactly one hash, and storing different content under an existing pair is an error.

**Contract and examples**

A widget is installed as a **package**: the unit the app stores, approves, places and loads into its sandbox. An author writes TSX, but a sandbox runs JavaScript, so installing starts with `pack()` (`@arnilo/liveframe/pack`):

```ts
pack({ files, entry, manifest, scenarios }, { catalog, capabilities }) → Result<WidgetPackage>
pack({ template, manifest, scenarios }, { catalog, capabilities }) → Result<WidgetPackage>   // a template widget (§7.6)

type WidgetPackage = {
  format: "liveframe-package/1";
  manifest: Manifest;           // id, version, catalogId, schemas, initial state, optional description and meta (§7.1)
  code?: string;                // a TSX widget: one ES module; its default export is the widget function
  template?: Template;          // a template widget (§7.6); exactly one of `code` and `template` is present
  scenarios: Scenario[];        // 1…64, with unique names
  hash: string;                 // "sha256-" + 64 lowercase hex digits; see canonical form below
};

type Scenario = {
  name: string;                 // "default", "empty", "failed"…
  params: Json;
  context: Json;
  state?: Json;                 // absent ⇒ the manifest's initial state
  data: Record<string, Json>;   // keyed by the manifest's data source names
};
```

A package holds **exactly one of `code` and `template`**; both or neither is `invalid-document` at `/code`. The format keeps its id: `template` is an optional field, so a 0.2.x verifier rejects a template package fail-closed (an unknown field). A template is bounded to 1 MiB of UTF-8 JSON (`limit-exceeded` at `/template`), and its structure is the `urn:liveframe:template:1` schema.

Packages carry 1…64 scenarios with unique, non-empty names of at most 128 Unicode code points. Code is bounded to 1 MiB (1,048,576 UTF-8 bytes). The published JSON Schema also caps code at 1,048,576 code points; the structural validator enforces the byte bound and unique scenario names, which standard JSON Schema cannot express.

Optionally, the root `sourceOutcome(result)` helper declares the generic `ok` (required `value`, optional `checkedAt` bounded to 128 code points) and `unauthorized|unavailable|stale|failed` (optional `reason` bounded to 500 code points and optional `value`) union on `status`, and with `{ pending: true }` also `pending` (no field but `status`, §7.1); `/pack`'s `outcomeScenarios(scenario, { source, manifest, capabilities })` returns `Result<readonly Scenario[]>`, expanding a declared source alias into `<name>.<status>` fixtures (`pending` last when declared) using the seed envelope's valid `value` for `ok` and status-only failure and pending envelopes, with typed errors for unknown sources, schemas outside this convention, invalid seeds or generated names, while `pack()` retains all scenario checks.

`pack()`:

- checks the manifest: its `catalogId` is the catalog's, its schemas are well formed, and its initial state matches its state schema;
- checks the scenarios: at least one, unique names, params, state and context valid against the manifest's schemas, and data keyed by declared source names and valid against each named source's `result` schema;
- for a template draft, validates the template against the install documents and the manifest (§7.6) and stops there: it never transpiles, bundles or loads anything, and every template error keeps its own kind (`unknown-name`, `invalid-prop`, …) at a pointer under `/template`;
- for a code draft, transpiles the TSX and bundles the entry's relative imports into one module. A composed component that several widgets share is either bundled into each package that imports it or packed once as a **library** that they import (below);
- rejects every other import except the SDK (`@arnilo/liveframe/sdk` and its JSX runtime), which the app's sandbox provides, and library imports;
- rejects top-level `await`, `for await` and `await using`: widget modules evaluate synchronously, so a suspension at that level would be a way to hold a runner forever;
- hashes the result.

**Canonical form and hash.** Hash exactly `{ format, manifest, code, scenarios }` for a code package and `{ format, manifest, template, scenarios }` for a template package, excluding `hash`; the field that is absent is not part of the object, so a code package's hash is the same as before templates existed. Canonical JSON follows [RFC 8785 §3.2](https://www.rfc-editor.org/rfc/rfc8785.html#section-3.2): sort object keys recursively by their unescaped UTF-16 code units, preserve array order, emit no whitespace, and use ECMAScript serialisation for strings, numbers and literals. Preserve Unicode without normalisation; reject non-JSON values, non-finite numbers and lone surrogates. Encode the canonical string as UTF-8, compute SHA-256 ([FIPS 180-4 §6.2](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.180-4.pdf)), and prefix its lowercase hexadecimal digest with `sha256-`. An internal pure-JavaScript SHA-256 implementation keeps `pack()` synchronous and host-API-free, without Web Crypto. `/pack` exports `canonicalJson` and `packageHash` so a TypeScript host computes the same value, and the `{ package, hash }` vectors in `conformance/hash/` (`packages.json`, `template-packages.json`, `library-packages.json`, `template-library-packages.json`) are for ports (§13).

**Manifest `description` and `meta`.** A manifest may carry an optional `description` (at most 500 code points) and an optional `meta`, a JSON value of at most 8 levels of nesting and 4096 bytes of compact UTF-8 JSON, counted while walking. Capability actions and sources take the same optional `meta`. The library never reads `meta` (law 4): it is the host's annotation, untrusted on load, and it grants nothing. An over-bound value is `limit-exceeded` at the pointer; a non-JSON value is `invalid-document`. The package hash covers the manifest's `description` and `meta`, because the canonical form covers every manifest field; capabilities are the host's own document and are not packaged, so capability `meta` is outside the hash.

`pack()` and `verifyPackage()` return `Result<WidgetPackage>` with bounded `LiveframeError[]` on failure (§10). A malformed manifest or scenario uses `invalid-document`; no scenarios points at `/scenarios`. Import and syntax failures use the distinct kinds in §10, with a file and line in `pointer` (a JSON Pointer such as `/files/queue.tsx/12`).

- Rendering a draft is the preview's job (§7.5), through the app's runner and under the app's policy.
- A change is a new version, and rolling back means placing an older one.
- **`verifyPackage(pkg, { catalog, capabilities })`** re-checks the format, the manifest, the scenarios and the hash without executing anything. For a code package it re-parses the code and re-applies the module rules: only SDK imports may remain in a linked package, and no top-level `await` may remain in it. For a template package it re-validates the template against the install documents and the manifest (§7.6). The app runs it on every package it loads.
- **Libraries.** A **library** is an ordinary code package whose manifest declares `exports`: named components besides its default export, which renders the library's scenarios as a gallery. A widget imports them as `import { TaskCard } from "liveframe:lib/<id>@<version>"` (named imports only; the version is letters, digits and `._+-`). `pack(draft, { catalog, capabilities, libraries })` resolves each such import against a supplied library package: the name must be in its `exports` (`unknown-name`), a library not supplied is `not-found`, and a default import, a namespace import or a re-export of a library is rejected.
- **Linking.** Library code is never copied into the dependent: `pack()` emits one canonical line per library after the SDK lines, `import * as __lf_lib<N> from "liveframe:lib/<id>@<version>";` numbered from 0 in order of first use, reads each name as `__lf_lib<N>["Name"]`, and records `manifest.dependencies` itself. A draft that lists dependencies must list exactly those. Pins are exact `(id, version, hash)`, never ranges, so a package's tree is determined by its hash, and the hash covers the pins.
- **Dependency graph.** A package has at most 16 direct dependencies, the graph under it holds at most 32 libraries and is at most 4 deep, and it is acyclic (`invalid-document` for a cycle, `limit-exceeded` for a bound), one version per library id. `verifyPackage(pkg, { catalog, capabilities, libraries })` additionally checks that each pin names a supplied library with that hash (`not-found`, `hash-mismatch`), that every name the code reads is exported, and that each library in the graph verifies by the same rules. Without `libraries` it checks only that the code's library lines are exactly the manifest's pins and that a library exports every name its manifest declares. A library is inert data until a runner links it (§7.5).
- **Template libraries.** A template package whose manifest declares `exports` (names of components in its `template.components`) is a template library; it keeps a `root` and renders its own scenarios. A template uses an exported component as `$use: "<libraryId>/<Component>"`. `pack()` records one pin per library id those uses name, from the supplied libraries (`not-found` at the `$use` when none is supplied, `invalid-document` at `/manifest/dependencies` when two versions are), and a name the library does not export is `unknown-name` at the `$use`. The pins must be exactly the libraries the template uses.
- **Template library checks.** Code and template packages do not mix: a pin whose library has the other body is `invalid-document` at `/manifest/dependencies/<i>`, and a library made for another catalog is `catalog-mismatch` there. Without `libraries`, `verifyPackage` checks only that each prefixed `$use` names a pinned library; with them, after the graph walk, it checks each imported component in place (§7.6). A template package with no prefixed `$use` records no `dependencies`, so its hash is unchanged.
- **`rebindDependencies(pkg, { libraries, version })`** returns a new frozen code package at `version` whose pins moved to the supplied versions of the libraries it uses, one supplied package per dependency id, without transpiling again: the code is the same bytes except the version in each library's header line. A name the code reads that the new library no longer exports is `unknown-name`. Nothing is stored; the result has its own hash.
- **`checkPackages(packages, { catalog, capabilities, runner?, libraries? })`** reports, for each stored package document, `{ id, version, hash, ok, errors }`: the package goes through `verifyPackage`, and with a `runner` every scenario is then rendered and its tree validated on the host, with errors pointed at `/scenarios/<n>…` (a thrown runner is `render-failed`). It is how an app learns which installed packages break against a new catalog version before shipping it (`classifyCatalogChange` says what changed; this says what that breaks). With `libraries` each package is verified and rendered against the library packages it pins. It mutates and stores nothing and never defaults a runner: without one, packages are verified but not rendered, and a code package runs only in the runner the caller supplies (law 1). `liveframe check-packages <store-dir> --catalog <file> --capabilities <file>` prints the report for a `fileStore` as JSON and exits 1 when any package fails; it renders template packages with `templateRunner` and only verifies code packages.
- **`classifyPackageChange(prev, next, capabilities)`** reports what an upgrade from `prev` to `next`, two packages of one widget the caller verified, changes, in three parts a host can route to different reviewers. It classifies and approves nothing; it runs no widget code, renders nothing and hashes nothing.
  - **Privilege:** `actionsAdded` (each with the `confirm` and `irreversible` flags `capabilities` gives it) and `actionsRemoved`; `sourcesAdded`, `sourcesRemoved` and `sourcesRebound` (an alias whose source or bound params changed, `{ alias, before, after, paramsChanged }`); `navigate` (`unchanged`, `added` or `removed`); and `dependenciesAdded`, `dependenciesRemoved` and `dependenciesRepinned` (`{ id, version, hash }` pins). A flag changed in the capabilities document is the host's own change and is not reported.
  - **Contract:** for each of `params`, `state`, `context` and `local` (absent compares as the empty closed object), a `level` and `reasons`: `none` when the schemas are equal as canonical JSON, `breaking` when a value valid under `prev` may be invalid under `next` (the comparison `classifyCatalogChange` runs for props), else `compatible`. Beside `state`, `migrateState: "declared" | "absent"` for `next` (whether it recovers a stored state is known only by running it). The added and removed `urlState` keys and library `exports` are listed; a removal breaks whoever relied on it.
  - **Content:** booleans for `code` (or the template), `scenarios`, `description`, `meta`, `initialState` and `initialLocal`.
  - Every list is sorted by its first field by code unit, and the same inputs give the same canonical JSON. The report holds names, flags, ids, versions, hashes, levels and reasons, never a value from `meta`, scenarios or code; a reason names a schema path and, for an `enum`, the member added or removed, as `classifyCatalogChange` does.
  - A different `manifest.id` or `catalogId` is `invalid-document` at `/manifest/id` or `/manifest/catalogId`; an action of `next` that `capabilities` does not declare is `undeclared-action` at `/manifest/actions/<i>`, and an alias bound to an undeclared source is `unknown-name` at `/manifest/sources/<alias>/source`. Corpus cases `conformance/corpus/package-change/` hold `{ prev, next, capabilities }` and the expected report.
- The package hash is the widget part of the re-run cache key (§8).
- `/pack` is host-API-free, so the app can pack wherever it installs widgets.

**Rationale**

The hash checks integrity, not origin or approval.

### 7.4 Storage

**Rules**

1. **A store is not trusted.**
2. **The app owns tenant isolation.**
3. **Approval is the app's.**

**Contract and examples**

Everything that changes is a record, and keeping changes across launches means storing these records and reading them back:

| Record | Holds | Key |
|---|---|---|
| Package | §7.3 | `(id, version)` |
| Placement | `{ id, slot, widget: { id, version, hash? }, params, order?, hidden?, bind?, revision? }`; `slot` is the app's own name for where the surface goes; `widget.hash` optionally pins the package content the placement was approved with (the package hash form, `sha256-` and 64 lowercase hex digits); `order`, an integer from 0 to 2,147,483,647, places it among one slot's placements: a host draws them by `(order ?? 0, id)`, and `listPlacements` still sorts by `id`; `bind`, 1 to 16 entries keyed by a top-level params key (1–128 characters), each `{ placement, state, default? }` with `placement` a placement id and `state` a binding path (§7.1), reads that params key from another placement's state (below). With `bind`, `params` must be an object (`invalid-document` at `/params`); a key in both is `invalid-document` at `/bind/<key>`, and a binding whose `placement` is the record's own `id` is `invalid-document` at `/bind/<key>/placement`; `revision`, an integer from 1 to 2⁵³−1, numbers the record for `putPlacementIf` (below), and a placement without one reads as revision 0; `hidden`, a boolean, tells the host not to draw the placement, and `loadPlacement` ignores it | `id` |
| Override | `{ placementId, scope, revision, set }`: what one scope changes on a placement (below). `scope` is 1–128 code points of host data (`invalid-document` at `/scope`), `revision` follows the placement's range, and `set` holds at least one of `params` (an object of top-level keys), `widget`, `slot`, `order` and `hidden`; any other key, `id`, `bind` and `revision` included, is `invalid-document` at `/set/<key>`. An override grants nothing; who may write one is the app's (rule 3) | `(placementId, scope)` |
| State | The placement's widget state in a host-selected scope | `(placementId, scope)` |
| Style | An installed theme or design system: `{ kind: "theme" \| "designSystem", id, version, body }` | `(kind, id, version)` |

`@arnilo/liveframe/store` defines the records and the interface every store implements:

```ts
interface Store {
  putPackage(pkg: WidgetPackage): Promise<void>;          // rejects a second hash for an existing (id, version)
  getPackage(id: string, version: string): Promise<WidgetPackage | undefined>;
  putPlacement(placement: Placement): Promise<void>;
  getPlacement(id: string): Promise<Placement | undefined>; // one read, whatever else is stored
  deletePlacement(id: string): Promise<void>;             // removes state and claims in every scope, history and overrides, too
  putPlacementIf?(next: Placement, expected: number | undefined): Promise<boolean>; // optional
  placementHistory?(id: string, query?: { cursor?: string; limit?: number }): Promise<Page<Placement>>; // optional
  putOverrideIf?(next: PlacementOverride, expected: number | undefined): Promise<boolean>; // optional
  getOverrides?(placementId: string, scopes: readonly string[]): Promise<readonly PlacementOverride[]>; // optional
  deleteOverride?(placementId: string, scope: string): Promise<void>; // optional
  listPlacements(query?: { slot?: string; cursor?: string; limit?: number }): Promise<Page<Placement>>;
  putState(placementId: string, scope: string, state: Json): Promise<void>;
  getState(placementId: string, scope: string): Promise<Json | undefined>;
  putStateIf?(placementId: string, scope: string, expected: Json | undefined, next: Json): Promise<boolean>; // optional
  claimIntent?(placementId: string, scope: string, intentId: string, revision: number): Promise<boolean>; // optional
  load?(requests: readonly { placementId: string; scope: string }[]): Promise<readonly (
    | { placement: Placement; package?: WidgetPackage; libraries: readonly WidgetPackage[]; state?: Json }
    | undefined)[]>;                                       // optional, one round trip
  listPackages?(query?: { cursor?: string; limit?: number }): Promise<Page<{ id: string; version: string; hash: string }>>; // optional
  listVersions?(id: string): Promise<readonly { version: string; hash: string }[]>; // optional
  deletePackage?(id: string, version: string): Promise<void>; // optional, keeps a tombstone
  putStyle(style: StyleRecord): Promise<void>;
  getStyle(kind: StyleRecord["kind"], id: string, version: string): Promise<StyleRecord | undefined>;
}

type Page<T> = { readonly items: readonly T[]; readonly next?: string };
```

**Listing (`listPlacements`, optional `listPackages` and `listVersions`).** A listing resolves a `Page`: placements sorted by id, packages by id, then version, by code unit. `listPlacements` filters by exact `slot` when given. `limit` is an integer from 1 to 1,000, or `invalid-document` at `/limit`; without it every match is one page. `next` is present only when more remain, and passing it back as `cursor` resumes after the last key returned, so a record added or removed between pages never makes a listing repeat or skip another. A cursor is opaque: a store rejects one it cannot read with `invalid-document` at `/cursor`, and a well-formed forged one only moves where a listing starts. The reference stores encode `{ after, slot }` as base64url JSON and reject a cursor used with another `slot`. `listPackages` and `listVersions(id)` (all of one id's versions) answer identities, never package bodies. A listing is untrusted like any read, and never blocks `loadPlacement`.

**Deleting a package (`deletePackage`, optional).** `deletePackage(id, version)` removes one package body and nothing else: no placement, state or other version. It keeps a tombstone `{ id, version, hash }`, so `putPackage` of another hash under that `(id, version)` still rejects with `version-conflict`, and the same hash restores the package. `getPackage` and the listings treat a deleted package as absent and never list a tombstone, and loading a placement whose package was deleted is `not-found` at `/widget`. Which packages may be deleted, for example while a placement names them, is the app's policy. Both reference stores implement the three optional methods; `storeSuite()` checks each when present.

**Compare-and-set (`putStateIf`, optional).** `putStateIf` checks the scope as `getState` does (`invalid-document` at `/scope`), then, atomically within one `(placementId, scope)`, compares the stored state with `expected`: `undefined` matches only when no state is stored, and any other value matches a stored state equal to it by canonical JSON (§7.3, so object key order does not matter). On a match it stores a copy of `next` and resolves `true`; otherwise it writes nothing and resolves `false`. The comparison never reads another placement or scope. A store without the method is still a `Store`; `handleIntent` then writes with `putState` and the host serialises writers (§7.7). Both reference stores implement it; `storeSuite()` checks it when present.

**Placement revisions (`putPlacementIf` and `placementHistory`, optional).** `putPlacementIf(next, expected)` checks `next` as `validatePlacement` does (`invalid-document` at the field) and requires `next.revision` to be `(expected ?? 0) + 1`, else `invalid-document` at `/revision`. Then, atomically within `next.id`, it compares: `undefined` matches only when no placement is stored, and a number matches a stored placement whose `revision ?? 0` equals it. On a match it stores a copy of `next` and resolves `true`; otherwise it writes nothing and resolves `false`. The caller assigns the revision, so the record it validated is the record stored, and two writers that read one revision cannot both write. `putPlacement` stays the unconditional write, outside this protocol.

A store with `placementHistory(id, { cursor?, limit? })` keeps each record a `putPlacementIf` replaced and answers them as a `Page<Placement>`, newest first, as whole records with their `widget.hash`; `putPlacement` adds no history, and `deletePlacement` removes it. `limit` is an integer from 1 to 100, default 100, or `invalid-document` at `/limit`; cursors follow the listing rules. A history page is untrusted like any read: `validatePlacementHistory(id, page)` checks each entry as a placement, and an entry whose `id` differs or whose revision is not below the one before it is `invalid-document` at `/history/<i>`.

**Rollback** is `putPlacementIf({ ...earlier, revision: current + 1 }, current)`: it restores an earlier record as a new revision and reads or writes no state, so loading an older widget version may still migrate or reset a state that no longer fits (below). A revision grants nothing; approval stays the app's (rule 3). A store without the methods is still a `Store`; the host then serialises placement writers itself and keeps its own audit. Both reference stores implement them; `storeSuite()` checks them when present.

**Overrides (`putOverrideIf`, `getOverrides` and `deleteOverride`, optional).** An override record changes a placement for one scope, such as an organisation or a user, and leaves the base record as it is. `putOverrideIf(next, expected)` follows the placement revision protocol, keyed by `(placementId, scope)`: `next` must be a valid override whose `revision` is `(expected ?? 0) + 1`, else `invalid-document`, and it writes only when the stored override's revision equals `expected` (`undefined`: none stored). `getOverrides(placementId, scopes)` answers the stored overrides for at most 16 distinct scopes (`invalid-document` at `/scopes/<i>`), in `scopes` order, skipping a scope with none; the answer is untrusted. `deleteOverride(placementId, scope)` removes one, and `deletePlacement` removes them all. Both reference stores implement the three methods; `storeSuite()` checks them when present.

**Merging (`resolvePlacement`).** `resolvePlacement(base, overrides, chain)` returns one placement. `chain` is the app's list of the viewer's scopes, most general first: 0–16 distinct scopes of 1–128 code points, else `invalid-document` at `/chain/<i>`. Only overrides of `base.id` whose scope is in the chain apply, in chain order, whatever their order in `overrides`. A later scope wins per field, and per top-level key for `params`: the base's keys, then each override's keys replace whole values, with no deep merge. `id`, `revision` and `bind` always come from the base. A bad base is refused at `/base…`, a bad override or a second override of one scope at `/overrides/<i>…`, and `params` over non-object base params at `/overrides/<i>/set/params`. The merged record is checked like a stored placement. The same inputs give the same canonical JSON, and `conformance/override/` holds the vectors.

`loadPlacement(…, { chain })` with a store that has `getOverrides` reads the overrides in one call, started with the placement read, merges them and runs every check on the merged record, so merged params are checked against the resolved widget's params schema. A merge or a merged record that does not fit is the load's error, never a fall back to the base. Such a load still reads through `load` with the other requests of its call; when an override names another widget than the stored placement's, that widget's package and libraries are read separately. The chain comes from the app for the viewer, never from a widget or the browser.

**Diffing (`diffPlacement`).** `diffPlacement(a, b)` lists what changed as `{ pointer, before?, after? }` entries sorted by pointer in code-unit order, an absent side for an added or removed value. It compares `id`, `slot`, `order`, `hidden`, `widget` as one entry (`/widget`, `hash` included), each `bind` key as one entry (`/bind/<key>`), and `params` member by member down to the leaves: an array or a scalar that differs is one entry. It never compares `revision` or state, and equal placements give `[]`.

**Rebasing (`rebasePlacement`).** `rebasePlacement(placement, nextPackage, { overrides?, readers? })` checks a placement against a new version of its widget with the checks a load runs, and reads no store, runs no runner and does no I/O. It answers `{ fits: true, placement }`, the same record with `widget` set to `{ id, version, hash }` of `nextPackage` and `revision` unchanged (the caller bumps it in `putPlacementIf`), or `{ fits: false, review }` with at most 20 errors.

It reports, in order: params that miss the new params schema (`/params…`), checked with each bound key's `default`, while a bound key without one is read at load and is not required here; each override of the placement merged on its own (`resolvePlacement(base, [override], [scope])`) whose params miss it (`/overrides/<scope>/set/params…`), unless the base already has the same error; a `bind` key the new params do not declare (`unknown-name` at `/bind/<key>`); and, for each reader (a placement whose `bind` names this one), a bound state path the new state schema does not declare (`unknown-name` at `/readers/<id>/bind/<key>/state`).

A package of another widget is `invalid-document` at `/widget/id`, and a bad input is reported at its placement pointer, `/overrides/<i>…` or `/readers/<i>…`. An override that sets `widget` pins its own widget and is not checked. Slot names a new layout version draws are known only by rendering it (§11). "Fits" is not approval: the upgrade loop is `classifyPackageChange` (§7.3), `rebasePlacement` for each placement, the app's own approval, then `putPlacementIf`. `conformance/corpus/placement-rebase/` holds the cases.

**Intent claims (`claimIntent`, optional).** `claimIntent` checks the scope as `getState` does, then, atomically within one `(placementId, scope)`, records `intentId` as claimed and resolves `true` only for its first claim; a repeat resolves `false`. A claim never reads or blocks another placement or scope. A store may forget claims made at a revision below the newest it has seen for that placement and scope (H2 already refuses those origins), and may keep at most the newest 1,024. It records only that an id was claimed, never an outcome: the outcome is in the `actions` the host stores. Both reference stores keep the newest revision's claims, at most 1,024, oldest first out, and refuse a claim at an older revision; `storeSuite()` checks the method when present. A store without it is still a `Store`, and `handleIntent` then claims nothing (§7.7).

**One round trip (`load`, optional).** `load(requests)` answers each `{ placementId, scope }`, in request order and one answer per request, with the raw placement, its package (absent when missing), every library it pins, dependencies of dependencies too, and the state in that scope (absent when none), or `undefined` for a missing placement. It is for a database that can fetch these in one query.

A `load` answer is untrusted like any read (rule 1): `loadPlacement` verifies it exactly as it verifies separate reads, in the same order (it calls `load` only when it needs the stored state), so the result and every error are the same on both paths. An answer list of the wrong length is `invalid-document` at `/load`, and an answer that is not a placement's records is `invalid-document` at `/load/<i>`, its position in the call (`/load/0` for `loadPlacement`); `renderPlacements` (§7.7) calls `load` once for a whole page, and a bad answer fails only its own placement; a pinned library the answer omits is `not-found`, never skipped; content pins (below) are checked in `loadPlacement`, never trusted to the store. Both reference stores implement it as a composition of their own reads, called on the store they belong to; `storeSuite()` checks it when present.

It also ships:

- **`memoryStore()`**, for tests and ephemeral hosts.
- **`fileStore(dir)`** (`@arnilo/liveframe/store/fs`), for a desktop or single-node app. It keeps one JSON file per record and writes each atomically: a temporary file, then a rename. It assumes one writing process; its `putStateIf` and `claimIntent` serialise check and write inside that process, and claims live at `claims/<id>.json` (scope `""`) or `claims/<id>/<scope>.json`. Tombstones live at `tombstones/<id>/<version>.json`. A listing sorts by the key each file name encodes, reading only a hashed name's record to learn its key, then reads the files of the requested page; a record whose key is not the one its name encodes is `invalid-document`. A key becomes a file name by percent-encoding every byte outside `a-z`, `0-9`, `_` and `-`; a key whose encoded form exceeds 200 bytes is named `~` plus the SHA-256 of its UTF-8 bytes instead, so every id the record formats allow is storable inside a 255-byte file-name limit. The layout follows the compatibility promise in `docs/compatibility.md`.
- **`fileStore` history.** A placement's history lives at `history/<id>/<revision>.json`, with the same name encoding; a directory without `history/` loads unchanged. Its `putPlacementIf` writes the replaced record to history before the new one, and serialises check, history entry and write inside the process, as with `putStateIf`. A history file whose record is not the placement and revision its path names is `invalid-document`.
- **`fileStore` overrides.** An override lives at `overrides/<placementId>/<scope>.json`, with the same name encoding; a directory without `overrides/` loads unchanged. `putOverrideIf` and `deleteOverride` run in the placement's write queue, like `putPlacementIf` and `deletePlacement`. An override file whose record names another placement or scope than its path is `invalid-document`.
- **`loadPlacement(store, id, { catalog, capabilities }, { scope?, state?, chain?, verified? })`**, which reads a placement, its package and its state, verifies all three, and returns `Result<{ package, params, state, reset?, migrated?, libraries? }>`. The fourth argument is optional; scope defaults to `""`. An own `state` property bypasses `getState`, including when its value is `undefined`. Explicit state follows the same check, migrate and reset rules as stored state. Failures carry bounded `LiveframeError[]` (§10); `reset`, when present, holds the validation errors that caused a state reset, and `migrated`, when present, holds the validation errors of the stored state that `migrateState` replaced (never both).
- **Read order.** `loadPlacement` reads through `Store.load` in one round trip when the store has it and the call needs the stored state; a call with its own `state` reads separately, so state is never read. Separate reads take the placement first, so a missing one costs one read, then the package and the state together, then the pins of each package together. The checks run in the order this section gives, so which error wins never depends on which read finished first.
- **Content pins.** When the placement carries `widget.hash`, `loadPlacement` compares it with the stored package record's `hash` right after `getPackage`, before verification and before any `verified` cache lookup. A difference, or a record with no string `hash`, is `hash-mismatch` at `/widget/hash`, and nothing is verified or run. Verification then proves the content matches that hash, so a pinned placement loads only the content it names: a store that swaps different content under the same `(id, version)` with a recomputed hash is refused. Without a pin, the hash only proves the record is internally consistent (rule 1).
- **Loading dependencies.** When the package declares `manifest.dependencies`, `loadPlacement` also reads each pinned library by `(id, version)` (and theirs in turn), verifies it like any stored package (through the `verified` cache when given), requires the pinned hash (`hash-mismatch`; `not-found` when the store lacks it) and returns the graph, dependencies first and each once, as `libraries`; a graph past the §7.3 bounds is `limit-exceeded`. `libraries` is absent for a package without dependencies. Pass it to `Runner.render` as `options.libraries`; `renderPlacement` does.
- **Bound params.** For a placement with `bind`, `loadPlacement` starts one `getState(source, scope)` per distinct source with the package read, in the reader's `scope`, even when the call passes its own `state` or the store answers through `load`. Each value is untrusted (rule 1) and read as JSON; `state` walks object members only. A source with no stored state, a missing source placement, a stored state that is not JSON, or a path that yields nothing gives `default` when present and otherwise leaves the key out; none of these is an error.
- **Checking bound params.** The merged params (stored `params` plus the bound keys) take the params check below, so a value that misses the schema is `invalid-prop` at `/params/<key>…`, and a load never falls back to the unbound params. A binding reads stored state, and stored state is never derived from params, so bindings cannot cycle; the reader gains no write path to the source. A placement without `bind` reads no other state.
- **`verifyPlacementInputs(pkg, { params, state? })`**, for hosts that already verified the package and keep state outside a store. Returns `Result<{ params, state, reset?, migrated? }>` using the same checks as `loadPlacement`: invalid params reject, missing state uses initial state, and invalid state migrates (when the manifest declares `migrateState`) or resets, with reported errors. Neither helper executes code or persists a reset or a migrated state.

- **`verifiedPackages({ max? })`** returns a host-owned `get`/`set` LRU cache, bounded to 256 entries by default. `max` must be a positive safe integer; otherwise construction throws `LiveframeFailure` with `invalid-document` at `/max`. Pass it as `{ verified }` to `loadPlacement`. Only verified, deeply frozen packages belong in the cache; direct `set` calls are trusted host operations. The cache can be shared across stores of one installation.

- A cached load looks up the cached verified package by `(id, version)` and the canonical JSON of `catalog` and `capabilities` (memoised after the first call when both installation documents are deeply frozen; canonicalised on every call otherwise), and confirms that the stored record equals the cached package (`sameJson`, value for value at every depth). On a hit, it returns the cached deeply frozen object without hashing or shape-checking the record; any record that differs at any depth, or any changed installation document, misses and runs full `verifyPackage`. Placement identity, params and state checks run every time. Omitting the cache retains full verification on every load.

- Like a tree arriving at the renderer (§10), every record read back is checked: the package by `verifyPackage` or the content- and installation-keyed cache, the params against the package's params schema, and the state against its state schema. A state that no longer fits, typically after a placement moves to a new widget version, is first migrated, when the manifest declares `migrateState`, and otherwise reset to the manifest's initial state; `loadPlacement` reports either. Any other failure is an error, never a silent fallback.
- **State migration** is declarative and runs only on that failure path. It starts from `initialState`, overlays each `migrateState` key with its expression evaluated over `previous` (an expression that yields nothing, `$omit`, leaves the key at its initial value), and accepts the result only if it satisfies the `state` schema. Keys not named in `migrateState` take their initial values; nothing is copied implicitly.
- A stored value that is not JSON, an expression that fails at run time (including its step budget) and a result that does not fit all fall back to the reset, so migration never turns a loadable placement into a failed one.
- Migration reads only the stored state: no data, no host access and no widget code, so it needs no runner and nothing at load time but the manifest (law 4). Neither the migrated nor the reset state is written back; the host persists it if it wants.
- Missing placements or packages, conflicting package versions, malformed records and package integrity failures use the distinct typed errors in §10. `putPackage()` keeps its `Promise<void>` contract and rejects with a `LiveframeFailure` (§10) carrying the version-conflict error when an existing `(id, version)` has a different hash; a store rejects rather than returning a result, so the app catches it at the write boundary. `loadPlacement()` reads one placement by id and never lists, so a malformed sibling record cannot block a load.
- **One store per tenant.** `Store` takes no tenant argument. A multi-tenant host keeps one factory that returns a `Store` bound to one tenant, over one database or one directory per tenant, and calls it per request with the tenant its own authentication established; the bound store reads and writes only that tenant's packages, placements, state, styles and claims, and package versions are per tenant, so two tenants may hold different content under one `(id, version)`. A store bound to one tenant cannot be called for another. A state scope is not a tenant boundary (below). `storeSuite({ tenants })` (§13) fails a factory whose tenants can read each other's records.
- **State scopes are host data.** Within that store, state is keyed by placement and a scope string of at most 128 Unicode code points, with no pattern; `""` is shared state. Invalid scopes reject with `LiveframeFailure` carrying `invalid-document` at `/scope`. Unsupported scopes must reject, never fall back to shared state. This grants no authority and does not replace tenant isolation or authorization. Deleting a placement removes all its state scopes, even if the placement record is absent.
- **Existing state files keep their meaning.** `fileStore` reads and writes shared state at `states/<encoded-id>.json`. Named scopes use `states/<encoded-id>/<encoded-scope>.json`, applying the existing filename encoding and long-key hashing to both segments. No data rewrite is needed.
- A stored package is inert until the app puts a placement for it. Which theme and design system are active, per user or organisation, is also an app setting.
- **The conformance kit has a store suite** (§13), so an app's own store, for example over Postgres, proves it keeps these rules.

**Rationale**

A runtime change never edits the app's code.

### 7.5 Runners and preview

**Rules**

1. **Preview and production use the same runner**, so a preview shows what will run.
2. A runner enforces a time limit per render (`timeoutMs`, default 100 ms) and returns `limit-exceeded` when it trips.
3. Neither reference runner is an isolation boundary; both return only trees their own validator accepted. A tree is validated once per realm, by the host's validator: the reference runners, a runner's host half and R9 all take it from `validatorFor(install, hash)` (`/runner-kit`), one validator per verified package hash under an install's `(catalog, capabilities, urlHosts)`, so a tree one of them accepted is not walked again by another.

**Contract and examples**

**Runners.** A runner is where widget code executes:

```ts
interface Runner {
  render(
    pkg: WidgetPackage,
    inputs: WidgetProps,
    options: { catalog: Catalog; capabilities: Capabilities; surfaceId: string; revision: number; limits?: Limits; timeoutMs?: number; debug?: boolean },
  ): Promise<Result<UiTree>>;
  renderMany?(jobs: readonly { pkg: WidgetPackage; inputs: WidgetProps; options: RunnerOptions }[]): Promise<readonly Result<UiTree>[]>;
}
```

- The app's sandbox is a runner.
- A runner compiles the validator from `{ catalog, capabilities, pkg.manifest }` and calls `render()` (§7.2) with `surfaceId`, `revision`, `limits` and `debug`. Reference runners use the SDK's default error bound; `maxErrors` is not a `RunnerOptions` field.

  `/runner-kit` ships that step: `renderModule(widgetDefault, inputs, { catalog, capabilities, manifest, surfaceId, revision, limits?, maxErrors?, debug? })` is synchronous, caches the compiled validator (the 64 most recent manifests per `(catalog, capabilities)`, keyed by the manifest's canonical JSON), and returns `render()`'s `Result<UiTree>`, with a thrown widget or a non-function default as `render-failed`.

  Widget exceptions use `render-failed` at the root or at the component that threw. The message is
  `Widget threw <name>` for a built-in error name from a closed list, `Widget threw Error` for another
  error name, or `Widget threw a non-Error value`. `RunnerOptions.debug` defaults to false. When true,
  errors can include up to 1,000 characters of untrusted exception text in `debug`. Preview sessions,
  authoring and `checkPackages` scenario checks request it. `render()` and `renderModule()` take the same
  option. Template evaluation runs no author code.

  Both reference runners are built on it.

  A sandbox loads the module itself; the kit neither loads, times nor isolates it, and the host still validates every tree it receives (law 2).

  A host renders several scenarios of one package by packing once and calling the runner per scenario.

- **Batches.** `renderMany` is optional; a runner whose boundary is costly to cross, such as a child process, offers it so a page crosses it once. Three rules hold for it. (1) **Order:** it answers one `Result<UiTree>` per job, in job order. (2) **Independence:** a job that fails, is stopped or is killed changes no other job's result; the jobs behind a killed one are still rendered. (3) **Host validation:** a batch is N untrusted answers, and the host validates each tree itself against its own job's validator (R9), exactly as for `render`. `renderAll(runner, jobs)` (`/preview`) calls `renderMany` when the runner has it and one `render` per job otherwise; a batch answer that throws, is not an array or has the wrong length fails every job of the batch with `render-failed` ("Runner failed"), and an entry that is not a `Result` fails only its own job. `renderPlacements` (§7.7) runs a page's R8 through it.

- **Template packages need no isolation runner** (§7.6). Their `template` is data that the library evaluates in bounded steps, so a runner that renders only templates loads and runs no author code. `/runner-kit` ships that step as `renderTemplatePackage(template, inputs, { catalog, capabilities, manifest, surfaceId, revision, limits?, maxErrors? })`, synchronous like `renderModule` and sharing its validator cache; `limits` also accept `steps` (§7.6). Every runner below renders a template package and gives the same tree for the same package and inputs; only `templateRunner` is restricted to them.

- Liveframe ships three reference runners, and the separate package `@arnilo/liveframe-runner-quickjs` (§13) ships an isolated one:

  - `templateRunner()` (`/preview`) renders template packages only and loads nothing. A code package is refused with `invalid-document` at `/code` ("templateRunner renders template packages only"). It is the recommended production runner for authors you do not trust when templates are enough. A render that returns after `timeoutMs` is reported as `limit-exceeded`, though the step limit already bounds the work. It verifies the package hash as the others do, so use `verifyPackage` or `loadPlacement` first.
  - `inProcessRunner({ maxModules? })` (`/preview`), for tests and trusted code. It cannot interrupt a loop; a render that returns after `timeoutMs` is reported as `limit-exceeded`.
  - `workerRunner({ timeoutMs?, maxPackages?, startTimeoutMs? })` (`/preview/worker`) runs packages in a worker and terminates it on a timeout or crash. It bounds time and crashes, not what the code can reach. The worker posts `ready` once its entry has loaded; a render's `timeoutMs` (default 100 ms) starts when its request is posted to a ready worker, so worker startup does not count against the render budget, and after a `limit-exceeded` recycle the next render's timeout again excludes boot.

    A worker that is not ready within `startTimeoutMs` (default 5,000 ms) is terminated and the render fails with `render-failed` ("Worker did not start"); a `ready` from a worker that is no longer current is ignored. Each render carries an id and only that id's result is accepted: a result with no pending render (including before a render is posted), the wrong id, or a second answer for one id terminates the worker, and the pending render fails with `render-failed`. A tree the host's validator rejects returns that validator's errors, and the worker is not reused.
  - `quickjsRunner({ memoryBytes?, stackBytes?, timeoutMs?, reuse?, maxRuntimes?, concurrency? })` (`@arnilo/liveframe-runner-quickjs`, Bun only) is the isolated runner: widget code runs in QuickJS (WebAssembly) inside a Bun child process the runner owns. The realm holds no host API; it has a memory limit (`memoryBytes`, default 64 MiB, at most 2 GiB), a stack limit (256 KiB; 1 MiB overflows the host stack inside wasm) and a soft deadline (`timeoutMs`, default 250 ms). Because QuickJS cannot interrupt one native call, a render that outlives the soft deadline by 100 ms is ended by `SIGKILL` of the child, and the next render starts a new one; all three are `limit-exceeded`. The host verifies the package hash and library pins before anything is loaded and validates the returned tree (law 2); the child's IPC channel is outside the realm. The contents of a structured failure returned from the realm are still untrusted.
  - `quickjsRunner()` gives each runtime its own WebAssembly memory, which cannot grow past `memoryBytes` whatever the widget allocates. The engine, the runner kit, the configuration, the inputs and the widget's data all count. A render that needs more is `limit-exceeded`. A widget may catch the refusal and still answer, but a runtime whose memory was full when its render ended is not used again. The engine cannot start with less than 16 MiB, so below that the memory stays capped at 16 MiB; QuickJS's own count is then the tighter limit, and a widget it stops may be reported as `render-failed`.
  - `quickjsRunner()` renders a fresh runtime per render by default (`reuse: "none"`); `reuse: "package"` keeps a bounded number of runtimes per package hash for code that is trusted but untested. Template packages render on the host and run no author code. Its `renderMany` sends a batch's code jobs to the child in one message; the child renders them in order and answers each as it finishes, and each job's hard deadline starts when the job before it is answered. A killed job is `limit-exceeded`, and the jobs behind it are sent again to the replacement child.
  - `quickjsRunner({ concurrency })` (default 1, at most 32) starts that many children, each with its own queue, deadline and limits, each killed and replaced on its own; a render goes to an idle child, then to the shortest queue, and with `reuse: "package"` prefers among equals a child that holds the package's runtime (`maxRuntimes` applies per child). `renderMany` spreads a batch across the children, one message per child. A held render then stalls only the renders queued on its child. It passes `runnerSuite({ isolation: true, renderMany: true })`, and at `concurrency: 2` also `concurrent: true`.
  - `quickjsRunner()` does not protect against a defect in QuickJS or the wasm runtime, CPU side channels, or memory pressure from the bounded runtimes: the bound is per runtime, not per child. With `reuse: "none"` finished runtimes stay resident until the child collects garbage; with `reuse: "package"` a child holds up to `maxRuntimes` runtimes and, while one is replaced, one more; `concurrency` multiplies both. The child keeps the host's privileges, so wrap it in an OS sandbox for defence in depth (`docs/security.md`). Decision: `decision-logs/2026-11-08-2310-isolated-runner-starter-and-workspace.md`.
- **Reference-runner caches.** A package's hash keys a module or validator cache only after `packageHash(pkg)` matched it. Deeply frozen packages may reuse that check; mutable transport packages are rehashed. A mismatch is `hash-mismatch` and nothing loads. Validators are kept per `(catalog, capabilities)` and hash, the 64 most recently used. Loaded modules cannot be unloaded, so `inProcessRunner({ maxModules })` reports the loader's process-wide count through `stats().modules` and, at `maxModules` (default 256), refuses a package whose hash is not loaded yet with `limit-exceeded` (loaded hashes still render), while `workerRunner({ maxPackages })` (default 64) restarts its worker once that many distinct hashes have been loaded. Template packages load no module, so neither limit counts them.
- **A runner re-validates results produced outside the host's realm.** Widget code shares the worker's realm and can post its own messages, so `workerRunner()` keeps the trust anchor on the host, where the tree is validated again against the request's manifest. One worker still serves every package: a hostile widget can answer another render with a tree that is valid for that render's manifest. Hostile code needs an isolated runner: `quickjsRunner()` from `@arnilo/liveframe-runner-quickjs`, or the app's own (§14).
- **The linker contract.** `pack()` begins a package's code with one line per SDK specifier it uses, in order of first use: exactly `import * as __lf_sdk<N> from "<specifier>";`, `N` counting from 0, the specifier one of `@arnilo/liveframe/sdk`, `@arnilo/liveframe/sdk/jsx-runtime` or `@arnilo/liveframe/sdk/jsx-dev-runtime`, each at most once. `linkPackage(code, resolve)` (`/runner-kit`, pure) rewrites those lines, replacing each specifier with `resolve(specifier)` and leaving every later byte unchanged. Code with no such line is returned unchanged; a line that starts `import * as __lf_sdk` but is not canonical, is out of sequence or repeats a specifier is an `invalid-document` at `/code`. Only the header is read, so SDK-looking text later in the code is neither rewritten nor detected.
- **Library lines.** After the SDK lines, a package that imports libraries (§7.3) has one more line per library, in order of first use: exactly `import * as __lf_lib<N> from "liveframe:lib/<id>@<version>";`, `N` counting from 0, each specifier at most once. `linkPackage` reads those lines in the same pass and calls `resolve` with the library specifier (`LibrarySpecifier`), so the sandbox decides which module that names; a non-canonical library line is an `invalid-document` at `/code`, as for SDK lines.
- **How a reference runner loads a package.** Before importing, the loader links the canonical linker header lines (`import * as __lf_sdkN from "<sdk specifier>";`) with `linkPackage`, resolving `@arnilo/liveframe/sdk`, `@arnilo/liveframe/sdk/jsx-runtime` and `@arnilo/liveframe/sdk/jsx-dev-runtime` with `import.meta.resolve` from the loader's own location. These imports resolve from the library's own installation, independently of the host's working directory. It imports the rewritten code with `import("data:text/javascript," + encodeURIComponent(code).replaceAll(".", "%2E"))`, escaping dots so Bun treats the URL as JavaScript. Stored package code retains its bare SDK specifiers. The dynamic-import restriction and CLI exception are defined in §13. A host whose sandbox cannot do this supplies its own `Runner`.
- **How a reference runner loads dependencies.** `RunnerOptions.libraries` holds the library packages a code package pins. Before anything loads, the runner matches each pin to a supplied library by `(id, version)` (`not-found` when absent), requires the pinned hash (`hash-mismatch`), checks each library's content hash once per object like the package's own, and bounds the graph as `verifyPackage` does (32 libraries, 4 deep, no cycle). It loads each library once by its hash, dependencies first, and links the dependent's `liveframe:lib/…` lines to that library's module, so a library is one module however many packages import it. Libraries count toward `maxModules` and `maxPackages`. Pins are checked on the host side of `workerRunner()`; the worker only renders. Nothing is fetched: the host supplies the packages, and `loadPlacement` is how it gets them.

**Scenarios** are required (§7.3). They are an author's test cases and a reviewer's view of the empty, failed and full states. A host may offer read-only live preview through `resolvePreviewSource({ source, params }): Promise<unknown>`. The hook applies the app's viewer authorization and redaction policy.

**Preview sessions** (`/preview`, host-API-free). `createPreview({ catalog, capabilities, runner, limits?, resolvePreviewSource? })` returns a session on the app's backend. Trees do not depend on themes or design systems, so the session takes none:

`limits?: RenderLimits` sets optional `nodes`, `depth` and `bytes` bounds (§10), each a positive safe integer. Omitted fields retain the defaults. The session snapshots the limits and applies them to every runner call and host tree validation, including scenario checks and intent re-renders. Invalid limits throw `LiveframeFailure` with `invalid-document` at `/limits` during construction.

- `adopt(pkg)` verifies an installed package against the session catalog, capabilities, limits and supplied libraries. Success returns the verified package and resets the selection and intent log as a successful update does. Failure preserves all three.
- `update({ files, entry, manifest, scenarios })` or `update({ template, manifest, scenarios })` (a template widget, §7.6) packs a draft, which is never stored, and returns `Result<WidgetPackage>`: the packed package, which carries its hash, or the pack errors. Success resets the current scenario, state and intent log. Failure keeps the previous package and session state;
- `render({ scenario, context?, state?, preserveState?, live? })` selects a scenario by name as the current scenario and renders it through the runner, returning `Promise<Result<UiTree>>`. State comes from the explicit argument, else the scenario, else the manifest's `initialState`; context comes from the argument or scenario. With `preserveState: true` and the same selected scenario, existing state/context are retained unless explicitly overridden; the default is false, and a different scenario starts from its normal initial selection. Host snapshot readers opt in so page reloads and capture retain tool-applied state. The session keeps a fixed `surfaceId` and increases its revision on every render. Failures use `LiveframeError`s (§10), with `nodeId` when an error identifies a node;
- `intent(intent, origin?)` returns `Promise<Result<UiTree>>`. It re-checks a `setState` key and value against the manifest state schema, then updates the session state and re-renders with the current scenario and context. It re-checks an action against the manifest and the capability argument schema with `checkValue`, then appends it to the log and returns the current tree unchanged. When `origin` is supplied, it first applies `checkOffered(currentTree, origin, intent, validator)`; a failed current render or an unoffered/stale intent changes nothing. Omitting origin preserves schema-only checking for existing callers. Invalid intents change nothing. Actions are **never dispatched**;
- `intents()` returns the session's log as `readonly Intent[]`;
- `check({ live? } = {})` renders every scenario from its own initial state and returns each `{ scenario, result }`, without changing the current scenario or state, so an app can require all of them to render before approval.

With `live: true`, `render` and `check` bind the manifest's sources with `bindSources` using the scenario params and effective state and context. The session calls the host hook once per bound alias and replaces fixture data with the checked results. Each result must be JSON, contain no lone surrogate in keys or values, and satisfy the capability's result schema. Invalid results fail the render with errors rooted at `/data/<alias>`. A hook rejection returns `render-failed` there with the fixed message "Preview source failed". Without the hook, a live request returns `not-offered` at `/live`. A live selection rebinds sources on `setState`. An action still only validates and logs and performs no source reads.

Publishing a previewed draft stores exactly the package `update()` returned, with the same hash. A draft is not a record. An app that keeps drafts across launches stores the draft's files itself.

**`<Preview>`** (`/preview/react`) is mounted by the app inside its own page, so the draft draws with the app's primitives, CSS and shell. The host passes the selected scenario's result and the session's intent log through its own transport. Draft code never reaches the browser (law 1). A cell's `navigate` goes to `<Preview onNavigate>`, which the host logs; the preview performs no navigation. `<Preview>` draws that tree in every cell of `widths × themes × designSystems`, through a renderer from `createRenderer` (§11) with the app's validator (and optional `limits`, forwarded to each cell's `<Surface>`). Cells are sibling surfaces, never nested, each in a container sized to its width. A layout widget previews like any other: each cell passes a filler that draws a slot node as a box labelled with its name and no surface (§11). Width and style changes reuse the tree; selecting another scenario needs a host render.

`resultScenario` is required: it names the scenario `result` was rendered for, and the component never infers a label. A result labelled `A` is drawn only while `A` is selected, so a first result for `A` never appears as `B`, and the "last good render" map is keyed by `resultScenario` alone. The selected cell is highlighted and reported through `onSelect(cell)`.

Selections have two modes.

**Uncontrolled** (default), the cell is mirrored in the URL: `scenario` is the scenario name, `width` is in CSS px, and `theme` and `designSystem` are `id@version`.

A `urlKey` prefixes every key as `<urlKey>.<name>`, so two previews on one page never read or overwrite each other's keys; without it the bare keys keep `liveframe preview capture` and the MCP capture working unchanged.

`<Preview>` reads the selection on mount and writes changes with `history.replaceState`.

**Controlled**, when `selection` is supplied: `<Preview>` neither reads nor writes `location`, so an in-memory router keeps its URL; it draws `selection`, and user selections still call `onSelect(cell)` for the host to feed back.

Invalid or absent values, in the URL or in a controlled `selection`, default to the first entry of each axis.

It reports cell intents through `onIntent(intent, origin)` for the host to hand both arguments to the session.

It lists the intent log and each render error's `nodeId` (when present) and `pointer`. After a failed render, an earlier successful tree for the same scenario is drawn dimmed and labelled "last good render"; matching node elements receive `data-lf-error`. Without such a tree it shows the host's fallback. The retained tree still passes through `<Surface>`'s arrival check; this does not change §11's invalid-tree fallback rule.

Each cell isolates its stage with a transform and a stacking context. Fixed overlays use that stage as their containing block. The Playwright backend captures the union of the cell and visible content in its own portal. Accessibility and layout include portal descendants, with node coordinates relative to the original cell.

For capture, `data-lf-preview` holds JSON axes `{ scenarios, widths, themes, designSystems }`, with scenario names, numeric widths and style `id@version` strings, plus `urlKey` for a keyed uncontrolled preview or `controlled: true`. Each cell's `data-lf-cell` holds its JSON coordinates `{ scenario, width, theme, designSystem }`. `data-lf-ready` is set once every cell for the current scenario has mounted with its result and errors.

The optional `initialLocal` map on the surface core, React surface and DOM mount overrides manifest defaults when a surface starts or its identity changes. Each key passes the same check as a local write. The surface drops each invalid entry and reports an `invalid-local` event without its value. Initialization sends no intent. `<Preview local>` supplies this map to every cell. On mount an uncontrolled preview also accepts JSON in the URL parameter `local` (prefixed by `urlKey` when present), reading the fragment before the query and ignoring malformed or oversized input.

**Capture** is for agents:

Capture accepts an optional `local` object. Authoring checks it against the packed manifest before binding a page. A missing schema, unknown key or invalid value fails with `invalid-prop` at `/local` or `/local/<key>`. Serialized JSON above 16,384 UTF-8 bytes fails with `limit-exceeded` at `/local`. Capture sends the parameter in the URL fragment so HTTP requests omit it. A controlled page refuses the option with `not-found` at `/local`. A page reports a schema mismatch in `data-lf-local-error` on each cell before screenshots. Scenarios and the capture index are unchanged.

```sh
liveframe preview capture <url> [--scenario <a,b>] [--width <n,m>] [--theme <id@v,…>] [--design-system <id@v,…>] [--local <json-or-file>] [--layout] [--text-scale <n,m>] [--forced-colors <none,active>] [--reduced-motion <no-preference,reduce>] [--allow-host <a,b>] --out <dir>
```

It opens the app's preview page in headless Chromium and captures all declared cells unless flags narrow the axes. It navigates once per scenario, setting `<urlKey>.scenario` for a keyed preview, waits for `data-lf-ready`, and captures each requested cell element as `<dir>/<cell>.png` and `<dir>/<cell>.aria.yml` (the YAML accessibility snapshot from `locator.ariaSnapshot()`). A controlled preview ignores the URL, so capture sets nothing, captures only the scenario the page shows, and reports `CaptureError("not-found")` when a flag asks for another. Cell filenames are derived from their coordinates, sanitised to stay under `--out` and made unique with a numeric suffix if two cells sanitise alike. `<dir>/index.json` contains paths relative to that directory and the cell's `LiveframeError`s:

```json
{ "url": "…", "cells": [{ "scenario": "…", "width": 360, "theme": "…", "designSystem": "…", "png": "…", "snapshot": "…", "errors": [] }] }
```

The host-API-free `/preview/capture` exports `capture(url, { backend, scenarios?, widths?, themes?, designSystems?, maxCells?, layout?, media?, local?, allowHosts? })`, `playwrightBackend(playwright)`, `captureRequestAllowed`, `CaptureError` and the capture types.

Capture returns `{ index, files: Map<string, Uint8Array> }`, including `index.json`, takes no `out` and writes nothing.

A captured page reaches only its own origin and the hosts in `allowHosts` (`--allow-host`, `AuthoringConfig.captureAllowHosts`): at most 64 entries in the `hosts` grammar, default `[]`, a malformed list `CaptureError("unknown-name")` at `/allowHosts`. `captureRequestAllowed(pageUrl, requestUrl, allowHosts)` is the rule: the page's origin (`ws:` and `wss:` as `http:` and `https:`), `data:` and `blob:`, and an `http`, `https`, `ws` or `wss` URL whose host passes the `url` rule's host check on any port; anything else, including a URL it cannot parse, is refused. `playwrightBackend` routes every request and WebSocket of the context through it before the first page opens, aborts the rest and blocks service workers, so a draft or an agent cannot use capture to reach internal addresses or carry data out.

`CaptureBackend<Handle>.open(url, { allowHosts })` must enforce the list (the argument is optional in the type only for older backends) and returns a session with `waitReady(selector)`, `axes()`, `cells()`, `screenshot(handle)` (PNG bytes), `ariaSnapshot(handle)` (YAML or null), an optional `layout(handle)`, an optional `emulate(media)` and `close()`.

Axes include `shown` for controlled previews; cells include handles, coordinates and errors.

Every session and the optional backend `close()` are closed on completion or failure.

The adapter takes an explicitly imported Playwright module and reuses one Chromium instance per call; importing the subpath never loads Playwright.

Snapshots are opaque default `locator.ariaSnapshot()` YAML on the `^1.49.0` peer range.

A backend without snapshots records `snapshot: null` and emits no snapshot file.

Screenshot fidelity depends on the backend's engine.

With `layout: true` (CLI: `--layout`) each cell also gets `<cell>.layout.json` and a `layout` entry in its index record: `{ width, height, overflowX, overflowing, nodes: [{ id, x, y, width, height }] }`, integer CSS pixels relative to the cell's border box, holding numbers and node ids only.

A node's box is the union of its `data-lf-node` wrapper's child boxes, looking through nested `display: contents` wrappers (the wrapper itself has no box); a node with no box is reported with zero size, never omitted.

`overflowing` lists the nodes whose box crosses the cell's right edge, and `overflowX` is true when any does or the cell scrolls horizontally.

A backend without `layout(handle)` records `layout: null` and writes no file; a record over 262144 bytes is `limit-exceeded` naming the cell, never truncated.

Without the option, results are unchanged.

The CLI writes the returned map to `--out`.

With `media: { textScale?: number[], forcedColors?: ("none"|"active")[], reducedMotion?: ("no-preference"|"reduce")[] }` (CLI: `--text-scale`, `--forced-colors`, `--reduced-motion`) every requested value multiplies the cells, so `maxCells` bounds the product and an over-large call is `limit-exceeded` before any cell is captured.

Each cell is captured at one media point: `emulate(media)` runs after the page is open and before `waitReady`, `playwrightBackend` implements `forcedColors` and `reducedMotion` with `page.emulateMedia` and `textScale` by setting the root `font-size` percentage, and the cell and its index record carry that point in a `media` field, which also appears in its filename.

A backend without `emulate` refuses a call that requests media with `not-found` at `/media` naming the axes; a call without media never calls `emulate` and writes no `media` field, so its output is unchanged.

`textScale` and the enums are validated before capture.

The `contrast` axis is excluded because it needs Playwright 1.51 and the peer floor is `^1.49.0`.

Playwright is an optional peer dependency, lazily loaded only by CLI capture paths. The authoring MCP server (§13) exposes the same capture as its `capture_preview` tool, against a page its config bound to the server's own session.

**Rationale**

Nobody publishes a widget blind. A person or an agent writes it, looks at it, changes it and looks again. Liveframe ships that loop; the app keeps the isolation.

### 7.6 Template widgets

**Rules**

1. A template widget is **element JSON plus a bounded expression language**, a registered format `liveframe-template/1`. It is evaluated by the library on the backend, so it needs no isolation runner.
2. A template is **validated at install against the manifest**: structure, bounds, the component graph and every expression. Errors point into the template document.
3. Expressions are **JSON, never parsed strings**: a scalar is a literal, an array or an object without a `$`-key is a constructor, and an object with exactly one `$`-key is an operator. `{ "$lit": json }` escapes.
4. The operators are a **closed table** with no globals, no recursion, no function values and counted work, so a template cannot reach the host or fail to terminate.
5. A template **names actions statically**. It can bind their arguments, never compute which action runs, and the app re-checks every intent as for any widget.
6. Template bounds: 1 MiB of JSON, 10,000 template nodes, 20,000 expression nodes, expression depth 32, 64 components, component use 16 deep, 32 `$let` bindings and node nesting 128.

**Contract and examples**

- Document: `{ format, components?, root }`. A component is `{ params, root }`, and `params` is an object schema. A node is element JSON (`kind`, `key`, `variant`, `$anchor`, `props`, `style`, `events`, `children`) whose values may be expressions, plus the directives below. `kind` is a catalog kind or `fragment`.
- Directives run in this order on one node: `$let` (an array of `{ as, value }`), `$if` (a boolean expression), `$each` (`{ in, as, index?, key }`), then the body, which is an element or `$use` with `with`. `$each` emits one body per item with `$each.key` as its key, so the node carries no `key` or `$anchor` of its own. A `$use` expands to its component's root and leaves no node.
- Names: the roots are `params`, `state`, `data`, `context` and `actions`, plus names bound by `$let`, `$each`, `$filter`, `$map`, `$findIndex`, `$sort` and `$groupBy`. A name never shadows another. **A component is hermetic**: its body sees its own `params` as bare names and nothing else.
- Paths such as `data.queue.rows.0.id` are checked against the manifest's schemas, the data schema built from its sources, or a bound name. A path into a missing property is `unknown-name`; a segment such as `__proto__` or a `$`-prefixed one is `invalid-document`.
- Each binding is checked for shape against the target: a prop, a `setState` value, an action argument or a component param. A constant is checked with the real schema check, so its length, range and `url` rules apply at install. A value whose type is known only at render (`dynamic`) is checked then. `$has` guards narrow an optional path inside a `$if`, a conditional and the later operands of `$and`.
- **Handles** (§5) are opaque. A path read moves one into a prop, an action argument or a component param whose form takes its kind (and its resource, when the form names one), and `$cond`, `$coalesce`, `$let` and `$map` pass it through unchanged. Every operator that reads a value refuses it statically, `$eq` and `$ne` included, as `invalid-prop` at the operand, and a path into one (`rows.$handle`, `rows.of`) is refused as a path into a scalar is. A template cannot build one: an object constructor refuses `$`-prefixed keys, and a `$lit` literal holding a `$handle` member at any depth, bound where the target holds a handle form, is `invalid-prop` at the binding. Where no handle form is bound, a `$lit` is checked as before, so a template valid against 0.4 documents stays valid.
- **Sorting.** `$sort: { in, as?, by?, order? }` returns the input array's type in key order. `as` and `by` come together or not at all (`invalid-document` at the operator); without them the items are the keys. Keys must be present numbers or strings (`invalid-prop` at `by`, or at `in` without it), and keys of mixed type, known only at render, are `invalid-prop` there. Numbers ascend (`-0` ties `0`) and strings compare by code point. `order` is the literal `"asc"` (default) or `"desc"`, which reverses the comparison so ties keep input order.
- **Grouping and extremes.** `$groupBy: { in, as, index?, key }` returns `[{ key, items }]` with the input's `maxItems`: one group per scalar key, compared by type and value, in first-seen order, items in input order. `$min` and `$max` take an array of numbers and return its item type, absent on an empty array. There is no `$count`: `$len` over `$filter` counts. A misnamed or reused binding is `invalid-document` at `as` or `index`, as for `$filter`.
- **Collection charges**, with `n` items: `$sort` `1 + 2n + 3·n·⌈log₂ n⌉` before it sorts, plus `⌈u/6⌉` per string comparison over the `u` code units it read; `$groupBy` `1 + 6n + ⌈Σ key units / 16⌉`; `$min` and `$max` `1 + ⌈n/4⌉`.
- **Lowering.** `$lower` takes a string and returns it with the Unicode default lowercase mapping of the engine (ECMA-262 `toLowerCase`: no locale, not case folding, so `ß` stays `ß` and a word-final `Σ` becomes `ς`). Results agree for characters that are encoded, with the same case mapping, in every engine's Unicode version; the conformance table uses characters from Unicode 15.0 or earlier. It charges `1 + ⌈a/6⌉ + ⌈(len − a)/2⌉`, where `a` is the length of the leading ASCII run, and its result is capped like any string. It is also a tree operator (§8).
- **Formatting.** `$formatNumber: [value, options, record]` and `$formatDate: [value, options, record]` return a string. The record's static schema must equal `localeRecordSchema` (canonical JSON without `description` and `deprecated`); the host answers it through a source bound to `context.locale`, with its own fallback. Anything else, a dynamic type included, is `invalid-prop` at the record operand. The options are literals, and an unknown or ill-typed member is `invalid-prop` at the member.
- **Number formatting.** Options `{ style?: "decimal" | "percent", minFraction?, maxFraction?, grouping? }` (fraction digits 0–6; defaults 0, then 3 or 0 for a percent, never below `minFraction`). Digits are `toFixed(maxFraction)` of the magnitude (after × 100 for a percent), trimmed to `minFraction`. A zero is never negative. Integer digits group by the record's `primary`, then `secondary` size. A value at or above 1e21 in magnitude is `invalid-prop` at render.
- **Date formatting.** The value is `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]Z`, years 0001–9999, read by fixed width. Options `{ date?, time?, offset? }` take at least one style; `offset` is an integer expression of minutes, −840 to 840, applied to an instant. Civil dates come from integer day arithmetic. A malformed value, `time` on a calendar date, an offset out of range and a misplaced record part are `invalid-prop` at render. Both formatting operators charge `1 + 64 + ⌈2·out/32⌉`.
- Kinds, variants, props, events and style props are checked as for element JSON. A child kind is checked against its parent's rules where both are known, and a `$use` is placed by its component's root. Unknown kinds are `unknown-component`, undeclared events `undeclared-event`, undeclared actions `undeclared-action`, a repeated `$anchor` `duplicate-key`, an `$each` without `key` `missing-key`, and a `$ref` that names no anchor in the template `unknown-name`.
- A node may carry `when` and `bind`, which are **tree expressions** (§8), not template expressions: they are copied into the tree as written and checked at install against the manifest's `local` schema and the kind's props, and may read `shown` (§8), which template scope does not have. `{ "$embed": Expr }` inside them is the one connection to template scope; expansion replaces it with the evaluated value as a `$lit`, so `{ "$contains": [{ "$embed": { "$path": "row.title" } }, { "$path": "local.q" }] }` filters on a row's title. `$embed` is valid only there, never reaches a tree, and its operand must be present. A `$use` node and a fragment take neither field; a `setLocal` intent is written like `setState`.
- A node may carry `focus`, a template expression that must be a boolean: `true` marks the node the tree's focus moves to (§9, §11). A `$use` node and a fragment take no `focus`; two marked nodes in one expansion fail at render with `duplicate-key`.
- The widget root renders exactly one element: it takes no `$if` or `$each`, and is not a fragment. A component root takes no `$each` and may be a fragment; use `$if` for an optional component.
- A cyclic component graph is `invalid-document`; deeper than 16 or past any bound above is `limit-exceeded`.
- **Imported components.** `$use: "<libraryId>/<Component>"` names a component a pinned template library exports (§7.3); a name of the form `<id>@<version>/…` is never authorable. Linking copies each imported component the template reaches into its component table, so it is checked, compiled and expanded in the dependent's context (catalog, manifest, action names) as if declared there, and sees only its params. Its own unprefixed `$use` names resolve inside its library, and its prefixed ones through its library's pins.
- **Imported component bounds and errors.** The 64-component bound covers the template's own components and every imported one it reaches together, and the 16-deep bound counts every hop, across packages. An error inside an imported component, at install or at render, is reported at the dependent's `$use` that reached it, with the library and its pointer in the message.
- **Linking libraries.** `validateTemplate` takes `libraries` (by `id@version`) and `renderTemplate` takes `libraries` (an array); each library must have the pinned hash (`hash-mismatch` at the `$use`) before anything in it is expanded, and a library not supplied is `not-found`. Without `libraries`, `validateTemplate` checks a prefixed `$use` only against the pins and its `with` values only as expressions.
- The widget root's minimum expansion must fit `limits.nodes` (default 5,000). The install check counts one for each unconditional element or fragment, adds the callee's minimum for each `$use`, and counts zero for any body under `$if` or `$each`. It reports `limit-exceeded` at the element, fragment or `$use` that crosses the limit. `validateTemplate`, `pack` and `verifyPackage` accept the node limit in their install options. `loadPlacement` uses those options for verification.

```jsonc
{ "format": "liveframe-template/1",
  "root": { "kind": "stack", "children": [
    { "$each": { "in": { "$path": "data.queue.rows" }, "as": "row", "key": { "$path": "row.id" } },
      "kind": "button", "props": { "label": { "$path": "row.title" } },
      "events": { "onPress": { "type": "action", "name": "tasks.claim", "args": { "id": { "$path": "row.id" } } } } } ] } }
```

```ts
import { renderTemplate, validateTemplate } from "@arnilo/liveframe/template";
validateTemplate(doc, { catalog, capabilities, manifest }); // Result<Template>, once, at install
renderTemplate(template, { params, state, data, context }, { validator, surfaceId, revision }); // Result<UiTree>
```

- **Rendering.** `renderTemplate` takes the same options as `render()`, and its `limits` also accept `steps` (default 1,000,000). Each expression node, emitted element or fragment, and entered `$use` costs one step. Operators that walk or build strings and collections spend additional steps from the same budget at operator-specific rates based on the units they may read and write. During expansion, elements and fragments also count toward `limits.nodes` (default 5,000). The first operation over either budget stops expansion with `limit-exceeded` at its template pointer. The inputs are checked against the manifest and left unmodified, exactly as `render()` does, then the template expands to elements that go through the same single build-and-validate pass: ids are key paths, a `$use` leaves no node, and an `$each` body's key is its `$each.key`. A prop that evaluates to nothing (`$omit`, or an absent optional path) is left out, and a required one is reported by the build.
- **Sort order.** `$sort` uses a stable merge sort defined by the library, never the runtime's sort or `localeCompare`, so its comparisons and steps are the same in every runtime.
- **Errors.** An evaluation error (division by zero, a value of the wrong kind that was known only at render) is `invalid-prop` at the operator's pointer in the template, with the `nodeId` of the nearest enclosing element, and is collected up to `maxErrors`; the siblings still render so one run reports several. Errors from the build (a prop that fails its schema, a wrong child kind, a duplicate key) point at the template node, as `renderElements` points into its input.
- **Compiling.** A frozen template compiles to closures once per validator and is cached; an unfrozen one compiles on each call. Compiling re-runs the install analysis against the validator's own input schemas, so a template that does not fit that validator's manifest fails with the install errors.
- **Packages.** A template is packaged like a TSX widget: `pack({ template, manifest, scenarios }, install)` validates it (§7.3) and returns a `liveframe-package/1` package whose `template` field replaces `code`. Stores, placements, `loadPlacement`, `renderKey` and the hash treat it unchanged, and every runner renders it (§7.5). The step limit is `RunnerOptions.limits.steps`.
- **Parity.** A template and a TSX widget that mean the same thing produce equal trees, proved for the proof widgets over every proof scenario. One thing a template cannot do is sanitise text with a regular expression or throw: a source supplies clean labels, or the widget is TSX.

**Rationale**

TSX widgets are a full language and need a sandbox. Element JSON needs none but is static, unbound and ephemeral. A template fills the gap: data-bound, installable and type-checked, but only data, so an app can install what an agent or a user writes without an isolation runner.

### 7.7 The host pipeline

**Rules**

1. The library fixes the **order** of the security-critical steps of a request-time render and holds no authority and no state: `renderPlacement` is a function of its arguments plus the effects the host injects (`store`, `runner`, `resolve`), and keeps no object, map, cache or timer between calls. State (the last accepted tree, its revision, the validator) is a value the host stores and hands back (`Served`). A host that keeps the served surface outside the process stores it as a `ServedRecord` in a `ServedStore` it creates and passes in; `createSession` reads and writes only through that store and serialises writers with its compare-and-set, so the state lives there, never in the library.
2. Sources are read only through the injected `resolve`, once per call, as the viewer: once per render for `renderPlacement`, and once for the whole page for `renderPlacements`. The library hands `viewer` to the host's callbacks without reading it.
3. A runner's tree is untrusted. It becomes `Served` only after the host's own validator has accepted that very object in this realm, and only if its `surfaceId` and `revision` are the ones the host asked for (law 2). The proof is the acceptance record (§10): R9 walks the tree unless the host's validator recorded it with totals within `runOptions.limits`. A tree that crossed a boundary as parsed JSON has no record and is walked.
4. A reported or thrown source failure never reaches a widget as the host's text. A source that declares the `sourceOutcome` envelope shows its widget `{ status, reason? }`; any other source makes the render fail at `/data/<alias>`. A value that misses the source's `result` schema always fails the render; a handle (§5) is fitted by the same compiled check (token length, `of`, closed shape), and the host never reads the token. A `pending` answer is shown only to a source that declares the variant, carries no text, and an answer that also carries a `value` counts as `failed`.
5. `handleIntent` runs `checkOffered` first, checks confirmation for actions, and calls `authorize` before it writes state or calls `dispatch`. The library fixes this order. The host supplies `authorize` and `dispatch` (law 4). The pipeline trusts the `served` frame the host hands back. Without `admit` it reads no store before dispatching an action, so the host drops `served` when it replaces, deletes or disables a placement.
6. An install may carry `urlHosts` (§10). The host compiles its validator with it and passes it to the runner in `RunnerOptions`; the browser compiles with the same list, and the host's check is the authority either way. `createPreview` and `createAuthoring` take the same option.
7. The pipeline is optional. Every helper it composes (`loadPlacement`, `bindSources`, `renderKey`, `diffTrees`, `checkOffered`) stays public. URL-bound state (§7.1) stays outside it: the host decodes the page query with `decodeUrlState`, authorises the write as a `setState`, stores it, and then calls `renderPlacement`; after a `setState` it may hand the client `encodeUrlState(manifest, served.state)` for its router.
8. Authority to run a package is the app's (§7.4 rule 3). The optional `admit(pkg, viewer)` on the wiring receives the verified `{ id, version, hash }` of the package and of each library, never the manifest or code, after verification and before any runner call, state write or `dispatch`. Anything but `true`, a rejection or a throw refuses the load as `not-admitted`, at `/widget` for the package and at `/manifest/dependencies/<i>` for a library (the root pin it is reached through), and raises `load-failed` with fixed text. The package is asked first, then each library once. Every pipeline load admits: `renderPlacement` at R2, `handleIntent` after its `setState` load, and, for an action, through a load of the stored placement before `authorize` (with `admit` only). Without `admit` nothing changes. Signatures, allowlists and revocation stay the app's (§14).

**Contract and examples**

```ts
import { dependents, handleIntent, renderPlacement, renderPlacements } from "@arnilo/liveframe/host";
const host = { store, runner, installs, resolve, verified, onEvent }; // built once by the host
const rendered = await renderPlacement({ ...host, placementId, catalogId, scope, viewer, context, actions, previous });
const page = await renderPlacements({ ...host, viewer }, [{ placementId, catalogId, scope, context, previous } /* , … */]);
// rendered.value.skipped: send nothing. Otherwise rendered.value.served.tree for a new client, and
// rendered.value.patch (base = previous.revision) for one that holds `previous`
const next = await handleIntent({ ...host, served: rendered.value.served, origin, intent, viewer, context, actions, authorize, dispatch, publish });
// next.value = { served, actions, patch? }: store `served` and `actions`, send the patch or `served.tree`
```

- **Steps (`renderPlacement`).** R1 pick `installs[catalogId]` (`catalog-mismatch` at `/catalogId`); R2 `loadPlacement` (the manifest's own `catalogId` is checked against the caller's, never used to select it); R3 `bindSources`; R4 one `resolve(calls, viewer)`, a rejection counting as `failed` for every call with a fixed message; R5 fit each result to its source's `result` schema; R6 compute `renderKey`, and when `previous` has the same key, surface, placement and scope return a skipped `Rendered`; R7 with `previous`, the revision is `max(revision ?? 0, previous.revision + 1)`, and without `previous` it is `revision ?? 1` (a host that can lose `previous` while a client stays connected passes a monotonic floor); R7a a shared render (below); R8 `runner.render`; R9 host `validateTree` with `runOptions.limits`, by `validatorFor` (rule 3), unless it already accepted this tree; then the surface and revision check; R10 `diffTrees(previous.tree, tree, { fine: wiring.finePatches })` when `previous` is comparable, a failure meaning "send the whole tree"; R11 return `Rendered`.
- **Override chain.** `renderPlacement`, each `renderPlacements` request, `handleIntent` and a session's `render` and `intent` take an optional `chain`, which every load of the call passes to `loadPlacement` (§7.4). `Served` does not keep it, so the host passes the chain it rendered with to `handleIntent` again. A bad chain is the load's error.
- **Source calls.** R3 makes each call `{ id, placementId, alias, source, params }`, and R4's answer is read by `id`; a missing `id` is `failed`. For `renderPlacement`, `id` equals `alias`, so a resolver that answers by alias is unchanged.
- **`renderPlacements`.** `renderPlacements({ ...wiring, viewer }, requests)` takes at most 64 requests of `renderPlacement`'s per-placement arguments (more fails every entry with `limit-exceeded` at `/requests`) and resolves one `Result<Rendered>` per request, in order. R1 and R2 run per request with the reads in one round: one `Store.load` call for every request that reads its stored state when the store has the method (§7.4), and otherwise separate reads started together; each answer is checked as `loadPlacement` checks one, then admitted. R3 runs per placement, with each call's `id` `JSON.stringify([index, alias])` (`index` the request's position), opaque to the host and unique within the page.
- **A page's answers.** R4 is one `resolve` call with every call of the page; an answer under an `id` the page did not ask for is ignored, a missing one is `failed`, and a rejection fails every call of the page with the fixed message. R5 to R11 then run per placement, so each `Rendered` is the one `renderPlacement` returns for the same arguments, events included. One entry's failure (load, source, render or validation) is only its own; a store that rejects rejects the call, as it does `renderPlacement`. R8 for the page is one `renderAll` call (§7.5): every placement that misses the render cache (R7a) is a job of one batch, registered as in flight before the batch starts, and a placement that hits the cache or waits on another's render is not a job. R9 still validates each tree per placement.
- **`Rendered`.** R6 returns `{ served: previous, skipped: true }`, with `served` the object passed in and no `patch`, `reset` or `migrated` (a host sends nothing for a skipped render). R11 returns `{ served, skipped: false, patch?, reset?, migrated? }`. `patch`, `reset` and `migrated` are facts of this call (`reset` and `migrated` as `loadPlacement` reports them) and are never fields of `Served`. `Rendered` is built in one place, after R10.
- **Shared renders (R7a).** With `renderCache()` on the wiring, R8 and R9 run once per install object, `renderKey` and run options (`limits`, `debug`). Inputs are identical when their `renderKey`s are equal: package hash, catalog id, params, state, resolved data, context and action statuses, all a widget reads. Sources are still read as each viewer first (R4), so a viewer never receives a tree built from data they did not resolve. A later caller, or one arriving while the render is in flight, takes the same tree body in its own `surfaceId` and `revision`: a new frozen object, recorded for R9's validator by difference over the tree's own fields only, then checked by R9. It raises `render-shared`. A failure is never kept, and every caller of a failed render receives it. A kept tree is deeply frozen. The cache holds `maxEntries` renders (default 256), least recently used evicted first, and is process-local: a tree from another process is validated again.
- **Lone surrogates.** If canonical hashing finds a lone surrogate in source data, report `source-failed` with reason `invalid-result`, use that alias's `failed` envelope when its schema accepts it, and hash the repaired data. An alias without a fitting envelope gives `render-failed` at `/data/<alias>`. A lone surrogate in the render's params, state or context gives `render-failed` at `/params`, `/state` or `/context`, respectively.
- **`Served`.** `{ placementId, scope, tree, key, revision, validator, package, state, bound, manifest }`. `manifest` is the verified package's frozen manifest, shared by reference and never read from anything the host hands back, so a host that sends a client the whole tree has its manifest without a lookup. `validator` and `manifest` are process-local, and `validator` is compiled for exactly the package and install it was built from, so neither is persisted: the rest is a `ServedRecord`. The validator is the one `validatorFor` keeps for the install and the package hash (rule 3).
- **`ServedRecord`.** `toServedRecord(served)` returns `Served` minus `validator` and `manifest`, plus `format: "liveframe-served/1"`, as a plain JSON copy (published as `schemas/served.json`; `validateServedRecord` checks its structure, and §13 Rule 5 covers it). A record is untrusted, like any store read (§7.4 Rule 1).
- **`reviveServed`.** `reviveServed(record, wiring)` resolves `Result<Served>` on any replica and stops at the first failure. V1 structure, field types and `format` (`invalid-document` at the field, at `/format` for an unknown format). V2 `installs[tree.catalogId]` (`catalog-mismatch` at `/tree/catalogId`). V3 `store.getPackage(id, version)` (`not-found` at `/package`), its stored `hash` equal to `record.package.hash` before verification and the `verified` cache (`hash-mismatch` at `/package/hash`), then `verifyStoredPackage` (errors under `/package`) and the identity check (`invalid-document` at `/package`). V4 `validatorFor` for that verified manifest and the install, the validator R9 uses for the same documents and package hash. V5 `validateTree(tree, { limits: runOptions.limits })` (errors under `/tree`; the tree's structure is checked here, not in V1), then `tree.revision === record.revision` (`invalid-document` at `/revision`); the validated pair is registered with `checkOffered`, so the first intent does not walk the tree again.
- **What revive trusts.** `manifest` is the verified package's. Nothing is compiled from, or trusted in, the record, so a forged record can at most make the host serve a tree its verified manifest accepts. Revive runs no `admit` and reads no source: every pipeline load still admits. On failure the host renders with no `previous` (and a revision floor, R7), which is always safe. A revived `Served` behaves as the original does, both as `previous` and as `served`.
- **`ServedStore`.** Where a host keeps served surfaces between requests: `get(key)`, `put(key, expected, next)` and `delete(key)` over a `SessionRecord` `{ version, served: ServedRecord, actions }` (published under `$defs/session` of `schemas/served.json`, covered by `liveframe-served/1`), so a record and the action statuses it was rendered with move together. `put` is atomic within one key: it writes a copy of `next` only when the stored `version` equals `expected` (`undefined` matches only no record), and otherwise writes nothing and resolves `false`. `version` is a positive integer, 1 for the first write and then `expected + 1`; it is not the tree's revision, because a failed re-render can change `actions` and keep the revision.
- **`ServedStore` keys and trust.** The key is opaque host data of 1 to 512 code points (`invalid-document` at `/key` otherwise), built from the viewer session, the placement and the scope and never taken from the browser as is. The store holds data, never authority: what it returns is revived, never trusted. `memoryServedStore()` copies on `put` and `get` and has no eviction, expiry or size policy, which stay the app's; `servedSuite()` (§13) proves an app's own.
- **`createSession`.** `createSession(wiring, servedStore)` returns `{ render, intent, drop }` and holds only its two arguments. `render({ key, placementId, catalogId, scope, viewer, context, accepted?, surfaceId?, state? })` reads the key's `SessionRecord`, revives its `served` and requires its `placementId` and `scope` to be the request's, renders with it as `previous` and its `actions`, and writes `{ version: version + 1, … }` expecting the version it read. A record that fails is `session-unrevivable` and counts as absent; without a usable record the render's revision floor is `(accepted ?? 0) + 1` (R7). A skipped render writes nothing. A lost compare reads again and renders again, at most four attempts, then `version-conflict` at `/key` with nothing written. It answers `{ rendered, frame? }`.
- **Session frames.** A `SurfaceFrame` (`/surface`) is `{ placementId, revision, hash }` plus either `patch`, when `accepted` equals the patch's base and `hash` equals the base's package hash, or `tree` and `manifest`. A skipped render answers no frame when `accepted` equals the served revision, and the tree otherwise. `drop(key)` is `servedStore.delete(key)`; the host calls it when it replaces, deletes or disables a placement (Rule 5).
- **Session intents.** `intent({ key, origin, intent, viewer, context, accepted?, authorize, dispatch, dispatchTimeoutMs?, publish? })` revives the key's record (absent or unrevivable: `not-found` at `/key`, nothing authorised or dispatched) and calls `handleIntent` with it and its `actions`. Each frame `handleIntent` publishes is written with a compare-and-set first and handed to `publish` as a `SurfaceFrame` only if written; one whose write loses is dropped. The outcome is then written. On a lost compare `handleIntent` is never called again: the session reads the winner's record, lays the action entries this call changed over its `actions` within the 64-entry bound (H7), renders against it and writes again, at most four attempts, then `version-conflict` at `/key`. It answers `{ handled, frame? }`, with no frame when the last one was already published. At-most-once dispatch within a revision is `claimIntent` (H2b); `viewer` passes through unread.
- **Steps (`handleIntent`), the offered check.** H1 `installs[served.tree.catalogId]`; H2 `checkOffered(served.tree, origin, intent, served.validator)`. A stale or future revision is `version-conflict`, refused and never rewritten to the latest. An offered *action* that fails the check uses the key the **tree** offered. If the key already has a recorded status, return the supplied frame and actions without a render. Otherwise record `refused` (reason `"Not accepted"`) and re-render. Anything else not offered returns the errors. `setLocal` and `navigate` never reach the host: `checkOffered` rejects both (`invalid-prop` at `/type`).
- **Steps (`handleIntent`), confirmation.** H2a For an offered action with `confirm: true` in the served validator's compiled capability facts, require `origin.confirmed === true` before `authorize`. If it is missing, raise `intent-refused` (`unconfirmed`) and record `refused` (reason `"Not confirmed"`) under the offered result key, then re-render. If that key already has a status, return the supplied frame and actions without rendering. If all 64 slots are pending and the key has no status, return `limit-exceeded` at `/actions`. `setState` and actions without `confirm: true` pass this step.
- **Steps (`handleIntent`), claim.** H2b When the store has `claimIntent` (§7.4), after H2a and before H7, the busy check and `authorize`, for `setState` and actions: an origin without `intentId` is refused as H2 refuses a failed check (`invalid-prop` at `/origin/intentId`), so the guard cannot be skipped by omitting the id. Otherwise `claimIntent(placementId, scope, intentId, served.revision)`; `false` raises `intent-refused` (`duplicate`) and returns `{ ok: true, value: { served, actions } }` as passed in, with nothing authorised, written, dispatched, read or rendered. The library so guarantees at most one dispatch per intent id within one revision: if the host fails between the claim and `dispatch`, a retry with the same id is a duplicate and the operation did not run. A confirmation is one-time because its intent id is. Without the method this step is skipped.
- **Claims and revisions.** A store may forget an older revision's claims (§7.4), so the same intent id posted with its origin moved to a newer, still-offering revision is claimed afresh and dispatched again; a poster can do that as easily as mint a new id. Effects that must happen once across revisions, and exactly-once effects, need the operation to honour the idempotency key, which leaves the revision out.
- **Steps (`handleIntent`), `setState`.** H3 `authorize(intent, viewer, context)` first, with the same fail-closed rule as H4: a refusal writes and loads nothing, raises `intent-refused` (`unauthorized`) and returns the `served` frame and `actions` it was given. Then load the stored state, check `{ ...stored, [key]: value }` against the manifest's state schema (`invalid-prop` at `/value`), write it, then render that state. When the store has `putStateIf` (§7.4), the raw stored state is read once, passed to `loadPlacement` as `state`, and expected by `putStateIf`; on `false` the host re-reads it, re-applies the load's check, migrate and reset rules, overlays the one key, re-checks the schema and tries again, at most four attempts in all, then returns `version-conflict` at `/state` and raises `intent-refused` (`conflict`). The uncontended path is one state read and one write, as with `putState`, which a store without the method still gets.
- **Steps (`handleIntent`), `action`.** H4 `authorize(intent, viewer, context)`: only `true` passes, and a throw or rejection is `refused` (reason `"Not allowed"`). H5 `pending`, rendered and published only when `publish` is supplied. H6 `await dispatch(intent, viewer, context)` returning `{ ok: true, value? } | { ok: false, reason? }`: a throw becomes `failed` with the fixed reason `"The action failed"`, and `value` is kept only when the action declares a `result` schema it fits (else `failed`, `"Invalid result"`). H7 record under `resultKey ?? name`, keeping at most 64 entries by evicting the oldest settled ones; with all 64 pending the call is `limit-exceeded` at `/actions` before `authorize`. H8 re-render against the latest frame. H9 return `{ served, actions, patch? }`. A failed re-render after a recorded outcome or refusal returns `{ ok: false, errors, actions }`, so the host stores `actions` while its `served` frame stays unchanged; failures before any status is recorded carry no `actions`.
- **Delivery.** `publish(rendered, actions)` receives each frame as a `Rendered` with `skipped: false`, and the statuses it was rendered with; a render that was skipped is not published. `Handled.patch` is the last render's patch when the call rendered and one was computable.
- **Intent context.** `context` (`IntentContext`) is one frozen object per call, built after the offered, confirmation and claim checks and passed to both `authorize` and `dispatch`: `{ origin, placementId, scope, package: { id, version, hash }, resultKey?, idempotencyKey? }`. Every field is read from the host's `served` record and the origin the offered check accepted, never from the posted intent; it is information for the policy, not a grant. `resultKey` is the key the tree offered, present for an action. `idempotencyKey`, present when the origin has an `intentId`, is the lowercase hex SHA-256 of the canonical JSON (§7.3) of `[placementId, scope, package.hash, origin.nodeId, origin.event, origin.intentId]` (vectors in `conformance/hash/idempotency-keys.json`). It holds no viewer and no arguments: an app whose scope is shared between viewers binds it to its own subject. A forged `intentId` changes only the poster's own key. A callback that takes two arguments still works.
- **Steps (`handleIntent`), handles.** H4a After H7a and the `admit` load, immediately before H4, an action whose capability `args` declare a handle form at any depth calls `verifyHandle(handle, viewer, context)` once for each handle value in its arguments, in argument order, with the same context `authorize` gets. Anything but `true`, a throw included, raises `intent-refused` (`handle`) and records `refused` (reason `"Not allowed"`); neither `authorize` nor `dispatch` runs. Without `verifyHandle`, such an action is refused the same way: the boundary fails closed. Other actions and `setState`, which cannot hold a handle (§5), never call it.
- **Steps (`handleIntent`), busy and timeout.** H7a After the H7 limit check and before the `admit` load and `authorize`, an action whose key holds a `pending` entry in the `actions` passed in raises `intent-refused` (`busy`) and returns `{ ok: true, value: { served, actions } }` as passed in; the pending entry is not touched and nothing is dispatched. It is read from the host's own `actions`, never the post. H6 With `dispatchTimeoutMs` (a positive integer up to 2,147,483,647; another value is `invalid-prop` at `/dispatchTimeoutMs` before H1), a dispatch not settled by then is recorded `failed` with reason `"The action timed out"` and raises `action-failed` with `error: "TimeoutError"`, and the call re-renders and returns. The operation is not cancelled: its late result is ignored, so it must be idempotent. The timer is cleared when `dispatch` settles first; without the option no timer is set.
- **Repeats.** A refusal that leaves the recorded statuses as they were (the same crafted or forbidden action sent again) returns `served` without a store read, source read or render. Without `claimIntent` (H2b), nothing guards against the same action arriving twice: `dispatch` must tolerate it.
- **Events.** `onEvent` receives frozen `HostEvent`s: `render-skipped`, `render-shared`, `state-reset`, `state-migrated`, `source-failed`, `source-pending` (a source answered `pending`; `render-failed` follows when it does not declare the variant), `tree-rejected`, `load-failed` and `render-failed`, and from `handleIntent` `intent-refused` (reason `stale`, `not-offered`, `unconfirmed`, `duplicate`, `busy`, `handle`, `unauthorized`, `invalid-state`, `limit` or `conflict`), `action-failed` and `publish-failed`, and from `createSession` `session-unrevivable`, carrying ids, kinds, reasons and `LiveframeError`s, never source data, so never a handle token. Widget exception text is excluded from render failure results and events by default. `runOptions.debug: true` allows bounded untrusted exception text in both and can expose render inputs. Without that option, `renderPlacement` strips `debug` from runner errors even if the runner returns it. A handler's throw or rejection is contained, and nothing is built without one. The set may grow in a minor release.
- **`dependents`.** `dependents(placements, { source, params? })` takes `{ placementId, bound }` entries (`Served.bound`) and returns the ids, in input order and once each, of the placements with a bound call to `source` (and, when `params` is given, with params equal by canonical JSON). It is a pure, linear scan: the host calls it when a source changes (after an action settles, on its own bus) and re-renders the ids it returns. Widgets coordinate only through capabilities the host resolves and dispatches; there is no widget-to-widget channel and no subscription registry.
- **`linked`.** `linked(placements, { placementId })` takes `{ id, bind? }` entries (placement records) and returns the ids, in input order and once each, of the placements whose `bind` reads `placementId`'s state (§7.4). It is a pure, linear scan like `dependents`: after a state write to a placement the host re-renders the ids it returns. `renderKey` covers the resolved params, so a reader whose bound value did not change is skipped. The link is the host's record: a widget cannot declare or change one, and the browser holds none.
- **What stays the host's.** Transport, sessions and viewer identity; serialising calls per placement and scope, because a stateless function cannot tell two callers holding the same stale `Served` apart (a store with `putStateIf` makes concurrent `setState` writes safe, but not the `served` frames and `actions` the host keeps; `createSession` serialises those through a `ServedStore`); de-duplicating reads across placements (`renderPlacements` hands them to `resolve` in one call, not de-duplicated); caching beyond `renderKey`; approval and tenancy.

**Rationale**

Every adopter of the old helpers re-implemented the same sequence, and swapping two of its steps breaks a law without failing a test. Fixing the order in one function removes that, while keeping the state with the host is what keeps the library free of lifetimes, eviction and memory growth.

## 8. Interaction (Synapta's three tiers)

**Rules**

1. **One host intent per event.** An event offers either one local write (`setLocal`), one navigation (`navigate`), or one host intent (`setState` or `action`) with optional renderer-applied `local` writes that never reach the host.
2. **The app re-checks every intent.**
3. **State is owned by the app.**

**Contract and examples**

| Tier | Example | Where it runs | Round trip | Author writes |
|---|---|---|---|---|
| **1. Local** | Open a menu, hover, type in a field, switch a tab that needs no new data, expand a row | Inside the primitive's React implementation | None | Nothing |
| **2. Declared state** | Change a filter, load the next page, select a row that changes what is shown | The app re-runs the widget with new `state`; the renderer reconciles the new tree by id | One, to where widgets run | `state.set(key, value?)` |
| **3. Action** | Claim a task, run a command, save a record | The app's dispatcher: authorises as the viewer, confirms per its policy, executes | One, to the app | `action(name, args)` |

**Action results (tier 3 feedback).** The host reports the status of recent actions to the widget as the input `actions: Record<string, ActionStatus>`, so "Saving…" and "Failed: name taken" are drawn by the widget instead of improvised by each host:

```ts
type ActionStatus = {
  status: "pending" | "ok" | "failed" | "refused"; // refused: the offered-intent check or authorisation rejected the intent
  action?: string;  // the manifest action; required when the key is not an action name
  reason?: string;  // display text, at most 500 characters
  value?: Json;     // only with "ok"; matches the action's capability `result`
  at?: string;      // opaque host text, at most 64 characters
};
```

`handleIntent` (§7.7) writes these entries in the order below. The key is the action name, or the `resultKey` an intent carries (`action("tasks.claim", { id }, { resultKey: "claim:" + id })`, a literal in the tree) when one action runs for many rows. At most 64 entries, keys of at most 128 characters. The host writes `pending`, dispatches as the viewer, writes the outcome, and re-renders each time; it decides when an entry expires by omitting it. The library has no timers or history. `actions` is validated before the widget runs (`invalid-prop` at `/actions/<key>`), so a host bug cannot hand widget code an arbitrary shape. A result grants nothing and is not an intent: it only changes what the widget draws.

**Local state and bindings (between tiers 1 and 2).** Interactions that span nodes but need no data (a live filter over rows already in the tree, a disclosure that opens a sibling) cost no round trip, and no widget code runs in the browser. The manifest declares `local` and `initialLocal` (§7.1); the tree carries data the renderer evaluates:

```ts
type LocalOp = "set" | "add" | "remove" | "toggle";                              // absent ⇒ "set"
type LocalIntent = { type: "setLocal"; key: string; value?: Json; op?: LocalOp };  // value absent ⇒ the event's value
type LocalWrite = { key: string; value?: Json; until?: "revision"; op?: LocalOp };
// on UiNode:  when?: Expr;  bind?: Record<string, Expr>;
```

- **`setLocal`** is offered in `events` like `setState` and follows its fill rules (`key` names a `local` property, `unknown-name` otherwise; a scalar event fills a scalar property; a literal `value` must satisfy the property). The renderer applies it and it never reaches `onIntent`, never asks for confirmation, and is never sent anywhere. `checkOffered` rejects it (`invalid-prop` at `/type`): no host dispatches it (law 4). Local state belongs to one mounted surface, starts at `initialLocal`, and resets when the surface or the validator changes. A widget that wants the host to know a value commits it with a `setState` event.
- **Compound local writes on a host intent.** A `setState` or `action` intent may carry `local` (1 to 4 `LocalWrite` entries) to update local state alongside raising the host intent (for example, `local.set("saving", true, { until: "revision" })` on a save button). Each entry names a `local` property (`unknown-name` otherwise) and either gives a `value` satisfying that property or omits `value` to take the event's scalar value. On `emit`, confirmation (`confirm`) runs before any write is applied; cancelled, dropped or unmounted confirmations write nothing. All entries are validated against `manifest.local` before mutating local state (any failure throws and raises nothing), applied in array order as one local update, and stripped before `onIntent` (`checkOffered` rejects a posted `local` field with `invalid-prop` at `/local`). A write with `until: "revision"` is undone when the surface next accepts a revision of the same `surfaceId` (unless a later write without `until: "revision"` superseded it); rejected or stale arrivals do not undo it.
- **One member of a local array.** `setLocal` and a `LocalWrite` take `op`. `set`, or no `op`, writes the whole key as above; `add`, `remove` and `toggle` change one member of a local array, and their `value` (or, without one, the event's scalar) is that member. Each is `invalid-prop`: an `op` outside the four (at `/op`); an `op` other than `set` on a key that is not a local array (at `/op`); a member that does not satisfy the array's items, or no `value` and no carried scalar that fits them (at `/value`). An array carry fills only `set`, as below.
- **How a membership write applies.** The renderer resolves each write to the key's next whole array, acting on what an earlier write in the same list left: `add` appends a missing member and `remove` drops a present one, and either changes nothing (and notifies no one) otherwise; `toggle` does whichever applies. The next array is checked against the local schema like any write, so an `add` past `maxItems` throws and reports `emit-rejected` (`invalid-local`) with nothing written and nothing raised. `until: "revision"` restores the whole array held before the write. Like every local write, it never reaches the host.
- **Intent values read from local state (`fromLocal`).** An `action` intent may carry `fromLocal: Record<string, string>` (1 to 16 entries mapping action argument names to `local` keys, `limit-exceeded` at `/fromLocal` past 16, `invalid-prop` at `/fromLocal` when empty), and a `setState` intent without `value` may carry `fromLocal: string` (mutually exclusive with `value`, `invalid-prop` at `/fromLocal` when both are present). On `render()` and arrival, each named local key must exist in `manifest.local` (`unknown-name` at `/fromLocal/<arg>` or `/fromLocal`), each named action argument must exist in the capability's `args` schema (`invalid-prop` at `/fromLocal/<arg>`), each local property must fit the target under the scalar fit rule (`integer` fits `number`; a nullable local property requires a nullable target; `invalid-prop` otherwise), and no action argument may be filled twice across literal `args`, `bind`, `bindAll` and `fromLocal` (`invalid-prop` at `/fromLocal/<arg>`). Required action arguments supplied by `fromLocal` are omitted from literal `args`.
- **A local array is read whole.** `fromLocal` may name a local array for an array target whose items take its items under the scalar fit rule (`invalid-prop` otherwise). Bounds and uniqueness are checked on the completed value, by the host against the capability or state schema.

  On `emit` (after any compound `local` writes on the same intent apply), `complete()` fills each `fromLocal` target from the surface's current local state and strips `fromLocal`. On the host, `checkOffered` rejects any posted `fromLocal` field (`invalid-prop` at `/fromLocal`), reproduces the candidate with the posted values in the `fromLocal` positions (requiring identical values when two arguments read the same local key), and validates the filled intent against the capability `args` or manifest `state` schema (law 4).
- **`when`** renders the node only when the expression is true; a hidden node is not mounted and its parent omits it. **`bind`** names props whose value the expression supplies at render; `props` stays the static, complete fallback, so a consumer that does not evaluate bindings sees a valid tree. Nothing else is bindable: not `variant`, a style prop, an event, or a `refProps` prop.
- **Expressions** are the template language's (§7.6) restricted to an operator allow-list (`$path`, `$lit`, `$omit`, `$has`, comparison, `$and`, `$or`, `$not`, `$cond`, `$coalesce`, `$len`, `$concat`, `$text`, `$lower`, `$contains`, `$slice`, arithmetic, `$round`, `$get`, `$at`: no iteration, binding or collection builders) with three roots: `local`, `self` (the node's own `props`) and `shown` (below). An expression can therefore read only what the widget put in the tree and the surface's local state. Per expression at most 16 levels and 64 nodes, per node at most 16 `bind` entries, per tree at most 10,000 expression nodes.
- **Case.** `$contains` and `$eq` compare exactly. `$lower` (§7.6) lowers each side first, so `{ "$contains": [{ "$lower": { "$path": "self.title" } }, { "$lower": { "$path": "local.q" } }] }` is a filter that ignores case. Under the renderer's fuel of 256 steps, that filter fits a title of about 1,000 ASCII or 440 other code units; a longer one exhausts the fuel and the node draws its fallback, as for any faulting expression. A validator that predates `$lower` rejects it as an unknown operator (`invalid-prop`).
- **A list can know how many rows it draws.** `shown` is an integer, at least 0: the number of the node's siblings (its parent's direct children) that carry a `when`, whose `when` is true without a fault, and that do not read `shown` themselves. A node that reads `shown` is evaluated after its siblings and is never counted, so an empty row (`when: { $eq: [{ $path: "shown" }, 0] }`) and a count (`bind: { text: { $text: { $path: "shown" } } }`) can share a parent with no cycle, and evaluation takes at most one extra pass over the readers. The root reads 0. `shown` has no properties (`shown.n` is `unknown-name`) and exists only in `when` and `bind`: a template's props, `$if`, `$let` and `$embed` cannot read it. A validator that predates it rejects it (`unknown-name`).
- **Checked on arrival and in `render()`:** every expression is well formed and inside those bounds; `local.<key>` and `self.<prop>` exist and `shown` is read bare; a local array reads as an array (`$contains` tests membership, `$len` counts members, `$at` indexes them), and reading one where a scalar is required is `invalid-prop` at the expression; `when` is a boolean; each `bind` target is a bindable prop the inferred type fits (the template type-fit rule, §7.6). A node referenced by a `refProps` prop may not carry a `when` or sit under one, and a parent's child-count bounds hold with every `when` child present (maximum) and absent (minimum). The renderer re-validates each bound value against the prop schema before an implementation sees it; a failure draws the node's fallback and is reported, never a stale value.
- **TSX:** `local("q")`, `self("title")`, `shown()`, `local.set("q")`, `local.set("saving", true, { until: "revision" })`, `local.add("expanded", id)`, `local.remove(...)` and `local.toggle(...)` (the same options), `{ local: [...], fromLocal: ... }` on `action(...)` and `state.set(...)`, the `when` and `bind` attributes and `ex` (one builder per allowed operator): `<Row when={ex.contains(r.title, local("q"))} />`.
- **Element JSON (§7.2)** carries `when`, `bind` and local intents as written, checked against the `local` the caller supplied to `ephemeralManifest`. A shell `streamElements` draws carries its own `when` and `bind`. The tree bound of 10,000 expression nodes stops a build like its byte budget: `render()`, `renderElements` and `streamElements` report it once as `limit-exceeded` and build nothing past it.
- **Templates (§7.6)** copy `when` and `bind` verbatim and check them against the manifest at install; `{ "$embed": Expr }` inside them is replaced by the template value as a literal during expansion, so a row's title can sit in a browser-time test.

**Navigation (renderer-delivered).** A widget can offer a link, a row or a menu item that changes the app's route, with no round trip and no router code in the library:

```ts
type NavigateIntent = { type: "navigate"; to: string };  // to: 1 to 2,048 characters
```

- **Who performs it.** The renderer hands `to` and the event's `IntentOrigin` to the app's `onNavigate(to, origin)` (§11); the app's router performs it. A navigation is data, not a fourth host tier: it never reaches `onIntent`, never asks for confirmation, is never held by the emit queue or delayed by an event's rate, and is never sent to a host. `checkOffered` rejects a posted `navigate`, and a posted intent against an event offered as `navigate` (`invalid-prop` at `/type`), so `handleIntent` never authorises or dispatches one (law 4). Rule 1 holds: an event that navigates offers nothing else.
- **Where it may go.** The app declares the rule at `capabilities.navigation` (§7.1), and a widget opts in with `navigate: true` in its manifest. Absent either, no widget navigates. On `render()` and arrival, `to` must pass the rule with `checkUrl` and, under `compileValidator({ urlHosts })`, the deployment's narrowing; a widget can therefore reach only targets the app allows, and never names a host the app did not list (`invalid-prop` at `/to`, with the rule's expected text). The rule is compiled once per validator.
- **Rejected forms.** A `navigate` in a tree whose manifest did not opt in is `invalid-prop` at the intent's `/type`; a missing, non-string, empty or over-long `to` is `invalid-prop` at `/to`; any other field (`value`, `local`, `bind`, `bindAll`, `fromLocal`, `args`) is `invalid-prop` at that field. `to` is static: the server knows the row when it renders, so a target computed in the browser from a carried value is not offered.
- **Authoring.** TSX: `navigate(to)` returns `{ type: "navigate", to }` and throws `TypeError` for a non-string, empty or over-long `to`: ``<Row onPress={navigate(`/tasks/${task.id}`)} />``. Element JSON takes the literal form, with `ephemeralManifest({ …, navigate: true })` and capabilities that declare the rule. In a template `to` is an expression yielding a string, evaluated at expansion; the expanded tree is checked like any other.

- If a primitive needs two behaviours, it gets two events.
- **Keyboard shortcuts raise a node's own event.** A chord a node declares in `keys` (§9) raises that node's event through the same `emit` a click calls, so the origin, `intentId`, confirmation, the emit queue, event rates and `checkOffered` are exactly a click's; a shortcut whose event is `setLocal` or `navigate` stays in the browser as a click's would. The surface owns dispatch, scope and conflicts (§11), and the library adds no page-level keymap.
- **Several values can commit together.** `action("escalate", { id }, { bindAll: true })` merges an object event into the literal args and removes `bindAll`.

  `bind` and `bindAll` are mutually exclusive; `bind` requires a scalar, array or selection event, `bindAll` an object event. An object event's array property fills an array argument whose items take its items, under the array fit rule below.

  Literal/event key overlap is `invalid-prop` at the literal arg.

  The event schema must structurally fit the action's argument schema minus literal args: every event property exists in the target, every remaining required target property is required by the event, and scalar types match (except `integer` fits `number`).

  Nullable event properties require nullable targets.

  Bounds and enums are checked on the filled value by Preview and the host, not compared at build time.

  Implicit object `setState` replaces the entire object key under the same fit rule.
- **An event can carry a bounded list.** An array-carrying event fills an array action argument through `bind`, an array `state` key through implicit `setState`, or a local array through implicit `setLocal` or a `local` write with no `value` and `op` `set`, when the target is an array whose items take the carried scalar under the scalar fit rule (`integer` items fit `number` items; nullable items need nullable target items).
- **How an array carry is checked.** The local array's own bounds, `uniqueItems` included, are checked on the value at `emit` (`emit-rejected`, `invalid-local`), and the renderer stores a copy of the carried array. `bindAll` on an array event is `invalid-prop` at `/bindAll`: an array has no named keys to merge. An array carry into a scalar key, or into a membership write, is `invalid-prop` at `/value`. `emit` checks the value against the carry (length and item bounds), and an object carry's array properties against theirs; Preview and the host check the filled value against the carry and the target's own `minItems`, `maxItems` and item bounds.
- **An event can carry a selection.** A selection event fills only a target in selection form (§5) whose `keys` items take its items under the scalar fit rule: an action argument through `bind`, a state key through implicit `setState`, and a local selection through implicit `setLocal` or a `local` write with no `value` and `op` `set`, written whole. `fromLocal` sends a held local selection to an argument or state key in selection form under the same rule.
- **Where a selection does not fit.** Any other target, a plain array included, is `invalid-prop` (at `/bind` or `/value`); `bindAll` is `invalid-prop` at `/bindAll`, and a membership `op` on a local selection is `invalid-prop` at `/op`. `emit` checks the value against the selection schema (`emit-rejected`, `invalid-value`: a `mode` outside the two, a repeated key, more than `maxItems` keys), and the host re-checks it against the capability or state schema.
- **An event can carry a file handle.** A `{ handle: "file" }` event fills only a `file` handle form, through `bind` into an action argument; `state` and `local` hold no handle (§5), so `setState` and `setLocal` cannot take it, and `bindAll` is `invalid-prop` at `/bindAll`. `emit` checks the value is a handle of a kept file resource (`emit-rejected`, `invalid-value`). A handle in an intent is the viewer's word, whether the widget wrote it or the browser filled it: the host trusts it only after the app's `verifyHandle` (§7.7 H4a).
- **A row reads its selected state** with `{ "$ne": [{ "$contains": [{ "$path": "local.picked.keys" }, id] }, { "$eq": [{ "$path": "local.picked.mode" }, "exclude"] }] }`.
- **Inputs are local until they commit.** A `textField` keeps its value locally (tier 1). Its `onCommit` (Enter, blur, or a debounce the definition declares) carries the value as `setState`. To act on a typed value directly, an action intent names the argument the event's value fills: `action("tasks.escalate", { id }, { bind: "reason" })`. The validator checks that the event's `carries` type matches that argument's schema, and the app re-checks the filled arguments on dispatch. Numeric `bind` and implicit `setState` values use the same compatibility rule: `number` fills only `number`, while `integer` fills `integer` or `number`. The host checks `minimum` and `maximum` on the filled value.
- **Origin and offered intent check.** The root export provides `IntentOrigin = { surfaceId, revision, nodeId, event, intentId?, confirmed? }` and `checkOffered(tree, origin, intent, validator): Result<void>`.

  `intentId` is minted by the surface core for each emit: 16 to 64 characters of `[A-Za-z0-9_-]`, one per user act. `/react` and `/dom` take it from `crypto.getRandomValues` (22 characters); a bare core uses `Math.random`, which is not unpredictable, unless the app passes its own source. `confirmed: true` is set by the renderer only after the confirmation hook approved; it is a claim, not proof, and the host's `authorize` decides. A forged post can set either field; neither grants anything.

  Use the host's served tree and compiled validator.

  Wrong surface/revision is `version-conflict` at `/origin/surfaceId` or `/origin/revision`; a present `intentId` off its grammar is `invalid-prop` at `/origin/intentId`, and a present `confirmed` other than `true` is `invalid-prop` at `/origin/confirmed`; an unknown node is `not-found` at `/origin/nodeId`; an absent event is `undeclared-event` at `/origin/event`. An origin without `intentId` or `confirmed` (a preview session's, or the MCP `set_state` tool's) still passes.

  Completion must reproduce the candidate exactly, preserving type, state key, action name and literal arguments; only the `bind` argument, declared `bindAll` keys, `fromLocal` positions or implicit state value can be filled.

  Mismatches and schema failures are `invalid-prop` at the offending field.

  A drop is checked against the served tree too: when the origin event is the node's `drop.event` and the offered intent forwards the event's value (`bind`, `bindAll` or a value-less `setState`), the value must equal the `drag.value` of a node in the served tree whose `drag.type` the target accepts, else `invalid-prop` at the value's pointer. The host cannot evaluate `when`, so a gated source counts; the surface core accepts only rendered sources (§11). The first drop checked against a served tree builds one payload index from its accepted record, which later checks reuse.

  A reorder is checked against the served tree as well: when the origin event has the reorder role (§5) and the offered intent forwards its value, `moved` must be the key of a direct child of the origin node in the served tree, and `before` `""` or the key of a different direct child, else `invalid-prop` at the value's pointer. A gated child counts; the surface core accepts only rendered children (§11).

  Filled values satisfy both the event schema and manifest/capability schemas.

  The helper shares completion with the renderer.

  It validates and builds an id map once per immutable tree/validator pair; subsequent checks use the map without walking the tree.

  Replace tree objects instead of mutating them.

  Unknown validators fail closed.

  The explicit fourth argument is approved in `decision-logs/2026-10-28-1935-check-offered-explicit-validator.md`.
- **Confirmation is UI, authorisation is the host's.** `confirm: true` requires renderer approval to emit (§11) and the renderer's `confirmed: true` assertion to pass H2a (§7.7). A browser can forge the assertion. The host enforces any approval requirements and authorises the operation in `authorize`. `irreversible` affects presentation only.
- The intent must be declared by the widget's manifest, and its args must match the action's schema in the app's capabilities. The validator checks this on every render; the app checks it again on dispatch. Intents carry no authority.
- Widget state is persisted per placement and host scope, in the app's store (§7.4), or supplied explicitly by the host. The widget only ever receives it as input.
- **Re-runs are cacheable.** A host may skip a re-run, and the transfer, when the hash of the package (§7.3), `catalogId`, params, state, data, context and actions is unchanged; `/pack` publishes that key as `renderKey`, the SHA-256 of those inputs in canonical JSON, so inputs that differ only in key order share it. The key covers `actions` too (an absent `actions` hashes as `{}`). A widget that formats with `Intl` is cacheable only within one runtime build (§7.1).

**Rationale**

A widget is pure, so the same widget version and the same inputs always produce the same tree.

## 9. The UI tree (wire format)

**Rules**

1. Each render produces a **whole tree**.
2. A `revision` lower than the current one is ignored.

**Contract and examples**

An agent may emit element JSON (§7.2), but that document is converted on the backend; the wire format below is what a host serves and a renderer validates on arrival.

```ts
type UiTree = {
  format: "liveframe/1";
  catalogId: string;            // "acme.ui@1"
  surfaceId: string;
  revision: number;             // increases per render of this surface
  focus?: string;               // the id of the node a later revision moves focus to (§11)
  root: UiNode;
};
type UiNode = {
  id: string;                   // key path, stable across renders
  kind: string;                 // a catalog primitive
  variant?: string;
  props: Record<string, Json>;
  style?: Record<string, Json>; // declared style props only
  events?: Record<string, Intent | LocalIntent | NavigateIntent>;
  when?: Expr;                  // browser-evaluated; render only when true (§8)
  bind?: Record<string, Expr>;  // browser-evaluated prop overrides (§8)
  keys?: Record<Chord, Shortcut>;  // keyboard shortcuts, 1 to 8 (below)
  drag?: { type: string; value: string | number | boolean };  // a drag source's payload (below)
  drop?: { event: string; accepts: string[] };                 // a drop target (below)
  children?: UiNode[];
};
type Chord = string;            // [mod+|ctrl+][alt+][shift+]<key>, in that order (below)
type Shortcut = { event: string; scope?: "surface" | "node"; label?: string };  // label: 1–80 characters
type Expr = Json;               // a tree expression (§8); data the renderer evaluates
type LocalOp = "set" | "add" | "remove" | "toggle";  // absent ⇒ "set"; the others change one member of a local array (§8)
type LocalIntent = { type: "setLocal"; key: string; value?: Json; op?: LocalOp };  // applied by the renderer (§8)
type NavigateIntent = { type: "navigate"; to: string };  // delivered to the app's `onNavigate` (§8); 1–2,048 characters
type LocalWrite = { key: string; value?: Json; until?: "revision"; op?: LocalOp };
type Intent =
  | { type: "setState"; key: string; value?: Json; fromLocal?: string; local?: LocalWrite[] }   // value and fromLocal are exclusive; both absent ⇒ the event's value
  | { type: "action"; name: string; args: Record<string, Json>; bind?: string; bindAll?: true; fromLocal?: Record<string, string>; resultKey?: string; local?: LocalWrite[] }; // bind and bindAll are exclusive; resultKey names the key the host reports the status under (§8)
```

- `focus` names one node of the tree that is always rendered: it exists, and neither it nor an ancestor carries a `when`, as for a `refProps` target. It is a tree field, not a prop: in TSX and element JSON the author sets `focus` (a boolean) on one element, and in a template a boolean template value; `render()` puts that node's id on the tree. A second marked element is `duplicate-key` at its `focus`, a marked fragment, a non-boolean mark and a mark on a gated node are `invalid-prop`. `focus` is reserved like `when` and `bind`: `liveframe gen` refuses a catalog prop of that name. A streamed partial tree carries no mark; the finished tree does.
- `keys` declares keyboard shortcuts as data. Each chord is written `[mod+|ctrl+][alt+][shift+]<key>`, modifiers in that order only, so one chord has one spelling. `mod` is Command on Apple platforms and Control elsewhere; `ctrl` is Control everywhere; there is no `meta` and no key sequence. `<key>` is one of `a`–`z`, `0`–`9`, `f1`–`f12`, `enter`, `escape`, `space`, `backspace`, `delete`, `home`, `end`, `pageup`, `pagedown`, `up`, `down`, `left`, `right`, or the punctuation `,` `.` `/` `;` `'` `[` `]` `-` `=` `` ` `` `\`, which takes no `shift` (shift changes the character a layout gives it). `tab` is not a key: focus order is the user's.
- Each `keys` entry names one of the node's own events (`event`) whose definition carries nothing, so a key raises exactly what a click would and holds no intent of its own; it may be any intent type, `setLocal` and `navigate` included. `scope` is `"surface"` (the default: the chord works with focus anywhere in the surface) or `"node"` (only while focus is in the node). `label` names the command for a shortcut sheet. `keys` is reserved like `when`, `bind` and `focus`, and checked as §10 says. In TSX and element JSON it is an element field (`keys={{ "mod+s": { event: "onPress" } }}`); in a template it is literal data.
- `drag` makes a node a drag source; only a `draggable` kind (§5) may carry it. `type` is a name (`^[a-z][A-Za-z0-9-]*$`, at most 64 characters) and `value` a string of at most 256 characters, a finite number or a boolean. `drag` is static: `bind` cannot set it, so the host sees every payload the tree offers. In a template `type` is literal and `value` a template value, so each row of a list offers its own.
- `drop` makes a node a drop target: `event` names one of the node's own events whose definition has the drop role (§5), and `accepts` lists 1 to 8 distinct payload types. A drop raises that event with the payload of a source of an accepted type, and nothing else (§8, §11). `drag` and `drop` are reserved like `keys`, and checked as §10 says.
- A node of the catalog's slot kind (§5) is a **slot node**: its `name` prop names a place in the layout, and the host decides what fills it (§11). Names are unique in one tree, and a tree holds at most 32 slot nodes (§10); a gated slot node counts. `slotNames(tree, catalog)` from the root export lists the names of a tree the validator accepted, in document order (pre-order, children in order). Element JSON may not name the slot kind (§7.2): an ephemeral surface has no placements to fill it with.
- `when`, `bind`, `focus`, `keys`, `drag`, `drop`, `setLocal`, a local write's `op`, `navigate`, and `local` and `fromLocal` on host intents are optional fields of `liveframe/1`. A renderer or validator that predates them fails closed (it rejects unknown node and intent fields), never ignores them. `Intent` is what a host can dispatch (`setState` and `action`, with `local` and `fromLocal` stripped on completion); `LocalIntent` and `NavigateIntent` are the renderer's own (`TreeIntent` is all three).
- An intent travels to the host with its `IntentOrigin` (§8): `{ surfaceId, revision, nodeId, event }`, the `intentId` the surface core minted for the emit and, after an approved confirmation, `confirmed: true`. The origin is transport data, not part of the tree, and no stored document holds one.
- A handle (§5) travels as an ordinary JSON value: `{ "$handle": "<token>", "of": "<resource name>" }`, in a prop whose definition declares the `handle` form, or in an action's arguments where the capability declares one. The value is closed: exactly those two members, a token of 1 to 512 characters. A tree carries the token, never a row; rows reach an implementation only through a validated read (§11).
- Whole-tree transport remains valid. Hosts may instead transport `liveframe/tree-patch/1` against a previously validated tree. The renderer still receives a whole tree and reconciles by `id`, so unchanged nodes keep their DOM and local state.

- Optional patches follow the approved design in `decision-logs/2026-10-30-1928-tree-patch-format.md`.
- `@arnilo/liveframe-a2ui` converts an A2UI v0.9/v0.9.1 document to element JSON through an app-supplied mapping (§13). Its output is validated like any element JSON.

**Rationale**

The format is deliberately minimal. Nothing in the model needs more.

### 9.1 Optional tree patches

**Rules**

1. Application is atomic: failures expose no partial result.
2. Application is structural only.
3. The host validates the complete result before accepting its revision, serving it or using it for dispatch checks; the renderer independently validates arrivals.

**Contract and examples**

```ts
type TreePatch = {
  readonly format: "liveframe/tree-patch/1";
  readonly catalogId: string;
  readonly surfaceId: string;
  readonly base: number;
  readonly revision: number;
  readonly focus?: string | null;  // omitted keeps the base's mark; a node id sets it; null clears it
  readonly ops: readonly PatchOp[];
};
type PatchOp =
  | { readonly op: "set"; readonly id: string; readonly kind: string;
      readonly variant?: string; readonly props: Readonly<Record<string, Json>>;
      readonly style?: Readonly<Record<string, Json>>;
      readonly events?: Readonly<Record<string, Intent | LocalIntent>>;
      readonly when?: Json; readonly bind?: Readonly<Record<string, Json>> }
  | { readonly op: "insert"; readonly parent: string; readonly index: number; readonly node: UiNode }
  | { readonly op: "insert"; readonly parent: string; readonly index: number; readonly nodes: readonly UiNode[] }
  | { readonly op: "remove"; readonly id: string }
  | { readonly op: "move"; readonly id: string; readonly index: number }
  | { readonly op: "prop"; readonly id: string; readonly path: string; readonly value?: Json }
  | { readonly op: "splice"; readonly id: string; readonly path: string;
      readonly index: number; readonly remove: number; readonly items?: readonly Json[] };
```

`validateTreePatch(patch: unknown): Result<TreePatch>` checks closed document and operation shapes, JSON values and `revision > base`. Revisions and indexes are nonnegative safe integers; revision gaps are allowed. Node fields, ids and intents follow the UI-tree constraints. The published schema checks standalone shape; sibling-number comparison is an additional validator check.

`applyPatch(base: UiTree, patch: unknown): Result<UiTree>` takes a previously validated base. It checks patch shape first, then identity, then applies operations in order against the preceding result. Wrong surface or base revision is `stale-patch` at `/surfaceId` or `/base`; catalog mismatch is `invalid-document` at `/catalogId`. Hosts must assign unique content to each catalog/surface/revision identity; there is no base hash.

- `set` replaces the complete kind/variant/props/style/events/when/bind payload; omitted optional fields are deleted. It preserves id and children exactly and may target the root.
- `insert` inserts a complete subtree before the current child at `index`; zero through child count is allowed, including append. Absent children count as zero. Subtree ids must follow the destination key path; application never rewrites them.
- `insert` with `nodes` (at least one) in place of `node` inserts them in order from `index`, as consecutive single inserts would.
- `prop` sets the value at `path`, or deletes it when `value` is absent. `path` is a JSON Pointer (RFC 6901) of 1 to 8 segments inside the node's `props`; every segment but the last must name an existing object member or array item. On an object the last may name a new member; on an array it must name an existing item, and an item is removed only by `splice`.
- `splice` removes `remove` items of the array at `path` from `index` and inserts `items` there. `index` runs from zero through the length, and `index + remove` may not pass it.
- A pointer segment `__proto__`, `constructor` or `prototype`, a pointer that does not resolve, a `splice` of a non-array and an index or count outside the array are `invalid-document` at the op's `/path`, `/index` or `/remove`. A fine operation is structural: the result is validated as any other (rule 3), so it cannot bypass the prop's schema.
- `remove` deletes a non-root subtree and its descendants. Removing the last child omits the parent's children field.
- `move` reorders a non-root child within its current parent. Its final index is measured after detachment, from zero through the remaining child count. Moving to the same position is valid. Parent changes require remove plus insert with new ids.

Missing targets or parents are `not-found` at the op's `/id` or `/parent`. Malformed patches, non-increasing revisions, out-of-range indexes and root removal/move are `invalid-document`. An addressed ambiguous duplicate target is `duplicate-key`; other duplicate ids and catalog-specific checks are rejected by subsequent whole-tree validation. Errors point into the patch, except failures from whole-tree validation, which point into its result.

Success returns a new tree envelope retaining format/catalog/surface with the new revision and the focus mark the patch's `focus` gives; empty ops retain the root. `diffTrees` emits `focus` only when the mark changed, `null` when it was removed. Changed nodes and ancestors are copied, and untouched subtrees retain reference identity. Application neither mutates nor freezes caller objects. Hosts must keep served trees and nested values immutable while in use.

`diffTrees(prev: UiTree, next: UiTree, options?: { fine?: boolean }): Result<TreePatch>` takes previously validated, immutable trees with matching catalog/surface and increasing revisions. Mismatches, non-increasing revisions, or explicit empty children anywhere in either input return `invalid-document` for unchanged whole-tree fallback. Other valid whole-tree representations remain accepted by whole-tree validation. Every successful diff round-trips exactly through `applyPatch`. With `{ fine: true }` as a third argument, a node whose props alone changed gets `prop` and `splice` operations instead of `set` when they are smaller as JSON: an array is spliced over the single run between its equal prefix and suffix, and a run of one container in place of one of the same shape is entered instead. Adjacent inserted children become one `insert` of `nodes`. Without the option the output is unchanged; a client older than 0.5.0 rejects the fine operations, so a host sends them only on opt-in (`HostWiring.finePatches`, §7.7 R10).

Diffing compares JSON objects independent of property insertion order and arrays in order. Walk retained parents in next-tree preorder: set changed own fields, remove absent children in reverse sibling order, then scan next children left to right, inserting absent subtrees or moving retained children to their next index and recursing. Emit no descendant ops beneath inserted or removed subtrees. Parent changes carry new key-path ids. Avoid redundant sets/moves; no minimal-edit or linear sibling-reorder guarantee is made. Identical logical inputs produce byte-identical canonical JSON.

  On any failure retain the last accepted tree and request a whole tree. `checkOffered` still checks the accepted revision; superseded origins fail as `version-conflict`. There is no renderer patch prop. `streamElements` writes its own patches from what it knows of its taken trees (§7.2), the new children of a node in one `insert` of `nodes`; they round-trip through `applyPatch` like a diff's but need not be byte-identical to one. `diffTrees` stays valid for every other producer.

`validatePatched(base: UiTree, patch: unknown, validator: CompiledValidator, options?: ValidateTreeOptions): Result<UiTree>` returns what `applyPatch` followed by `validator.validateTree(result, options)` returns, errors included. When this library copy's validator accepted `base` (§10) and its nodes, bytes and depth fit `options.limits`, it checks only the nodes the patch touches and updates the whole-tree budgets by difference, and the result is known to that validator as well, so a surface core does not walk it again. Otherwise it validates the whole result. Every error comes from the whole walk: the incremental path only decides that a result is accepted.

The accepted result takes over the base's node index and id sets and changes them for what the patch removed and added, so accepting a patch costs work that grows with the patch, not with the tree. A base used again rebuilds its own with one walk and gives the same answers, so a second patch of the same base is checked the same way. A rejected patch leaves the base's as they were. `applyPatch` carries the index the same way, so a chain of applies indexes the tree once.

**Rationale**

Patches contain no widget code or authority.

## 10. Validation

**Rules**

1. The validator runs on every rendered tree before it leaves the app's backend.
2. It never uses `eval` or the `Function` constructor, which content security policies and some sandboxes forbid.
3. Document validators reject foreign-realm plain objects with `invalid-document` at the offending JSON Pointer and the message "Expected a JSON value created in this realm; this object was created in another realm (parse it inside the sandbox)". Parse transported JSON in the receiving realm before validating it. Same-realm plain objects and null-prototype objects remain accepted.

**Contract and examples**

It checks:

- every `kind` exists in the catalog
- props match their schemas, and strings and arrays are bounded
- children match the definition, and each node sits under a kind its definition's `parents` lists (the root under none), and style props are declared and in range; a dimension that names a design value (`space.*`, `radius.*`, `size.*`, a breakpoint) fails when the app did not declare that name
- variants exist
- a `handle` prop (§5) holds exactly `{ $handle, of }`, a token of 1 to 512 characters and an `of` that names a resource of the form's kind which the manifest's sources and actions name; anything else is `invalid-prop` at the prop, with `expected` naming the kind, and for a resource of the wrong kind naming its kind ("a handle whose of names a declared collection resource; documents.upload is a file resource"). The check is one branch of the compiled prop check, so a kind with no handle prop pays nothing for it
- an `icon` prop (§5) names one of the catalog's `vocabulary.icons`; anything else is `invalid-prop` at the prop, with `expected` "a declared icon name" followed by up to three declared names within two edits, nearest first (`a declared icon name (nearest: check)`)
- `when` and `bind` expressions, `setLocal` intents and intent `local` writes and `fromLocal` reads are well formed, bounded and fit the manifest's `local` schema and the kind's props, and read only the `local`, `self` and `shown` roots (§8)
- a `navigate` appears only when the manifest opts in, and its `to` passes `capabilities.navigation`, narrowed by `urlHosts` (§8)
- event names are declared, `setState` keys exist in the state schema and their values match it, action names are in the manifest, action args match the action's schema in the app's capabilities, a scalar or array `bind` names a compatible argument, implicit array `setState` names a compatible key, and object `bindAll` and implicit object `setState` satisfy the structural fit rule (§8)
- ids are unique and key-derived
- a tree's `focus` names a node of the tree that is always rendered, with no `when` on it or an ancestor (§9)
- a node's `keys` holds 1 to 8 entries; each chord is in the grammar (§9) and each entry is closed, else `invalid-prop` at `/…/keys/<chord>` or below; `event` is in the node's own `events` (`undeclared-event`) and its definition carries `"none"` (`invalid-prop`: a key supplies no value). A tree holds at most 64 shortcuts (`limit-exceeded` at the 65th). Two nodes that both always render (no `when` on either or an ancestor) may not hold the same chord at scope `"surface"`: `invalid-prop` at the later entry, with `mod+x` and `ctrl+x` counted as one chord, since off Apple platforms both are Control. A gated node's chord is not a certain conflict; the surface settles any that remain on screen (§11)
- a node's `drag` is on a `draggable` kind and is closed, with a payload as §9 says, else `invalid-prop` at `/…/drag`; a node's `drop` is closed, with `accepts` 1 to 8 distinct types, and its `event` is one of the node's own events with the drop role, else `invalid-prop` at `/…/drop` or below. A tree holds at most 512 drag sources (`limit-exceeded` at the 513th). Every source whose type some drop target accepts offers a value that fits that drop event's `carries`, else `invalid-prop` at the source's `/…/drag/value`: a payload no drop could carry is a dead pairing
- slot nodes (§9) have distinct names, else `invalid-prop` at the later node's `/…/props/name`, and a tree holds at most 32 of them (`limit-exceeded` at the 33rd node). The rule runs only for a catalog with a slot kind
- limits hold: node count (default 5,000), depth (default 64), and tree size in bytes (default 1 MiB), all configurable. Tree size is the UTF-8 length of the tree's `JSON.stringify` output, counted during the walk without serialising. String bounds count code points. The runner adds a time limit (§7.5)
- with the compile option `urlHosts` (at most 64 entries in the `hosts` grammar of §5, else `invalid-document` at `/urlHosts`), every `url` rule in catalog props and the manifest's `params`, `state`, `context` and `data` schemas also requires a value with a scheme to name a listed host in the strict form. A rule's own `hosts` is intersected, never widened; `urlHosts: []` allows no value with a scheme; relative references stay governed by `relative`. The list is the deployment's (the app's), part of the validator's cache key, and absent from generated JSON Schemas

String schema checks skip `pattern` when the string falls outside its length bounds. Element JSON and template `props`, `style` and `events` sections reject the names `__proto__`, `constructor` and `prototype` at their member pointers.

Three implementations apply these rules: the arrival walk (`validateTree`), the build pass of `render()` and `renderElements`, which checks each node as it emits it, and the stream build of `streamElements`. The walk is the authority, and `src/__tests__/tree-rule-parity.test.ts` checks the other two against it, case by case.

**Accepted trees.** The arrival walk records each tree it accepts, and a successful `render()` or template build records the deeply frozen tree it returns with the same totals, by object identity and by validator, with its totals: nodes, bytes, deepest level, expression nodes, the node ids, the ids that carry `when`, the `refProps` references, the focus mark, the shortcuts, and the drag sources and drop targets. A tree so recorded is not walked again by that validator while its nodes, bytes and depth fit the limits in use (`createSurfaceCore`, `<Surface>`, `/dom` `mount`); `checkOffered` reads the record as membership, since a host may have accepted the tree under larger limits.

A copy of a tree, a tree from another realm and any validator this copy of the library did not compile are unknown, and are walked. Changing an accepted tree afterwards is a caller error: the library may keep treating it as accepted. No export writes the record and no public type shows it.

`validatePatched` (§9.1) also writes the record, for a result it accepts without a whole walk. Its incremental path runs the walk's own node checks on the nodes a patch touched: each set or inserted node in full, a node copied only to hold new children for its place and its child rules, a kept child for its place when its parent's kind changed, every new reference and each kept one whose target left or gained a `when` on it or an ancestor (the rest passed on the base and still name the same node), and the focus mark and the tree's shortcut and payload rules again, over the entries the record kept. Nodes, bytes and expression nodes are updated by exact difference; the deepest level is kept as an upper bound. It is not a fourth implementation of the rules: `src/__tests__/patched.test.ts` proves it equal to the walk over the tree-patch corpus and seeded patch streams.

**Errors.** Every validator returns `Result<T>`: `{ ok: true, value } | { ok: false, errors }`.

A failed validation returns every error it found, up to a bound (default 20), so an author or agent fixes them in one round.

Install-time APIs that have no value to return on failure throw `LiveframeFailure`, a subclass of `Error` whose `errors` is that same bounded `LiveframeError[]` and whose `message` is one `pointer: message` line per error.

`compileValidator` and `renderModule` identify a foreign catalog, capabilities document or manifest at `/catalog`, `/capabilities` or `/manifest`. Standalone install validators use pointers relative to their document. `validateTree`, `validateTreePatch`, `applyPatch`, `diffTrees` and `verifyPackage` use the same realm diagnostic; patch bases and diff inputs must already be validated, immutable trees.

`pack()`, `verifyPackage()`, `loadPlacement()` and `Runner.render()` use the same result and error bound; async operations wrap the result in a promise.

Each `LiveframeError` is `{ kind, pointer, message, expected?, nodeId?, debug? }`: `pointer` is a JSON Pointer into the document (the empty string at its root), `expected` is the rule that failed, in words an agent can act on, and `nodeId`, when present, is the key path of the UI node. `debug` is optional untrusted author text returned by request (§7.5).

The complete kind list is:

| Kind | Meaning |
|---|---|
| `invalid-document` | Malformed structure or value, including a manifest, scenario or stored record; missing scenarios point at `/scenarios`. |
| `insufficient-contrast` | A theme contrast pair violates its minimum, maximum or strict ordering; the message names roles, pair indices and measured ratios to two decimals. |
| `unknown-name` | An undeclared name. |
| `incomplete-design-system` | A missing required recipe. |
| `colour-outside-theme` | A colour outside the theme's authority. |
| `catalog-mismatch` | A different catalog identity. |
| `cyclic-extends` | A derivation cycle. |
| `forbidden-import` | An import or re-export outside relative widget modules, the SDK and library imports (§7.3), a re-export of a library, or any `require(…)`, `import.meta` or dynamic `import()` in widget code. |
| `transpile-failed` | A syntax error, with file and line in `pointer` (§7.3). |
| `hash-mismatch` | Package content differs from its declared hash, or from the hash a placement pin or a `ServedRecord` names. |
| `version-conflict` | A second hash under an existing package `(id, version)`. |
| `stale-patch` | A tree patch names a different surface or base revision. |
| `not-found` | A missing placement, package (including one a `ServedRecord` names), patch target/parent, anchor or same-tree reference target. |
| `host-element` | A host element such as a raw HTML tag. |
| `unknown-component` | A component outside the catalog. |
| `invalid-prop` | A prop or placement param that fails its schema. |
| `invalid-children` | Children that violate the definition's rules. |
| `missing-key` | A repeated sibling without a key. |
| `duplicate-key` | Duplicate sibling keys or tree-unique anchors. |
| `undeclared-event` | An event outside the definition. |
| `undeclared-action` | An action outside the manifest. |
| `function-prop` | A function used as a prop. |
| `async-render` | A component returned a promise. |
| `render-failed` | A component threw or a runner failed to load or execute a widget. |
| `limit-exceeded` | A node, depth, byte, error-collection or runner time limit was reached. |
| `not-offered` | The host did not configure the optional hook this authoring operation requires (§13). |
| `not-admitted` | The host's `admit` refused a package or library (§7.7). |

`kind` is open: a minor release may add kinds, so a consumer must handle an unknown kind by name — report it, never fail to compile or silently drop it. Removing a kind, or changing what one means, is a major change.

The validator is **compiled per catalog**: when the catalog, vocabulary, capabilities and manifest are loaded, each definition and schema becomes a closure over precomputed sets and checks, instead of schemas interpreted on every render. Its per-node checks are what `render()` calls while it builds the tree, with a deferred step for reference-bearing nodes; the same validator re-checks a whole tree on arrival. During its existing node walk, it records supplied string `refProps` and then checks them against the complete id set without traversing nodes again. A missing target is `not-found` at the referencing prop with the referring `nodeId`. Omitted optional references remain absent. The single-pass budget is recorded in `docs/model.md`, "Performance", and `decision-logs/2026-10-22-1540-typescript-runtime-render-budget.md`.

It validates every other format on install: a catalog's definitions and schema language, the vocabulary, the capabilities, a manifest against its catalog and capabilities, a theme against the vocabulary (every role present and every declared contrast minimum, maximum and strict ordering satisfied, §6.5), and a design system against the catalog and vocabulary (values typed, every declared name defined, recipes complete after the cascade, and no colour outside the theme). The library publishes a JSON Schema for every format (§13).

The root export `capabilitiesFor(capabilities, manifest): Result<Capabilities>` selects exactly the manifest's actions and referenced sources from installed documents in linear time, preserving input map order and complete entries without mutation; unknown names return bounded `unknown-name` errors at manifest pointers, and compiling with the successful subset preserves validation behaviour while allowing hosts to prune before browser transfer.

**Rationale**

The renderer re-checks every tree on arrival with the app's compiled validator (§11), so it never trusts its transport.

## 11. Renderer

**Rules**

1. **The renderer never trusts its transport.**
2. Surfaces nest only inside a slot node, through `fill`.
3. Nodes render keyed by `id`, so focus, scroll and local state survive re-renders.
4. **The surface core is framework-independent.** Everything a renderer does before it draws lives in `@arnilo/liveframe/surface`; `@arnilo/liveframe/react` and `@arnilo/liveframe/dom` only map the core's node contexts to elements.

**Contract and examples**

**The surface core**

`@arnilo/liveframe/surface` is host-API-free: it imports no framework and touches no DOM. A renderer for another framework is written on it; the library ships two adapters, React's and the plain DOM one (`/dom`, below), and no other (§14).

```ts
const core = createSurfaceCore({ catalog, validator, onIntent, confirm, domIdPrefix, onEvent, limits });
const accepted = core.accept(tree);            // Result<SurfaceSnapshot>
core.subscribe(() => draw(core.snapshot()));   // after a local-state change
const detach = core.attach();                  // mounted: a confirmed intent may still dispatch
```

- **`core.accept(input)`** re-checks every arriving tree with the `validator`, compiled from the catalog, the capabilities and the widget's manifest (§10), before reading any tree field, including `surfaceId` or `revision`, passing optional `limits` (`ValidateTreeOptions["limits"]`, read when a tree arrives so a changed `limits` applies to the next arrival without resetting the core) to `validator.validateTree`. A tree this validator already accepted (§10), whose totals fit those limits, is not walked again. If the validator's compiled facts cannot be read by this copy of the library, `accept` fails closed with `catalog-mismatch` at `/validator` and emits `arrival-rejected` without throwing.

  It returns the accepted `SurfaceSnapshot` or the validation errors; a renderer draws its app's `fallback` for the whole surface when `snapshot().valid` is false, never part of an invalid tree and never nothing. The one exception is opt-in: a renderer may offer to keep drawing the last accepted `tree` and `root`, unchanged, while `valid` is false. It must mark the surface stale (`/react`: `<Surface invalid="keep-last">` sets `data-lf-stale` and `aria-busy="true"` on the wrapper). Nothing the kept tree emits reaches the host, and with no accepted tree it still draws the fallback (`decision-logs/2026-11-17-1255-keep-last-valid-tree.md`). After validation, a tree for the same `surfaceId` whose `revision` is lower than the current one is ignored: an ignored arrival changes neither `valid` nor `errors`; a different `surfaceId` replaces the current tree and resets local state. Accepting the same input twice does nothing, and `accept` never notifies subscribers.

  `accept` changes the core at once, so a framework may call it while rendering only if every render it starts is committed: a discarded render would leave the core, and the origin `emit` reports, ahead of the screen. `/react` renders concurrently, so it validates and builds the arrival while rendering without changing the core and applies it when React commits the frame that draws it; a host may pass `tree` inside a transition, and an interrupted transition leaves the surface, its local state and `emit` on the committed tree.
- **`SurfaceSnapshot`** is `{ valid, errors, tree, root, local, focus?, shortcuts }`: a new frozen object whenever anything a renderer reads changes. `focus` is the accepted tree's focus mark while `valid`, and absent otherwise. `shortcuts` lists every shortcut of a rendered node, frozen and in tree order, as `{ nodeId, event, key, scope, label? }`, so an app can draw a shortcut sheet; it is empty while the surface is invalid, a node hidden by `when` or drawn as its fallback lists none, and the list is rebuilt only when an accepted tree or a local write changes what renders. `tree` stays the last accepted tree across an invalid arrival, so a later revision compares against it. `root` is the root's node context, or undefined before any tree or when the root's `when` is false.
- **`NodeContext`** is one drawable node, built once per tree node and cached by node object identity. It holds `id`, `kind`, `variant`, effective `props`, `domId`, `events`, `recipe`, `slot(name)`, `style`, `emit(event, value?)`, `resource(prop)` (below), `items` (the child contexts that render) and `fault`, plus the tree `node` it came from. `drag` is the node's drag source, and `drop` its drop target as `{ event, accepts, offers }`, where `offers` reads, when asked, the payloads that rendered sources of an accepted type offer now; a source hidden by `when`, or drawn as a fallback, offers nothing. `emit` on the drop event with any other value throws `RendererError` and raises `emit-rejected` with reason `invalid-value`, before any intent; so does `emit` on a reorder event whose `moved` and `before` are not two different rendered children (`before` may be `""`). A renderer draws the contexts and adds only what its framework needs.

  `recipe` names the node's entry in the recipe and structure tables: `<kind>.<variant>` with its axis values, defaults filled in (`button.primary__critical`), as `resolveDesign(…).part` takes it (§6.4).
- **Node reuse.** After a whole tree passes validation, the core substitutes the accepted tree's node objects for every subtree that is deep-equal to it (object key order ignored, array order kept; `when` and `bind` included) when the `surfaceId` is unchanged, so a renderer skips those subtrees by identity and their local state, focus and scroll survive. Substitution only replaces a value with an equal one, so the drawn tree is exactly the validated arrival. Children match their previous values by `id` within the same parent. A node reported through `core.fail(node)` is never reused, nor are its ancestors, so a later arrival retries it.
- **Reuse by identity.** While no node has been reported through `core.fail`, a child that is the accepted tree's own object at the same position is reused without being compared or entered. The context build does the same: such a child keeps the context drawn for it, when local state is the same object it was built under. So accepting a patched tree (§9.1) visits the touched nodes and their parents' children, never the rest of the tree.
- **Navigation** (§8). A `navigate` event branches once, before the emit queue and event rates: `emit` checks the carried value as for any event, then calls `SurfaceCoreOptions.onNavigate(to, origin)` (`<Surface onNavigate>`, `/dom`'s `onNavigate` mount option) and returns undefined. `onIntent` and `confirm` are never called. Without `onNavigate` the emit is dropped and `emit-rejected` (`no-navigate`) is reported; a throw or a rejected promise from `onNavigate` is reported as `intent-failed`, never thrown to the primitive.
- **Local state and bindings** (§8). The core holds the surface's `local` object, starting at the manifest's `initialLocal`. A `setLocal` event is applied by `emit` and never reaches `onIntent` or `confirm`: the value is checked against the local schema, written, and only the nodes whose `when` or `bind` read a changed key are evaluated again. Ancestors of a changed node get a new context and unaffected nodes keep theirs. A node whose `when` is false is absent from its parent's `items`. A bound value replaces its prop only after the validator's node check accepts the effective props; an evaluation error or a failed check gives that node a `fault` and leaves the surface valid, and a renderer draws the node fallback. A value outside the local schema throws like a `carries` mismatch.

  An `add`, `remove` or `toggle` write is resolved to the key's next whole array first (§8), so it is one array copy and one rebuild of that key's readers.
- **`shown`** (§8). A parent with children that read `shown` builds its other children first, counts the drawn ones that carry a `when`, then builds the readers with that count in child order; a reader is evaluated again when the count changes, even if it reads no local key. A parent with no reader builds its children in one pass, as before.

  A `setState` or `action` carrying `local` writes validates all writes first (throwing on any schema mismatch without mutating state or raising the intent), awaits confirmation when configured, applies the writes in order as one local update, strips `local` before `onIntent`, and undoes `until: "revision"` writes when the surface next accepts a revision of the same `surfaceId` unless a later permanent write superseded them.
- **Observability.** The optional `onEvent(event)` receives a frozen `SurfaceEvent` where the core makes each decision: `arrival-rejected` (`surfaceId?`, `errors`), `stale-revision` (`surfaceId`, `revision`, `current`), `emit-rejected` (`nodeId`, `event`, `reason`: `invalid-value`, `invalid-local`, `no-confirm` for a confirm-required action on a surface without `confirm`, or `no-navigate` for a navigation on a surface without `onNavigate`; the set of reasons is open), `implementation-failed` (`nodeId`, `kind`, raised by `core.fail`), `binding-failed` (`nodeId`, `prop?`, `errors`, once per change), `confirm-dropped` (`nodeId`: a single-flight drop, or approval after unmount), `emit-dropped` (`nodeId`, `event`, `reason`: a held emit not sent, see below), `intent-failed` (`nodeId`, `event`: the host's `onIntent` or the app's `onNavigate` threw or its promise rejected, on the direct or the confirmed path; neither the intent nor the error is carried), `announcement-dropped` (`nodeId`, `reason: "queue-full"`, §11 announcements), `resource-rejected` and `resource-failed` (pages, below), `view-rejected` and `view-dropped` (view state, below), `upload-rejected` (`nodeId`, upload, below), `shortcut-conflict` (`key`, `nodeIds`, shortcuts, below) and, from a renderer, `focus-missed` (`nodeId`, `reason`: `no-element` or `not-focusable`).

  Events carry ids, kinds, event names, revisions and `LiveframeError`s, never prop, state or local values. The set of `type`s is open: a handler ignores one it does not know. `onEvent` is read when used; a throw or a rejected promise is contained; with no `onEvent` the core allocates no event. The library never logs on the render path.
- **Pages of a handle** (§5, §9). A handle-backed primitive reads rows beside the tree, never through it. `SurfaceCoreOptions.resources` (`<Surface resources>`, `/dom`'s `resources` mount option) is the app's fetcher: `({ handle, cursor?, limit }) => Promise<{ rows, next?, total? }>`, run with the viewer's own session, which authorises every page (law 4). An implementation calls `resource(prop).read({ cursor?, limit })` for a handle prop of its kind; any other prop throws `RendererError`. The handle is the node's validated prop, never the caller's. `limit` must be an integer and is clamped to 1…`maxPage`; `cursor` is at most 512 code points. No read raises an intent or calls `onIntent`. The core keeps no page cache, retry or timer, and a node whose id and handle are unchanged across revisions keeps the same reader, so the implementation keeps the pages it holds.

  Before a read resolves, the core checks the answer (law 2): an object of `rows` and optional `next` and `total` only, at most the clamped `limit` rows each fitting the resource's `row`, `next` 1 to 512 code points, `total` a non-negative safe integer, and at most `pageBytes` of JSON (`SurfaceCoreOptions.pageBytes`, 1 KiB to 16 MiB, default 1 MiB), counted in the walk that copies it. The implementation receives that frozen copy and nothing else.

  A page that fails rejects the read with `RendererError`, gives the node a `fault` until its handle at that prop changes or it leaves the tree, so a renderer draws the node fallback, and raises `resource-rejected` (`nodeId`, `prop`, `errors`). A fetcher that throws or rejects, or a surface without `resources`, rejects the read and raises `resource-failed` (`nodeId`, `prop`) without the error's text; the node keeps drawing. A read whose node left the tree or changed its handle, or whose surface was replaced or unmounted, rejects with no event, and its late answer is discarded unvalidated. Server rendering fetches nothing: a primitive reads in an effect and draws its empty or loading state on the server.
- **View state** (§5). A node whose kind declares `viewState` gets `view: { value, set(next) }` on its context; any other node gets none. The app owns the store: `SurfaceCoreOptions.viewState` (`<Surface viewState>`, `/dom`'s `viewState`) is a map from node id to value, and `onViewState(next, { nodeId })` receives the whole next map after each accepted write. The library has no storage, debounce or timer. Without `viewState`, the core keeps the map for its own life.

  `set(next)` checks a whole value against the kind's `viewState`. A value that does not fit, or would take the map past 256 entries or 64 KiB of JSON, changes nothing, returns `false` and raises `view-rejected` (`nodeId`). An accepted value is stored as a frozen copy, gives only that node and its ancestors a new context, as a local write does, and the tree is not validated again.

  A supplied map is read when the core is made and on `readViewState()`, which an adapter calls when the app passes a new map; the map last handed to `onViewState` is not read again. Entries past the bound are dropped in map order. Each value is checked when its node is drawn: one that does not fit, or whose node now has a kind without `viewState`, is dropped and raises `view-dropped` (`nodeId`, `errors`). Entries for nodes not in the tree are kept. View state never reaches an intent, an origin, a host or a `SurfaceEvent` (law 4).
- **Upload** (§5). `SurfaceCoreOptions.uploads` (`<Surface uploads>`, `/dom`'s `uploads`) is the app's uploader: `(bytes, { resource }) => Promise<Handle<"file">>`, run as the viewer. An implementation calls `upload(bytes, { resource })`; the core passes the bytes through untouched and never reads them, so `/surface` types them `unknown` and only `/react` and `/dom` type them `Blob`. The read resolves the uploader's answer, frozen, once it is a handle whose `of` is `resource`. A `resource` that is not a kept `file` resource, a surface without `uploads`, an uploader that throws or rejects, or any other answer rejects with `RendererError` and raises `upload-rejected` (`nodeId`), carrying neither the bytes nor the uploader's text. The primitive emits the handle through a `{ handle: "file" }` event (§8). A resource's `accept` and `maxBytes` are for the primitive to show and for the uploader to enforce where the bytes arrive; the library checks neither (law 4).
- `emit(event, value?)` checks the event value against the definition's `carries` (`none`: no value; `string`; `boolean`; `number`: a finite number; `integer`: a finite integer; `{ object: ObjectSchema }` and `{ array: { items, maxItems } }`: the declared schema, compiled once per definition event in the renderer factory; `{ handle: "file" }`: a handle of a kept file resource, checked against the validator's resources).

  A mismatch is an implementation bug: it throws and raises no intent.

  When the host's `onIntent` returns a promise, `emit` returns a `Promise<void>` that settles when the host's promise does (or, through `confirm`, after approval and the host call), so an implementation can set `aria-busy` until the host finishes; otherwise it returns `undefined`.

  The promise carries neither the host's value nor its rejection: a rejection or a throw is contained and never reaches the window as an unhandled rejection.

  `onIntent(intent, origin)` receives a frozen origin identifying the accepted tree's `surfaceId` and `revision`, the emitting `nodeId` and event name, including collection and portal nodes, and a fresh `intentId` per emit from `SurfaceCoreOptions.intentId` (§8).

  Existing one-argument callbacks keep working.

  It receives fresh, deeply frozen complete intents: a `setState` without `value` gets the event's value; an action with `bind` gets `args[bind]` set to that value and `bind` removed; `bindAll: true` merges the emitted object into `args` and is removed.

  Explicit `setState` values are preserved, and the emitted object is copied before freezing.

  The app re-checks the filled intent (§8), re-runs the widget or dispatches the action, then passes the new tree back in.

- Optional `<Surface confirm={(intent, meta) => Promise<boolean>}>` awaits approval before `onIntent` for actions whose resolved `confirm` is true. It receives the completed frozen intent and readonly `{ confirm, irreversible }`. False, rejection or a throw emits nothing. Confirmation is single-flight per mounted surface: further confirmation-requiring emits are dropped while pending; other emits continue. Approval after unmount is dropped; otherwise the original origin is retained even if the tree changed, with `confirmed: true` added. Without the hook, a confirm-required action is not emitted: no compound `local` write is applied, `onIntent` is not called, and `emit-rejected` (`no-confirm`) is reported. `irreversible` alone never gates emission. This is UI convenience: the host still re-checks the offered intent, schema, confirmation policy and authorisation on dispatch (§8).
- **Emits one at a time.** A host emit is in flight from the call to `onIntent` until the thenable it returned settles, either way; a non-thenable return is never in flight. A host emit raised while one is in flight is held, in order, up to `SurfaceCoreOptions.emitQueue` (an integer from 0 to 16, default 16; 0 holds nothing and sends every emit at once). Confirmation runs, and `setLocal` and compound `local` writes apply, when the user acts, before the hold. A further emit with the queue full is dropped at once (`queue-full`).

  When the in-flight emit settles, the core takes the next held emit against the tree it has accepted by then: a surface unmounted since drops it (`unmounted`), another `surfaceId` drops it (`surface-replaced`), and a node that is not drawn or no longer offers that event drops it (`not-offered`). Otherwise the core completes the node's offered intent again with the held value and the current `local`; if it equals the held intent, the core raises it with that tree's `revision` and the held `intentId` and `confirmed`, and if not it drops it (`not-offered`). A held `emit` returns a promise that settles once the emit is sent and settled, or dropped; it never rejects.

  Only the surface core re-raises an emit, and only as a fresh offer of the current tree: a host or a transport never rewrites an origin (§7.7 H2). A transport resolves `onIntent`'s promise after the answering frame has been passed to the surface, or once a refusal or error is known.
- **Event rates.** A host intent of an event whose definition declares `debounceMs` waits until the event has been quiet that long, then sends the last value. One that declares `throttleMs` sends the first value at once, then, at the end of each window in which a newer value arrived, the last one; a window with no act closes. A delayed send keeps the `intentId` minted for the act that supplied its value.

  When it fires, the core takes it against the tree accepted by then, as it takes a held emit (`not-offered`, `surface-replaced`), then runs confirmation if the action is confirm-required, then the queue above. `setLocal` and compound `local` writes still apply on each act, and the "nobody can confirm" refusal is still made then. Unmounting stops the timers and drops a pending send (`emit-dropped`, `unmounted`). Each pending `emit` promise settles when the send that replaced it settles, or is dropped. The core takes its timers from `SurfaceCoreOptions.timers`; `/react` and `/dom` pass the platform's, and a core without them sends a rated event at once. A rate never changes what is offered, so the host's checks see nothing a fresh act would not send.

- **The client transport.** `createTransport({ placements, send, request, draw, validator, limits?, report? })` (`/surface`, host-API-free, no wire encoding) is the browser half of a host over `SurfaceFrame`s (§7.7). `receive(frame)` treats a frame as untrusted: one that is not a frame, a tree frame without `manifest`, or a frame for a placement not in `placements` is ignored and reported. A frame at or below the held revision of the same surface is ignored. A tree frame replaces the view.
- **Transport patches.** A patch is taken only when its base is the held revision of the same surface and its `hash` the held hash. It is accepted with `validatePatched` (§9.1), with the validator `validator({ placementId, manifest })` returns and `limits`: the adapter's surface must use that same validator object, so it does not walk the result again (§10). Otherwise, or when the patch does not apply or gives an invalid tree, the transport reports it, calls `request(placementId)` once and ignores that placement's patches until a tree arrives or the request settles.
- **Transport drawing.** `draw({ placementId, tree, manifest })` hands the result to the adapter, whose core validates any tree its validator has not accepted (Rule 1); `false` leaves the held view where it was. The transport holds no core and trusts no frame, so the last valid view stays drawn when frames stop or are bad.
- **Transport intents.** `onIntent(placementId)` is the adapter's `onIntent`: it calls `send(placementId, { intent, origin, accepted })`, with `accepted()` the drawn revision of each placement, and settles when `send` does, which is what "Emits one at a time" needs. The host re-checks every post (§7.7); the transport adds no authority and stores no credential.

**The React adapter**

`@arnilo/liveframe/react`:

```tsx
const { Surface } = createRenderer({ catalog, implementations }); // the registry check
const validator = compileValidator({ catalog, capabilities, manifest });
<Surface tree={tree} validator={validator} theme={theme} designSystem={designSystem} onIntent={onIntent} fallback={<Unavailable />} />;
```

- **`createRenderer({ catalog, implementations })`** runs the registry check once, at startup: it fails if a catalog kind has no implementation, two implementations bind one kind, or an implementation's definition differs from the catalog's. It returns `{ Surface }`; a failed check throws `RendererError`, a `LiveframeFailure` whose `errors` name each discrepancy (`catalog-mismatch`), so a host catches it with the same handler as every other install failure.
- **Several catalog majors.** To draw surfaces of several catalog majors on one page, pass `createRenderer({ catalogs: [{ catalog, implementations }, …] })`: the registry check runs per catalog (pointers prefixed `/catalogs/<n>`), an implementation may be listed under several catalogs only if its definition equals each catalog's, and two entries with one `catalogId` are `catalog-mismatch`. With several catalogs a `<Surface>` uses the catalog its `validator` was compiled with; a validator compiled for none of them draws the fallback and reports `arrival-rejected` with `catalog-mismatch` at `/validator`. With one catalog it serves every validator, as before. In every case a tree whose `catalogId` differs from the surface's catalog is refused with `catalog-mismatch` at `/catalogId` (and an `arrival-rejected` event).
- **`<Surface>`** draws one surface. `theme` and `designSystem` are `{ id, version }` identities for §6.4's scope attributes. `transparency` is `"auto"` (default) or `"reduced"`: it adds §6.4's `data-lf-transparency` attribute to the wrapper and portal container together and, when it changes, runs the same switching sequence as a theme change. Optional `density` names a declared density from `vocabulary.densities` (§6.5): an undeclared name throws `RendererError`; omitting it or passing the default (index 0) writes no attribute; any other declared name sets `data-lf-density` on the wrapper and portal container together and runs the §6.4 switching sequence on change without re-rendering widgets. Optional `limits` (`ValidateTreeOptions["limits"]`) is passed through to the surface core when a tree arrives.
- **`implement(definition, Component, options?)`** binds a primitive's React implementation. `implement(definition, Component, { portal: true })` declares that the implementation draws into the surface's portal container; only a declared implementation receives `portal`. The implementation receives:
  - `props`: validated values
  - `slot(name)`: the single stable recipe class for that slot in its current variant (§6.4). The root slot also carries the node's style-prop classes; surface and container classes belong to the surface wrapper. Implementations expose state through the normative selector table there
  - `style`: the root's inline declarations from the node's style props (`styleDeclarations`, §6.4)
  - `emit(event, value?)`: raises the declared intent
  - `announce(message, options?)`: queues text for the surface's live region (see **Announcements** below); never an intent
  - `events`: a readonly map keyed by the definition's events, populated only for events offered by this node.

    Each entry is `{ type: "action" | "navigate" | "setLocal" | "setState", confirm: boolean, irreversible: boolean }`, resolved from the validator's compiled capabilities; `navigate`, `setLocal` and `setState` report both flags false.

    No action names, argument values or host `meta` reach implementations.

    The adapter caches each node context's element by the core context's identity.

    Untouched subtrees retain their contexts and elements across patches and across whole-tree arrivals whose values they already hold.

    Reused handlers read the currently accepted tree and current callbacks when emitting.
  - `domId`: a DOM id for this node's element, stable across re-renders and unique per `<Surface>` instance (the surface's `useId` prefix, percent-encoded, then `:` and the key-path id). It holds no whitespace, so it is valid in an `aria-*` id list. The renderer adds no wrapper: an implementation places `domId` on the element it renders, and a node that renders none is simply unreferenceable.
  - `props` carry each `refProps` value (§5) rewritten from the target's key-path id to the target's `domId`. An absent optional reference stays absent; a catalog without `refProps` keeps `props` unchanged.
  - `children`: already rendered
  - `items`: a node context for each child, with `id`, `domId`, `kind`, `variant`, `props`, `slot(name)`, `style`, `events`, `children` (already rendered), `render()` (the child drawn through its own implementation) and `emit(event, value?)`. Slots, styles, metadata and intents belong to that child, so collection primitives can draw its parts themselves
  - `portal`, for an implementation declared with `{ portal: true }` only: the surface's scoped overlay container, or undefined until it mounts. An implementation whose overlays use the top layer does not declare it. Collection `items` carry no `portal`.
- `<Surface>` runs one core per validator: replacing the validator starts a new core, so node reuse and local state never cross validators. It draws what the core prepared while rendering, commits it with React's commit and redraws when the core notifies a local write, draws `fallback` for an invalid arrival (or, with `invalid="keep-last"` and an accepted tree, keeps that tree drawn and marked stale), and reads `limits`, `onIntent`, `confirm` and the optional `onEvent` through the core when it uses them.
- An implementation that throws renders the `fallback` at that node, through an error boundary and reports the node to the core. A node whose bindings failed renders the same fallback.
- Turning diagnostics on or off resets the adapter's cached elements; the portal's mount, a new `fallback` value or a new diagnostics list does not. The portal's mount redraws only the declared implementations.
- `focusContinuity` defaults to `true` and keeps keyboard focus inside the surface across updates. With `<Surface>`, if the element focused inside the wrapper or portal container is disconnected by an update, focus moves to the next element in document order inside them (never one from the host page) that is still connected and tabbable after the update, else the closest previous one, else the wrapper, which carries `tabIndex={-1}` in this mode only; every move uses `focus({ preventScroll: true })`. Focus the host or a primitive has already placed elsewhere is never taken back, and moving focus emits no intent. With `focusContinuity={false}` the surface takes no snapshot, adds no attribute or `tabIndex` and installs no listener.
- **The focus snapshot is bounded.** Before an update the surface keeps the 32 tabbable candidates nearest the focused element on each side, found by walking out from it, and reads no style or layout, so the snapshot's cost depends on neither the host page nor the surface's size; tabbability is checked after the update, only on the candidates tried. When a side held more than 32 and none of the kept candidates is left, focus moves to the first tabbable element in or after the focused element's nearest surviving ancestor, else the last one before it, else the wrapper.
- **The focus mark.** After the commit that draws an accepted revision whose `focus` differs from the previous accepted revision's of the same `surfaceId`, `<Surface>` moves focus to the element with that node's `domId` with `focus({ preventScroll: false })`, so the node is revealed. The first tree a surface draws, and the first after its `surfaceId` changes, never moves focus: a mark that is already true when a page loads must not take focus from the host (WAI-ARIA Authoring Practices: move focus only in response to a change). A revision with the same mark, a removed mark and a rejected arrival move nothing; a later revision compares against the last accepted mark.
- **Where the mark resolves.** The id resolves only to an element inside the surface's wrapper or portal container, so a mark never reaches another surface. When no such element exists, or the element does not take focus and focus is not already inside it, nothing moves and `onEvent` receives `focus-missed` with `no-element` or `not-focusable`. Moving focus emits no intent. Focus continuity runs first, in the same commit, and applies as before whenever no mark changes.
- **Shortcuts.** `SurfaceCore.shortcut(key, focusedNodeId?, allow?)` raises the event a chord picks and returns whether a node raised. An unparsable `key` picks nothing. It picks, in order: a `"node"` shortcut of the focused node or one of its ancestors (by the id's key path), innermost first; then the first `"surface"` shortcut in tree order among rendered nodes. Tree order is the tree's, never the order the walk's record keeps after a patch. When more than one rendered node matched at the winning step (only gated nodes can, §10), the core raises `shortcut-conflict` (`key`, `nodeIds` in tree order) once per key per accepted tree. `allow(nodeId)`, when given, is asked about the picked node, and a refusal raises nothing. The pick raises through the node's own `emit` (§8). Each node context and implementation receives `keys`, the node's entries, for `aria-keyshortcuts` or a hint; `ariaKeyShortcuts(keys, { apple })` (`/surface`) writes the attribute's value (`mod+s` is `Meta+S` on Apple platforms, `Control+S` elsewhere).
- **The keyboard in both adapters.** `/react` and `/dom` listen for `keydown` on the wrapper and the portal container only, through one shared helper; no document-level listener is added, and an app that wants a chord with focus outside the surface calls `shortcut()` itself (`chordOf(event, { apple })` and `applePlatform()` from `/dom` translate the event). The listener does nothing while the snapshot lists no shortcut. It reads the chord from `KeyboardEvent.key`, falling back to `code` for a letter or digit when `key` is neither (Alt on macOS, non-Latin layouts); off Apple platforms Control is `mod`, and a chord that `mod` misses is tried as `ctrl`.
- **Drag, drop and reorder helpers.** `/dom` exports, and `/react` re-exports, three framework-free helpers that an app's primitive calls with its element and its node: `reorderable(container, { node, event, items, describe })`, `dragSource(element, { node, describe, handle? })` and `dropTarget(element, { node })`, each returning a dispose function, plus `childKey(id)`. They use Pointer Events: a drag starts after 4 CSS pixels with `setPointerCapture`, `touch-action: none` is set on what starts one, and hit-testing reads the rects of the surface's registered targets (keyed by the `domId` prefix, so a drag never reaches another surface) only while a drag is active.
- **The drag keyboard model.** Space or Enter lifts the focused item or source; arrow keys move the item, or the source between accepting targets in document order; Space or Enter drops; Escape, Tab or blur cancels and restores the order. One drop raises the node's own event once through `emit`, so §8's and the core's checks apply; a cancelled drag, or a drop where the item started, raises nothing. Each step is spoken through `announce` with the text the primitive's `describe(step)` returns; the library ships no strings. The helpers set `data-drag-lifted` and `data-drag-over` (app states `dragLifted`, `dragOver`, §6.4) and no style but a `transform` and `touch-action`.
- **Keyboard guards.** The listener skips a chord while composing or on a repeat; when focus is in a text `input`, `textarea`, `select` or an editable element and the chord has none of `mod`, `ctrl`, `alt`; and when the picked node's element (its `domId`, looked up in the wrapper's root node and inside the surface) is `disabled`, `aria-disabled="true"`, inside an `inert` subtree, or absent, which fails closed: an implementation of a node with `keys` puts `domId` on its focusable element. A chord that raised calls `preventDefault()`.
- Server-side rendering is supported. React error boundaries do not catch server rendering errors: if an implementation throws during `renderToString`, the host catches the error and supplies fallback markup. Hydrating that replacement markup can recover through client rendering; successful server renders and invalid-tree fallbacks hydrate without mismatch. The scoped `portal` container is supplied to implementations only after mounting, so it is undefined during SSR and the first, hydrating client render, and each implementation draws once while hydrating. After mount, only implementations declared with `implement(definition, Component, { portal: true })` draw again, with `portal` set; no other implementation receives `portal`. A client mount that is not hydrating first commits the wrapper and portal container without the tree, then draws the tree once with `portal` set, in the same task and before paint; each implementation renders once.
- Server rendering may be streamed (`renderToPipeableStream`, `renderToReadableStream`) and the surface may sit inside a `<Suspense>` boundary; `Surface` never suspends.
- A surface hydrates beside a still-pending boundary only once the client's code runs. WebKit runs an external async bootstrap script only after the document has loaded, and an inline one as it arrives.
- The core is committed as it draws on the server and in the hydrating render, where nothing on screen can be overtaken; a render React discards and restarts draws the same committed snapshot. Streamed markup for a surface's boundary equals `renderToString`'s, and an invalid tree streams the fallback with no implementation call.
- Inside a boundary, an implementation that throws on the server is reported through the stream's `onError`, the boundary's fallback is streamed, and the client renders that boundary. Content an implementation draws into `portal` is absent from server markup and appears after mount; an overlay kept in the DOM tree or shown by the top layer is in the server's markup.
- `<Surface>` renders its own wrapper element around the tree and a sibling `portal` container. Both carry `surfaceAttributes({ theme, designSystem, tree, transparency?, density? })`: §6.4's theme/design-system scope attributes, `lf_surface` and, on the wrapper only, `lf_container` when the tree uses responsive values (the portal reads `data-lf-bp` instead, §6.4). Node slots do not carry these scope classes, and parents of responsive nodes do not gain containers (except nodes that explicitly set `container: "inline"`, §6.3). Changing `theme`, `designSystem`, `transparency` or `density` runs §6.4's switching sequence on the wrapper and portal container together; it preserves node identities and slot classes and runs no widget code.
- **Motion.** Reading no style, the adapter sets `data-lf-motion` on the wrapper and portal container in a frame callback once a frame that followed no commit has styled the tree (at once without frames), and again per new `surfaceId`: no tree drawn before the mark animates in. It finds elements by `domId` inside the surface only and assigns no names. Before the first commit that changes the drawn tree, it reads (once per design-system identity) whether the scope projects `--lf-motion`; without it, and with nothing exiting, it compares no trees. With it, before a commit that removes a parent's children or reorders them it reads, from the style the last frame computed, each removed root's `--lf-m`, opacity and transition timing, and the box of each staying sibling whose `--lf-m` includes `move`, and marks each staying sibling whose `--lf-m` includes `fade` with `data-lf-stay`, so a framework that re-inserts it to reorder it does not replay its enter.

  In the next animation frame, before that frame is styled, laid out or painted, it puts each removed element whose `--lf-m` includes `fade` back before its old next sibling, with `inert`, `aria-hidden="true"` and `data-lf-exiting`, fades it to `opacity: 0` over the recipe's timing and then removes it, and slides each moved sibling from its old box with an animation added to its own `translate`. The siblings of a removed exiting element slide to close the gap.

  An exiting element whose `domId` a later revision draws again is removed at once; so is every exiting element when the surface unmounts or a commit precedes a theme or design-system switch, which plays no motion. A zero computed duration (reduced motion, or the switching sequence) keeps nothing and slides nothing. `<Surface>` takes no option for motion.
- Host-only `wrapperProps` and `portalProps` accept `{ className?: string; style?: CSSProperties }`.

  Host classes append to the library classes and inline styles apply to their container; no other fields pass through, so scope attributes and `data-lf-portal` remain library-owned.

  Widget trees cannot supply these hooks.

  The base sheet emits `:where([data-lf-portal]){position:fixed;inset:0;pointer-events:none}` and `:where([data-lf-portal])>*{pointer-events:auto}`.

  The portal takes no grid track or flex gap, keeps a viewport-sized box for positioning and inherited scope variables, and allows clicks on overlay content.

  The portal carries `lf_surface` and never `lf_container`. For a responsive tree the adapter observes the wrapper with one `ResizeObserver` and writes the matched breakpoint names to the portal's `data-lf-bp` (§6.4), so responsive overlay values follow the surface's width, not the viewport's. Before 0.5.0 they followed the viewport.

  Host classes may override these zero-specificity defaults.

  Ancestors with `transform`, `filter` or layout/paint `contain` may establish a containing block instead of the viewport; hosts account for this and obey the backdrop rule below.
- Overlays stay within their surface's scope: use the top layer while retaining DOM ancestry, or the `portal` container. A backdrop slot and its overlay content are siblings. No backdrop ancestor may set opacity below 1 or a filter that creates a backdrop root; the backdrop must be able to sample the page behind it. Exit motion, scroll locking and making the background inert are part of the renderer contract: the renderer supplies the scoped container, and the app's implementations deliver the lifecycle, through a behaviour library such as React Aria or through `/dom`'s `openOverlay(content, options)`. Browser tests and the renderer conformance suite (§13) prove it.
- **Announcements.** `announce(message, { priority })` takes 1 to 256 code points and `priority` `polite` (default) or `assertive`; anything else throws `RendererError`. The queue is the surface core's: at most 8 messages wait, and a full queue drops the oldest and raises `announcement-dropped` (`nodeId`, `reason: "queue-full"`), without the text.
- **Live regions.** Each adapter draws one visually hidden region pair (`[data-lf-live]`, `aria-live`, `aria-atomic="true"`, `data-live-announcer`) as the portal's first children once the portal mounts, and hands the core its writer (`core.speak(speaker)`) from the frame after, because a live region must exist before its text changes. Messages are written as text content in order, each cleared after 150 ms (`SurfaceCoreOptions.timers`) with a 150 ms gap before the next, so a repeat is spoken again; without timers they are written at once. The regions are in the portal, not the wrapper, because a modal inerts the wrapper; overlays must leave them audible. The server draws none, and server rendering never speaks. An announcement is not an intent and reaches no host (law 4); the library ships no toast.
- **`openOverlay`** gives initial focus and a Tab trap while modal, restores focus to the opener or its nearest surviving neighbour, locks page scroll through CSSOM, makes the portal's siblings and other children inert except `[data-lf-live]`, dismisses the top overlay of a root on Escape or an outside press by calling the implementation's `onDismiss` (it never emits), and on `close()` releases all of it, marks the content `data-lf-exiting` and resolves when its finite animations end, at once under reduced motion. Locks and inertness are reference-counted; an element already inert stays so. Both adapters call `disposeOverlays(portal)` when a surface unmounts. The implementation still owes the overlay's accessible name and the trigger's `aria-expanded`.

**The DOM adapter**

`@arnilo/liveframe/dom` draws a surface with no framework, over the same core (`decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md`). It is client-only.

```ts
const Row = implement(rowDefinition, (node, element) => {
  const el = element ?? Object.assign(document.createElement("li"), { id: node.domId });
  el.className = node.slot("root");
  el.textContent = node.props.label;
  if (!element) el.addEventListener("click", () => node.emit("onPress"));
  return el;
});
const List = implement(listDefinition, (node, element) => {
  const el = element ?? document.createElement("ul");
  place(el, node.children);
  return el;
});
const { mount } = createDomRenderer({ catalog, implementations: [Row, List /* … */] });
const surface = mount(container, { validator, theme, designSystem, onIntent, fallback: () => unavailable() });
surface.update(tree);           // Result<SurfaceSnapshot>
surface.set({ theme: dark });   // the §6.4 switching sequence
surface.dispose();
```

- **`createDomRenderer({ catalog, implementations } | { catalogs })`** runs the same registry check as `createRenderer`, through one shared framework-free function, with the same `catalog-mismatch` errors and pointers, thrown as the same `RendererError`. It returns `{ mount }`.
- **`mount(container, options)`** takes `validator`, `theme`, `designSystem`, `transparency?`, `density?`, `onIntent`, `confirm?`, `onEvent?`, `limits?`, `resources?`, `pageBytes?`, `fallback: () => Element`, `invalid?: "fallback" | "keep-last"`, `focusContinuity?` (default `true`), host-only `wrapperClass?` and `portalClass?`, and `isolation?: "none" | "shadow"` (default `"none"`) with `sheets?: readonly (string | CSSStyleSheet)[]` (§6.4). An undeclared `density` throws `RendererError`. It appends one wrapper and one sibling portal container (`data-lf-portal`), both carrying `surfaceAttributes(...)`, to the container, or in shadow mode to an open shadow root it attaches to the container (reused by a later mount there), and returns:
  - `update(tree)`, which calls `core.accept` and draws before it returns, so no draw is ever discarded;
  - `set(partial)` for every option but `validator` and `isolation`, which are fixed at mount (new `sheets` are adopted); a new theme, design system, transparency or density runs the §6.4 switching sequence on the wrapper and portal together;
  - `snapshot()`, which returns the surface's current `SurfaceSnapshot` (including `shortcuts` on screen);
  - `shortcut(key, focusedNodeId?)`, which dispatches a shortcut chord through the surface with the same element guards as a `keydown`;
  - `dispose()`, which detaches the core, runs the implementations' `dispose` hooks and removes both containers.

  An invalid arrival draws only `fallback()` in the wrapper, never part of the tree; under `invalid: "keep-last"` it keeps the last accepted tree drawn with `data-lf-stale` and `aria-busy` on the wrapper, as `<Surface>` does. A node whose bindings failed draws `fallback()` at that node. A local write redraws through the core's subscription.
- **`implement(definition, draw, hooks?: { dispose?(element) })`** is typed from the definition as `/react`'s `implement` is. `draw(node, element?)` creates the node's element when `element` is undefined and otherwise updates that element (the one it returned last for the node's id) and returns it; returning another element replaces it. `node` holds `id`, `kind`, `variant`, `props`, `domId`, `events`, `slot(name)`, `style` (declarations keyed by CSS property name, for `element.style.setProperty`), `emit`, `announce`, `resource`, `children` (the children's drawn elements), `items` (child nodes, each with `render()` for its element) and `portal`. `emit` is stable per node id and always raises through the node's current context, so a listener added once stays correct.
- **Lookups go through the wrapper's root node.** The focused element, the focus mark's target, a motion element by `domId`, the shortcut listener's focused node and an overlay's root are read from `wrapper.getRootNode()`, a `Document` or a `ShadowRoot`, never from the global document, so focus continuity, the focus mark, motion, shortcuts, overlays and the drag helpers work in a shadow root. `/react` shares these helpers.
- **Drawing is keyed by id.** `draw` runs only for a node whose core context changed; the core shares unchanged contexts, so an unchanged subtree keeps its elements and costs one comparison. A node that leaves the tree, or whose element `draw` replaced, has its `dispose` hook called.
- **`place(parent, nodes)`** makes `parent`'s child nodes exactly `nodes`, in order: it removes the others (except an element still playing its exit motion, `data-lf-exiting`, which the adapter removes when it ends) and, of those already present, keeps the longest run already in order and moves only the rest, with `moveBefore` where the engine has it (keeping focus and other state) and `insertBefore` otherwise.
- **The renderer duties are `<Surface>`'s, from the same code.** A `draw` that throws draws `fallback()` at that node only and calls `core.fail(node)`, so the next arrival retries it. Focus continuity (with `tabindex="-1"` on the wrapper, and the focused element and its selection given back after a move blurred it, as React DOM does after a commit), the focus mark, the §6.4 switching sequence and design-system motion live once in framework-free modules (`src/dom/focus.ts`, `src/dom/switching.ts`, `src/dom/motion.ts`) that both adapters call around their own commit. Overlays draw into `node.portal`.
- **Custom element (`@arnilo/liveframe/dom/element`).** `defineSurfaceElement(renderer, defaults?)` registers a custom element (default tag `lf-surface`, default isolation `"shadow"`) and returns its class; importing the module registers nothing, and a taken or invalid tag throws `RendererError`. Object inputs are properties: `options` (`MountOptions`, plus optional `themes` and `designSystems` lists the attributes pick from) and `tree` (validated and drawn through `update`, or kept until connect); properties set before upgrade are promoted in the constructor. String inputs are attributes: `theme`, `design-system` (`id@version` from the installed list, unknown values ignored and current kept), `transparency` and `isolation` (re-mounts on change). Connecting mounts, disconnecting disposes, and moving re-mounts with local state reset. The element exposes `snapshot()` and `shortcut()`, sets no `innerHTML` and evaluates nothing.
- Not offered: server rendering or hydration, JSX or templates, and any HTML-string API. The adapter sets no `innerHTML` and evaluates no string; implementations are the app's compiled code.

**Filling slots**

A catalog may declare one slot kind (§5), so a page layout can be a widget whose tree names slots and nothing else. The app fills each slot node with surfaces it draws itself; the library draws no surface of its own inside a slot and holds no transport or session for one (§7.7 rule 1).

```tsx
<Surface tree={layout.tree} validator={layoutValidator} fill={({ name }) =>
  placementsIn(name).map((p) => <Surface key={p.id} tree={p.tree} validator={validatorOf(p)} onIntent={post(p.id)} … />)} … />
const Region = implement(definitions.region, ({ fill, props, slot, style }) =>
  <div className={slot("root")} style={style}>{fill?.({ name: props.name })}</div>);
```

- **`fill`.** `<Surface fill>` takes `(slot: { name }) => ReactNode`; `/dom`'s `mount(container, { fill })` takes `(slot: { name }) => Node | null`. Only the catalog's slot kind receives `fill` (React: undefined without a filler; `/dom`: a stable function that answers null without one) and draws what it returns inside the node's box; without a filler the node is an empty box with its style props. A new `fill` redraws only the slot nodes: `/react` reads it through a context, and `/dom`'s `set({ fill })` draws each slot node again with its element. A surface nested in a slot never sees the filler of the surface around it.
- **Each slotted surface is independent.** The app mounts each nested surface with its own tree, validator and `onIntent`: it validates its own arrivals (law 2), draws its own fallback when one is invalid while the layout and the other slots stay drawn, and raises intents whose origin names its own `surfaceId`. An intent raised inside a slotted surface never reaches the layout's `onIntent`. The layout's tree cannot name a placement, a widget or a param, so it cannot steer what fills a slot (law 4); the app maps a slot node's `name`, which is local to the layout, to its own placements.
- **Ownership in the browser.** An element belongs to the surface whose wrapper or portal container is its nearest ancestor carrying `data-lf-ds`. Focus continuity takes no snapshot when the focused element belongs to a nested surface, and never picks a nested surface's element as a candidate; the shortcut listener ignores a chord whose target belongs to a nested surface. Each surface keeps its own focus mark, motion and live regions, scoped by its own `domId` prefix.
- **Server rendering.** `/react` draws the layout and its slotted surfaces in one pass, and hydration keeps them; each nested surface has its own `useId` prefix.
- **Moving a slot.** A slot node's id is a key-path id. When a new layout tree puts a slot node at another path, the adapters draw it afresh: React remounts the nested surfaces under it, and `/dom` places again what the filler returns (an app that keeps one holder per name moves it). Widget state, which the host stores, survives; renderer-local state of a remounted surface does not.
- **Styling.** A page that nests surfaces projects the nested sheets (`baseCss(catalog, { nested: true })`, `structureCss(catalog, { nested: true })`, `designSystemCss(system, { …, nested: true })`, §6.4), so no rule of a surface reaches the surfaces in its slots.
- **Order.** A host draws one slot's placements by `(order ?? 0, id)` (§7.4).

**Rationale**

Recommended, not required: build interactive primitives on a behaviour library such as React Aria, for accessibility.

## 12. First task: prove the primitive set on two real UIs

**Rules**

1. **Task.** Implement the primitive candidates (§5), both design systems as recipes, and the following four UIs as TSX widgets using **only** those primitives.
2. Composed components are allowed; new primitives are not, until the gap is recorded.
3. **Performance budgets.** The real renderer and validator must stay at or below 3 µs per node on the same benches (2 ms at 680 nodes), and the design-system switch at or below 16.67 ms, measured as span A (§6.4).

**Contract and examples**

1. **Synapta's agent-home queue**, matching the approved design (`synapta-core`: `design-artifacts/approved/agent-home-certified.html`, the `core.queue` widget at lines 1137–1245, the focus cards at 1247–1320, the states at 1324–1357 and the escalate dialog at 1368–1383, as of commit `91de29ed`):
   - a focus card with `Claim` / `Escalate…` on task cards, and `Acknowledge` / a `Snooze` menu / `Convert to task` on alert cards
   - selecting a row moves its card into the focus position
   - one "load more" control that advances three cursor chains
   - the approved DOM structure and look, in the Certified design system
2. **Synapta's `core.queue` widget at all four sizes** (`small`, `medium`, `large`, `full`), from `synapta-core`: `product-modules/ui/core/widgets/queue/`.
3. **Clay's git status panel** (`clay`: `packages/git/src/status.ts`, `buildGitStatusTree`) and **one Rack module panel**, in the Rack design system (`clay`: `packages/design-rack/package.json`, `uiDesignSystem`).
4. **One design system switch.** The same widget from (1) or (3), rendered under both Certified and Rack with no change to widget code.

**Acceptance criteria.**

- All four UIs render from widget code plus primitives only. Any primitive added during the task is listed with the reason it could not be composed.
- (1) matches the approved artifact in a side-by-side pixel and DOM comparison. Every intentional deviation is listed.
- All three interaction tiers are exercised: local (menus, tabs, inputs), `setState` (filter, paging, row selection), and actions (claim, escalate, acknowledge, snooze).
- Every style value in the widget code is a token or role; there are no literal colours or raw CSS.
- The output is a short report with four parts:
  - the final primitive list, with definitions
  - the style props that were needed
  - the gaps found, and how each was resolved
  - a go/no-go on the model

**Shortcuts allowed.** Fixture data instead of real backends. Widget code may run in-process in a test harness; a sandbox is not needed to answer this question. Only the parts of the SDK, validator and renderer that the four UIs need.

**If it fails**, meaning a UI can't be expressed without product-shaped primitives or raw styling, stop and revisit §5 and §6 before building anything else.

**Proof outcome.** Go: see `proof/REPORT.md` and `decision-logs/2026-10-22-1519-phase-0-go.md`.

Both source apps currently hit a wall here from opposite sides:

- **Synapta's components are too big.** Its approved home design is blocked because `Queue` locks its card layout, controls and paging inside one component.
- **Clay's primitives are too thin.** A `label` carries text, an icon and a few style variables.

**Rationale**

Before building the library, prove the model's central claim: **that a small primitive set, plus recipes and style props, can express real product UI with no product-shaped components.**

## 13. Tech stack and packages

**Rules**

1. TypeScript throughout.
2. Bun to build and test.
3. No WebAssembly, no Rust, no bundled isolation sandbox in `@arnilo/liveframe`. The isolated runner is the separate optional package `@arnilo/liveframe-runner-quickjs` (§7.5), which depends on QuickJS compiled to WebAssembly; the core package stays free of both.
4. Split into separate packages only if a real consumer needs to version the parts independently.
5. **Stored documents stay valid.** A `/1` document valid under 0.5.0 (a catalog, capabilities, theme, design system, manifest, package, template, placement, style record, widget state, served record, UI tree or tree patch) stays valid, with the same meaning, under every later release that reads that format version. A later release may break a stored format only through a registered break that names a tested `liveframe migrate` step. An older release reading a newer document fails closed. Every release's corpus is replayed against the checkout, starting at `v0.2.3`. Each exception names the register break that allowed it ([compatibility](compatibility.md#stored-documents)).

**Contract and examples**

- One npm package, **`@arnilo/liveframe`**, with a subpath export for each part:

  | Import | Holds |
  |---|---|
  | `@arnilo/liveframe` | Definition, catalog, theme, design-system, UI-tree and tree-patch formats; `validateTreePatch`, `diffTrees`, `applyPatch` and `validatePatched`; the validator; `bindSources`, `encodeUrlState` and `decodeUrlState` (§7.1); `auditContrast` (§6.5); `checkUrl(value, rule)` and `UrlRule`, the `url` check (§5) for a trusted implementation that draws a link from text; the recipe resolver; `LiveframeFailure`, `LiveframeError` and `NodeRef` |
  | `@arnilo/liveframe/sdk` | The JSX runtime (`/sdk/jsx-runtime`, `/sdk/jsx-dev-runtime`), intent helpers, `ref()`, `render()`, `renderElements()` and `streamElements()` |
  | `@arnilo/liveframe/sdk/gen` | The host-side emitters behind `liveframe gen`: `generate()`, `generateDefinitions()`, `generateElementsSchema()`, `generateTemplateSchema()` and `generateDigest()` |
  | `@arnilo/liveframe/surface` | Host-API-free `createSurfaceCore()` and its `NodeContext` and `SurfaceSnapshot` types: the framework-independent half of a renderer (§11), the `SurfaceFrame` type a host session answers (§7.7), and `createTransport()`, which applies those frames on the client (§11) |
  | `@arnilo/liveframe/react` | The renderer: `createRenderer()`, `<Surface>` and `implement()` (§11). `react` and `react-dom` are optional peer dependencies used by the React subpaths |
  | `@arnilo/liveframe/dom` | The plain DOM adapter: `createDomRenderer()`, `implement()`, `place()` and `RendererError`, and the overlay lifecycle helpers `openOverlay()` and `disposeOverlays()`, which a `/react` primitive may call too (§11). No framework, client-only |
  | `@arnilo/liveframe/dom/element` | The `<lf-surface>` custom element over `/dom`: `defineSurfaceElement()` and `RendererError` (§11). Importing registers nothing; no framework, client-only |
  | `@arnilo/liveframe/css` | Pure, host-API-free projection into four scoped sheets (base, structure, theme, design system), plus class, style, scope and variable helpers (§6.4); the host inserts sheets |
  | `@arnilo/liveframe/pack` | Package and scenario formats, structural validators, `pack()`, `verifyPackage()`, `checkPackages()`, `classifyPackageChange()`, `rebindDependencies()` and `renderKey()` (§7.3, §8) |
  | `@arnilo/liveframe/store` | Record formats, the `Store` interface and its `Page` listing type, `memoryStore()`, `loadPlacement()` (§7.4), and `RecordMigration` and `recordMigrations`, the stored-record migrations `liveframe migrate` applies (§13) |
  | `@arnilo/liveframe/host` | Host-API-free `renderPlacement()`, `renderPlacements()` (with its `PageRequest` type), `handleIntent()`, `dependents()` and `linked()`: the ordered, stateless render and intent pipeline (§7.7), with its `Served`, `Rendered`, `HostWiring` and `HostEvent` types, and `toServedRecord()`, `reviveServed()` and `validateServedRecord()` for the `ServedRecord` format, with the `ServedStore` and `SessionRecord` types and `memoryServedStore()`, and `createSession()` over them |
  | `@arnilo/liveframe/store/fs` | `fileStore(dir)`, which reads and writes the file system |
  | `@arnilo/liveframe/preview` | The `Runner` interface with its `RenderJob` type, `renderAll()`, `inProcessRunner()`, `templateRunner()` and `createPreview()` (§7.5), plus the type-only `PreviewSession`, `PreviewBinding` and `AuthoringConfig` |
  | `@arnilo/liveframe/authoring` | Host-API-free `createAuthoring()` with fifteen typed authoring operations; requires the host's runner |
  | `@arnilo/liveframe/runner-kit` | Host-API-free `renderModule()`, `renderTemplatePackage()` and `linkPackage()`, the in-sandbox half of a runner, and `validatorFor()`, the validator its host half and R9 share (§7.5) |
  | `@arnilo/liveframe/template` | Host-API-free `validateTemplate()`, `renderTemplate()` and the expression language: `checkExpression()`, `evaluate()` and the `Template`, `TemplateNode` and `Expr` types (§7.6) |
  | `@arnilo/liveframe/runner-kit.bundle.js` | The same kit with the SDK and validator as one self-contained ES module: no `import()`, `import.meta`, relative or bare imports, and no `node:`/`bun:` references (checked with `acorn` by the archive gate). One namespace serves all three SDK specifiers. Not an isolation boundary |
  | `@arnilo/liveframe/validator.bundle.js` | The root exports as one self-contained ES module under the same archive checks. No SDK render path, `renderModule` or `linkPackage`: a validating host never runs widget code. Needs no non-ECMAScript globals |
  | `@arnilo/liveframe/surface.bundle.js` | The root exports and `/surface` as one self-contained ES module under the same archive checks, for a client that embeds a JavaScript engine and draws without a browser. Tested in QuickJS with no host API |
  | `@arnilo/liveframe/preview/capture` | Host-API-free `capture()`, `CaptureBackend` and `playwrightBackend(playwright)` (§7.5) |
  | `@arnilo/liveframe/preview/worker` | `workerRunner()`, which needs the `Worker` global |
  | `@arnilo/liveframe/preview/react` | `<Preview>`. Like `/react`, it needs the optional `react` peer |
  | `@arnilo/liveframe/conformance` | Host-API-free catalog, design-system, store, runner and intent-endpoint suites: `catalogSuite()`, `designSystemSuite()`, `storeSuite()`, `servedSuite()`, `runnerSuite()`, `hostSuite()`, `nativeRendererSuite()` for a renderer without a browser, plus `ConformanceCase` and `ConformanceFailure` |
  | `@arnilo/liveframe/conformance/react` | `rendererSuite()` (server cases), `rendererBrowserSuite()` (browser cases, including an update of overlapping style props (§6.3); for a catalog with a `structure` table (§5), also that every drawn part is built as the table says) and `conformancePage()` (the app's in-page host, which loads `structureCss`); needs the optional `react` and `react-dom` peers |
  | `@arnilo/liveframe/conformance/dom` | `domRendererBrowserSuite()` and `domConformancePage()`: the renderer cases against an app's `/dom` implementations, the server suite's structural cases run on the page (§11), and the `structure` case and sheet as in `/conformance/react`. No framework |

- Optional packages released in lockstep with the core from one Bun workspace (same version, peer range `@arnilo/liveframe: ~<own version>` (`~X.Y.Z`, `~X.Y.Z-0` for a prerelease; `decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md`), `engines.bun >= 1.4.2`; the split rule above is met by their different dependencies and audiences). **`@arnilo/liveframe-runner-quickjs`** exports `quickjsRunner()` (§7.5); it depends on `quickjs-emscripten-core` and `@jitl/quickjs-wasmfile-release-sync` (pinned) and ships a child-process entry (`dist/child.js`). No Node runtime is supported (`decision-logs/2026-11-08-2310-isolated-runner-starter-and-workspace.md`).
- **`@arnilo/liveframe-starter`** (same lockstep) is a starting point for a host, not part of the core contract (§3): the `starter.ui@1` catalog (the §5 primitive set plus `hint`, `radioGroup`, `radio`, `slider`, `progress`, `dateField`, `richText`, `chart`, `table`, `tableRow`, `tableCell`, `dataTable`, `meter` and `upload`), the `starter.ui@2` catalog (with narrowings such as `parents` on `radio`, `tableRow` and `tableCell` (§5) and declared `vocabulary.icons`), React implementations on React Aria Components, three themes, one design system with a role-aliased tone axis and an extension property, and `styles()`. Its React peers (`react`, `react-dom`, `react-aria-components`, `@internationalized/date`) are optional (`peerDependenciesMeta`), required only for the root export.
- **`@arnilo/liveframe-starter/dom`** exports framework-free DOM implementations (`domImplementations`, `domImplementationsV2`) for every kind of both catalogs, with overlays built on `openOverlay`, and re-exports the React-free `catalog`, `catalogV2`, `themes`, `designSystem`, `styles` and `primitiveCss`. Both registries pass `catalogSuite`, `designSystemSuite({ contrast: true })`, `rendererSuite`, `rendererBrowserSuite` and `domRendererBrowserSuite` (plain and inside `<lf-surface>` in shadow mode) in CI.
- **`@arnilo/liveframe-a2ui`** (same lockstep) exports `fromA2ui(messages, mapping, options?)`: A2UI v0.9.1 (and v0.9) → element JSON, snapshot only, returning `Result<{ elements, initialLocal, origins }>`. The app supplies the component, action and `local` mapping; a component, property, variant or event it does not name is an error. Client functions other than `formatString` over data paths, themes, SVG paths, data-model upload, `deleteSurface` and a second surface are refused with a pointer into the A2UI input. The converter checks shape only: `renderElements` validates its output against the app's validator (law 2). It has no dependency beyond its core peer and the core holds no A2UI knowledge.
- `schemas/tree-patch.json` has `$id: urn:liveframe:tree-patch:1`.
- A JSON Schema for every format is published at `@arnilo/liveframe/schemas/<format>.json`, so apps and agents in any language can validate the documents. The element JSON Schema and the template authoring schema are the exceptions: they depend on one catalog, so they are generated per catalog with `liveframe gen --elements-schema` and `--template-schema` instead of shipped for all. Each document's `$id` is `urn:liveframe:<format>:1` — the format and its version, never a domain or a package version — and cross-document references use those ids, so registering the published schemas resolves them without a network fetch. The files ship inside the package; a format version is a new id, never a moved one.
- The data files resolve through `exports` as well: `@arnilo/liveframe/package.json`, `@arnilo/liveframe/conformance/corpus/<format>/<document>.json`, `@arnilo/liveframe/conformance/hash/<file>.json`, `@arnilo/liveframe/conformance/override/<file>.json`, `@arnilo/liveframe/conformance/patch/<file>.json` and `@arnilo/liveframe/conformance/runner/<file>.json`. Each data directory is its own explicit pattern, never one `./conformance/*` that would overlap the `./conformance`, `./conformance/react` and `./conformance/dom` code subpaths. `import.meta.resolve` finds them under both Bun and Node, so a port needs no path into `node_modules`.
- What the package ships, and nothing else: `dist/` compiled ES2022 JavaScript with `.d.ts` declarations, `schemas/*.json`, `conformance/` (the language-neutral corpus, hash and patch vectors and runner fixtures), `docs/*.md`, the core release registers `scripts/release/api/register-<version>.json` (the break-to-heading table `liveframe check` reads), `README.md`, `CHANGELOG.md`, `SECURITY.md`, `LICENSE` and `package.json`. No `.ts` or `.tsx` sources, tests, fixtures or proof code. Each subpath's `exports` entry names its declaration and its JavaScript, and the binary is `dist/cli/liveframe.js`.
- Runtime matrix. The backend subpaths (`/store/fs`, `/preview/worker`, the in-process package loader and the CLI) need Bun ≥ 1.4.2. The host-API-free subpaths need ES2022 plus only the globals listed below. The browser subpaths (`/css`, `/react`, `/dom`, `/dom/element`, `/preview/react`, `/conformance/react`, `/conformance/dom`) need any ESM bundler. `react`/`react-dom`, `playwright` and `@modelcontextprotocol/server` are optional peers, each with a subpath that needs it.

| Host-API-free subpath | Non-ECMAScript globals |
|---|---|
| `.` | none |
| `sdk` | none |
| `css` | none |
| `authoring` | `TextEncoder`, `TextDecoder`, `URL`, `console` |
| `runner-kit` | none |
| `template` | none |
| `surface` | none |
| `host` | `setTimeout`, `clearTimeout`, `console` |
| `preview/capture` | `TextEncoder`, `TextDecoder`, `URL` |
| `conformance` | `setTimeout`, `clearTimeout`, `TextDecoder`, `console` |
| `pack` | `TextDecoder`, `console` |
| `store` | `console` |
| `preview` | `setTimeout`, `clearTimeout`, `TextDecoder`, `console` |

Paths are relative to `@arnilo/liveframe`; `.` is the root export. The `sdk` row includes `/sdk/gen` and both JSX runtimes; `/runner-kit.bundle.js`, `/validator.bundle.js` and `/surface.bundle.js` also need no non-ECMAScript globals. Entries include bundled dependencies: Acorn guards its unused `console` warning, and the packer's source-map codec optionally uses `TextDecoder` with a pure JavaScript fallback. Preview timers bound module loading, and the runner conformance cases reach them through the reference renderers; capture needs the Encoding and URL APIs. Authoring reaches capture. Source, compiled output and browser bundles are checked against this table in CI.

- Peer ranges start at the oldest version that passes the suites covering them: `react` and `react-dom` `^19.0.0`, `playwright` `^1.49.0` (the version that added `locator.ariaSnapshot()`) and `@modelcontextprotocol/server` `^2.0.0`. `scripts/release/peer-floors.ts` installs each floor into a temporary copy of the checkout and runs those suites; a range widens only when that run passes.
- One CLI, `liveframe`, exposed through the package's `bin` (`liveframe gen`, `liveframe gen --check`, `liveframe gen --implementations`, `liveframe gen --elements-schema [--local <file>] [--strict [--depth <n>]]`, `liveframe gen --template-schema [--bound] [--structured-subset | --strict [--depth <n>]]`, `liveframe gen --digest [--bound] [--index | --kinds <a,b,...>]`, `liveframe check`, `liveframe check-packages`, `liveframe migrate`, `liveframe preview capture`, `liveframe mcp`). `playwright` is an optional peer dependency, needed only by `preview capture`. With no command or an unknown one, it prints every command's usage and exits 2.

  `liveframe gen` writes a widget's typed component module into the app (§7.2). `--elements-schema` writes the per-catalog agent JSON Schema (or with `--strict [--depth <n>]`, a non-recursive all-required strict structured-output form). `--digest` writes the per-catalog agent description (or with `--index` a short one-line-per-kind index, and with `--kinds` detail for only the named kinds). `--template-schema` writes the per-catalog JSON Schema of template widgets (§7.6, optionally narrowed by `--manifest` and `--capabilities`, reduced by `--structured-subset`, or emitted in strict structured-output form by `--strict [--depth <n>]`; `--bound` with `--manifest` writes the data-bound surface form instead, as does `--digest --bound`), and the same emitters are importable from `/sdk/gen`.
- `liveframe check <dir> [--catalog <file> --capabilities <file>]` validates every JSON document under a directory with its format's install validator, chosen by its `format` field. In a `fileStore` layout it also checks placements, style records (with their theme or design-system body), states and packages, which are verified and never run. A document that needs the install fails when checked without it, and a template is checked against the one manifest in its directory.
- It prints `{ file, format, ok, errors, migration? }` per document. `migration` names the migration-guide heading of a registered break whose `documents` entry matches the error's format, kind and pointer. A file with no known `format` and no store position is `skipped`, never `ok`. It never writes, and exits 0 when all pass, 1 when any fails and 2 on a usage error.
- `liveframe migrate <dir> --to <version> [--catalog <file> --capabilities <file>] [--write]` applies the record migrations registered up to `<version>`. A `RecordMigration` (`/store`) is a pure function from one stored document of a `format` to another, or `undefined` for no change, with the `release` that registered it and the migration-guide `heading` that describes it. `recordMigrations` holds them in order. Without `--write` the command prints the plan and exits 1 when there is work. With `--write` it validates every rewritten document before writing any, renames each temporary file into place, and then runs `liveframe check`. A package is never rewritten; a break that reaches one is reported with its heading for the author to repack. With nothing to apply it prints "nothing to migrate" and exits 0.
- **In-process authoring.** `/authoring` exports `createAuthoring({ catalog, capabilities, runner, limits?, loadPackage?, proposeInstall?, proposePlacement?, resolvePreviewSource?, preview?, capture?, maxCaptureCells?, exposeMeta? })`.

  Catalog and capabilities are validated documents; the runner is required.

  Its fifteen async operations return `Result<T>`: `listPrimitives({ kinds? })`, `listVocabulary()`, `listCapabilities()`, `listLibraries()`, `generatedTypes({ module? })`, `checkElements(input)`, `open({ id, version, hash })`, `packDraft({ files, entry, manifest, scenarios })`, `patchTemplate({ operations })`, `diff({ a, b, capture? })`, `renderScenarios({ scenario?, state?, context?, outcomes?, live? })`, `setState({ origin: { nodeId, event }, value? })`, `capturePreview({ scenarios?, widths?, themes?, designSystems?, layout?, media?, local?, live? })`, `proposeInstall()` and `proposePlacement({ package, slot, params })`.

  Their values, errors and bounds match the MCP tools below, except capture returns cells with coordinates, errors, `aria: string | null`, `png: Uint8Array` only when `layout: true` was asked, `layout: CellLayout | null`, and only when `media` was asked, `media: CaptureMedia`.

  Inline drafts in `packDraft()` and `pack_draft` accept up to 64 source files and 1048576 aggregate bytes of UTF-8 source text. The manifest, scenarios and template share a separate 1048576-byte budget in compact UTF-8 JSON, with up to 512 nested containers per document. Exceeding a bound returns `limit-exceeded` at `/files`, `/manifest`, `/scenarios` or `/template` before manifest validation or transpilation.

  It writes no files and loads neither MCP nor Playwright.

  Missing capture configuration returns `not-found`.
  The nine draft, diff, capture and proposal operations share one arrival-order queue; catalog reads stay concurrent. The preview binding is lazy, reused after success, retried after rejection, and closed by `close()`; the host owns the runner. `outcomes: true` returns statuses after expanding each selected scenario with exactly one `sourceOutcome` source (with or without `pending`) using `outcomeScenarios()` (§7.3); scenarios with none remain unchanged, and two is `invalid-document` at `/scenarios/<index>`. Expansion errors return before rendering anything. Expanded renders use a separate surface and revision sequence and leave the preview selection, state and package unchanged. Authoring grants no store, dispatcher, resolver, installation, placement or approval authority (law 4).
- **`liveframe mcp <config-module>`** is an authoring-time MCP server for coding agents, serving the MCP protocol over stdio. The module default-exports an `AuthoringConfig`: `{ catalog, capabilities, runner?, trustDrafts?, urlHosts?, limits?, libraries?, loadPackage?, proposeInstall?, proposePlacement?, resolvePreviewSource?, preview?, capture?, captureAllowHosts?, maxCaptureCells?, exposeMeta?, draftRoot? }`. The server validates `catalog` and `capabilities` on start; an invalid config prints typed `LiveframeError`s to stderr and exits 2. Stdout carries only the protocol.

  It holds one preview session (§7.5) for its lifetime, rendered by `config.runner`, so preview and production use the same runner. The server never chooses a runner: a config with no `runner` must set `trustDrafts` to exactly `true`, or the server prints `invalid-document` at `/runner`, naming both options, and exits 2 before starting any runner. With `trustDrafts: true` and no runner, drafts render in `workerRunner()`, and the server prints one stderr line at startup saying drafts run with this process's permissions and recommending an isolated runner for an untrusted agent. When `@arnilo/liveframe-runner-quickjs` resolves from the config module's directory, that line and the exit-2 error gain a second sentence with the exact config line (`runner: await quickjsRunner()`); nothing else changes.

  `AuthoringConfig.limits?` and `createAuthoring({ limits? })` use the preview session's `RenderLimits` contract (§7.5), including host validation and outcome expansion. Invalid limits throw `LiveframeFailure` at construction; the CLI prints the typed `invalid-document` error at `/limits` and exits 2. Tree limits do not change tool response or capture bounds.

  `AuthoringConfig.libraries?` and `createAuthoring({ libraries? })` (and `createPreview({ libraries? })`, §7.5) are the library packages (§7.3) the host supplies to drafts that import `liveframe:lib/<id>@<version>`. They are the host's alone (law 4): no tool installs, uploads or names a library, `pack_draft` refuses a `libraries` argument as `invalid-document` at `/libraries`, and the agent can only read each library's id, version, hash, exports and specifier through `list_libraries`. A draft packs with them (`pack()`'s `libraries`) and the session's runner receives the same list as `RunnerOptions.libraries`, so preview loads libraries as production does. A library that is not supplied is `not-found`, with a message saying the host did not supply it, and one whose content does not match its hash is `hash-mismatch`. Invalid entries throw `LiveframeFailure` at construction (`/libraries/<index>`); the CLI exits 2.

  `AuthoringConfig.maxCaptureCells?` and `createAuthoring({ maxCaptureCells? })` set the per-call capture cell bound: an integer from 1 to 48, default 12. An invalid value is `invalid-document` at `/maxCaptureCells`: the CLI exits 2, and the synchronous `createAuthoring()` constructor throws `LiveframeFailure` carrying that error. The tool description states the configured bound. This bounds cells, not bytes; dense or tall pages may require narrower axes to fit a client's transport limit. The general `capture()` API's `maxCells` semantics are unchanged.

  `config.preview(binding)` binds the app's own `<Preview>` page to that session; the library ships no page (§3). It is called at most once — lazily, on the first capture, from a single shared promise so concurrent captures cannot bind twice, and a rejected binding is not cached — and the binding it returns is closed on shutdown. `pack_draft`, `render_scenarios`, `set_state` and `capture_preview` run one at a time in arrival order, so a capture always shows the draft packed before it; the catalog tools stay concurrent. Each capture reads its bytes directly from the library result. `config.capture?: CaptureBackend` overrides the CLI's lazy Playwright default; untagged backend failures map to `render-failed`.

  `tools/list` holds exactly fifteen tools, each returning JSON in one text block. Each tool advertises a `title` and explicit `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint` annotations as listed in [the MCP guide](mcp.md#the-tools). Annotations are client hints only: they never change execution or enforce permissions or isolation. `propose_install` and `propose_placement` set `openWorldHint: true` because they hand proposals to the app's own proposal flow. `open_package` and `diff_packages` set it because they read through the app's `loadPackage` hook. `render_scenarios`, `capture_preview` and `set_state` also set it because live previews can read sources through the host hook. Host-supplied runners, hooks and backends retain their own authority:

  Every tool also advertises a self-contained `outputSchema` built from the published format schemas, with only local `$ref`s.

  Each successful result adds `structuredContent` equal to the JSON value in its first text block: the definitions array, vocabulary object, capabilities document, generated module object, node count object, opened package, draft summary, tree/status-array union, state tree, package diff, install or placement proposal result or capture cell-metadata array described below.

  Existing text blocks remain byte-identical, including capture's accessibility text and image blocks; capture structured output contains coordinates and errors, plus `layout` when requested.

  Capability and draft `meta` obey `exposeMeta` in both representations.

  Error results retain `isError: true` and their text and omit `structuredContent`.

  SDK 2.4.0's `2026-07-28` codec returns values directly; for protocol `2025-11-25` it wraps non-object-root schemas and structured values as `{ result: value }` (`list_primitives`, `list_libraries`, `render_scenarios` even when returning a tree, and `capture_preview`).

  Object-root results stay unwrapped.

  - `check_elements({ elements, actions?, state?, local?, initialLocal?, navigate?, sources?, data?, strict? })` checks element JSON (§7.2) against an ephemeral manifest under the session catalog, capabilities, URL policy and limits. Supply `local` and `initialLocal` together. With `sources`, even `{}`, it checks one bound node and rejects undeclared source reads as `unknown-name`. Only this form accepts sample `data`. With `strict: true` it first normalizes the corresponding strict form. Success returns `{ nodes }`, counting rendered nodes or, for a bound node without data, the minimum guaranteed by static validation. Element errors point into the normalized document, and normalization errors point into the strict input. The check never calls the draft runner, resolves sources, dispatches intents or changes the draft, selection or intent log.
  - `open_package({ id, version, hash })` selects an installed package as the current draft without running it. Both authoring entry points accept an optional `loadPackage(ref)` returning a promise of `{ package, files?, entry? }` or `undefined`. An absent hook gives `not-offered` before argument checks. A reference has exactly a manifest id and semantic version (each at most 64 characters) and a package hash (§7.3). Invalid fields give `invalid-document` at their pointers. A thrown hook gives `render-failed` with "loadPackage hook failed", a missing result gives `not-found` and a malformed envelope gives `invalid-document`.
  - `patch_template({ operations })` applies 1–64 ordered edits to a copy of the current template. The operations array may span at most 262144 UTF-8 JSON bytes. Each edit has an `op` and a non-empty RFC 6901 `pointer`. `set` writes a JSON `value` to an object member or existing array element. `insert` splices a `value` at an array index up to its length or appends at `-`. `remove` deletes an existing member or element. Segments named `__proto__`, `prototype` or `constructor` are forbidden. Missing paths yield `not-found` at `/operations/{index}/pointer`. The tool repacks with the current manifest and scenarios and returns the `pack_draft` summary. Only success replaces the draft and clears the selection.

    The session verifies the package once and checks its id, version and hash before adoption (§7.5). Mismatches give `invalid-document` at `/id` or `/version`, or `hash-mismatch` at `/hash`. Failure keeps the previous draft. Success returns the reference fields, manifest and scenarios. A template adds `kind: "template"` and its template. Code adds `kind: "code"` and `sourcesAvailable`, true only when the supplied files and entry repack to that hash. Only then are both returned. The linked module stays private. The session retains manifest metadata even when hidden from the result.
  - `diff_packages({ a, b, capture? })` compares two versions of one widget without changing the current draft, selection or intent log. Each side is `"draft"` (`not-found` at `/a` or `/b` when absent) or a `PackageRef` loaded and verified through `loadPackage` (`not-offered` at `/a` or `/b` when unconfigured; ref, hook, verification and pin errors rooted under `/a` or `/b`). It classifies the manifest delta with `classifyPackageChange` (§7.3) before running any code.

    Scenarios appear in deterministic order (`a`'s order then `b`-only). A scenario present on one side is `{ scenario, only: "a" | "b" }`. A shared scenario renders both sides under the same `surfaceId` with advancing revisions, validates both trees and compares them with `diffTrees` (§9.1) under the 256 KiB patch bound. Render, validation, diff or bound failures record `{ scenario, errors: { a?, b? } }` and leave other scenarios comparing.

    When `capture` is given, shared scenarios (or requested `capture.scenarios`, each required on both sides else `unknown-name` at `/capture/scenarios`) are captured on isolated sessions for `a` then `b`. Both sides count together against `maxCaptureCells` (`2 × cellsPerSide <= maxCaptureCells`, refused with `limit-exceeded` at `/capture` before any cell is captured). Cell metadata appears in `captures: { a, b }`, with text and PNG blocks labelled `a: <scenario> @<width>px` then `b: <scenario> @<width>px`.
  - `propose_install()` hands a copy of the current packed draft to the optional `proposeInstall(pkg)` hook and returns `{ proposalId, package: { id, version, hash } }`. Without the hook, it returns `not-offered` at `""`; without a packed or opened draft, `not-found` at `""`. Only the current packed draft can be proposed, so the proposed hash is the previewed hash. A thrown hook or a return value without a valid `proposalId` (1–256 characters, no lone surrogates) returns `render-failed` with the fixed message "proposeInstall hook failed" and never returns the hook's own text. The library installs and approves nothing.
  - `propose_placement({ package, slot, params })` validates `package` (`PackageRef`, rooted at `/package`), `slot` (1–64 characters matching `^[A-Za-z0-9._-]+$`, at `/slot`) and `params` (JSON, at `/params`, and checked against `manifest.params` when `package` matches the current draft, failing with `invalid-prop` at `/params...`), then calls the optional `proposePlacement({ package, slot, params })` hook and returns `{ proposalId }`. Without the hook, it returns `not-offered` at `""`. A thrown hook or invalid `proposalId` (1–256 characters, no lone surrogates) returns `render-failed` with the fixed message "proposePlacement hook failed". The library writes no placement and approves nothing; proposal persistence, `rebasePlacement`/`diffPlacement` against stored placements, review and approval belong to the app.
  - `list_primitives({ kinds? })` — every definition in full, or the named kinds: props schema, children, events with `carries`, variants, slots, style props, `description` and `deprecated`.
  - `list_vocabulary()` — `{ catalogId, vocabulary }`: the id a manifest must name, then the catalog's color, surface, fillable and typography roles, tones, `surfaceTypography`, and the `space`, `radius`, `size` and `bp` names.
  - `list_capabilities()` — each source's params and result schemas, each action's args schema, and the declared `resources`. It never calls a resolver. Capability `meta` is omitted unless the config sets `exposeMeta: true`.
  - `list_libraries()` — the library packages the host supplied as `config.libraries`: `{ id, version, hash, exports, specifier, description? }` each, empty when there are none.
  - `generated_types({ module?, manifest?, local?, bound?, index?, kinds? })` — `{ note, types }`, with `types` byte-identical to the selected `liveframe gen` output: `"types"` (default), `"implementations"` (`--implementations`), `"elementsSchema"` (`--elements-schema`; the optional `local` argument, an object schema checked like a manifest's `local` with errors rooted at `/local`, gives `--local`), `"templateSchema"` (`--template-schema`, from the server's capabilities; optional `manifest` adds the draft's paths, state keys and actions, with errors rooted at `/manifest`) or `"digest"` (`--digest`, from the server's catalog and capabilities; `local` as for `"elementsSchema"`).

    With `"digest"`, `index: true` gives `--index` and `kinds` gives `--kinds`; the two are mutually exclusive (`invalid-document` at `/index`), accepted only for `"digest"` (`invalid-document` at `/index` or `/kinds`), an empty `kinds` list is `invalid-document` at `/kinds`, and an unknown kind is `unknown-component` at `/kinds/<index>`. With `"templateSchema"` or `"digest"`, `bound: true` and the ephemeral `manifest` give `--bound`; `bound` without a manifest is `invalid-document` at `/manifest`, and with another module at `/bound`. The note names the file to save. Omitting `module` preserves the original result; an unknown selector is `invalid-document` at `/module`, with all five accepted values in `expected`.
  - `pack_draft({ files, entry, manifest, scenarios })`, `pack_draft({ template, manifest, scenarios })` for a template widget (§7.6), or `{ dir, entry? }` with `config.draftRoot` (a directory holding `template.json` is a template draft and takes no sources or `entry`) — inline input is `session.update()`'s input, returning `{ hash, id, version, description?, scenarios }` (and the manifest `meta` only when `exposeMeta` is true) or the pack errors; a failed pack keeps the previous package.
  - `render_scenarios({ scenario?, state?, context?, outcomes?, live? })` — one scenario's tree of at most 256 KiB (262144 bytes of JSON; past that, `limit-exceeded` at `/scenario`, naming the size and the limit) or its `LiveframeError`s, or every scenario's status — `{ scenario, ok: true, nodes }` for each renderable scenario, plus each distinct error once as `{ ok: false, kind, pointer, message, expected?, scenarios }` — distinct by `kind`, `pointer`, `message` and `expected` — where `scenarios` names the scenarios that share it.

    The optional boolean `outcomes: true` expands each selected scenario's single `sourceOutcome` source into `ok`, `unauthorized`, `unavailable`, `stale`, `failed` and, when declared, `pending`, always returning statuses even with `scenario`.

    Scenarios with no outcome source render once; more than one is `invalid-document` at `/scenarios/<index>`.

    Non-boolean `outcomes` is `invalid-document` at `/outcomes`. With `live: true` the session resolves sources through the host's `resolvePreviewSource` hook (§7.5). Non-boolean `live` is `invalid-document` at `/live`. Combining `live: true` with `outcomes: true` is `invalid-document` at `/outcomes`.

  - `set_state({ origin: { nodeId, event }, value? })` — applies an offered `setState` through `session.intent` and returns the new tree under the same 256 KiB bound.

    Only a successful single-scenario render establishes a selection; checks and outcome expansion leave it unchanged.

    A successful repack clears it; a failed pack retains it.

    Without one, return `not-found` with "Call render_scenarios with a scenario first".

    Unknown nodes/events return `not-found` at `/origin/nodeId` or `undeclared-event` at `/origin/event`.

    Actions are refused as `invalid-prop` at `/origin/event` before the session can log them.

    The server supplies the current surface/revision and completes the offered intent using its literal value or the supplied event value; invalid values retain the intent validation error.

    Missing or malformed origin is `invalid-document`.

    The bound page and capture preserve changed state when reading the same scenario.

  `config.draftRoot?: string` opts the CLI into directory reads.

  A relative root resolves from the server's working directory at startup; it is canonicalized and must name an existing directory, or startup reports `invalid-document` at `/draftRoot` and exits 2.

  `dir` must be a non-empty relative path with no `..` segment.

  The reader selects top-level `.ts`/`.tsx` files plus `manifest.json` and `scenarios.json`, defaults `entry` to `entry.tsx`, ignores unrelated files and never recurses or executes code.

  The canonical directory and every selected file must stay beneath the root at path boundaries; selected files must be regular files with exactly one link. Each file is opened without following a final symlink; its handle must match the contained path's device and inode, and its bytes are read from that handle.

  Reads are limited to 128 sources and 1048576 aggregate bytes including JSON, checked before allocating contents and during reading.

  The packer's emitted-code limit remains separate.

  Directory reads join the draft queue before packing; `/authoring` stays inline-only.
  Every reader error points to `/dir`: `invalid-document` for invalid paths, escapes, malformed JSON, non-regular or multiply linked files, a file replaced after its check, or combining `dir` with `files`, `manifest` or `scenarios`; `not-found` for an unconfigured `draftRoot` or missing directory, JSON file or entry; `limit-exceeded` for read bounds. Document validation after reading keeps normal document-root pointers. The reader assumes host-controlled directories: a swapped file is refused, but it is not a sandbox against concurrent replacement of the directories above it.

  `pack_draft` and `render_scenarios` declare only a permissive top-level object — a description per argument and the published schemas in `$defs` for reference — and validate inside the handler with the same format validators the library uses. Each inline-required `pack_draft` property's description says "Required"; missing keys return `invalid-document` at `/files`, `/entry`, `/manifest` or `/scenarios`, reporting every missing key; a draft that names `template` is a template draft, and `files` or `entry` beside it is `invalid-document` at that key. Errors inside a template are rooted at `/template`. An argument error is therefore always a `LiveframeError[]` rooted at the document an agent edits (`/manifest/id`, `/scenarios/0/params`), never the MCP layer's own validation string. Non-object `arguments` (null, arrays, strings or numbers) are protocol errors rejected before the handler; omitted arguments reach it as an empty object.
  - `capture_preview({ scenarios?, widths?, themes?, designSystems?, layout?, media?, local?, live? })` — captures the bound page's cells, 12 per call by default (configurable up to 48), returning each cell's coordinates, accessibility snapshot, `LiveframeError`s and PNG as image content. `live: true` enables live reads for renders through the bound session during capture. The flag is cleared when capture ends, including on failure. A missing hook returns `not-offered` at `/live` before binding the page or launching the browser.

    With `layout: true` each cell's metadata also carries its structural `layout` (§7.5), so a row and a stack, or a row too wide for its cell, are told apart by numbers rather than image height; an oversize record is `limit-exceeded` at `/layout`.

    With `media` every requested value multiplies the cells, each cell metadata carries its own `media` point, and the axes, `textScale` validation and the `not-found` refusal are those of §7.5.

    Its own failures are typed: an undeclared axis value is `unknown-name`, exceeding `maxCaptureCells` is `limit-exceeded` before any screenshot, with the configured bound, `maxCaptureCells` and axis-narrowing arguments in the message, an unreachable or never-ready page, a missing `preview()` and missing Playwright or Chromium are `not-found` (with the install command), and anything else keeps its message as `render-failed`.

  The server is authoring-only (law 4): it holds no store, dispatcher, credentials or data resolver of its own. Its only intent path, `set_state`, applies an offered `setState`; no tool runs, logs or dispatches an action. No tool installs, places or approves a widget. Optional host-supplied hooks may read an installed package (`loadPackage`), resolve read-only source data for a preview (`resolvePreviewSource`), or hand a verified draft or placement to the app's proposal flow (`proposeInstall`, `proposePlacement`); the app decides inside each hook what the agent may see and what happens to a proposal, and every value returned is untrusted until validated. Without a hook, the operation fails with `not-offered`. The bound page receives trees only, never draft code (law 1). The MCP SDK is an optional peer dependency, needed only by this command; a missing SDK is reported with how to install it, and `liveframe gen` runs without it.
- Everything outside `/react`, `/dom`, `/dom/element`, `/store/fs`, `/preview/worker`, `/preview/react`, `/conformance/react`, `/conformance/dom` and the CLI is host-API-free, and CI checks it. `/dom`, `/dom/element` and `/conformance/dom` may use DOM globals but import no framework. `/css` returns strings and plain objects; inserting a sheet through `<style>`, `<link>` or a CSP nonce is the host's job. Across the library subpaths, the only dynamic `import(` is the package loader in `/preview` (§7.5), and the scan names that file as its only exception. The CLI may lazily import command-specific optional peers: `playwright` for capture and the MCP SDK for `liveframe mcp`, and it may import the host's config module named on the `liveframe mcp` command line. `liveframe gen` must run without either peer installed.

**Conformance contracts.** The kit tests the app's side of the catalog, styling, renderer and store contracts; library-internal correctness stays in the library's own tests.

- Every suite returns `ConformanceCase[]`: `{ name: string; run(): Promise<void>; timeout?: number }`, with timeout in milliseconds. The app registers each case with its own runner's `test(name, fn, timeout)`. The kit imports no test runner or assertion library. A failing case rejects with `ConformanceFailure`, an `Error` whose `rule` names the case, `spec` identifies the enforced section, and `details` holds bounded strings or the library's `LiveframeError[]`.
- An app needs one import of the kit per environment. The host-API-free suites need no React installation; renderer suites and the page host use the React subpath, or `/conformance/dom` for an app that draws with `/dom`.
- The renderer cases are defined once and run against either adapter; `/conformance/react` and `/conformance/dom` differ only in how they mount. `/dom` has no server rendering, so `domRendererBrowserSuite()` runs `rendererSuite()`'s structural cases (registry, surface attributes, root slot classes and styles, invalid arrival, references, failed binding) on the app's page, under the same names, followed by `rendererBrowserSuite()`'s cases without hydration. For a catalog with a slot kind, both suites add the structural case `slot_nodes_draw_what_fill_returns`: the suite's renderer passes a filler that draws one empty `span` carrying `data-lf-fill` with the slot's name, each slot node of each example must draw it exactly once, and the case fails when no example holds a slot node.
- Both browser suites run `a_style_update_draws_what_a_fresh_mount_draws` (§6.3): the survival tree's root gets `padding` and `paddingTop`, a revision changes only `padding`, and its computed paddings must equal those of a fresh mount. The case is left out when the root's kind does not take both props or the catalog declares fewer than two space names.
- Both browser suites run the overlay lifecycle cases (`overlay_keeps_surface_scope`, `overlay_exit_finishes_before_unmount`, `open_overlay_locks_scroll_and_makes_background_inert`, `announcement_is_spoken_once_in_order`, `overlay_responsive_values_follow_the_surface`) on each declared overlay kind. The announcement case fails an overlay that inerts or `aria-hidden`s the surface's live regions; the responsive case checks that the portal stays a fixed, viewport-sized box, is no query container, and names the breakpoints the wrapper reaches. A dialog built on `openOverlay` and no behaviour library passes them in both adapters (`helper_dialog_passes_the_overlay_conformance_cases_in_react` and `…_in_dom`).
- Both browser suites run `bulk_action_sends_the_selection` when the catalog declares a selection carry: a primitive raises a selection and a bulk action sends it once, complete and offered. When a manifest action takes both a collection handle and a selection, they also run `select_all_over_a_handle_sends_one_small_selection` on the `selection` fixture, with pages answered from the `resources` fixture: the action carries the handle a drawn primitive holds and an `exclude` selection, never a row (LF-37).
- Both browser suites run four shortcut cases on the app's `shortcuts` fixture (`{ tree, focus, input, conflict }`): `shortcut_dispatches` (a `mod` chord pressed with focus in the surface raises its node's event once, offered), `shortcut_scope` (a `"node"` chord wins only while its node holds focus), `shortcut_conflict_is_reported` (two rendered gated holders: the first raises and `shortcut-conflict` names both) and `shortcut_does_not_fire_in_a_text_input_without_a_modifier` (and does with `mod`, and does outside the input). The fixture's buttons carry their `domId`.
- Both browser suites run five drag cases. When the catalog declares a reorder event, the app's `reorder` fixture (`{ tree, items }`: a node whose reorder event raises a host intent, with three children, and their focusable elements) drives `reorder_by_pointer_sends_one_intent`, `reorder_by_keyboard_sends_one_intent` (which also draws the next revision with the move applied and expects focus on the moved item) and `reorder_cancelled_with_escape_sends_nothing`. When it declares a drop event, the `drop` fixture (`{ tree, source, target }`) drives `drop_by_pointer_carries_the_source_payload` and `drop_by_keyboard_carries_the_source_payload`. Each sent intent must be offered (§8).
- Both browser suites run `navigate_is_delivered_to_the_app` when the manifest opts in to navigation: a primitive raises a `navigate`, `onNavigate` receives each target in order with an origin naming the accepted surface and revision, and nothing reaches `onIntent`. The app supplies a `navigation` fixture (`{ tree, act, targets }`).
- `rendererSuite()` adds one React-only case, `surface_streams_inside_suspense_with_the_same_markup`, and `rendererBrowserSuite()` adds `surface_hydrates_inside_suspense_without_recoverable_errors`; `/conformance/dom` defines neither. The app's page calls `domConformancePage()` with its catalog, DOM implementations, styles and `fallback` (and optional `element: true` to mount through `<lf-surface>` in shadow mode). A structural case also fails an example during which an implementation threw.
- Browser cases run in the app's test process through an app-supplied Playwright `Page`. The app bundles and serves its own page, whose entry calls `conformancePage()` with its catalog, implementations and styles. The kit bundles and serves nothing, and uses Playwright types without loading it at runtime. The page host accepts UI trees and style identities, never widget code (law 1); it records intents without dispatching actions or granting authority (law 4).
- `catalogSuite` also fails a string prop named like a URL (`href`, `src`, `url`, or ending in `Href`, `Src`, `Url`; nested props included) that declares no `url` rule, `pattern` or `enum` (§5).
- Fixtures are app-supplied trees and locators. Coverage fails closed: every catalog `(kind, variant)` needs an example, and every value of every declared axis needs one (one axis at a time, not the product); missing examples fail the suite and name the missing pairs and values. Every `(kind, variant, state)` whose resolved recipe differs from rest in any installed design system needs a state fixture; a missing fixture fails and names the tuple. For a kind with axes the fixture key's variant is the class position `variant__value…` and the required combinations are the defaults plus each non-default value of one axis at a time. The app declares which kinds are overlays and text inputs and supplies the corresponding lifecycle and text-bound fixtures; the catalog does not mark these roles. The conformance guide must explain this declaration requirement.
- The renderer suites cover local state and the interaction additions (§8, §11): a node whose `when` is false is never drawn and disappears when its condition turns false; `setLocal` changes what is drawn and never reaches `onIntent` (law 4); a binding that fails when evaluated draws the node fallback in the node's place, keeps the rest of the surface and reports `binding-failed`; a host intent's `local` writes apply and the host receives one complete intent without them; an intent that reads `fromLocal` arrives filled; and a changed focus mark moves focus once, while an unchanged one leaves it where the user put it. The server case derives its failing binding from the app's examples; the browser cases take app-supplied `local`, `compound`, `fromLocal` and `focus` fixtures, and a missing one fails and names the field.
- `conformance/corpus/tree-patch/` applies patches then validates the complete result, with support roles `base`, `catalog`, `capabilities` and `manifest`.
- `conformance/corpus/package-change/` runs `classifyPackageChange(prev, doc, capabilities)` (§7.3), with support roles `prev` and `capabilities`. A case that classifies pins the whole report as `expect.value`, compared by canonical JSON; a rejected one is matched on `(kind, pointer)`.
- `conformance/corpus/placement-rebase/` runs `rebasePlacement(doc, package, { overrides, readers })` (§7.4), with support roles `package`, `overrides` and `readers` (arrays). A placement that fits pins the next record as `expect.value`; one that needs review is a failing case whose errors are the review, matched on `(kind, pointer)`.
- `conformance/corpus/` holds committed language-neutral cases for every format, with shared documents under `conformance/corpus/common/`. Each case is `{ inputs, options, expect }`; errors match on `(kind, pointer)` only, as an unordered set inside the 20-error bound. The library's own suite runs the cases through the reference validators (the `package` cases through `verifyPackage`, so they also pin `hash-mismatch` and `forbidden-import`), and a case expectation changes only with a format version. The package ships the corpus so a port can execute it without TypeScript.
- `runnerSuite()` proves a `Runner` (§7.5). Contract cases, for every runner: each scenario of the supplied packages renders a tree equal to the reference renderer's (`inProcessRunner` for code, `templateRunner` for templates); a hash mismatch is `hash-mismatch` before anything loads; a thrown widget and a non-function default are `render-failed`; a tree the validator rejects is never `ok`; a widget that outlives `timeoutMs` is `limit-exceeded` within `timeoutMs` plus a declared slack and the next render succeeds; pinned libraries load and a missing one is `not-found`; a package kind the runner declares it does not render (`accepts`) is `invalid-document`.
- `runnerSuite({ renderMany: true })` adds the batch cases: a batch with failing jobs between good ones answers, in job order, what each job answers alone, and an empty batch answers an empty list; with `isolation: true` too, a job held in one native call is `limit-exceeded` and the jobs around it render. Each fails when the runner has no `renderMany`.
- `runnerSuite({ concurrent: true })` adds `runner_concurrent_render_answers_while_one_is_held`: a render held in one native call under a long limit, then a second render, which must answer before the held one settles. A runner that serialises its renders fails it.
- `runnerSuite({ isolation: true })` adds the isolation cases: no host global is reachable (including through the global constructor and `import.meta`), no state survives a render, an infinite loop, a memory bomb, deep recursion and one uninterruptible native call are `limit-exceeded` with the next render succeeding, widget code cannot write to the runner's channel, and a render cannot answer another. The reference runners are documented non-isolating and do not claim these.
- `storeSuite({ create, reopen?, tenants? })` proves a `Store` (§7.4), and checks each optional method only when the store has it. Its listing cases page through 25 placements ten at a time, deleting a listed one between pages, filter by slot, and reject bad limits and cursors; with `listPackages`, `listVersions` and `deletePackage` it checks identities only, code-unit version order and the tombstone. With `tenants(name)`, a factory where two calls with one name share records, it adds `store_tenants_cannot_read_each_others_records`: as one tenant it writes a package, a placement, state in two scopes and a style; as a second it reads each by the same key, lists placements (and packages and versions when present) and calls `load` when present, and expects nothing; then it puts a different hash under the same `(id, version)` as the second tenant and expects success. Tenant names are fresh per run. Without `tenants` the suite runs the cases it ran before.
- With `putPlacementIf`, `storeSuite()` checks the revision rule, the `/revision` rejection, a placement without `revision` read as 0 and concurrent writers at one revision; with `placementHistory` too, newest-first pages, the `/limit` bound, no history from `putPlacement`, and history removed with its placement.
- With `putOverrideIf`, `getOverrides` and `deleteOverride`, `storeSuite()` checks the revision rule per `(placementId, scope)`, the `/revision` and `/scope` rejections, answers in scope order, the `/scopes/<i>` rejection of a repeated scope, one override removed alone, and every override removed with its placement.
- `conformance/override/resolve.json` holds `{ name, base, overrides, chain, resolved }` vectors for `resolvePlacement`, compared by canonical JSON, and `{ name, base, overrides, chain, errors }` vectors for rejected inputs, matched on `(kind, pointer)`. `conformance/corpus/placement-override/` holds valid and invalid override records.
- `hostSuite()` proves an app's intent endpoint (§7.7) through app-supplied callbacks: `open` (load the surface for a session), `post` (send an intent and origin through the app's transport), `dispatched` (operations started), `hold` (the next operation waits for a release) and the app's capabilities. An offered action runs once; a stale revision, an intent the tree did not offer, a posted `navigate`, changed arguments, an unconfirmed confirm-required action, a repeated intent id (in sequence and concurrently), a second run while the first is held, and a post from a second session that never loaded the surface are each refused with no operation started. A case whose precondition is unmet fails unless the app names it in `skip`. It imports nothing from `/host`, so a backend in any language can run it; a minor release may add a case.
- `nativeRendererSuite()` proves a renderer without a browser through an app-supplied `NativeRendererDriver`: `open` (a new surface, with the user's answer to confirmations), `show` (an arrival), `report` (what is on the screen), `operate` (press, focus or type on a part) and `intents` (what reached the host). Everything passed is JSON, so the client may be another process. The suite trusts the reports, and a report with a missing field, an undrawn kind or a missing fixture fails. A minor release may add a case.

  An invalid arrival shows only the fallback and the next valid one recovers; an interaction raises exactly its complete intents, each of which the accepted tree offers; a `when`-false node is absent; `setLocal` redraws and never reaches the host; a confirm-required action without a yes sends nothing; focus and local state survive a later revision and a stale one; a changed focus mark moves focus once; every node exposes its declared role and name; and each drawn part with a `structure` entry has its sizes and placement, under the state rules of §6.4.
- `conformance/runner/fixtures.json` holds the runner suite's catalog, capabilities, packages and probe table as one language-neutral document (`{ rule, tier, kind, package, libraries?, expect, timed? }` per probe); the library's own tests keep it equal to what the suite builds.
- `conformance/patch/diff.json` holds `{ name, prev, next, patch }` vectors pinning deterministic diff order and exact application round trips. Trees are inline documents; the library tests the vectors through public exports.
- `conformance/hash/` holds committed language-neutral vectors: accepted `{ value, canonical, sha256 }` and rejected `{ value, rejected }` entries, with tagged escapes for values JSON cannot carry. `sha256` is the lowercase hex digest of the UTF-8 canonical text, without the `sha256-` prefix. `packages.json` holds `{ package, hash }` entries, where `hash` is `sha256-` plus the digest of the canonical `{ format, manifest, code, scenarios }` (§7.3). The library's suite runs every vector through the canonicaliser and hash; the set includes RFC 8785 Appendix B and changes only with a format version.

**Rationale**

Subpath exports let hosts load the parts their environment needs.

## 14. Non-goals for v1

**Rules**

1. The exclusions below define the v1 boundary.
2. Runtime agent tools that install, place or approve widgets stay the app's (`decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`). Authoring's optional `proposeInstall` and `proposePlacement` hooks only hand a draft or placement input to the app's own proposal function and return its opaque id; the library installs, places and approves nothing.

**Contract and examples**

- Running widget code in the browser, including in preview.
- Shipping components, a design system, an isolation sandbox in `@arnilo/liveframe` (the reference runners in §7.5 are not one; the optional `@arnilo/liveframe-runner-quickjs` package is the isolated runner), a storage backend (the reference stores in §7.4 and the memory `ServedStore` in §7.7 are not one), authorisation, approval flows or layout shells.
- Layout shells stay the app's. A catalog may declare one slot kind (§5), so a page layout can be an ordinary widget whose tree names slots and nothing else; the library ships no layout. Routes, the shell, which placements exist and which placement fills which slot stay the app's.
- Routing: routes, history and pages stay the app's. A `navigate` intent (§8) is data the renderer hands to the app's `onNavigate`; the library calls no router.
- Transport protocols, wire encodings, viewer sessions and their identity. The `/surface` transport (§11) applies frames an app delivers; it opens no connection and stores no credential.
- Migrating widget state with widget code, or between versions in any way other than the declarative `migrateState` mapping (§7.1, §7.4); a state it cannot map is reset to the initial state.
- Agent tooling beyond generated catalog modules (typed components, definitions, JSON Schemas and the digest), structured validation errors, preview capture (§7.5) and the authoring MCP server (§13).
- Renderers other than React and the plain DOM adapter (`/dom`, including its `<lf-surface>` custom element in `/dom/element`); adapters for other frameworks are written on `/surface` by the app (`decision-logs/2026-11-15-1251-review-2026-11-15-scope.md`).
- Wire formats other than A2UI v0.9/v0.9.1 through `@arnilo/liveframe-a2ui`, and converting A2UI incrementally.

**Rationale**

These boundaries keep runtime authority with the app.

## 15. Open decisions

**Rules**

1. There are no open decisions.
2. The library uses the MIT license (`decision-logs/2026-10-25-0231-release-0-1-0-hardening-and-api-freeze.md`).

**Contract and examples**

The settled contracts (`decision-logs/2026-10-22-1905-phase-1-format-scope.md`) are: the vocabulary's names are app-declared and its kinds library-fixed (§6.5); the primitive set stays per app (§5); an action intent may `bind` the event's value into one argument (§8, §9).

**Rationale**

The settled contracts retain their decision-log citations.
