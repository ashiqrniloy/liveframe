# Template widgets

A template widget is **element JSON plus a small expression language**. It reads
the widget's `params`, `state`, `data` and `context`, branches, loops over arrays
and sets `state` or requests an action when pressed. It is *data*: the library
evaluates it on your backend, with bounded work and no access to anything but
those inputs. A host can therefore install a template an agent or a user wrote
**without an isolation runner**. Compare the other two ways to make a widget:

| | Needs a sandbox | Bound to data and state | Installable and stored |
|---|---|---|---|
| TSX widget | yes ([security](security.md)) | yes | yes |
| Element JSON ([SDK guide](sdk.md#ephemeral-surfaces-from-agent-json)) | no | no, static | no, ephemeral |
| **Template widget** | **no** | **yes** | **yes** |

The normative rules are [spec §7.6](spec.md#76-template-widgets). This guide is
how to write, install and generate one.

## A worked widget: a paged task list

This is `examples/demo-host/widgets/tasks/`, the widget the demo host installs at
runtime. It reads a `demo.tasks` source and pages through it with `state`.

`manifest.json` (declares what the template may read and set):

```json
{
  "format": "liveframe-manifest/1",
  "id": "tasks",
  "version": "1.0.0",
  "catalogId": "demo.ui@1",
  "params": { "type": "object", "properties": { "pageSize": { "type": "integer", "minimum": 1, "maximum": 10 } },
              "required": ["pageSize"], "additionalProperties": false },
  "state": { "type": "object", "properties": { "page": { "type": "integer", "minimum": 0, "maximum": 1000 } },
             "required": ["page"], "additionalProperties": false },
  "context": { "type": "object", "properties": {}, "required": [], "additionalProperties": false },
  "initialState": { "page": 0 },
  "sources": { "tasks": { "source": "demo.tasks", "params": {} } },
  "actions": []
}
```

`template.json`:

```jsonc
{
  "format": "liveframe-template/1",
  "root": {
    "kind": "stack",
    "props": { "label": "Tasks" },
    "style": { "gap": "space.3", "padding": "space.4" },
    // $let binds names for this node and its children, in order.
    "$let": [
      { "as": "total", "value": { "$len": { "$path": "data.tasks" } } },
      { "as": "start", "value": { "$mul": [{ "$path": "state.page" }, { "$path": "params.pageSize" }] } },
      { "as": "end",   "value": { "$add": [{ "$path": "start" }, { "$path": "params.pageSize" }] } },
      { "as": "last",  "value": { "$cond": [{ "$lt": [{ "$path": "end" }, { "$path": "total" }] },
                                            { "$path": "end" }, { "$path": "total" }] } }
    ],
    "children": [
      { "kind": "heading", "props": { "text": "Tasks", "level": 2 } },
      // $each emits one node per item. Its key becomes the node's key, so ids stay stable.
      { "$each": { "in": { "$slice": [{ "$path": "data.tasks" }, { "$path": "start" }, { "$path": "end" }] },
                   "as": "task", "key": { "$path": "task.id" } },
        "kind": "text", "props": { "text": { "$path": "task.title" } } },
      // $if emits the node only when its boolean expression is true.
      { "kind": "hint", "key": "range", "$if": { "$gt": [{ "$path": "total" }, 0] },
        "props": { "text": { "$concat": ["Showing ", { "$text": { "$add": [{ "$path": "start" }, 1] } },
                                         " to ", { "$text": { "$path": "last" } },
                                         " of ", { "$text": { "$path": "total" } }] } } },
      { "kind": "button", "key": "previous", "variant": "ghost", "$if": { "$gt": [{ "$path": "state.page" }, 0] },
        "props": { "label": "Previous" },
        "events": { "onPress": { "type": "setState", "key": "page", "value": { "$sub": [{ "$path": "state.page" }, 1] } } } },
      { "kind": "button", "key": "next", "variant": "primary", "$if": { "$gt": [{ "$path": "total" }, { "$path": "end" }] },
        "props": { "label": "Next" },
        "events": { "onPress": { "type": "setState", "key": "page", "value": { "$add": [{ "$path": "state.page" }, 1] } } } }
    ]
  }
}
```

Pressing **Next** sends `setState page = page + 1`. The host checks it against the
manifest and re-renders the template, exactly as it does for a TSX widget. The
template never "runs" a button handler; it only describes the intent the button
offers.

## The document

```
{ format: "liveframe-template/1", components?: { Name: { params, root } }, root }
```

A **node** is an element-JSON node (`kind`, `key`, `variant`, `$anchor`, `props`,
`style`, `events`, `children`) whose values may be expressions, plus these
directives, which run in this order on one node:

| Directive | Meaning |
|---|---|
| `$let: [{ as, value }, …]` | Bind names for this node and its children, in order |
| `$if: <boolean expression>` | Emit the node only when true |
| `$each: { in, as, index?, key }` | Emit one body per item of an array; `key` is required |
| `$use: "Name"` + `with: { … }` | Expand a component in place (it leaves no node of its own) |
| `$use: "acme.rows/TaskRow"` + `with: { … }` | Expand a component a pinned template library exports ([template libraries](packages.md#share-template-components-between-widgets)) |

A node can also carry `when` and `bind`, expressions the **renderer** evaluates in the
browser against the manifest's `local` state and the node's own props, so a filter
over rows already in the tree needs no round trip (see the
[SDK guide](sdk.md#intents-and-author-constraints) for the operators and roots).
They are copied into the tree as written. The one template value they can hold is
`{ "$embed": <expression> }`, replaced by its value as a literal when the template
expands:

```jsonc
{
  "$each": { "in": { "$path": "data.rows" }, "as": "row", "key": { "$path": "row.id" } },
  "kind": "text",
  "props": { "text": { "$path": "row.title" } },
  // Visible while the viewer's local filter text appears in this row's title, in any case.
  "when": { "$contains": [{ "$lower": { "$embed": { "$path": "row.title" } } }, { "$lower": { "$path": "local.q" } }] }
}
```

A `setLocal` event (`{ "type": "setLocal", "key": "q" }`) writes the local state like
`setState` writes state. A `setState` or `action` intent may also carry `local`
(1 to 4 `{ key, value?, until?, op? }` writes, where `value` is a template expression
checked against `manifest.local`, and `until: "revision"` reverts on the next
accepted revision). On `setLocal` or a `local` write, `"op": "add" | "remove" | "toggle"`
changes one member of a local array, and `value` (or the event's value) is the member and `fromLocal` (a map of 1 to 16 argument names to `local`
keys on `action`, or a single `local` key string on `setState` without `value`,
filled from local state at `emit` and re-checked by the host). A `$use` node and a fragment take neither `when` nor `bind`.

`when` and `bind` may also read `{ "$path": "shown" }`, the number of the node's
siblings that carry a `when` and are drawn (siblings that read `shown` are not
counted). A row after the `$each` above with
`"when": { "$eq": [{ "$path": "shown" }, 0] }` shows "No matches" when the filter
hides every row. `shown` is not in template scope: props, `$if`, `$let` and `$embed`
cannot read it (`unknown-name`).

A node may carry `focus`, a template expression that must be a boolean: `true` marks the node the tree's focus moves to when a later revision changes the mark (`"focus": { "$path": "state.adding" }`). A `$use` node and a fragment take no `focus`, and two marked nodes in one expansion fail at render with `duplicate-key`.

A **component** is `{ params, root }`: `params` is an object schema, and the body
sees only its own params. This is how a template reuses a row without the row
seeing the rest of the widget.

## Expressions

An expression is JSON, never a parsed string:

- a string, number, boolean or `null` is a **literal**;
- an array is an **array** of expressions; an object with no `$`-key is an
  **object** of expressions;
- an object with **exactly one `$`-key** is an **operator**;
- `{ "$lit": <json> }` is a literal that is never interpreted.

A `$path` is a dotted name: `state.page`, `data.tasks`, `task.id`, `rows.0.title`.
Its roots are `params`, `state`, `data`, `context`, plus names bound by `$let`,
`$each`, `$filter`, `$map`, `$findIndex`, `$sort`, `$groupBy` and `$use`. A bound
name may not reuse an existing name.

| Group | Operators |
|---|---|
| Values | `$path`, `$lit`, `$ref` (a [node reference](formats.md)), `$omit` (leave a prop out), `$has` (is it present) |
| Compare | `$eq`, `$ne` (scalars), `$lt`, `$lte`, `$gt`, `$gte` (numbers) |
| Logic | `$and`, `$or` (two or more booleans, short-circuit), `$not` |
| Choice | `$cond: [test, then, else]`, `$coalesce: [a, b, …]` (first present) |
| Text | `$len` (string or array; code points), `$concat`, `$join: [array, separator]`, `$text` (number/boolean/null to string), `$lower`, `$contains`, `$split: [text, separator]`, `$slice: [array or string, start, end?]` |
| Numbers | `$add`, `$mul` (two or more), `$sub`, `$div`, `$round: [number, digits?]` (half away from zero), `$sum`, `$min`, `$max` (array of numbers; `$min` and `$max` are absent on an empty array) |
| Collections | `$filter: { in, as, index?, where }`, `$map: { in, as, index?, value }`, `$findIndex: { in, as, index?, where }`, `$sort: { in, as?, by?, order? }`, `$groupBy: { in, as, index?, key }`, `$flat`, `$at: [array, index]`, `$get: [object, key]`, `$merge`, `$fromEntries` |
| Formatting | `$formatNumber: [number, options, record]`, `$formatDate: [date, options, record]` (from a [locale record](localisation.md#format-in-the-template-from-a-locale-record)) |
| Binding | `$let: { bind: [{ as, value }, …], in }` (the expression form of the node directive) |

`$sort` returns the input in order of its keys: `by` (with `as`) gives each item's key,
and without them the items are the keys. Keys are all numbers (ascending) or all
strings (by Unicode code point, never by locale), and `order: "desc"` reverses that.
`order` is a literal. The sort is stable in both directions, and it is the library's
own merge sort, so every runtime makes the same comparisons and spends the same steps.
`$groupBy` returns `[{ key, items }]`: one group per distinct scalar key, in the order
each key first appears, with its items in input order. Keys compare by type and value,
so `1`, `"1"` and `true` are three groups. There is no `$count`; count with `$len`
over `$filter`:

```json
{ "$len": { "$filter": { "in": { "$path": "data.rows" }, "as": "r", "where": { "$eq": [{ "$path": "r.status" }, "open"] } } } }
```

`$lower` lowers a string with the Unicode default lowercase mapping (JavaScript's
`toLowerCase`, never the viewer's locale), so `$contains` and `$eq` over two lowered
strings ignore case. It is not case folding: `ẞ` lowers to `ß` but `ß` stays `ß`, `İ`
lowers to `i` with a combining dot, and a word-final `Σ` lowers to `ς`, so
`"ΟΔΟΣ"` and `"οδοσ"` still differ. It is a tree operator too, so a `when` can use it.

A **handle** a source answers (`{ "$handle", "of" }`, a handle to a paged collection
or an uploaded file) is opaque. A `$path` moves it into a prop, an action argument or
a component param that takes its kind, and `$cond`, `$coalesce` and `$let` pass it
through. Every operator that reads a value refuses it at install (`invalid-prop` at
the operand), `$eq` included, and so does a path into it (`rows.of`). A template
cannot build one: an object with a `$handle` key is an operator, and a `$lit` holding
a `$handle` member is `invalid-prop` where it would fill a handle prop or argument.

`$formatNumber` and `$formatDate` format from a locale record, data the host answers
through a source whose `result` is `localeRecordSchema`. The record is the last
operand, and its static type must be that schema. The options are literals:
`{ style?: "decimal" | "percent", minFraction?, maxFraction?, grouping? }` for a number
(fraction digits 0–6, default 0 and 3, a percent's default 0), and
`{ date?: "short" | "medium" | "long" | "full", time?: "short" | "medium", offset? }`
for a date, with at least one of `date` and `time`. A date is `YYYY-MM-DD` or
`YYYY-MM-DDTHH:MM:SS[.fff]Z`. It formats in UTC, or at `offset`, an integer expression
of minutes from −840 to 840. Digits come from `toFixed`, which rounds the exact binary
value: `1.005` at two digits is `1.00`. A zero is never negative. Neither operator
reads the runtime's locale data, so one record gives one string in every runtime.
A number at or above 1e21 in magnitude, a malformed date, a `time` on a calendar date
and a part the record holds in the wrong place are `invalid-prop` at render. Each call
costs 64 steps plus its output.

```json
{ "$formatNumber": [{ "$path": "row.total" }, { "minFraction": 2, "maxFraction": 2 }, { "$path": "data.locale" }] }
```

There is no regular expression, no reading of the clock or the runtime's locale data,
and no randomness: the same template and inputs give the same tree in every runtime.
Text that needs cleaning belongs in the source (or in a TSX widget).

Install checks bound the document to 1 MiB of JSON, 10,000 template nodes,
20,000 expression nodes, expression depth 32, 64 components and component nesting 16.
The root's minimum expansion must also fit the install limit of 5,000 emitted
elements and fragments. `validateTemplate` accepts an optional `limits.nodes`
to set this bound. A `$use` contributes its component's minimum, and bodies
under `$if` or `$each` contribute zero.

Pass the same node budget when packing, verifying or loading a package as
`limits.nodes` in the install options. The host pipeline forwards
`runOptions.limits.nodes` on load, and preview sessions use their configured
`limits.nodes` when packing a draft.

At render, each expression node, emitted element or fragment, and entered `$use` spends
one step of `limits.steps` (default 1,000,000). Operators also spend steps for
the string units and collection entries they may read or write. Rates vary by
operator. String `$slice` walks code points up to its end index, or to the end
of the string if the index is omitted. During expansion, elements and fragments
also count toward `limits.nodes` (default 5,000). Exceeding either budget
stops expansion with `limit-exceeded` at the template pointer.
For limits on untrusted templates, see the
[security guide](security.md#template-packages-need-no-isolation-runner).

The first render of a template compiles it to closures (about 15 ms for the
680-node agent-home template, plus about 11 ms once per catalog for the shared
tables); later renders take about 1.3 ms. `pack()` returns a frozen package, and the
compiled form is cached on that object and on the validator, so a host should keep
one package object and one validator per (catalog, capabilities, manifest) and
warm them by rendering one scenario at install.

## Install-time errors an agent will see

`pack()`, `createPreview().update()` and the MCP `pack_draft` check the template
against the manifest, the capabilities and the catalog before anything renders.
Errors are `LiveframeError`s whose `pointer` addresses the template document
(rooted at `/template` in a package or draft):

| Mistake | Error |
|---|---|
| `{ "$path": "state.pge" }` | `unknown-name` at `/template/root/$let/1/value/$mul/0/$path`: *No property "pge" on "state"*, expected *one of: page* |
| `"text": { "$len": … }` into a string prop | `invalid-prop` at `/template/root/children/0/props/text`: *Expected a string* |
| `{ "$length": … }` | `invalid-document` at the operator: *Unknown operator $length*, expected the list of operators |
| `$each` without `key` | `missing-key` at `…/$each/key` |
| `"kind": "paragraph"` | `unknown-component`: *Expected a catalog kind: box, stack, …* |
| `"colour": "red"` in a button's props | `invalid-prop` at `…/props/colour`: *Expected a declared prop of button: …* |
| An action the manifest does not list | `undeclared-action` |
| A `$use` cycle or past a limit | `invalid-document` / `limit-exceeded` |

An expression whose type is only known at render (for example a value built with
`$fromEntries`) is checked then, as `invalid-prop` at the template pointer with the
`nodeId` of the nearest node.

## Install and render

```ts
import { pack } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";

const packed = pack({ template, manifest, scenarios }, { catalog, capabilities });
// A frozen liveframe-package/1 with `template` in place of `code`. Stores,
// placements, loadPlacement and the hash treat it like any other package.
const runner = templateRunner(); // renders template packages only, loads no code
await runner.render(packed.value, { params, state, data, context },
  { catalog, capabilities, surfaceId: "tasks", revision: 1 });
```

`templateRunner()` is the recommended production runner for authors you do not
trust who only need templates: it executes no author code. `inProcessRunner()`,
`workerRunner()` and the runner kit render template packages too, and all of them
give byte-identical trees. A template that uses a template library's components
needs the library in `pack()`'s and the runner's `libraries`, as a code widget's
imports do ([template libraries](packages.md#share-template-components-between-widgets)). The host still resolves `data` from the manifest's
sources and re-checks every intent (laws 1 and 4): a template names its actions
statically and can bind their arguments, never compute which action runs.

The demo host (`examples/demo-host/` in the repository) installs the `tasks` widget at
runtime with `bun install-widget.ts widgets/tasks`, resolves its `demo.tasks`
source and serves it.

## Preview and agents

A template draft goes wherever a code draft goes:

- `createPreview(…).update({ template, manifest, scenarios })` (use a
  `templateRunner()` in the session, or any other runner).
- `createAuthoring().packDraft(…)` and the MCP `pack_draft({ template, manifest,
  scenarios })`, or `pack_draft({ dir })` for a directory holding `template.json`,
  `manifest.json` and `scenarios.json` (no source files, no `entry`).

### A JSON Schema for the model

```sh
liveframe gen catalog.json --template-schema \
  --capabilities capabilities.json --manifest manifest.json --out template.schema.json
```

`generateTemplateSchema(catalog, { manifest?, capabilities?, structuredSubset?, bound?, strict?, depth? })`
from `@arnilo/liveframe/sdk/gen` returns the same bytes, and the MCP
`generated_types({ module: "templateSchema", manifest?, strict?, depth? })` returns it from the
server's capabilities. The ordinary schema is JSON Schema 2020-12 with `$id`
`urn:liveframe:template-schema:1`:

- every kind, its variants, props (typed per prop), style names and event names come
  from the catalog;
- with a manifest, `$path` is one of the widget's own paths (or a bound name),
  `setState` keys are the manifest's state keys, and actions are its declared
  actions, with capability argument names when capabilities are given;
- it lists the 45 operators with their operand shapes, and its `$len` says to count
  matching rows with `$len` over `$filter`.

The schema **guides** generation; it cannot express scope, types or bounds. The
install validator is the authority, and its errors above are the feedback loop.

**Structured-output APIs.** Checked against the OpenAI and Anthropic Claude
documentation (2026-12-15): OpenAI strict mode requires a root `type: "object"`,
every object closed (`additionalProperties: false`) with all properties in
`required`, no `const`/`oneOf`/`allOf`/`not`/`dependentRequired`, and enforces
5,000 properties, 1,000 enum values, 120,000 string characters and 10 nesting
levels; Anthropic Claude rejects recursive schemas, caps optional parameters at 24
and union-typed parameters at 16, and enforces a compiled-grammar ceiling.

- **`--strict [--depth <n>]`** (`strict: true`, `depth` integer `1..12`, default
  `3` for templates and `2` for elements): emits a non-recursive, closed,
  all-required strict schema accepted by both Anthropic Claude and OpenAI
  Structured Outputs (refusing outputs over either provider's published limits
  with `limit-exceeded` at `/depth`). Trees of arbitrary nesting encode as a flat
  `nodes` table (`{ id, parent, kind, variant, props, style, events?, attrs,
  directives }`, with `parent: ""` for the root and `parent: "@ComponentName"`
  for component roots), open maps encode as `{ $entries: [{ key, value }] }`, and
  all 45 template operators use uniform `{ $op, args }` calls bounded by `depth`.
  Pass the model's JSON through `normalizeStrictTemplate(output, catalog, { bound? })`
  from `@arnilo/liveframe/sdk` before `validateTemplate` or `renderBound`.
- **`--structured-subset`** (`structuredSubset: true`, unchanged): drops constraint
  keywords (`minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `minItems`,
  `maxItems`, `uniqueItems`, `patternProperties`, `propertyNames`, `allOf`, `not`,
  `format`) and reads `oneOf` as `anyOf`, leaving the recursive shape unchanged.
  Cannot be combined with `--strict`.

## When to choose TSX instead

Choose a TSX widget when you need something a closed expression language does not
have: text sanitised with a regular expression, formatting a locale record cannot
express (plurals, currency, time zones by name), a helper shared with other code, or
logic that is easier to read as a function. It
needs an isolation runner for code you do not trust. Choose a template when the
widget is layout, data binding, branching, loops and state, especially when an
agent or a user authors it.

## Structural edits

After opening or packing a template, edit only the parts that changed.

```ts
await authoring.patchTemplate({
  operations: [
    { op: "set", pointer: "/root/children/0/props/label", value: "Claimed" },
    { op: "insert", pointer: "/root/children/-", value: { kind: "box" } },
    { op: "remove", pointer: "/root/children/1" },
  ],
});
```

Each edit sees the previous edits. Use a non-empty JSON pointer, escaping
`~` as `~0` and `/` as `~1`. The names `__proto__`, `constructor` and
`prototype` are forbidden. Use decimal array indices without leading zeros.
`set` may add an object member. Only `insert` grows an array, with `-` for
append. Missing targets point to `/operations/{index}/pointer`.

The operations array must contain 1–64 edits and fit in 256 KiB of UTF-8 JSON.
The pure `patchTemplate(template, operations, options?)` export from
`@arnilo/liveframe/template` accepts `TemplatePatchOp` entries. Its
`maxOperations` and `maxBytes` options can lower `TEMPLATE_PATCH_LIMITS`.
It returns a structural copy. Validate it before use. Authoring repacks it
with the original manifest and scenarios and reports install errors under
`/template`. Only a successful pack changes the draft.
