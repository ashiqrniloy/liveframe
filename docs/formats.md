# Liveframe formats

Liveframe formats are JSON data exchanged between a host, widget authors and
renderers. The root package provides schema builders, TypeScript inference and
validation. It has no runtime dependencies or host API requirements.

## The schema language

Props, params, state, context, action arguments and data-source values share a
closed schema language based on JSON Schema 2020-12 with an RFC 8927 discriminator form:

| Builder | Value | Constraints |
| --- | --- | --- |
| `str({ maxLength, minLength?, pattern?, url?, enum?, icon? })` | string | Required maximum and optional minimum in code points; optional Unicode regular expression, URL scheme allowlist (not beside `pattern`), nonempty, unique string enum, and `icon: true` (catalog definition props only, not beside `enum`, `pattern` or `url`) |
| `num({ minimum?, maximum? })` | finite number | Inclusive numeric bounds |
| `int({ minimum?, maximum? })` | finite integer | Inclusive numeric bounds |
| `bool()` | boolean | No coercion |
| `arr(items, { maxItems, minItems?, uniqueItems? })` | readonly array | Required maximum and optional minimum item count; `uniqueItems: true` (scalar items only) refuses an item equal to an earlier one |
| `obj(required, optional?, annotations?)` | readonly object | Only declared properties; required names come from the first argument |
| `union(discriminator, mapping, annotations?)` | readonly tagged union | 1–64 tags, each at most 64 code points; closed object entries omit the tag property |
| `handle({ resource, of? })` | `Handle<K, N>`: `{ $handle, of }` | A host-issued token of 1–512 characters to a declared `collection` or `file` resource; `of` is required in a capabilities document and refused in a catalog definition |

`num()` and `int()` also work without options. Every form accepts `description`
and `deprecated` annotations, plus a boolean `nullable`, in its options; `obj`
and `union` take them in their third argument. The builders return ordinary schema objects,
without wrappers or hidden metadata. With `nullable: true`, a value may be `null` or satisfy the
form. `nullable: false` is the same as omitting it. Nullability does not make a
required property optional. For example, `str({ maxLength: 128, nullable: true })`
infers `string | null`; `bool({ nullable: true })`, array options and object
annotations support the same keyword.

A discriminated union selects exactly one mapping entry from an own string tag property. Missing, non-string or unknown tags fail at the tag pointer, with the allowed tags in `expected`. A known tag checks only its entry; payload errors stay rooted at the value. Entries must be closed object schemas without the discriminator property and without `nullable: true`; put nullability on the union. Nested properties may themselves be unions. Adding a tag is a minor catalog change; removing a tag, changing the discriminator or narrowing a payload is major.

```ts
const item = union("kind", {
  task: obj({ title: str({ maxLength: 200 }) }),
  alert: obj({ level: str({ maxLength: 8, enum: ["info", "error"] }) }),
});
// Infer<typeof item>: { readonly kind: "task"; readonly title: string }
//                  | { readonly kind: "alert"; readonly level: "info" | "error" }
```

Published meta-schemas describe the discriminator/mapping structure. Install validation additionally checks that entries do not declare the discriminator, a relationship standard JSON Schema cannot express dynamically. An equivalent value schema uses `oneOf` with a required `const` tag in each closed object branch; it needs no Ajv discriminator option.

The published JSON Schemas validate these schema documents, including the boolean
`nullable` field. For an equivalent JSON Schema value validator, remove `nullable`
and, when it is `true`, wrap the form in `anyOf: [<form>, { type: "null" }]`, recursively for nested
schemas. This works in Ajv strict mode and admits null even for string enums;
[Ajv’s nullable keyword](https://ajv.js.org/json-schema.html#nullable) alone does
not extend an enum.

`Infer<typeof schema>` derives a readonly TypeScript value type, including literal
string enums, optional object properties and nullable unions.

```ts
import { checkValue, type Infer, obj, str } from "@arnilo/liveframe";

const Args = obj(
  { id: str({ maxLength: 128, description: "Task identifier." }) },
  { reason: str({ minLength: 1, maxLength: 500 }) },
);
type ArgsValue = Infer<typeof Args>;
// { readonly id: string; readonly reason?: string }

checkValue(Args, { id: "t-1" }); // { ok: true, value: { id: "t-1" } }
checkValue(Args, { id: "t-1", extra: 1 });
// { ok: false, errors: [{ kind: "invalid-document", pointer: "/extra", ... }] }
```

A prop that carries a URL declares `url`:

```ts
href: str({ maxLength: 2048, url: { schemes: ["https", "mailto"], relative: true } }),
```

The check rejects any control character or space (so `java\tscript:` fails),
reads the scheme and compares it case-insensitively with the allowlist, accepts
a value without a scheme only with `relative: true`, and always rejects `//host`
and backslash-led values. A failure is `invalid-prop` naming the schemes.
`url: { schemes: [], relative: true }` is relative-only: every value with a
scheme fails, so the browser fetches only from the page's own origin.

Add `hosts` to also name the hosts a value with a scheme may reach:

```ts
src: str({ maxLength: 2048, url: { schemes: ["https"], relative: true, hosts: ["assets.example.com", "*.cdn.example.com"] } }),
```

Each entry is a lowercase ASCII host or `*.` followed by one; the wildcard
matches one or more labels below it, never the apex. A value with a scheme then
passes only as `scheme://host[:port]` followed by `/`, `?`, `#` or the end, with
a listed host compared ignoring case and one trailing dot. Userinfo
(`https://ok.example@evil.example/`), backslashes, missing slashes, percent
encoding, non-ASCII hosts (write `xn--` forms), IPv6 literals and unlisted IPv4
spellings are rejected. Relative references are still governed by `relative`
alone. A failure is `invalid-prop` naming the schemes and hosts.
One deployment can narrow every URL rule without changing the catalog:
`compileValidator({ catalog, capabilities, manifest, urlHosts: ["assets.tenant-a.example"] })`
(and the same `urlHosts` on an `Installs` entry, `createPreview` or `createAuthoring`)
also requires a value with a scheme to name a listed host, in catalog props and the
manifest's schemas. A rule's own `hosts` is intersected, never widened, and
`urlHosts: []` allows no absolute URL. The list is deployment data: generated JSON
Schemas never carry it, so a schema-only checker applies the catalog's rule alone.
`Infer` types the prop as `string`, `liveframe gen` documents the schemes in the
prop's doc comment, and the elements schema carries an equivalent anchored
`pattern`. `url` is allowed in widget schemas (it is not a regular expression)
but not beside `pattern`. See the [security model](security.md).

A catalog prop that names an icon declares `icon: true`, and the catalog lists
its names in `vocabulary.icons`:

```ts
const vocabulary = { ...base, icons: ["check", "close", "alert"] };
const icon = defineComponent({ kind: "icon", props: obj({ name: str({ maxLength: 128, icon: true }) }), /* … */ });
```

A tree value outside the list is `invalid-prop` at the prop, with `expected`
naming up to three declared names within two edits, nearest first
(`a declared icon name (nearest: check)`). The validator checks a value with one
set lookup. `icon` is allowed only in a catalog definition's props: in an event's
carried schema, capabilities, a manifest or a bare `checkValue` it is
`invalid-document` at `icon`, as it is beside `enum`, `pattern` or `url` and in a
catalog without `vocabulary.icons`. `Infer` types the prop as `string`;
`liveframe gen` narrows it to a union of the names (`_Icon`), the elements and
template schemas carry an `enum`, and the digest lists the names under "Icons"
(over its budget, their count and the first sixteen).

`checkValue(schema, value, maxErrors = 20)` interprets the schema without running
generated code. It returns the original value on success and collects failures
up to the bound. `maxErrors` must be a positive integer; an invalid bound throws
`RangeError`. Strings are measured in Unicode code points: `"👍👍"` has length
two. Length bounds use one pass without allocating a character array. With no
minimum, counting is skipped when the UTF-16 length already fits the maximum.
Length and item bounds are nonnegative integers; minimums default to zero and
must not exceed their maximums. Install validators reject malformed minimums
at the keyword's JSON pointer. Widget params, state and context may use both
minimum keywords to require nonempty values without `pattern`.
Patterns use the Unicode `u` flag and must compile and contain at most 256 code
points. Unknown properties, coercion and undeclared keywords are rejected.

Use `isLanguageSchema(json)` to check schema data from an untrusted source. It
rejects missing string or array bounds, open objects, `$ref`, unsupported
keywords, malformed constraints, invalid patterns, and required names absent
from the object's properties. `checkValue` performs this check too. Internal
publishing forms such as constants and pattern-keyed records are outside the
author language.

## Vocabulary

A catalog's vocabulary declares the names its widgets may use. Apps choose the
names; the library fixes their categories. `validateVocabulary(doc)` accepts an
unknown value and returns `Result<Vocabulary>`, preserving the original object
on success.

```ts
import { validateVocabulary } from "@arnilo/liveframe";

validateVocabulary({
  colourRoles: ["surface.base", "text.muted"],
  surfaceRoles: ["surface.base"],
  fillableRoles: [],
  tones: { muted: "text.muted" },
  typographyRoles: ["body"],
  surfaceTypography: "body",
  space: ["space.0", "space.1"],
  radius: ["radius.control"],
  size: ["size.rail"],
  breakpoints: ["bp.sm"],
});
```

The first ten fields are required (`contrast`, `contrastBase`, `extensions`, `layers`, `densities`, `icons`, `states` and `semantics` are optional), and unknown fields are rejected. Each list holds
at most 256 unique names. Names contain at most 64 characters and match
`^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$`. The design-value lists require their family
prefix: `space.`, `radius.`, `size.` and `bp.`. Lists may be empty, and a name may
appear in different categories.

`layers` is an optional stacking ladder of 1 to 8 unique names, lowest first,
such as `["layer.base", "layer.pinned"]`. The `layer` style prop takes one of
them; an undeclared name, or any name when `layers` is absent, is
`invalid-prop` at `/style/layer`. Removing a layer is a major catalog change;
adding or reordering one is minor.

`densities` is an optional list of 2 to 4 unique names in the vocabulary name
grammar, default first, such as `["comfortable", "compact"]`. A design system
may provide optional per-density overlays of `values` and `recipes` under
`densities` for any non-default name; an undeclared name is `unknown-name` and
an overlay for index 0 is `invalid-document`. Adding a density name is a minor
catalog change; removing one or changing the default (index 0) is major.

`icons` is an optional list of 1 to 1,024 unique icon names, each matching
`^[a-zA-Z0-9][a-zA-Z0-9._-]*$` and at most 128 characters; it is outside the
256-name and vocabulary-name rules above. A prop declared `icon: true` takes one
of them. Adding a name is a minor catalog change; removing one, or adding the
`icon` form to an existing prop, is major.

The exact colour-role name `none` is reserved for recipe no-paint; nested names such as `surface.none` remain valid.

`surfaceRoles` and `fillableRoles` must be subsets of `colourRoles`. `tones`
maps at most 256 tone names to declared colour roles; both keys and values obey
the name rules. For example, `tone: "muted"` refers to the declared
`text.muted` role, whose colour a theme will supply. No colour literal belongs
in a vocabulary.

`extensions` declares the app's own recipe properties (at most 64). A name matches
`^[a-z][A-Za-z0-9-]*$` (at most 64 characters, no `_` or `.`, so its projected
variable is injective). An entry is `{ type: "colour" }` or
`{ type: "value", kind }` with an optional `description` (at most 500 characters).
`kind` is one of `spacing`, `radius`, `border-width`, `size`, `opacity`,
`motion-duration`, `saturation` or `backdrop-blur`; easings, shadows, breakpoints
and typography roles cannot be extensions. A `value` entry without a `kind`, or a
`colour` entry with one, is `invalid-document`. See
[extension properties](styling.md#extension-properties).

`states` adds recipe states of the app's own (at most 16). A name matches
`^[a-z][a-zA-Z0-9]*$` and is not a library state; an entry is
`{ attribute, description }` where `attribute` is exactly `data-` plus the name in
kebab case (`dragOver` → `data-drag-over`) and is not a data attribute a library
state selects on. A recipe may key the state (`box.default.root.dragging`), the
projection selects on `[data-dragging]` alone, and a design system never has to
style it. A collision, a different attribute or a library attribute is
`invalid-document` at `/vocabulary/states/<name>` or `.../attribute`. See
[app states](styling.md#app-states).

`semantics` adds `semantics` values (at most 16). A name matches
`^[a-z][a-zA-Z0-9]*$` and is not one of the library values; an entry is
`{ role, description }` where `role` is a member of the root export's `ariaRoles`.
A definition's `semantics` enum may hold the library values and these names only,
else `unknown-name` at the enum item. The role names what the value means to
assistive technology; the app's implementation picks the element.

`surfaceTypography` names one role in `typographyRoles` for every surface root's
base typography. It obeys the same bounded name rules and must be declared,
so `typographyRoles` must contain at least that role.

Malformed structure, names, bounds and duplicates produce `invalid-document`;
undeclared role references produce `unknown-name`. Validation returns at most
20 errors, each with a JSON Pointer. Structural errors are returned before
checking references. The vocabulary's structural schema is embedded in
the catalog schema; subset, tone and surface typography reference checks run on install.

The root export also provides the library-fixed `states`, `styleProps`,
`semantics`, `ariaRoles` and `recipeProperties` arrays. These are format vocabulary, with no
app roles or design values. `semantics` holds `section`, `article`, `aside`,
`header`, `footer`, `nav`, `list`, `listItem`, `terms`, `term`, `detail`,
`form`, `group`, `figure`, `status` and `alert`. A `form` needs a `label` to be
exposed as a landmark; no rule requires it. Recipe motion uses `translateY`; the proof's
`transformPreset` shorthand is not part of the format. `ariaRoles` is the
allowlist for `vocabulary.semantics` roles: the ARIA 1.2 landmark,
document-structure and live-region roles that need no required state or
accessible-name rule (`alert`, `article`, `banner`, `complementary`,
`contentinfo`, `definition`, `directory`, `document`, `feed`, `figure`, `form`,
`group`, `list`, `listitem`, `log`, `main`, `marquee`, `math`, `navigation`,
`none`, `note`, `presentation`, `region`, `search`, `separator`, `status`,
`term`, `timer`, `toolbar`).

## Definitions and catalogs

A catalog is the app's versioned primitive contract. `defineComponent` preserves
literal kinds, variants and events for SDK generation; `validateCatalog` checks
unknown JSON on install. A definition's `props` is a closed language object
schema, built with `obj(required, optional)`.

```ts
import { defineComponent, obj, str, validateCatalog } from "@arnilo/liveframe";

const Button = defineComponent({
  kind: "button",
  description: "Runs an intent when pressed.",
  props: obj({ label: str({ maxLength: 80 }) }),
  children: "none",
  variants: ["default", "primary"],
  defaultVariant: "default",
  slots: ["root", "label"],
  events: { onPress: { carries: "none", description: "Pressed by pointer or keyboard." } },
  styleProps: ["width", "grow"],
  a11y: { role: "button", name: "label" },
});

validateCatalog({
  format: "liveframe-catalog/1",
  catalogId: "acme.ui@1",
  description: "The app's primitives.",
  vocabulary, // a vocabulary document as shown above
  definitions: [Button],
});
```

Catalogs contain at most 256 definitions. Their id is at most 128 characters
and matches `^[a-z][a-z0-9.-]*@[1-9][0-9]*$`. Kinds are unique. Kind, variant,
slot and child-kind tokens match `^[a-z][A-Za-z0-9-]*$` and have at most 64
characters. Descriptions and the optional primitive `deprecated` explanation
have at most 500 code points. Prop schemas may carry the language's boolean
`deprecated` annotation and a replacement explanation in `description`.

A definition may also declare `axes`: up to three extra look choices beside the
variant, each naming an enum string prop and the value an absent prop takes
(`axes: { tone: { default: "neutral" } }`). The prop must exist, be a string with
an `enum` (else `unknown-name` at `/definitions/<i>/axes/<name>`), and its default
must be one of the values. Values must be tokens (`^[a-z][A-Za-z0-9-]*$`), an axis
has at most 16 values and a kind at most 256 variant and axis-value combinations
(each `invalid-document`); all kinds with axes together have at most 512
combinations (`invalid-document` at `/definitions`). The axis value is an ordinary prop, so trees, patches and
generated types are unchanged. See [variant axes](styling.md#variant-axes).

Each definition requires all fields in the example. Variant and slot lists
contain at most 256 unique tokens; `defaultVariant` must be declared and slots
must include `root`. `styleProps` is a unique subset of the exported fixed list.
Optional `refProps` lists at most eight unique string prop names. Missing names
and props whose schema is not `type: "string"` fail with `unknown-name`.
On the wire these props contain ordinary key-path id strings. `validateTree`
records supplied references during its node walk and checks membership against
the completed id set afterward: a missing id is `not-found` at the referencing
prop with the referring `nodeId`. Optional absent values are not references.
See [SDK node references](sdk.md#node-references) for authoring markers and anchors.

Optional `viewState` declares what one node of the kind remembers for the viewer,
such as column widths. It takes the manifest's `local` form: a closed object of
at most 32 required properties, each a non-nullable scalar, an array of one such
scalar with `maxItems` 1 to 256, or a selection. Arrays may repeat members, so
`uniqueItems` is optional. A nested object, a `url` rule, an `icon` or a handle
form is `invalid-document` under `/definitions/<i>/viewState`. The value is never
in a tree: the renderer validates it and the app stores it (see
[Save view state per user](renderer.md#save-view-state-per-user)).

```ts
defineComponent({
  kind: "dataTable",
  viewState: obj({ widths: arr(int({ minimum: 40, maximum: 2000 }), { maxItems: 64 }) }),
  // …
});
```

Optional `draggable: true` lets a node of the kind carry `drag`, and an event may
set `role: "drop"`: a drop target raises it with a drag source's payload, so it
must carry `"string"`, `"number"`, `"integer"` or `"boolean"` (anything else is
`invalid-document` at its `carries`). Removing either is a major catalog change,
adding either minor. The gesture stays in the app's primitive; the catalog only
says which kinds may offer and take payloads.

An event may also set `role: "reorder"`: the node's children move, and the event
carries exactly `{ moved, before }`, both strings of at most 128 characters
(anything else is `invalid-document` at its `carries`). Both are child keys, the
last segment of a direct child's id, decoded; `before` is `""` when the child
moves to the end. The host accepts a reorder only when both name children of the
origin node ([host](host.md#accept-only-offered-drops)).

```json
{ "kind": "stack", "events": { "onReorder": { "carries": { "object": { "type": "object", "properties": { "moved": { "type": "string", "maxLength": 128 }, "before": { "type": "string", "maxLength": 128 } }, "required": ["moved", "before"], "additionalProperties": false } }, "role": "reorder", "description": "A child moved." } } }
```

```json
{ "kind": "box", "events": { "onDrop": { "carries": "string", "role": "drop", "description": "A card was dropped here." } } }
```

`a11y.role` is a lowercase token of at most 32 characters; the optional
`a11y.name` names a string prop. Children are `"none"`, `"any"`, or at most 256
`{ kind, min, max }` rules with unique declared kinds and nonnegative integer
counts, where `min <= max`.

Optional `parents` lists the kinds a node of this kind may be a direct child
of: 1 to 256 unique declared kinds, absent meaning any parent. An undeclared
kind is `unknown-name`; a duplicate, a parent whose `children` is `"none"`, or
a parent whose child rules do not name the kind is `invalid-document`, each at
`/definitions/<i>/parents/<j>`. A node under any other kind, or a root node of
the kind, is `invalid-children` at the node's own pointer with `expected` `a
child of <kinds>`. The tree parent is checked, whether or not the node carries a
`when`, by the arrival walk, `render()`, element JSON and its stream, templates,
`applyPatch` plus validation and `validatePatched` alike. Use it where the
parent's own child rules cannot say it, such as a `tableCell` that must not sit
in a `stack` with `children: "any"`:

```json
{ "kind": "tableCell", "parents": ["tableRow"], "children": "any" }
```

Optional `slot: true` makes the kind the catalog's slot kind: a node of it names
a place the host fills with other surfaces, so a page layout can be a widget. It
holds a name and nothing else: `children: "none"`, `events: {}`, and `props`
exactly a required, non-nullable string `name` with `minLength` at least 1 and
`maxLength` at most 128 (an `enum` is allowed; `icon` and `url` are not). It sets
no `refProps`, `viewState` or `draggable`. Each violation is `invalid-document`
at the definition's field; a second slot kind is `invalid-document` at
`/definitions/<i>/slot`. The kind's name is yours:

```json
{ "kind": "region", "slot": true, "children": "none", "events": {}, "props": { "type": "object", "properties": { "name": { "type": "string", "minLength": 1, "maxLength": 64 } }, "required": ["name"], "additionalProperties": false } }
```

In a tree, two slot nodes with the same `name` are `invalid-prop` at the later
node's `/…/props/name`, and a 33rd slot node is `limit-exceeded`; a node under a
`when` counts. The arrival walk, `render()`, templates and `validatePatched` all
apply the rule. Element JSON may not name the slot kind (`unknown-component`):
an ephemeral surface has no placements to fill it with. `slotNames(tree,
catalog)` (root export) lists a validated tree's slot names in document order.

An event map has at most 256 entries. Names match `^on[A-Z][A-Za-z]*$` and have
at most 64 characters. Each event requires `carries` (`none`, `string`,
`boolean`, `number`, `integer`, `{ object: ObjectSchema }`,
`{ array: { items, maxItems } }`, `{ selection: { items, maxItems } }` or
`{ handle: "file" }`) and a description. An event may declare one
rate for its host intent, `debounceMs` or `throttleMs`, an integer from 16 to
5,000; both together, a value out of bounds, or a rate on a `carries: "none"`
event is rejected at the field. The renderer applies it (spec §11); trees never
see it, and changing it is not a catalog change.
Unknown fields and invalid schemas fail closed.
Numeric events carry finite values only; `integer` also requires an integer.
For `bind` and implicit `setState`, `number` fills only a `number` schema, while
`integer` fills an `integer` or `number` schema. Bounds are checked on the filled
value by the host (and by Preview).
Object events have at most 32 properties, each a scalar or a bounded array of
scalars (`maxItems` 1 to 256), with bounded strings, no nested objects, and no
top-level `nullable: true`. Individual scalar fields may be nullable. Their
schemas are closed like every object schema.
Array events hold one scalar `items` schema (`string` with `maxLength`,
`boolean`, `number` or `integer`, each optionally nullable) and an integer
`maxItems` from 1 to 256; nested arrays, objects, unbounded strings and other
fields are rejected at the event's `carries`.
Selection events carry "these keys" or "every key except these",
`{ mode: "include" | "exclude", keys }`, so "select all" is
`{ mode: "exclude", keys: [] }` however large the collection. `items` is a
non-nullable `string` with `maxLength` at most 256 or a non-nullable `integer`,
and `maxItems` is 1 to 256. `selectionSchema(items, maxItems)` (root export)
builds the closed schema the value is checked against; a capability argument,
state key or `local` key built the same way (selection form, recognised by
structure) is the only target a selection fills.
Malformed structure returns `invalid-document`; unresolved references return
`unknown-name`. Errors are bounded to 20 and point into the catalog, including
its vocabulary. Success preserves the input object.

### The structure table

A catalog may say how each part of a primitive is built, in an optional
`structure` table keyed as recipes are. Recipes keep the look: colour, padding,
gap and borders have no word here.

```json
{
  "structure": {
    "tab.*.root.rest": { "arrange": "row", "hug": true, "align": "center", "minHeight": "2.25rem" },
    "progress.*.fill.rest": { "place": "over", "top": "0px", "bottom": "0px", "left": "0px", "width": "value" },
    "progress.*.fill.mixed": { "right": "0px" }
  }
}
```

The words and their values are closed ([spec §5](spec.md#5-component-definitions)
lists them). Keys follow the recipe cascade: `*`, the variant, axis overlays,
then the state, and a later entry wins word by word. A word cannot be unset, so
put in `*` only what every variant shares. `validateCatalog` refuses CSS text,
`calc()`, URLs, unknown names and any other word, each at its pointer under
`/structure`. An edge such as `top` needs `place` on every part its entry
reaches, at `rest` or in the same state. A word that needs another one, such as
`justify` in a `flow`, says nothing and is not refused.

The table and `definitions` go together. If you filter another catalog's
`definitions` into a smaller one, or take a variant, slot or axis value out of
a kind, take the entries that name them out as well, or leave `structure` out;
otherwise they are `unknown-name`.

[`structureCss`](styling.md#app-primitive-css) writes the CSS. A catalog without
the table behaves as it did.

`classifyCatalogChange(prev, next)` accepts two validated catalogs and returns
`{ level: "major" | "minor" | "none", reasons: string[] }`. A `major` result
requires a new major in `catalogId`, even if the inputs currently share an id.
The classifier reports contract changes; it does not edit ids or enforce a bump.

| Change | Level |
| --- | --- |
| Remove a kind, prop, variant, slot, event or vocabulary name | major |
| Narrow a schema type, enum or bound; make a prop required | major |
| Change an event's carried value | major |
| Add a kind, optional prop, variant, slot, event or vocabulary name | minor |
| Widen a schema or make a required prop optional | minor |
| Add, change or remove a `structure` entry | minor |
| Change descriptions or deprecation annotations; reorder lists | none |

Nested object and array schemas use the same rules. Removing style props,
tightening child rules, changing default variants, accessible-name contracts
or tone mappings, or changing `surfaceTypography`, also requires a major.
Pattern changes are conservatively major when a new pattern remains:
arbitrary regex inclusion is not inferred. A `url` rule is compared by its
parts: adding the rule, removing a scheme or dropping `relative` is major;
removing the rule, adding a scheme or enabling `relative` is minor. Adding
`hosts` or removing a host is major; removing `hosts` or adding a host is minor.
Adding `parents` to a kind or removing a parent is major; removing `parents` or
adding a parent is minor. Adding a slot kind is minor; removing one, or flipping
`slot` on a kind, is major.
Changing only the catalog id produces `none`.

`@arnilo/liveframe/schemas/catalog.json` embeds the vocabulary and schema
language in `$defs`. It checks document structure; install validation also
checks references, unique kinds, required schema-name membership and child
count relationships. The 24-kind performance fixture is regenerated with
`timeout 20s bun proof/scripts/export-catalog.ts`; it adds metadata, derives
bounds for enum-only proof strings and renames textField's `onSubmit` to
`onCommit`. The full proof-format exporter is a later plan task.

## Validation errors

Every validator uses `Result<T>`:

```ts
type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly LiveframeError[] };
```

`LiveframeError` contains `kind`, `pointer`, `message`, an optional `expected`
rule, and an optional `nodeId` for errors associated with a UI node. Pointers use
JSON Pointer escaping (`~` becomes `~0`, `/` becomes `~1`); the document root is
the empty string. Missing properties point to the missing property's location.

The install-time kinds are `invalid-document`, `unknown-name`,
`incomplete-design-system`, `colour-outside-theme`, `catalog-mismatch` and
`cyclic-extends`. Tree and rendering errors use the kinds in spec §7.2. The
generic interpreter reports `invalid-document`.

## Published JSON Schemas

Each transport format has one internal definition. Install validators compile structural checks from the same value that emits the published schema; the widget schema language stays unchanged. Cross-document references, schema-keyword relationships, recipe completeness, colour authority and contrast remain named install-time checks. The tree validator specializes the shared envelope fields alongside its catalog and budget checks in one walk.

Every published document's `$id` is `urn:liveframe:<format>:1` — the format and
its version, never a domain or a package version — and a cross-document `$ref`
uses that id (`widget-package.json` references `urn:liveframe:manifest:1`).
Register the documents you need with your validator and its `$ref`s resolve
offline; nothing is fetched at runtime, so no domain owner and no CDN can change
what a consumer validates against. The files ship inside the package under
`schemas/`; a new format version gets a new id (`:2`) rather than a moved one.

The language's structural meta-schema is available at
`@arnilo/liveframe/schemas/schema-language.json`. It declares the 2020-12 dialect
and a stable `$id`. Configure your validator to check the standard `regex`
format if you need pattern syntax validation. Install-time validation also
checks semantic relationships such as required names referring to declared
properties and minimums not exceeding maximums; the structural meta-schema
alone does not check those relationships. The builders produce standard JSON
Schemas whose minimums are enforced by JSON Schema validators on values.

`schemas/locale-record.json` (`$id` `urn:liveframe:locale-record:1`) is the
JSON Schema of a locale record, spelled from `localeRecordSchema`, the
schema-language value a host declares as a locale source's `result`. It is data a
source answers, not a document format, and `$formatNumber` and `$formatDate` read
it ([localisation guide](localisation.md#format-in-the-template-from-a-locale-record)).

Schemas come from `src/formats/registry.ts`. To regenerate or verify them:

```sh
bun scripts/schemas.ts
bun scripts/schemas.ts --check
```

The check command fails on missing, changed or unregistered JSON files. Tests
compare each file to its source and compile it with Ajv 8 in strict mode. Ajv is
a development dependency used as an independent test oracle.

## UI trees and intents

`UiTree`, `UiNode`, `Intent` and `Json` are readonly types exported from
`@arnilo/liveframe`. A tree is JSON data: each render sends the entire tree,
and the renderer uses stable node ids to preserve local state.

```ts
import { LIVEFRAME_FORMAT, type UiTree } from "@arnilo/liveframe";

const tree: UiTree = {
  format: LIVEFRAME_FORMAT, // "liveframe/1"
  catalogId: "acme.ui@1",
  surfaceId: "main",
  revision: 1,
  root: {
    id: "root",
    kind: "textField",
    props: { label: "Reason" },
    events: {
      onCommit: {
        type: "action",
        name: "tasks.escalate",
        args: { id: "t-4812" },
        bind: "reason",
      },
    },
  },
};
```

A tree may also carry `focus`, the id of one node that exists and is always
rendered (no `when` on it or an ancestor): the renderer moves focus there when a
later revision of the surface changes the mark. A missing target is `not-found` at
`/focus`, a gated one or a malformed id `invalid-prop`.

A node may carry `keys`, its keyboard shortcuts: 1 to 8 entries by chord, each
`{ "event": "onPress", "scope"?: "surface" | "node", "label"?: "Save" }`. A chord
is `[mod+|ctrl+][alt+][shift+]<key>`, modifiers in that order only (`mod` is
Command on Apple platforms and Control elsewhere). `<key>` is a letter, a digit,
`f1`–`f12`, `enter`, `escape`, `space`, `backspace`, `delete`, `home`, `end`,
`pageup`, `pagedown`, an arrow (`up`, `down`, `left`, `right`) or one of
`` , . / ; ' [ ] - = ` \ ``; punctuation takes no `shift`, and `tab` is not a key.
`event` names one of the node's own events whose definition carries `"none"`: a
key raises what a click raises, never a value. The validator rejects, at
`/…/keys/<chord>` or below: a chord outside the grammar or a malformed entry
(`invalid-prop`); an event the node's `events` does not hold
(`undeclared-event`); an event that carries a value (`invalid-prop`); more than
64 shortcuts in a tree (`limit-exceeded`); and the same chord at scope
`"surface"` on two nodes that always render (`invalid-prop` at the later one,
`mod+x` and `ctrl+x` counting as one). A chord on a node under a `when` is not a
conflict. `parseChord` and `ariaKeyShortcuts` in `src/formats/keys.ts` read the
grammar; they are internal until the surface dispatches shortcuts.

A node of a draggable kind may carry `drag: { "type": "task", "value": "t-42" }`:
`type` is a name (`^[a-z][A-Za-z0-9-]*$`, at most 64 characters) and `value` a
string of at most 256 characters, a finite number or a boolean. `bind` cannot set
it. A node may carry `drop: { "event": "onDrop", "accepts": ["task"] }`: `event`
names one of the node's own events with the drop role, and `accepts` lists 1 to 8
distinct types. The validator rejects, with `invalid-prop`: `drag` on a kind that
is not draggable or with a malformed payload (at `/…/drag`); a `drop` whose
`event` the node does not offer or that is not a drop event (at
`/…/drop/event`); and a source whose type some drop accepts but whose value does
not fit that drop event's `carries` (at `/…/drag/value`). More than 512 sources
in a tree is `limit-exceeded`. The host accepts a drop only when its value is a
payload some `drag` in the served tree offers to that target
([host](host.md#accept-only-offered-drops)).

Every node requires `id`, `kind` and `props`; `variant`, `style`, `events`,
`when`, `bind`, `keys`, `drag`, `drop` and `children` are optional. Props, style values and action arguments contain only
JSON values. Each event carries one intent:

- `{ type: "setState", key, value?, fromLocal?, local? }`: an absent `value` (and `fromLocal`) uses the event's
  value; `fromLocal` reads a `local` property (`unknown-name` otherwise, mutually exclusive with `value`); an explicit `null` sets null.
- `{ type: "action", name, args, bind?, bindAll?, fromLocal?, resultKey?, local? }`: `args` is required, even when empty. `resultKey` (1–128 characters) names the key the host reports the action's status under; the renderer and `checkOffered` carry it unchanged.
  `bind` names the argument filled by the event's value; it carries no value
  or authority. The host checks and authorises the completed arguments.
  `bindAll: true` instead merges an object event into `args`; no other value is
  accepted and it cannot accompany `bind`. Literal/event key overlap is rejected.
  Event properties must exist in the remaining argument schema, cover its required
  fields and match scalar types (`integer` also fits `number`); nullable fields
  need nullable targets. Bounds and enums are checked on the completed value.
  An array event fills an array argument through `bind`, or an array state key
  through implicit `setState`, when the target's items take the carried scalar
  (`integer` items fit `number` items; nullable items need nullable targets).
  It also fills a local array through implicit `setLocal`, or a value-less
  `local` write with `op` `set`, when the local key's items take it; the local
  bounds are checked on the value at `emit`. `bindAll` on an array event, and an
  array event into a scalar local key or a membership write, are `invalid-prop`.
  An object event's property may itself be a bounded array of scalars, which
  `bindAll` spreads into an array argument whose items fit.
  A selection event fills an argument (`bind`), a state key (implicit
  `setState`) or a local key (implicit `setLocal`, or a value-less `set` write)
  in selection form whose `keys` items take its items, and `fromLocal` sends a
  held local selection to such an argument or state key. A plain array or any
  other target is `invalid-prop`, as are `bindAll` on a selection event and a
  membership `op` on a local selection.
  Implicit object `setState` uses the same structural fit rule and replaces a whole key.
- `fromLocal` on `action` (1 to 16 `{ [arg]: localKey }` entries) or `setState` (a single `localKey` string, without `value`): each `localKey` names a property of the manifest's `local` schema (`unknown-name` otherwise) whose scalar type fits the target (`integer` fits `number`; nullable sources require nullable targets; `invalid-prop` otherwise), and on `action` each `arg` must be a declared capability argument not already supplied by literal `args`, `bind` or `bindAll`. On `emit`, `complete()` fills each target from the surface's current local state and strips `fromLocal`; `checkOffered` rejects a posted `fromLocal` field (`invalid-prop` at `/fromLocal`) and re-checks the filled values against the capability or state schema.
- `local` on `setState` or `action` (1 to 4 `{ key, value?, until?, op? }` `LocalWrite` entries): each `key` names a property of the manifest's `local` schema (`unknown-name` otherwise), `value` satisfies that property (or omits `value` to take the event's scalar value), and optional `until: "revision"` reverts the key on the next accepted revision of the same `surfaceId`. The renderer applies `local` writes and strips `local` before calling `onIntent`; `checkOffered` rejects a posted `local` field (`invalid-prop` at `/local`).
- `op` on `setLocal` or a `LocalWrite`: `"set"` (the default) writes the whole key; `"add"`, `"remove"` and `"toggle"` change one member of a local array, and `value`, or the event's scalar without one, must satisfy the array's `items`. An `op` outside the four, or other than `set` on a key that is not a local array, is `invalid-prop` at `/op`; a member that does not fit, or no `value` and no fitting carried scalar, is `invalid-prop` at `/value`. `add` appends a missing member, `remove` drops a present one, and an add past `maxItems` is refused at `emit` with nothing written.
- `{ type: "setLocal", key, value?, op? }`: writes the surface's local state (below). `key` names a property of the manifest's `local` schema (`unknown-name` otherwise) and `value` follows `setState`'s fill rules against that property. The renderer applies it; it never reaches `onIntent`, and `checkOffered` rejects it with `invalid-prop` at `/type`. In TypeScript `Intent` is `setState | action` (what a host can dispatch); `LocalIntent` is `setLocal`, `NavigateIntent` is `navigate`, and an event may carry `TreeIntent = Intent | LocalIntent | NavigateIntent`.
- `{ type: "navigate", to }`: a target the app's router opens (spec §8). `to` is a string of 1 to 2,048 characters and must pass the capabilities' `navigation` rule, narrowed by `compileValidator({ urlHosts })` (`invalid-prop` at `/to`, with the rule as the expected text). Only a widget whose manifest has `navigate: true` may offer one (`invalid-prop` at `/type` otherwise), and no other field is allowed. The renderer hands it to `onNavigate`; it never reaches `onIntent`, and `checkOffered` rejects it with `invalid-prop` at `/type`.

A node may also carry `when` and `bind`, expressions the renderer evaluates in the browser from the template expression language narrowed to the operators `$path $lit $omit $has $eq $ne $lt $lte $gt $gte $and $or $not $cond $coalesce $len $concat $text $contains $slice $add $sub $mul $div $round $get $at` with three roots, `local`, `self` (the node's own `props`) and `shown` (the number of the node's siblings that carry a `when`, are drawn without a fault and do not read `shown`; 0 at the root). `when` must be boolean and hides the node when false; `bind` maps bindable prop names to expressions whose value replaces the static prop. The compiled validator rejects, at the expression's pointer, an operator outside the list (`invalid-prop`), a path whose root is not `local`, `self` or `shown`, that reads a property of `shown`, or that names an undeclared `local` key or prop (`unknown-name`), a `when` that is not boolean, a `bind` target that is not a bindable prop (`variant`, style props, events and `refProps` props are not) or whose inferred type does not fit it, and any expression over 16 levels or 64 nodes, a node with more than 16 `bind` entries, or a tree over 10,000 expression nodes (`limit-exceeded`). A prop named by a `refProps` prop must not carry a `when` or sit under one, and child-count rules hold with every `when` child present (maximum) and absent (minimum). Bound values are checked again against the prop schema when the renderer evaluates them.

The catalog-independent schema is published at
`@arnilo/liveframe/schemas/ui-tree.json`. It rejects unknown tree, node and
intent fields, unknown intent types, and `bind` on a state intent. Revision
is a nonnegative integer. Catalog ids use the catalog format's grammar;
kind and variant names use its 64-character token grammar. Surface ids,
state keys and bound argument names are nonempty strings of at most 128
code points; action names use the capabilities format's grammar.

Ids start at `root` and append nonempty slash-separated key segments, such as
`root/queue/row:4812/claim`. Segments contain letters, digits, `_ . ! ~ * ' ( ) : -`
or uppercase percent escapes such as `%2F`. The schema recursively checks
children and JSON values without imposing fixed node, depth or byte limits.
Catalog membership, prop schemas, allowed style props, event declarations,
argument types, id uniqueness and parent relationships, and configurable
render limits require the compiled validator described below. Structural
schema validation alone does not establish those guarantees.

## Tree patches

Hosts can transport an optional `liveframe/tree-patch/1` document instead of a whole tree. Whole trees remain the fallback. The renderer takes the resulting whole tree.

```ts
import { validatePatched, validateTreePatch, type TreePatch, type PatchOp } from "@arnilo/liveframe";

const patch: TreePatch = {
  format: "liveframe/tree-patch/1", catalogId: current.catalogId,
  surfaceId: current.surfaceId, base: current.revision, revision: current.revision + 1,
  ops: [{ op: "set", id: "root/status", kind: "text", props: { text: "Done" } }],
};
// applyPatch, then validator.validateTree: the same result, errors included.
const result = validatePatched(current, patch, validator, { limits });
if (result.ok) current = result.value; // pass it to <Surface tree> or core.accept: no second walk
else requestWholeTree(result.errors);
```

`validateTreePatch(unknown)` checks closed shapes and JSON values, including node and intent fields. `schemas/tree-patch.json` (`urn:liveframe:tree-patch:1`) agrees on standalone shape; the validator additionally checks `revision > base`. Revisions and indexes are nonnegative safe integers. Empty ops advance the revision.

A patch may carry `focus`: a node id sets the tree's mark, `null` clears it, and an omitted `focus` keeps the base's. `diffTrees` emits it only when the mark changed.

Operations address node ids and run in order: `set` replaces kind, props and optional variant/style/events/when/bind, deleting omitted optional fields and preserving id/children; `insert` carries `{ parent, index, node }` and accepts zero through current child count; `remove` carries `{ id }` and omits children when the last is removed; `move` carries `{ id, index }` within the current parent, with the index measured after detachment. Root set is allowed; root removal/move is rejected. Parent changes require remove plus insert with new key-path ids. Inserted descendants are immediately addressable; removed descendants cease to be targets.

Three finer operations change less than a whole node (0.5.0; a 0.4.x reader rejects them). `insert` may carry `nodes`, one or more subtrees inserted in order from `index`, in place of `node`. `prop` carries `{ id, path, value? }` and sets the value at `path`, a JSON Pointer of 1 to 8 segments inside the node's `props` (`/series/0/name`), or deletes it when `value` is absent. `splice` carries `{ id, path, index, remove, items? }` and replaces `remove` items of the array at `path` from `index` with `items`:

```ts
// One new point on the first series of a chart: about 200 bytes, where a `set` of the node at 4 × 100 values is 2,648.
{ op: "splice", id: "root/chart", path: "/series/0/values", index: 100, remove: 0, items: [42] }
```

Every segment but the last must name an existing member or item. A pointer that does not resolve, a segment `__proto__`, `constructor` or `prototype`, a `splice` of a non-array and an index or count outside the array are `invalid-document` at the operation's `/path`, `/index` or `/remove`. Array items are removed only by `splice`. The result is validated like any other, so a fine operation cannot pass the prop's schema, its bounds or its URL rules.

`applyPatch` returns `stale-patch` for a wrong surface or base revision, `not-found` for an absent target/parent, and `invalid-document` for malformed patches, catalog mismatch, invalid indexes or root removal/move. An ambiguous duplicate target is `duplicate-key`; otherwise full-tree validation rejects duplicates and checks catalog rules and destination key paths. Application is atomic and never returns a partial result.

**Validate the complete result before accepting or serving it.** Application is structural only; renderer arrival validation remains independent. `checkOffered` uses the accepted patched revision and rejects superseded origins. On failure retain the accepted tree and request a whole tree. A host must never reuse one catalog/surface/revision for different content; patches carry no content hash.

Untouched subtrees share identity with the base; changed nodes and ancestors are copied. Neither input is mutated or frozen. Treat served trees and all nested values as immutable while in use. See [the wire contract](spec.md#91-optional-tree-patches).

`validatePatched(base, patch, validator, options?)` is `applyPatch` followed by `validator.validateTree(result, options)`, with the same result and errors. When `validator` (compiled by this copy of the library) already accepted the very `base` object, and its totals fit `options.limits`, it checks only what the patch touched: set and inserted nodes in full, the place and child rules of each copied ancestor, and every reference and the focus mark again. It updates the node, byte and expression totals by difference. The result is then known to `validator`, so `createSurfaceCore`, `<Surface>` and `/dom`'s `mount` do not walk it again. The result takes over the base's node index and id sets and changes them for what the patch removed and added, so the work grows with the patch, not with the tree. The base stays known too: used again, it rebuilds its index and record with one walk, so a retried or second patch of the same base is checked the same way, and a rejected patch leaves them as they were. `applyPatch` hands the index on the same way, and copies each changed parent's children once however many operations touch it, so a chain of applies walks the tree once. A JSON copy of the base, a base the validator never accepted, or a wrapped validator gets the whole walk. A patch that fails any check gets it as well, so every error comes from the whole walk.

`diffTrees(prev, next)` runs on the host's previously validated, immutable trees and returns `Result<TreePatch>`. Catalog and surface must match and the revision must increase. Either input containing an explicit empty `children` array returns `invalid-document`; send that whole tree unchanged instead. This SDK-form restriction applies only to diffing, not whole-tree validation. Successful diffs round-trip exactly through `applyPatch`.

```ts
const result = diffTrees(served, rendered);
send(result.ok ? result.value : rendered);
```

Diffs compare JSON objects independent of property insertion order and arrays in order. At each retained parent in next-tree preorder: set changed own fields, remove absent children in reverse sibling order, then insert or move children left to right and recurse. Inserted and removed subtrees need no descendant ops. Parent changes use removal and insertion with new key-path ids. Canonical JSON is deterministic; a minimal edit script is not promised. [Patch vectors](conformance.md#tree-diff-vectors) pin the order.

`diffTrees(prev, next, { fine: true })` emits the finer operations: a node whose props alone changed gets `prop` and `splice` operations when they are smaller as JSON than its `set` (an array is spliced over the run between its equal prefix and suffix), and adjacent inserted children one `insert` of `nodes`. Without the option the output is byte-identical to 0.4.x. Send fine patches only to clients on 0.5.0 or later; `renderPlacement` does so when `HostWiring.finePatches` is true.

## Element JSON

Agent surfaces may arrive as element JSON and are converted on the backend,
before the wire format. Each element is
`{ kind, key?, variant?, props?, style?, events?, children? }`; intents use the
`Intent` shape above. `renderElements()` applies the same ids, limits and checks
as `render()`, and reports errors with pointers into the JSON. A
`{ kind: "fragment", key?, children }` element scopes ids without adding a node.
An element of the catalog's slot kind is `unknown-component`, and the generated
schema and digest leave that kind out.

The per-catalog schema for this input is generated, not published for all
catalogs: `liveframe gen <catalog> --elements-schema --out <file>` writes JSON
Schema 2020-12 with `$id: "urn:liveframe:elements:1"`. See
[the SDK guide](sdk.md#ephemeral-surfaces-from-agent-json). Template widgets have a
per-catalog schema too, `--template-schema` (`urn:liveframe:template-schema:1`); see
[the template guide](templates.md#a-json-schema-for-the-model).

## Template widgets

A template widget is element JSON whose values may be expressions, so it binds to
`params`, `state`, `data` and `context` without any code to run. It is the
format `liveframe-template/1` (`schemas/template.json`, `$id`
`urn:liveframe:template:1`), checked by `validateTemplate` from
`@arnilo/liveframe/template`:

```ts
import { validateTemplate } from "@arnilo/liveframe/template";

const result = validateTemplate(doc, { catalog, capabilities, manifest }); // Result<Template>
```

`catalog`, `capabilities` and `manifest` are validated documents, as for
`validateManifest`. The schema checks structure only; everything else is
`validateTemplate`: bounds, the component graph, every `$path` against the
manifest's schemas, and every binding into a prop, a `setState` value, an action
argument or a component param. Errors carry pointers into the template.
See [the spec](spec.md#76-template-widgets) for the language and its rules.

`renderTemplate(template, { params, state, data, context }, { validator, surfaceId,
revision })` then runs a validated template and returns the same `Result<UiTree>` as
`render()`, with `limits.steps` bounding evaluation. See
[the spec](spec.md#76-template-widgets).

Corpus cases are under `conformance/corpus/template/`, run with the support
documents `common/template-manifest.json` and `common/template-capabilities.json`.

## Validation

Compile once when the host loads a catalog, its capabilities and a widget's
manifest. The catalog includes its vocabulary. Recompile when any of these
documents changes; reuse the compiled validator across renders for that set.
`compileValidator` checks all three documents with the install validators before
building closures over their schemas and declared names. A call whose catalog and
capabilities have the same JSON text as one of the 64 most recently used pairs reuses
their catalog-level checks and compiles only the manifest's, so a host that
compiles per render with a new manifest stays cheap (equal documents written with
their keys in a different order compile again); every call still returns a new validator with the same
behaviour. Invalid documents
throw an `Error` whose message is the JSON-encoded install errors; compilation
does not return a `Result`. No `eval` or `Function` constructor is used.

```ts
import { compileValidator, type ValidateTreeOptions } from "@arnilo/liveframe";

// Documents loaded by the host; tree is an unknown value at the boundary.
const validator = compileValidator({ catalog, capabilities, manifest });
const options: ValidateTreeOptions = {
  limits: { nodes: 5000, depth: 64, bytes: 1048576 },
  maxErrors: 20,
};
const result = validator.validateTree(tree, options);
if (result.ok) {
  // result.value is the original tree, typed as UiTree; it is not frozen.
} else {
  // Give result.errors to the author or agent, then validate the repaired tree.
}
```

Run `validateTree` on every render before the tree leaves the backend, and
again on arrival in the renderer. It checks metadata, catalog membership,
props, variants, styles, event intents, children, unique key-path ids and
limits. Unknown fields and undeclared names fail closed. Strings are bounded
in Unicode code points, and action bindings must match the event's carried
type while omitting the bound argument from `args`.

| Option | Default | Meaning |
| --- | --- | --- |
| `limits.nodes` | 5,000 | Maximum total UI nodes |
| `limits.depth` | 64 | Maximum node levels; the root is level 1 |
| `limits.bytes` | 1,048,576 (1 MiB) | UTF-8 length of `JSON.stringify(tree)`, counted without serialising |
| `maxErrors` | 20 | Maximum collected errors before stopping the walk |

Options are per call; omitted limits use their defaults. Each option must be a
positive safe integer, or validation returns `invalid-prop`. Hitting a tree
limit returns `limit-exceeded`. Reaching `maxErrors` stops traversal and appends
one extra `limit-exceeded` error with
`expected: "fix the errors above and validate again"`; there may therefore be
`maxErrors + 1` errors.

Failures return `Result<UiTree>` with `LiveframeError` entries. Each entry has
`kind`, `pointer`, `message`, optional `expected`, and optional `nodeId`.
`pointer` is an escaped JSON Pointer into the tree; `nodeId` identifies the
affected UI node. For example, using the button definition above, an agent
submits a root node with `props: { label: 7 }` and receives:

```json
{
  "kind": "invalid-prop",
  "nodeId": "root",
  "pointer": "/root/props/label",
  "message": "Expected string of at most 80 characters",
  "expected": "string of at most 80 characters"
}
```

The agent changes that node's props to `{ label: "Claim" }`, preserving its id,
then calls `validateTree` again. Only a successful result is sent for display;
the next run may reveal further errors if collection stopped at the bound.

The root also exports `CompileValidatorOptions`, `CompiledValidator`,
`ValidateTreeOptions`, `Result`, `LiveframeError` and `LiveframeFailure`.
`validator.checkNode(node, pointer, sink)` returns a boolean and appends bounded
errors to a sink `{ errors: LiveframeError[], maxErrors: number, nodeId?: string }`.
It supplies per-node checks for a builder; it does not check tree metadata,
parent relationships, unique ids, child-kind counts or whole-tree limits. Use
`validateTree` at transport boundaries. The validator itself has exactly those
two members: the facts `render()` needs are held in a module-private `WeakMap`,
so no consumer can read or replace them.

`compileValidator`, `resolveRecipes`, `styleDeclarations` and the renderer's
registry check have no value to return when their input is invalid, so they
throw `LiveframeFailure` (or its `RendererError` subclass, `/react`) instead of
an `Error` with JSON in its message:

```ts
try {
  const validator = compileValidator({ catalog, capabilities, manifest });
} catch (error) {
  if (error instanceof LiveframeFailure) report(error.errors); // bounded LiveframeError[]
  else throw error;
}
```

Its `message` is one `pointer: message` line per error, bounded to the same 20.

Validation is not authorisation. An action matching the capabilities and
manifest is still only a request. On dispatch, the host fills any bound event
argument, re-checks the completed arguments against the capability schema,
and authorises the operation as the current viewer.

## Capabilities

The host publishes the operations a widget may request. `validateCapabilities(doc)` returns a `Result<Capabilities>` and checks the closed document, bounded descriptions and schema language. Action arguments and source parameters are object schemas; source results may use any language schema.

```ts
const capabilities = {
  format: "liveframe-capabilities/1",
  actions: {
    "tasks.claim": { description: "Claim a task", args: obj({ id: str({ maxLength: 128 }) }), confirm: true },
  },
  sources: {
    "tasks.queue": {
      description: "Read the next page of tasks",
      params: obj({ cursor: str({ maxLength: 128 }) }),
      result: arr(obj({ id: str({ maxLength: 128 }) }), { maxItems: 50 }),
    },
  },
} as const;
validateCapabilities(capabilities);
```

An optional `navigation` is a `url` rule (`{ schemes, relative?, hosts? }`, as on a string schema) naming where a widget's `navigate` may go; absent, no widget navigates. `{ schemes: [], relative: true }` allows relative references only, and is the recommended start. An empty `schemes` needs `relative: true` (`invalid-document` at `/navigation/schemes`).

Each map holds at most 512 entries. Names start with a lowercase letter and contain letters or digits, optionally separated into dot segments (`tasks.queue`); names are at most 128 characters. Descriptions are at most 500 code points. Actions accept independent optional booleans `confirm` and `irreversible`, defaulting to false, and an optional `result` schema: the shape of the `value` of an `ok` entry in the widget's `actions` input (spec §8). `irreversible` marks the control; it does not force the renderer's optional confirmation hook. See [renderer confirmation](renderer.md#handle-intents-at-the-host-boundary). Capabilities carry no authority: the host authorises every read and action as the viewer and re-checks action arguments and confirmation policy on dispatch.

`capabilitiesFor(capabilities, manifest)` from `@arnilo/liveframe` takes installed,
validated documents and returns `Result<Capabilities>` containing exactly the
manifest's action names and referenced source names (not its local source aliases).
It preserves input map order and complete entries, including `meta`, without
mutating either input. Repeated source references produce one entry; an empty
manifest produces empty maps. Unknown names return `unknown-name` at
`/actions/<index>` or `/sources/<alias>/source`, with at most 20 errors and no
partial document. `navigation` is kept only when the manifest has `navigate: true`;
a manifest that opts in under capabilities with none is `unknown-name` at `/navigate`.
Work is linear in the input and manifest names.

```ts
const shipped = capabilitiesFor(capabilities, manifest);
if (!shipped.ok) throw new LiveframeFailure(shipped.errors);
// Transfer shipped.value with the catalog and manifest for browser validation.
```

This removes unused operation descriptions before transfer. It preserves
`compileValidator` behaviour and grants no authority; the host still authorises
every operation. Retained metadata is included, so hosts control what they send.

### Resources and handles

An optional `resources` map (at most 256 entries, keyed by a capability name) declares what a
`handle` form may name. A `collection` gives the row schema every page must fit and the page
bound; a `file` gives the types and size the app's uploader accepts, as data the primitive shows.

```ts
const capabilities = {
  format: "liveframe-capabilities/1",
  resources: {
    "audit.rows": { resource: "collection", row: obj({ id: str({ maxLength: 64 }), actor: str({ maxLength: 80 }) }), maxPage: 200 },
    "documents.upload": { resource: "file", accept: ["application/pdf", ".pdf"], maxBytes: 10_485_760 },
  },
  sources: {
    "audit.query": {
      description: "Audit rows for the viewer",
      params: obj({ filter: str({ maxLength: 200 }) }),
      result: obj({ rows: handle({ resource: "collection", of: "audit.rows" }) }),
    },
  },
  actions: {
    "documents.attach": { description: "Attach a file", args: obj({ file: handle({ resource: "file", of: "documents.upload" }) }) },
  },
} as const;
```

`maxPage` is 1–1,000, `row` is an object schema with no handle form inside, `accept` holds 1–32
unique media types (`type/subtype`, `type/*`) or extensions (`.pdf`) of at most 128 characters,
and `maxBytes` is a positive safe integer. A handle form in a source's `result` or an action's
`args` must name a declared resource of its kind with `of`: a missing `of`, an undeclared
resource and a resource of the other kind are each `unknown-name` at the form's `of`. A handle form
in a resource's `row`, a source's `params` or an action's `result` is `invalid-document` at the
form. A catalog definition's handle prop names only the kind (`handle({ resource: "collection" })`;
`of` there is `invalid-document`), so one primitive serves every collection the deployment
declares; a manifest's `params`, `state`, `context` and `local` take no handle form at all
(`invalid-document` at the form).

The value is exactly `{ "$handle": "<token>", "of": "<resource name>" }`. The library copies the
token and never reads it; the app's resolver issues it for the viewer, and the app's own endpoint
authorises every page and every intent that carries it. In a tree, a handle prop whose value is
not exactly that shape, whose `of` names a resource the manifest's sources and actions do not name,
or whose resource is of the other kind is `invalid-prop` at the prop. `capabilitiesFor` keeps the
resources the kept sources and actions name, and omits `resources` when there are none.

### Optional source outcomes

`sourceOutcome(result)` from `@arnilo/liveframe` wraps any result schema in a
discriminated union on `status`. This is an optional convention, with no new
format fields or authority: the host still resolves each source as the viewer.

```ts
import { arr, obj, sourceOutcome, str } from "@arnilo/liveframe";

const result = sourceOutcome(arr(obj({ title: str({ maxLength: 200 }) }), { maxItems: 50 }));
const sources = { queue: { description: "Queue", params: obj({}), result } };
```

| Status | Payload |
| --- | --- |
| `ok` | Required `value` matching `result`; optional `checkedAt`, a string of at most 128 code points |
| `unauthorized`, `unavailable`, `stale`, `failed` | Optional `reason` (at most 500 code points) and optional `value` matching `result` |
| `pending` (only with `{ pending: true }`) | Nothing: `{ status: "pending" }` |

`sourceOutcome(result, { pending: true })` adds the `pending` branch for a
source the host may not have read yet (a slow read, a cold cache). Without the
option the schema is the 0.3.0 one byte for byte, so the capability document's
hash does not change. A 0.3.x host that receives `reason: "pending"` treats it
as `failed`.

All branches are closed objects. `checkedAt` is host-provided text; the helper
does not parse dates. `Infer` retains the result's value type and narrows by
status. Existing source schemas can keep their own shapes. Use
[`outcomeScenarios`](packages.md#scenarios-and-import-rules) to preview each status.

## Manifest

`validateManifest(doc, { catalog, capabilities })` takes an installed, validated catalog and capabilities. It checks the catalog identity, declared operations, initial state and source parameter bindings. The result preserves the original document on success and reports up to 20 errors with JSON pointers on failure.

```ts
const manifest = {
  format: "liveframe-manifest/1",
  id: "task-list",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({ cursor: str({ maxLength: 128 }) }),
  context: obj({}),
  initialState: { cursor: "start" },
  sources: {
    queue: { source: "tasks.queue", params: { cursor: { from: "state", path: "cursor" } } },
  },
  actions: ["tasks.claim"],
} as const;
validateManifest(manifest, { catalog, capabilities });
```

A manifest may also declare `local` and `initialLocal`: the surface's local
state, written by `setLocal` events and read by `when` and `bind`. `local` is a
closed object of at most 32 properties named like template names (`q`,
`expanded`), each a `boolean`, `integer`, `number` or `string` (also nullable;
strings of at most 256 characters or an `enum`), with no `pattern`, `url` or
object, and every property required. A property may also be a local array of
distinct scalars, `arr(str({ maxLength: 64 }), { maxItems: 256, uniqueItems: true })`:
not nullable, with non-nullable items of the scalar forms above, `maxItems` from 1
to 256 and `uniqueItems: true`. `local` holds at most 65,536 characters in all:
each property weighs (`maxItems`, or 1) × (its string length, or 16), and a larger
sum is `limit-exceeded` at `/local`. `when` and `bind` read a local array with
`$contains`, `$len` and `$at`, and `fromLocal` sends it to an array argument or
state key whose items fit. `initialLocal` must satisfy it (`/initialLocal/<key>`
otherwise). Both are absent in a manifest without local state, and a manifest
that declares `local` without `initialLocal` fails unless `local` has no properties.

A manifest may also declare `migrateState`, at most 64 entries mapping a key of its
`state` schema to a [template expression](templates.md) whose only name is `previous`,
the stored state. It runs when a stored state no longer fits the schema, after a
widget version change. An unknown key is `unknown-name` at `/migrateState/<key>`, and
an expression that reads any other name or is malformed is rejected at its pointer
under `/migrateState/<key>`. See [migrating state](packages.md#migrating-state-across-versions).

A manifest may declare `navigate: true`: its trees may then hold `navigate` intents,
checked against the capabilities' `navigation` rule. Installing it under capabilities
with no rule is `unknown-name` at `/navigate`, so a host sees which widgets navigate.

A manifest may declare `urlState`: 1 to 32 unique names of top-level `state`
properties the page URL may carry, so a link opens the view it names. A name that
is not a state property is `unknown-name` at `/urlState/<i>`. A duplicate is
`invalid-document`, and so is a property whose schema has no flat text form: an
object, a union, a nullable array, or an array of arrays or of nullable items. A
nullable string, or an array of strings, must refuse `""` (`minLength: 1`, or an
`enum` without it), because the empty text means `null` or `[]`.

`encodeUrlState(manifest, state, { prefix? })` and
`decodeUrlState(manifest, pairs, current, { prefix? })` from `@arnilo/liveframe`
are its codec. They exchange unescaped `[name, text]` pairs, never touch `URL`,
`URLSearchParams` or history, and leave percent-encoding to your query serialiser:

| Value | Text |
| --- | --- |
| string or `enum` | itself |
| number or integer | `String(n)`; decoded only under the JSON number grammar, and finite |
| boolean | `true` or `false` |
| `null` | the empty text |
| array | one pair per member, in order; `[]` is one pair with the empty text |

A pair's name is `prefix + key`; `prefix` is 0 to 32 characters of
`[A-Za-z0-9._~-]` (anything else throws `TypeError`), so two placements on one page
use two prefixes. Encoding omits a key that is absent or equal to its `initialState`
value. Decoding ignores pairs that name no bound key, so a URL can write nothing the
manifest did not bind; a bound key with no pair takes its `initialState` value (or
is removed when `initialState` lacks it), so the URL fully describes the bound keys
and a clean URL resets them; every other key comes from `current`. The whole next
state is then checked against `state`. A scalar key given twice, unparseable text or
a refused value is `invalid-prop` at `/state/<key>`, and the result is
`{ ok: false }`: nothing becomes state. Both functions check the manifest's shape
once per manifest object and throw `LiveframeFailure` on a malformed one;
`encodeUrlState` also throws on a bound value its schema refuses.

```ts
const next = decodeUrlState(pkg.manifest, [...url.searchParams], stored, { prefix: "q." });
if (!next.ok) return badRequest(next.errors);
const pairs = encodeUrlState(pkg.manifest, served.state, { prefix: "q." });
```

A manifest may also declare library fields. `exports` (at most 64 unique names, each
a plain identifier other than `default` and not starting `__lf_`) makes the package a
library other packages import by name; `dependencies` (at most 16, strictly ascending by
`id`) pins the libraries a package imports as `{ id, version, hash }`. `pack()` writes
`dependencies` from the code, and a template package declares neither. See
[sharing components](packages.md#share-components-between-widgets).

`params`, `state` and `context` are closed language object schemas without
`pattern`. Those three are matched against values the app does not author (typed
input, intent payloads, stored state) both on the host and in the browser, so a
pattern there would be widget code running in the app's own threads: one
catastrophic backtrack stalls them. A pattern anywhere inside them is
`invalid-document` at the keyword (`/state/properties/evil/pattern`), reported
before any value is matched by `validateManifest`, by the package's
`validateManifestShape` and by the published `manifest.json` schema, which omits
the keyword. Use `enum`, or an app capability that checks the value where it is
trusted. They may use `url`: it is a closed check, not a regular expression. Catalog definitions and capabilities keep `pattern`: they are the app's
documents. Source parameters accept literals checked against the capability's parameter schema, or `{ from: "params" | "state" | "context", path }`. An object with a `from` field is interpreted as a binding. Paths traverse object properties only, with at most eight identifier segments; array indices and expressions are rejected. A binding's schema type must equal the destination type. Bound values still need checking against the destination's bounds when the host resolves them. Every required source parameter must be supplied; extra parameters are errors.

`bindSources(manifest, capabilities, { params, state, context })` from
`@arnilo/liveframe` performs the request-time evaluation of those bindings. It
returns each data key's `{ source, params }`: literals copied, `{ from, path }`
read from that render's inputs, an absent value omitted when the parameter is
optional and `invalid-prop` at `/sources/<key>/params/<name>` when it is
required, and the resolved parameters checked against the capability's parameter
schema at `/sources/<key>/params`. An undeclared source is `unknown-name`. It
validates the capabilities and the manifest's shape and throws `LiveframeFailure`
on either, like `compileValidator`; with no catalog in hand it cannot check the
manifest's catalog identity, which installing it already did. Inputs that are not
JSON — an accessor, a function, a cycle, `NaN` — fail closed as `invalid-document`
at the offending member rather than throw. The helper resolves no data and runs
no action, so the host still resolves each source and authorises it as the
viewer.

```ts
const bound = bindSources(manifest, capabilities, { params, state, context });
if (!bound.ok) return fail(bound.errors);
const data = Object.fromEntries(
  await Promise.all(
    Object.entries(bound.value).map(async ([key, { source, params }]) => [
      key,
      await resolve(source, params, viewer), // the host's own authorised read
    ]),
  ),
);
```

A manifest may carry an optional `description` (at most 500 code points) and an optional `meta`. Capability actions and sources take the same optional `meta`. `meta` is any JSON value of at most 8 levels of nesting and 4096 bytes of compact UTF-8 JSON; an over-bound value is `limit-exceeded` at the pointer (`/meta`, or the level that is too deep), and a value that is not JSON is `invalid-document`. The published schemas check that `meta` is JSON; the bounds need the validators. `meta` grants nothing: the library never interprets it, `validateManifest`, `validateManifestShape` and `verifyPackage` check it on every load, and a host should treat it as untrusted. The package hash covers a manifest's `description` and `meta`, so changing either changes the hash; capabilities are not packaged, so capability `meta` does not.

Manifest ids start with a lowercase letter and contain letters, digits, dots or hyphens (128 characters maximum). Versions are nonempty bounded strings, with no enforced versioning scheme. Source keys follow capability naming rules; there are at most 512 sources and 512 distinct actions. The catalog id must match exactly. A manifest describes requests and never grants permission.

Published structural schemas are available as `@arnilo/liveframe/schemas/capabilities.json` and `@arnilo/liveframe/schemas/manifest.json`. Cross-document names, binding resolution and initial-state validation require the corresponding validator.

## Theme

The vocabulary may declare up to 256 contrast pairs:

```json
{
  "contrast": [
    { "foreground": "text.primary", "background": "surface.base", "minimum": 4.5 },
    { "foreground": "border.hairline", "background": "surface.base", "minimum": 1.2, "maximum": 3, "lessThan": 0 }
  ],
  "contrastBase": "surface.base"
}
```

These are optional vocabulary fields, not theme fields. Pair roles must be declared;
thresholds are finite in [1, 21], with maximum at least minimum. `lessThan` is a
zero-based index with no self references or cycles. Optional descriptions are at
most 500 code points. A translucent background requires `contrastBase`, a declared
surface role whose theme colour is opaque. A supplied base must always be opaque.
Malformed declarations fail vocabulary install; missing/nonopaque required bases
fail theme install with `invalid-document`.

`validateTheme` evaluates WCAG 2.x contrast after deterministic linear-sRGB clipping
and encoded-sRGB compositing (background over base, then foreground over background).
All 14 DTCG spaces are supported. Missing components are zero and `hex` does not
override components. Inclusive bounds and strict ordering compare unrounded ratios;
`insufficient-contrast` names the pair and ratio to two decimals, or both pairs for
ordering failures. See [spec §6.5](spec.md#65-the-declared-vocabulary) for the exact math.
Conversions that overflow fail closed as invalid theme data. No pairs means no
contrast gate. The catalog classifier treats contrast contract/base changes as
major; descriptions alone do not count and an omitted maximum equals 21.

`validateTheme(doc, vocabulary)` checks a resolved theme against an installed,
validated vocabulary. The theme supplies every declared colour and typography
role exactly once. Missing or undeclared roles return `unknown-name`; malformed
values return `invalid-document`. Success preserves the input object, and
failure returns at most 20 errors with escaped JSON Pointers.

```ts
import { type Theme, validateTheme } from "@arnilo/liveframe";

const theme: Theme = {
  format: "liveframe-theme/1",
  id: "daylight",
  version: "1.0.0",
  colorScheme: "light",
  colours: {
    "surface.base": { colorSpace: "oklch", components: [0.966, 0.01, 172] },
  },
  typography: {
    body: {
      fontFamily: ["Inter", "sans-serif"],
      fontSize: { value: 14, unit: "px" },
      fontWeight: 400,
      lineHeight: 1.5,
      letterSpacing: { value: -0.01, unit: "em" },
    },
  },
};
validateTheme(theme, vocabulary); // vocabulary declares these two roles
```

Themes are closed documents. Ids follow manifest id rules, versions are
nonempty strings of at most 128 code points, and `colorScheme` is `light` or
`dark`. Each role map holds at most 256 vocabulary names. Light and dark themes
are separate documents; apps choose how to assemble and select them.

Colours follow [DTCG 2025.10 §4.2](https://www.designtokens.org/tr/2025.10/color/#supported-color-spaces):
`srgb`, `srgb-linear`, `hsl`, `hwb`, `lab`, `lch`, `oklab`, `oklch`,
`display-p3`, `a98-rgb`, `prophoto-rgb`, `rec2020`, `xyz-d65` and `xyz-d50`.
Exactly three components are required, each a finite number or `"none"`.
RGB and XYZ channels are in `[0, 1]`; HSL/HWB percentages and Lab/LCH lightness
are in `[0, 100]`; OKLab/OKLCH lightness is in `[0, 1]`. Hue is in `[0, 360)`.
Lab/OKLab axes allow any finite signed number, and LCH/OKLCH chroma any finite
nonnegative number: DTCG's typical magnitudes are not upper bounds. Optional
`alpha` is in `[0, 1]`; optional `hex` is six hexadecimal digits prefixed by
`#`. CSS colour strings and unknown fields are rejected.

Typography uses resolved [DTCG composite values](https://www.designtokens.org/tr/2025.10/format/#typography)
with the optional fields from spec §6.1. Token references are resolved before
installation. The required fields are `fontFamily`, `fontSize`, `fontWeight`
and `lineHeight`; `letterSpacing` is optional under Liveframe's spec.

| Field | Accepted value |
| --- | --- |
| `fontFamily` | One font name or a nonempty ordered list of at most 8 names; each name is 1–128 code points |
| `fontSize` | `{ value, unit }`, value in `[0, 4096]`, unit `px` or `rem` |
| `fontWeight` | Number in `[1, 1000]` or a DTCG weight alias |
| `lineHeight` | Multiplier in `[0, 10]` |
| `letterSpacing` | Optional dimension in `[-1024, 1024]`, unit `px`, `rem` or `em` |
| `textTransform` | Optional `none` or `uppercase` |
| `fontStretch` | Optional numeric percentage in `[50, 200]`, such as `87.5` |
| `fontSizeAdjust` | Optional ex-height factor in `[0, 10]` |

Font names are plain data, never CSS fragments: semicolons, braces, backslashes,
ASCII control characters and `url(` (case insensitive, allowing whitespace)
are rejected. Give fallbacks as a list of individual names. Weight aliases
are DTCG's exact lowercase names, from `thin`/`hairline` through
`extra-black`/`ultra-black`; numeric weights may be fractional.

`@arnilo/liveframe/schemas/theme.json` checks the same structure, bounds and
colour-space ranges. Vocabulary completeness and undeclared roles require
`validateTheme`. The theme is the sole colour source; a design system will
reference its roles. CSS projection and font loading belong to later phases
and the host respectively.

## Design systems and recipes

`DesignSystem` is a `liveframe-design-system/1` document with `id`, `version`,
optional `extends` (a registry id), `values`, `recipes` and optional `densities`
(overlays `{ values?, recipes? }` keyed by non-default names from
`vocabulary.densities`). Install with
`validateDesignSystem(document, { catalog, registry })`. The catalog and registry
are host-supplied; registry keys equal their documents' ids. Ancestors may be
partial, but the merged system must cover the catalog's vocabulary and recipes.
Validation returns the original document or up to 20 pointed install errors.

```ts
import { resolveRecipes, validateDesignSystem } from "@arnilo/liveframe";

const result = validateDesignSystem(document, { catalog, registry });
if (result.ok) {
  const recipes = resolveRecipes(result.value, { catalog, registry });
  // recipes["button.primary.root.hover"] is a resolved property object.
}
```

A named value is `{ kind, value }`. Its value follows the corresponding
[DTCG 2025.10 shape](https://www.designtokens.org/tr/2025.10/format/):

| Kind | Value and Liveframe bounds |
| --- | --- |
| `radius`, `border-width`, `spacing`, `size`, `breakpoint`, `backdrop-blur` | `{ value, unit: "px" \| "rem" }`, value 0–16384 |
| `motion-duration` | `{ value, unit: "ms" \| "s" }`, value 0–60000 |
| `easing` | Four coordinates `[x1, y1, x2, y2]`; x in 0–1, y in −100–100 |
| `opacity` | Number in 0–1 |
| `saturation` | Number in 0–10 (1 means unchanged) |
| `shadow` | One layer or at most 16 layers; each has `color`, `offsetX`, `offsetY`, `blur`, `spread`, optional `inset` |

Shadow `color` accepts a declared theme role or a `{ role, alpha }` modifier; literal colours and `"none"` are rejected. An empty shadow array clears shadows.
Offsets and spread are dimensions in −16384–16384; blur is nonnegative.
To vary shadow alpha, use `{ "role": "shadow.ambient", "alpha": 0.14 }`. Names have at most 64 characters and use lowercase dotted segments.
Maps hold at most 1024 design values, 16384 recipes and 16 named `motions` (keys `^[a-z][a-zA-Z0-9]{0,31}$`). All numbers must be finite.
Each motion holds 2–8 `keyframes` with strictly increasing `at` from 0 to 100 (first 0, last 100) and optional `opacity` (0–1), `translateX`/`translateY` (signed dimensions), `scale` (0–4) and `rotate` (−360–360 deg), plus `duration` (`motion-duration` reference or literal), `easing` (`easing` reference or literal) and `iterations` (integer 1–16 or `"infinite"`). `extends` merges `motions` by name (child wins, still at most 16).
The system must supply every declared `space`, `radius`, `size` and breakpoint
name with its matching kind.

Recipe keys are `kind.variant.slot.state`; `*` in the variant position applies
to every variant, `axis:value` applies to one value of an axis the kind
declares, and `axis:value+axis:value` (2 or 3 parts, axes in declared order, no
axis repeated) applies to every combination carrying all listed axis values.
Keys must name catalog kinds, variants (or declared axis values) and slots, and
a declared state; an undeclared axis or value is `unknown-name` and a repeated
axis, misordered axes or malformed key is `invalid-document`, each at
`/recipes/<key>`. Recipes accept only the exported `recipeProperties` list:

| Properties | Accepted value |
| --- | --- |
| `backgroundColor`, `borderColor`, `outlineColor` | Declared theme colour role, `{ role, alpha }`, or `"none"` (no paint) |
| `placeholderColor`, `scrollbarThumbColor`, `scrollbarTrackColor` | Declared theme colour role, `{ role, alpha }`, or `"none"`. The scrollbar pair is declared only in `rest` recipes and must resolve together |
| `textColor` | Declared theme colour role or `{ role, alpha }` |
| `typography` | Declared typography role only |
| `borderWidth`, per-side border widths, `outlineWidth` | `border-width` reference or dimension |
| `borderRadius` | `radius` reference or dimension |
| `padding`, `paddingX`, `paddingY`, `gap` | `spacing` reference or dimension |
| `outlineOffset`, `translateY` | `spacing` reference or signed dimension |
| `borderStyle`, `outlineStyle` | `solid`, `dashed` or `none` |
| `opacity`, `backgroundOpacity` | `opacity` reference or number |
| `shadow`, `backdropBlur`, `backdropSaturate`, `transitionDuration`, `transitionTiming` | Respectively `shadow`, `backdrop-blur`, `saturation`, `motion-duration`, `easing` reference or literal |
| `motion` | `none`, `fade`, `move` or `fade-move`, never a reference. Declared only in a `root` slot's `rest` recipe; a resolved value other than `none` needs a `transitionDuration` (`invalid-document` at `/recipes/<key>/motion` otherwise) |
| `backgroundGradient` | `{ type: "linear", angle, stops }`, never a reference: `angle` in 0–360, `stops` 2–8 `{ color, at }` entries with `at` in 0–100 in non-decreasing order, and `color` a declared theme role, `"none"` or `{ role, alpha }` |
| `animation` | Declared motion name (`^[a-z][a-zA-Z0-9]{0,31}$`), valid in any slot and state. An undeclared name is `unknown-name`; combining `animation` with a preset `motion` other than `none` on a resolved `root` `rest` recipe is `invalid-document` |

A recipe may also carry an `extensions` map for properties its catalog declared in
`vocabulary.extensions` (at most 64 per recipe). A `colour` extension takes a
declared theme role or `"none"`; the `{ role, alpha }` modifier is not offered. A
`value` extension takes a design-value name of its declared kind, or a bounded
literal of that kind. An undeclared name is `unknown-name`; a colour that is not a
theme role is `colour-outside-theme`; a literal or reference of the wrong kind is
`invalid-document` or `unknown-name`. Each is pointed at
`/recipes/<key>/extensions/<name>`. Extensions merge by name, not as one block, in
inheritance and in the cascade below, and `resolveRecipes` returns them as an
`extensions` object on the resolved recipe with value references replaced by
literals (colours keep their role). They are optional: a design system is complete
without them.

```json
{
  "button.primary.root.rest": {
    "backgroundColor": "accent.fill",
    "extensions": { "sheen": "accent.highlight", "notch": "size.notch" }
  }
}
```

An axis overlay (single-axis or compound) may also carry `roles`, a map from a colour role or family to
another (at most 64 entries, role-name grammar), applied once when the recipe
resolves: `"button.tone:critical.root.rest": { "roles": { "accent": "status.critical" } }`
makes a combination read `status.critical.fill` where its variant says
`accent.fill`. `roles` is rejected on wildcard and variant keys
(`invalid-document` at `/recipes/<key>/roles`); a source or target that is not a
declared role or a prefix of one, and a rewrite to a role the vocabulary does not
declare, are `unknown-name` at `/recipes/<key>/roles/<from>`. The matching rules
(dot boundaries, longest source, one step) are in spec §6.2.

A colour modifier is a closed object with both `role` and `alpha` required.
The role must be declared and cannot be `none`. Alpha is a finite number in
[0, 1] with at most four decimal places, or a design-system value name of kind
`opacity` whose resolved number meets those same constraints. Other opacity
values keep their existing bounds. Modifiers are rejected on non-colour fields.
The resolver retains the role and replaces named alpha with its numeric value,
including in named shadow values and inherited recipes. The JSON Schema uses
`multipleOf: 0.0001`; with AJV, set `multipleOfPrecision: 8` to accommodate
[floating-point decimal division](https://ajv.js.org/options.html#multipleofprecision).
Use the install validator for role/name/type checks against the catalog.

A reference is a plain design-value name, such as `radius.control`; inline
literals follow the shapes above. No property accepts raw CSS or selectors.

```json
{
  "button.*.root.rest": { "borderRadius": "radius.control", "padding": "space.2" },
  "button.primary.root.rest": { "backgroundColor": "accent.fill" },
  "button.*.root.focus": { "outlineColor": "focus.ring", "outlineWidth": { "value": 2, "unit": "px" } }
}
```

Inheritance merges parent values first, then child values; matching recipe keys
merge per property, with child properties winning. Recipe resolution then merges
wildcard rest, variant rest, single-axis rest overlays in declared axis order,
compound rest overlays (two-part before three-part, then by declared axis
order), wildcard state, variant state, single-axis state overlays, and compound
state overlays, in that order. Compound overlays are optional and add no class
or combination.
All states resolve to rest plus their optional overlays. Every variant and slot
needs a rest entry (an empty object counts); each interactive kind needs a focus
overlay in at least one slot for each variant. A wildcard focus satisfies all
variants. Validation reports missing entries as `incomplete-design-system` and
cycles as `cyclic-extends`.

`resolveDesign` answers the question a renderer without CSS has: what does this part look
like, and how is it built, while these states hold? It takes the same context, plus an
optional `density`:

```ts
import { resolveDesign } from "@arnilo/liveframe";

const design = resolveDesign(system, { catalog, registry });
const { recipe, structure } = design.part("button.primary", "label", ["hover"], ["selected"]);
design.values["space.2"]; // { value: 8, unit: "px" }
design.motions["pulse"]; // keyframes, duration, easing and iterations as literals
```

The third argument lists the states that hold on the part itself, the fourth those of its
root. The answer follows the rules of the sheets, so the two draw alike. Unlike
`resolveRecipes`, it validates the catalog too. Its results share objects: do not change them.

`resolveRecipes` returns the flat table for every catalog variant, slot and state.
For a kind with axes it holds one entry per variant and axis-value combination,
keyed `kind.variant__value….slot.state` with the values in declared axis order
(`button.primary__critical.root.rest`); aliases are already applied and `roles` is
stripped.
It replaces design-value references with DTCG literals, preserving colour and
typography role names. It does not mutate its inputs. Call it after validation;
invalid input throws an error containing the install errors. The published
`@arnilo/liveframe/schemas/design-system.json` checks structure and bounds;
installation additionally checks names, references, inheritance and completeness.

## Package and storage transport formats

Package and scenario types and validators are exported from `@arnilo/liveframe/pack`:
`WidgetPackage`, `Scenario`, `validateWidgetPackageShape(doc)` and `validateScenario(doc)`.
A package holds exactly one of `code` and `template` (a [template widget](#template-widgets)); the shape check reports both or neither as `invalid-document` at `/code`.
Placement and style record types and validators are exported from `@arnilo/liveframe/store`:
`Placement`, `StyleRecord`, `validatePlacement(doc)`, `validateStyleRecord(doc)` and `validateState(doc)`.
The served record, `ServedRecord` and `validateServedRecord(doc)`, is exported from `@arnilo/liveframe/host`.
Each validator returns `Result<T>` with at most 20 pointed `invalid-document` errors.

A package has `format: "liveframe-package/1"`, a manifest, code, 1–64 scenarios and a
`sha256-` hash followed by 64 lowercase hexadecimal digits. Code is limited to
1 MiB of UTF-8 bytes. Scenario names are non-empty, unique within the package and
at most 128 code points. A scenario contains `name`, `params`, `context`,
`data` (a map of source names to JSON values), and optional `state` and `actions` (action statuses to render with, checked against the manifest by `pack()`).

A placement contains `id`, `slot`, `widget: { id, version, hash? }` and JSON `params`, with optional `order`
(an integer from 0 to 2,147,483,647) and optional `bind`: 1 to 16 entries `{ placement, state, default? }`, keyed
by a top-level params key, that read that key from another placement's state at load (spec §7.4,
[link placements](host.md#link-placements)). With `bind`, `params` must be an object, a key may not be in both,
and a placement may not bind to itself; each is `invalid-document`. Optional `revision`, an integer from 1 to 2⁵³−1, numbers the record for
`Store.putPlacementIf` (spec §7.4); a placement without one reads as revision 0. Optional `hidden`, a boolean, tells
the host not to draw the placement; `loadPlacement` ignores it.
An override record, `{ placementId, scope, revision, set }`, changes a placement for one scope (1–128 code points)
without touching the base. `set` holds at least one of `params` (an object of top-level keys), `widget`, `slot`,
`order` and `hidden`; any other key is `invalid-document` at `/set/<key>`. `validatePlacementOverride` checks one
(`schemas/placement-override.json`), and `resolvePlacement` merges a placement's overrides along a scope chain
(spec §7.4, [overrides](packages.md#overrides-for-one-scope)).
A style record contains `kind: "theme" | "designSystem"`, `id`, `version` and
JSON `body`. State is any JSON value, stored separately under the placement id.
Record names and versions are non-empty strings of at most 128 code points;
widget and style ids use the manifest id grammar. Unknown envelope fields,
non-JSON values, cycles and non-finite numbers are rejected.

A served record (spec §7.7) has `format: "liveframe-served/1"`, `placementId`,
`scope` (at most 128 code points), a UI `tree`, the 64-hex-digit render `key`,
`revision`, `package: { id, version, hash }`, JSON `state` and `bound` (source
aliases to `{ source, params }`). It is what `toServedRecord` writes and
`reviveServed` reads. `validateServedRecord` checks structure only, the tree
against the UI tree format: the record is still untrusted, and `reviveServed`
validates the tree against the verified package it names.

The published schemas are `@arnilo/liveframe/schemas/widget-package.json`,
`placement.json`, `style-record.json` and `served.json` under the same schemas subpath.
`served.json` references the UI tree schema (`urn:liveframe:ui-tree:1`).
The package schema references the manifest by its published id
(`urn:liveframe:manifest:1`); register that schema with your JSON Schema
validator too. Scenario and JSON value schemas
are embedded. Standard JSON Schema cannot enforce unique scenario names or a
UTF-8 byte bound, so use the structural validator for those checks.

These checks establish transport structure. They do not execute code, verify the
hash, compare scenario inputs with manifest schemas, or install style bodies.
Package verification and theme/design-system installation must apply those checks
before the host uses the records.
