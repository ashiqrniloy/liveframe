# 047 Carriers, navigation and parent-kinds design: local arrays, membership writes, wider carries, selections, `navigate`, URL-bound state and `parents`

Design for plan 047 Task 1 (`0.5.0`). Extends `docs/spec.md` §5, §7.1, §7.2, §7.6, §7.7, §8, §9, §10, §11 and §13. It builds on [`037-interaction-design.md`](037-interaction-design.md) (`F1.*` local writes, `F2.*` `fromLocal`, `F3.*` array carries) and follows the [0.5.0 scope decision](../../decision-logs/2026-11-24-2209-release-0-5-0-scope.md), which has already settled two questions: per-deployment URL narrowing lives only on `compileValidator({ urlHosts })`, and the starter's parent kinds go on `starter.ui@2` only. Rules are numbered per item (`A.*` arrays in `local`, `M.*` membership writes, `C.*` wider carries, `S.*` selections, `N.*` navigation, `U.*` URL-bound state, `P.*` parents), so Tasks 2–8 can cite them.

Every addition is an optional field on a `/1` format. A 0.4.x validator rejects a document that uses one, so stored documents fail closed, as 0.4.0's additions did.

---

## Summary of open questions (with decisions and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | Local arrays: item types, `maxItems` ceiling, uniqueness, total bound | **Items are a non-nullable `string` (`maxLength` ≤ 256, or an `enum`), `integer`, `number` or `boolean`. `maxItems` 1–256. Every local array declares `uniqueItems: true`. A new `local` capacity bound: Σ (`maxItems` or 1) × (string `maxLength`, else 16) ≤ 65,536 characters.** The schema language gains `uniqueItems: true` on arrays of scalars. | 256 matches the array carry's ceiling and costs at most 64 of the 256 evaluation steps in `$contains` (`RATE.arraySearch` = 1/4, `src/template/expr/types.ts:28`; `FUEL`, `src/surface/bindings.ts:15`). Every motivating case is a set: expanded ids, picked rows and a column order. With add, remove and toggle, uniqueness is what makes toggle its own inverse. Putting `uniqueItems` in the language lets a capability, a state key and a carry state uniqueness, and lets the host's re-check enforce it. A rule kept only in the renderer would not reach the host. Without the capacity bound, 32 arrays × 256 × 256 characters would be 2 Mi characters of browser state. |
| 2 | Membership writes: the field name, and what `add` does at `maxItems` | **`op?: "set" \| "add" \| "remove" \| "toggle"` on `setLocal` and on `LocalWrite`; absent means `set`.** For `add`, `remove` and `toggle`, `value` is one member, or the event's carried scalar when `value` is absent. An `add` (or a `toggle` that would add) at `maxItems` fails like any write that does not fit the local schema: `emit-rejected` with reason `invalid-local`. Nothing changes, nothing is sent, and `emit` throws (037 F1.2). | One field on the two write forms keeps every `type === "setLocal"` site unchanged. Reusing the existing failure path means one rule for every local write. Silently dropping the member would show a selection the user did not make. |
| 3 | Which operators read a local array; does `$contains` already test membership? | **No new operator.** `$contains: [array, scalar]` already tests membership on arrays of strings, numbers or booleans (`src/template/expr/operators.ts:131-150`). `$len` counts members and `$at` indexes them. All three are in `TREE_OPERATORS` (`src/validate/bindings.ts:14-21`). | The checker and evaluator already type arrays (`itemsOf`). Task 2 only has to give a local array path an array type in scope. |
| 4 | `bindAll`: may an object carry's properties be bounded scalar arrays? | **Yes.** An object carry's property may be `{ type: "array", items: <scalar>, maxItems: 1–256, uniqueItems? }` within the existing 32 properties. Nested objects stay refused. An array carry with `bindAll` stays `invalid-prop` at `/bindAll`. | A form with a `tags` field is the LF-43 case. Arrays are the only shape the request needs, and nested objects would reopen the unbounded-shape question. |
| 5 | Selection carry: value shape, bound, target schema, and whether `local` may hold one | **`carries: { selection: { items, maxItems } }`, where `items` is a `string` (`maxLength` ≤ 256) or an `integer` and `maxItems` is 1–256. The value is `{ mode: "include" \| "exclude", keys }` with unique keys. "Select all" is `{ mode: "exclude", keys: [] }`.** The root export adds `selectionSchema(items, maxItems)`, which builds the closed object form. A target takes a selection only when it has that form, which is recognised by structure. Bounds are checked on the value, as for array carries. **`local` may hold a selection** declared with the helper's form, written whole and read by `fromLocal`. Membership ops are refused on it. | The value is at most `maxItems` keys, whatever the collection's size. A schema built by the helper means a carry, a capability argument, a state key and a local key agree by construction. Without a local selection, a bulk action would need a host round trip on every click. Refusing ops keeps one owner: the primitive raises the whole value, because in `exclude` mode "add" would mean "deselect". |
| 6 | Navigation: renderer-delivered or a host intent; where the rule lives; manifest opt-in; no `onNavigate` | **Renderer-delivered `{ type: "navigate", to }`, never `onIntent`.** The rule is a `UrlRule` at **`capabilities.navigation`**. Absent means no widget may navigate, and `compileValidator({ urlHosts })` narrows it as it narrows every `url` rule. The manifest opts in with **`navigate: true`**: installing it under capabilities with no `navigation` is `unknown-name` at `/navigate`, and a tree `navigate` without the opt-in is `invalid-prop` at the intent's `/type`. With no `onNavigate`, the emit is dropped and `onEvent` gets `emit-rejected` with the new reason **`no-navigate`**, as for `no-confirm` (`src/surface/core.ts:734-738`). | The router lives in the browser, so a host intent would add a round trip only to change a URL, and `Intent` would stop meaning "what a host can dispatch" (`src/formats/tree.ts:37-43`). Capabilities already hold what the app lets widgets do. The opt-in makes navigation visible at install and gives plan 053 (LF-56) a named privilege delta. |
| 7 | URL-bound state: which types, the string form, collisions | **`urlState`: top-level state property names whose schema is a scalar (`string` including `enum`, `number`, `integer`, `boolean`, optionally nullable) or an array of non-nullable scalars.** Text forms are listed in U.2. The pairs are unescaped strings, and the app's query serialiser does percent-encoding. A bound key absent from the URL takes its `initialState` value, not `current`'s. `options.prefix` (0–32 characters of `[A-Za-z0-9._~-]`) namespaces the pairs. | Objects and unions have no readable flat form. Leaving escaping to `URLSearchParams` or the app's router removes the need for any percent-encoding code in the core. Taking `initialState` for an absent key makes the URL fully describe the bound keys, so back from `?q=x` to `/` resets the filter. Keeping `current` would leave it set, which **amends Task 7**. Unreserved characters keep a prefix readable. |
| 8 | Parent rule: field name, root, `when`-gated nodes, catalog change classification, starter | **`parents`: a non-empty, unique array of declared kinds.** Absent means any parent. A root node of a kind with `parents` is `invalid-children` at the root. A `when`-gated node is checked against its tree parent, whether drawn or not. A portal node keeps its tree parent. Adding `parents` to a kind, or removing an entry, is **major**. Removing `parents`, or adding an entry, is **minor**. The starter adopts it on `starter.ui@2` only. | `parents` reads as the inverse of `children`. Validation is static, so it cannot depend on `local` state, and a gated node can be drawn later under that same parent. The classification follows from whether the change admits more trees or fewer. The starter question was settled on 2026-11-24. |

---

## Restated §8 Rule 1 (for owner approval)

The current rule (`docs/spec.md:1244`):
> 1. **One host intent per event.** An event offers either one local write (`setLocal`), or one host intent (`setState` or `action`) with optional renderer-applied `local` writes that never reach the host.

Restated:
> 1. **One host intent per event.** An event offers one local write (`setLocal`), one navigation (`navigate`) the app's router performs, or one host intent (`setState` or `action`) with optional renderer-applied `local` writes. Neither the local write nor the navigation ever reaches the host.

Navigation is not a fourth host tier. §14 keeps routes, history and layout shells with the app.

---

## 1. A — Bounded arrays of scalars in `local` (LF-43, Task 2)

### Ruled-out compositions
- **A comma-joined local string.** Strings are limited to 256 characters, members have no type, and a member that contains the separator breaks it. 037 rejected the same encoding for carries.
- **One boolean local key per row.** Local state allows at most 32 properties, and keys are static names, so a row id cannot name one.
- **`setState` per toggle.** Each toggle costs a host round trip and stores browser UI state on the server.

### Wire form (`liveframe-manifest/1`, schema language)
- A `local` property may be `{ type: "array", items: <scalar schema>, maxItems: 1–256, uniqueItems: true }`.
- The schema language's array form gains optional `uniqueItems: true`. It is allowed only when `items` is a scalar form. `compileSchema` checks it with one `Set` pass, so it is linear.
- `initialLocal` supplies the starting array, checked by the same compiled schema (`checkInitialLocal`, `src/formats/manifest.ts:172-177`).

### SDK, element JSON and template form
- Generated `local` types infer `readonly T[]` for an array key (`Infer`, `src/schema.ts:50`, already maps arrays). `local.set("expanded", "x")` fails to compile.
- `validateLocal` (element JSON callers, `src/formats/manifest.ts:434-451`) accepts the same form, because it runs the same `checkLocal`.

### Rules, validation and limits
- **A.1** `checkLocal` adds one branch for arrays, at `/local/properties/<name>`. Each failure has a test:
  - the item is an array, an object or a union, is nullable, or has a `url` rule: `invalid-document`;
  - a string item has no `maxLength` (the language already requires one) or one over 256: `limit-exceeded` at `.../items/maxLength`;
  - `maxItems` is over 256: `limit-exceeded` at `.../maxItems`;
  - `uniqueItems` is not `true`: `invalid-document`;
  - the array is not required: the existing rule.
- **A.2** Local capacity is Σ over properties of (`maxItems`, or 1 for a scalar) × (string `maxLength`, or 16 for a non-string). Over 65,536 it is `limit-exceeded` at `/local`, with `expected` naming the capacity and the limit.
- **A.3** A local array path is typed as an array in the binding scope. Reading it where a scalar is required is `invalid-prop` at the expression, as for other type errors.
- **A.4** `fromLocal` fills an array action argument or array state key under `arrayFits` (`src/validate/intent.ts:44-49`). Bounds and uniqueness are checked on the completed value, and `checkOffered` with the capability schema re-checks it at the host.
- **A.5** A local array resets to `initialLocal` on a new `surfaceId` or validator, as a scalar does.
- **A.6** A local array never binds to a style prop or `variant`, under the existing rule for `local`.

### Performance budget
- `bench/validator.bench.ts` and the local-binding rows of `bench/selection.bench.ts` stay within 2% for manifests with no local array. `uniqueItems` adds no cost to a schema that does not declare it.
- A node that reads an array is rebuilt only when that array's identity changes (`build`, `src/surface/core.ts:688-715`).

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 2) |
| --- | --- | --- |
| 1 | `$contains`, `$len` and `$at` are data the renderer evaluates under the 256-step fuel. | `when_reads_local_array_membership` |
| 2 | Items, count, uniqueness and total capacity are checked at install, before a renderer reads them. | `local_array_rejects_nested_unbounded_and_oversized_forms`, `local_total_size_is_bounded` |
| 3 | A local array cannot reach a style prop or `variant`. | `local_array_never_binds_style_or_variant` |
| 4 | A value read through `fromLocal` is re-checked by `checkOffered` and the capability schema. | `from_local_fills_an_array_argument_and_host_rechecks` |

---

## 2. M — Add, remove and toggle one member (LF-43, Task 3)

### Ruled-out compositions
- **A `bind`-style expression that computes the next array.** It needs array-building operators in the tree language, a far larger surface than three fixed operations.
- **Three new intent types.** Every `type === "setLocal"` site would need three more branches.

### Wire form (`liveframe/1`, `liveframe/tree-patch/1`)
- `setLocal` gains `op?: "set" | "add" | "remove" | "toggle"`, and so does `$defs.localWrite`. Both stay closed objects.

### SDK, element JSON and template form
- `local.add(key, member?, options?)`, `local.remove(...)` and `local.toggle(...)` take the same `{ until?: "revision" }` option as `local.set`.
- Templates and element JSON take `op`. The digest's writing section names the three operations.

### Rules, validation and limits
- **M.1** Each case has a test, and each is `invalid-prop`:
  - `op` is not one of the four values;
  - `op` is other than `set` on a scalar or selection key (at `/op`);
  - the member does not fit the array's items (at `/value`);
  - there is no `value` and no carried scalar that fits the items (at `/value`). An array carry fits only `set`.
- **M.2** The core resolves the operation in `resolveLocalWrites` into the next whole array, so `ResolvedWrite` and `commitLocalWrites` are unchanged (`src/surface/core.ts:517-578`).
  - `add` of a present member and `remove` of an absent one change nothing and notify no one.
  - `toggle` flips membership.
  - `add` appends, so the array keeps insertion order.
- **M.3** The resolved array is checked against the local schema before `core.local` changes. Over `maxItems` it is `emit-rejected` (`invalid-local`), with no change, no intent and a throw (037 F1.2 step 3).
- **M.4** `until: "revision"` restores the whole array held before the write.
- **M.5** A membership write is renderer-only. `complete()` strips `local`, and `checkOffered` refuses a posted `setLocal` (`src/validate/offered.ts:46-58`).

### Performance budget
- A write on a 256-member array is one array copy and one rebuild of the nodes that read that key. `bench/selection.bench.ts` gains a toggle row, and scalar rows stay within 2%.

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 3) |
| --- | --- | --- |
| 2 | The result is checked against the local schema before it is stored, and a failed write changes nothing. | `add_at_max_items_changes_nothing_and_reports`, `membership_write_on_scalar_key_is_invalid_prop` |
| 4 | It never reaches `onIntent`, and a posted one is refused. | `membership_write_never_reaches_on_intent`, `posted_membership_write_is_refused` |
| 1, 3 | No code and no style: three fixed operations on data. | covered by the tests above |

---

## 3. C — Array carries into `local` and `bindAll` (LF-43, Task 4)

### Ruled-out compositions
- **`bindAll` on an array carry filling the action's one array argument.** That is what `bind` already does, and `bindAll` would gain a second meaning.
- **Nested objects in an object carry.** No request needs them, and they would reopen the unbounded-shape question.

### Wire form (`liveframe-catalog/1`)
- An object carry's property may be an array of scalars with `maxItems` 1–256 and optional `uniqueItems`, within the existing 32-property bound (`src/formats/catalog.ts:106-125`).

### SDK, implementation and template form
- `Emit<D>` in `/react` and `/dom` types such a property as `readonly T[]`. `bindMember` and `digestCarries` describe it.

### Rules, validation and limits
- **C.1** An array carry fits an implicit `setLocal`, or a `LocalWrite` with no `value` and `op` `set`, when the local key is an array whose items take the carried scalar. This supersedes 037 F3.2 for local array keys. A scalar key stays `invalid-prop` at `/value`.
- **C.2** `objectFits` (`src/validate/intent.ts:75-97`) accepts an array property against an array argument whose items fit. Bounds are checked on the completed value.
- **C.3** `emit` checks an object carry's array properties against their bounds and throws on a violation (`emit-rejected`, `invalid-value`), as it does for an array carry.
- **C.4** A changed array property of an object carry is a major catalog change. An added event is minor.
- **C.5** `docs/adopters-0.5.md` records that 0.4's F3 limit is lifted. The 0.4 note is not edited.

### Performance budget
- Scalar and scalar-object carries compile and check as today. `bench/validator.bench.ts` stays within 2%.

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 4) |
| --- | --- | --- |
| 2 | Every array property is bounded at catalog install and at emit. | `emit_rejects_an_object_carry_whose_array_member_exceeds_max_items` |
| 4 | The host re-checks every array it receives. | `host_rechecks_array_members_against_the_capability` |
| — | The fit rule stays narrow. | `array_carry_to_scalar_local_is_invalid_prop`, `bind_all_on_an_array_carry_stays_invalid` |

---

## 4. S — Selection carry: include these, or all except these (LF-43, Task 5)

### Ruled-out compositions
- **A higher array-carry ceiling.** A selection of a million rows is still a million keys, and the request's point is that the value must not grow with the collection.
- **Two events (`onSelect` with keys, `onSelectAll` with a boolean).** The two can disagree in flight, and "all except two" needs both in one value.
- **A product-shaped `selection` prop on the starter table only.** It solves one catalog, and probe 4 says the general form is a value shape.

### Wire form (`liveframe-catalog/1`) and the helper
- An event's carries may be `{ selection: { items, maxItems } }`, where `items` is `{ type: "string", maxLength ≤ 256 }` or `{ type: "integer", ... }` and `maxItems` is 1–256.
- `selectionSchema(items, maxItems)` (root export) returns:
  ```json
  { "type": "object", "required": ["mode", "keys"], "additionalProperties": false,
    "properties": { "mode": { "type": "string", "maxLength": 7, "enum": ["include", "exclude"] },
                    "keys": { "type": "array", "items": <items>, "maxItems": <maxItems>, "uniqueItems": true } } }
  ```
  `carriesSchema` returns the same schema for a selection carry, so emit checks a value with this compiled schema.

### SDK, implementation and template form
- `Emit<D>` types the value `{ readonly mode: "include" | "exclude"; readonly keys: readonly K[] }`. `emit("onSelectionChange", ["a"])` fails to compile.
- In a widget, the selection goes into a local key with `local.set("picked")`, and a bulk action sends it with `action("tasks.archive", {}, { fromLocal: { rows: "picked" } })`.
- A row reads its selected state as `{ "$ne": [{ "$contains": [{ "$path": "local.picked.keys" }, id] }, { "$eq": [{ "$path": "local.picked.mode" }, "exclude"] }] }`. This needs no new operator, and the SDK documents the idiom.

### Rules, validation and limits
- **S.1** A schema is in **selection form** when it has the helper's structure exactly, with `items` a string or integer schema and `uniqueItems: true`. Description annotations are allowed, and `nullable` is not. A selection carry fits only a target in selection form whose `keys` items take the carry's items:
  - an action argument through `bind`;
  - a state key through implicit `setState`;
  - a local key through implicit `setLocal`;
  - from a local key to an argument through `fromLocal`.
  `maxItems` and uniqueness are checked on the value.
- **S.2** Each rejection has a test:
  - a selection carry with no `maxItems`, one over 256, or a non-string, non-integer item: `invalid-document` or `limit-exceeded` at catalog install;
  - `bindAll` on a selection carry: `invalid-prop` at `/bindAll`;
  - a plain array target or any other object target: `invalid-prop`;
  - at emit, a `mode` outside the two values, duplicate keys or `keys` over `maxItems`: `emit-rejected` with `invalid-value`.
- **S.3** `local` may declare a property in selection form, counted in the capacity as `maxItems` × item weight. Its `initialLocal` is typically `{ "mode": "include", "keys": [] }`. Membership ops on it are `invalid-prop` at `/op`.
- **S.4** The library never expands a selection. `exclude` means something only against a collection the app defines. The host guide says the action's `dispatch` resolves it as the viewer, against what the viewer may see.
- **S.5** The renderer suites gain "a primitive raises a selection and a bulk action sends it complete" in both adapters. The select-all case over a handle-backed table belongs to plan 051 (LF-37).

### Performance budget
- A selection is at most `maxItems` keys whatever the collection's size, and a test asserts it. `bench/validator.bench.ts` stays within 2% for catalogs with no selection carry.

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 5) |
| --- | --- | --- |
| 2 | It is bounded at catalog install, at emit and on arrival at the host. | `selection_carry_validates_with_bounds`, `emit_rejects_duplicate_keys_and_oversized_selection` |
| 4 | `exclude` can name rows the viewer may not act on. The host re-checks the shape, and the app resolves it with the viewer's authority. | `host_rechecks_a_posted_selection` |
| Probe 4 | It is a value shape, not a table component. | `selection_fits_only_the_helper_schema`, `select_all_is_one_small_value` |

---

## 5. N — `navigate`, delivered to the app's router (LF-48, Task 6)

### Ruled-out compositions
- **An app action such as `app.open`.** It costs a host round trip to change a URL, every app names it differently, and an agent cannot learn it from the catalog. It stays available.
- **A host intent that `handleIntent` dispatches.** The router is in the browser, and `Intent` would stop meaning "what a host can dispatch".
- **Only the starter's `link` kind with a `url` prop.** A row, menu item or button could not navigate, and the app could not intercept for client-side routing.
- **A `to` computed in the browser from the carried value.** It could not be checked against the rule on arrival, and the server already knows the row when it renders.

### Wire form
- **Tree** (`liveframe/1`, `liveframe/tree-patch/1`): a closed `{ type: "navigate", to }`, where `to` is a string of 1–2,048 characters. `NavigateIntent` joins `TreeIntent`, not `Intent`.
- **Capabilities** (`liveframe-capabilities/1`): optional `navigation: UrlRule`, with plan 043's `hosts` grammar. The documented default is `{ "schemes": [], "relative": true }`, relative references only. Absent means no navigation.
- **Manifest** (`liveframe-manifest/1`): optional `navigate: true`.

### SDK, element JSON and template form
- `navigate(to)` returns `{ type: "navigate", to }` and throws `TypeError` on a non-string or over-long `to`.
- In a template, `to` is an expression evaluated at expansion, then checked as a tree. Element JSON takes the literal form.
- The digest's writing section names `navigate` when the capabilities declare a rule.

### Rules, validation, limits and delivery
- **N.1** Install: `navigate: true` under capabilities with no `navigation` is `unknown-name` at `/navigate`, as for an undeclared action.
- **N.2** Tree validation (`compileIntents`):
  - a `navigate` in a tree whose manifest did not opt in is `invalid-prop` at the intent's `/type`;
  - a `to` that fails `checkUrl` against the rule, narrowed by `urlHosts` (`narrowUrl`, `src/url.ts`), is `invalid-prop` at `/to` with `urlExpected` text;
  - any other field (`local`, `bind`, `fromLocal`, `value`) is `invalid-prop` under the closed field set.
  The rule is compiled once per validator.
- **N.3** Delivery: `SurfaceCoreOptions`, `<Surface>` and the DOM adapter take `onNavigate(to, origin)`.
  - The emit branches once on the type, before `raise`, so `onIntent` is never called.
  - Like `setLocal`, navigation is not held by the emit queue or delayed by event rates, which apply to host emits (`src/surface/core.ts:594`).
  - With no `onNavigate`, the emit is dropped and `onEvent` receives `emit-rejected` with reason `no-navigate`, which joins the reason union.
  - A thrown or rejected `onNavigate` is reported as `intent-failed`.
- **N.4** `checkOffered` refuses a posted `navigate` (`invalid-prop` at `/type`, as for `setLocal`), and `handleIntent` never authorises or dispatches one.
- **N.5** The preview intent log and the MCP tools record a navigation and perform none. The demo host has one widget that navigates.

### Performance budget
- A tree with no `navigate` validates as today: `bench/validator.bench.ts` within 2%. Each `to` costs one linear `checkUrl` pass.

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 6) |
| --- | --- | --- |
| 4 | With no rule, nothing navigates. A widget can reach only targets the app's rule allows, and no addition lets it name a host the app did not list. `urlHosts` narrows further. | `navigate_without_a_rule_or_manifest_opt_in_is_refused`, `navigation_to_an_off_list_host_is_invalid_prop` |
| 2 | `to` is checked before the renderer can emit it, which closes LF-20's path of viewer data in a URL to another host. | `navigation_off_the_rule_is_invalid_prop` |
| 4 | It never reaches the host as an intent. | `navigate_reaches_on_navigate_and_never_on_intent`, `posted_navigate_is_refused_by_check_offered` |
| 1 | `to` is static data, and no widget code runs in the browser. | `navigate_takes_no_local_bind_or_from_local` |

---

## 6. U — URL-bound state with a validating codec (LF-48, Task 7)

### Ruled-out compositions
- **One opaque base64 blob.** Links become unreadable, and nobody can edit a filter in the address bar.
- **History written by `<Surface>`.** Routes are the app's (§14), and server rendering has no history.
- **Binding `local` to the URL.** The server must render the linked view on the first GET, and it never sees `local`.

### Wire form (`liveframe-manifest/1`) and API
- Optional `urlState`: an array of 1–32 unique top-level state property names.
- `encodeUrlState(manifest, state, options?)` returns `readonly (readonly [string, string])[]`.
- `decodeUrlState(manifest, pairs, current, options?)` returns `Result<state>`.
- `options` is `{ prefix?: string }`. Both functions live in the root export beside `bindSources`.

### Rules, validation and limits
- **U.1** Install: `validateManifest` rejects, with a test each:
  - a name that is not a state property: `unknown-name` at `/urlState/<i>`;
  - a duplicate name: `invalid-document`;
  - an object, union, nested-array or nullable-item schema: `invalid-document`;
  - a nullable string schema that admits `""`, or an array of string items that admits `""`: `invalid-document`, because the empty text is reserved (U.2).
- **U.2** Text forms, one pair per scalar:
  - a string or enum value is the string itself;
  - a number or integer is `String(n)`, decoded only under the JSON number grammar and then required to be finite;
  - a boolean is `true` or `false`;
  - `null` is the empty text;
  - an array is one pair per member in order, and `[]` is one pair with the empty text.
  Pairs are unescaped strings, and the app's query serialiser (`URLSearchParams` or its router) percent-encodes them. The core holds no encoding code.
- **U.3** Encode:
  - a key whose value deep-equals `initialState[key]`, or is absent, is omitted, so a default view has a clean URL;
  - pair names are `prefix + key`, in `urlState` order.
- **U.4** Decode:
  - pairs whose name is not `prefix + <bound key>` are ignored;
  - a scalar key given twice is `invalid-prop` at `/state/<key>`;
  - unparseable text is `invalid-prop` at `/state/<key>`;
  - a bound key with no pair takes `initialState[key]`, or is removed if `initialState` lacks it;
  - unbound keys are copied from `current`;
  - the whole next state is checked against `manifest.state`, and on any failure the result is `{ ok: false }` and nothing becomes state.
  Only bound names are ever assigned, so no pair can name `__proto__` or any key the manifest did not bind.
- **U.5** `prefix` is 0–32 characters of `[A-Za-z0-9._~-]` (RFC 3986 unreserved), and anything else throws `TypeError`. Two placements with different prefixes never collide.
- **U.6** For authority, decoded state is an ordinary state write. The host guide passes it through the same `authorize` the app applies to `setState`, before `renderPlacement`.
- **U.7** The codec is pure and host-API-free: no `URL`, no `URLSearchParams` and no history. The portability scan covers the new file.

### Performance budget
- Encoding and decoding are linear in the pairs and the bound values' size. A manifest with no `urlState` adds no render-path cost.

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 7) |
| --- | --- | --- |
| 2 | A URL is attacker-controlled. The decoded state is checked against the state schema and refused whole on any failure. | `url_state_is_validated_on_the_way_in`, `url_state_rejects_hostile_pairs` |
| 4 | A URL can write only keys the manifest bound, and the app still authorises. | `url_state_ignores_unbound_and_unknown_keys` |
| — | Encoding is lossless and isolated per placement. | `url_state_round_trips_for_every_bound_type`, `url_state_prefix_isolates_two_placements`, `url_state_omits_initial_values` |

---

## 7. P — Definitions declare their parent kinds (backlog, Task 8)

### Ruled-out compositions
- **Only the parent's child rules.** A `stack` with `children: "any"` cannot say "anything but a `tableCell`", and listing every other kind breaks whenever a kind is added.
- **Ancestor rules** ("somewhere under a `table`"). They need a path walk and complicate patches, and a direct parent covers the three known kinds.
- **Draw-time containment.** It produces a fallback node, not a typed error an author or agent can repair.

### Wire form (`liveframe-catalog/1`)
- A definition may have `parents`: 1–256 unique declared kinds.

### Rules, validation and limits
- **P.1** `validateCatalog` reports at `/definitions/<i>/parents/<j>`, with a test each:
  - an undeclared kind: `unknown-name`;
  - a duplicate: `invalid-document`;
  - a parent whose `children` is `"none"`, or whose child rules do not admit the kind: `invalid-document`.
- **P.2** A node whose tree parent's kind is not listed is `invalid-children` at the node's own pointer. `expected` is `a child of <kinds>`.
  - A root node of a kind with `parents` gets the same error.
  - A `when`-gated node is checked against its tree parent.
  - A node drawn into a portal keeps its tree parent.
  - After template expansion and fragment flattening, the effective tree parent is the one checked.
- **P.3** The rule is one `CompiledStructure` method beside `forbidsChildren` (`src/validate/structure.ts:28-47`). It is called by:
  - the arrival walk;
  - the SDK build pass;
  - element JSON and its stream;
  - template expansion;
  - `applyPatch` plus validation;
  - `validatePatched`, for an inserted or moved node.
  `tree-rule-parity.test.ts` proves they agree.
- **P.4** `classifyCatalogChange`:
  - adding `parents` to a kind, or removing an entry, is major, because it admits fewer trees;
  - removing `parents`, or adding an entry, is minor.
- **P.5** `generateDefinitions` emits `parents`, and the digest's kind section says where the kind may sit.
- **P.6** The starter adds `parents` to `radio`, `tableRow` and `tableCell` in `catalog.v2.json` only, under the 2026-11-24 decision. `starter.ui@1` is unchanged, so `stray_radio_is_contained` still holds for `@1`.

### Performance budget
- A catalog with no `parents` adds no per-node work. With `parents`, each node costs one set lookup. `bench/validator.bench.ts` stays within 2% and gains a table row whose cells declare a parent.

### Security (Laws 1–4) and rejection tests
| Law | How it holds | Rejection test (Task 8) |
| --- | --- | --- |
| 2 | A misplaced node is rejected before the renderer reads it. | `stray_child_is_invalid_children_at_its_own_pointer`, `root_of_a_parented_kind_is_rejected`, `parent_rule_agrees_across_walk_build_and_elements`, `patch_inserting_under_a_wrong_parent_is_rejected` |
| Probe 4 | It is a structural rule, not a component. No authority changes. | `catalog_rejects_unknown_duplicate_and_impossible_parents` |

---

## 8. Field names fixed for plan 053 (LF-56)

- Manifest privilege delta: **`navigate`** (boolean).
- Manifest contract delta: **`urlState`** (state key names).
- Catalog structure: **`parents`**, which plan 053's slot kind may use.

## 9. Amendments to Tasks 2–8 if this design is approved

- **Task 2:** add the schema-language `uniqueItems` keyword (`src/schema.ts`, `src/formats/language.ts`, `src/validate/schema.ts` and the schemas built from them), require it on local arrays, and add the A.2 capacity bound.
- **Task 3:** name the field `op`, and refuse ops on selection keys.
- **Task 4:** no change.
- **Task 5:**
  - name the helper `selectionSchema`, with string or integer items;
  - recognise selection form by structure;
  - check bounds on the value rather than requiring a target `maxItems` at least as large;
  - take the local selection form (S.3) as approved.
- **Task 6:**
  - `capabilities.navigation` and manifest `navigate: true`;
  - install refusal `unknown-name` at `/navigate`, and tree refusal `invalid-prop` at `/type`;
  - `to` up to 2,048 characters;
  - the `no-navigate` reason;
  - a thrown `onNavigate` reported as `intent-failed`.
- **Task 7:**
  - a bound key absent from the URL takes `initialState`, not `current`;
  - pairs are unescaped, so drop the `encodeURIComponent` note;
  - the U.1 empty-text rule and the U.5 prefix grammar.
- **Task 8:** P.4's finer classification (adding an entry is minor).

## 10. Spec sections to update (across Tasks 2–8)

- §5: `uniqueItems`; object-carry arrays; the selection carry; `parents`.
- §7.1: `local` arrays and selections; `navigate`; `urlState`.
- §7.2: `local.add`, `local.remove`, `local.toggle` and `navigate()`.
- §7.6: `op` and `navigate` in templates.
- §7.7: the URL-state codec in the host pipeline.
- §8: Rule 1 restated, membership writes, selection fit, navigation delivery.
- §9: the `op` and `navigate` wire forms.
- §10: the new rejections.
- §11: `onNavigate` and `no-navigate`.
- §13: the selection and navigate renderer cases, and parent-rule parity.
- §14 is unchanged: routes and shells stay the app's.

## 11. As shipped (2026-11-30)

Tasks 2–8 built the rules above, with these departures. Each task's Notes in [plan 047](../047-Phase-7-Part-AH-Carriers-Navigation-And-Catalog-Structure.md) gives the reason; the [impact analysis](047-impact-analysis.md) recorded the list (F9).

| Rule | Designed | Shipped |
|---|---|---|
| A.1 | Local array items are non-nullable scalars. | The array itself is not nullable either (`invalid-document` at `/nullable`), since a membership write needs an array to act on. A missing `uniqueItems` is reported at the property pointer, not `/uniqueItems`, so the 0.4 corpus case `manifest/local-not-scalar.json` keeps its error. |
| A.2 | Capacity weighs a string by its `maxLength`. | An `enum` string weighs its longest value. |
| M | The digest's writing section names the three operations. | It names them only when `local` declares an array, so no committed digest changed. |
| S.1 | A selection target has the helper's structure exactly, with description annotations. | `description` and `deprecated` are allowed, `required` may be in either order, and `mode.maxLength` may be 7 or more. |
| S.5 | Both adapters' renderer suites gain the case. | Only `rendererBrowserSuite()` and `domRendererBrowserSuite()` do (`bulk_action_sends_the_selection`): `rendererSuite()` renders server markup and raises no events. |
| N | `capabilities.navigation` reuses the `UrlRule` grammar. | Also: an empty `schemes` without `relative: true` is `invalid-document` at `/navigation/schemes`. |
| N (authoring) | SDK `navigate(to)`, templates and element JSON. | Also: the generated prelude's `_Navigate` is accepted by every event prop (so each starter `./ui` component widened), and `generateElementsSchema({ navigation })` and the template schema offer `navigate` under a rule. Plan 047 Task 9a passed the rule through `liveframe gen --elements-schema --capabilities` and the MCP `elementsSchema` module. |
| N.5 | The preview intent log records a navigation. | `<Preview onNavigate>` forwards each cell's navigation to the host, which logs it; the preview performs none. |
| N (compatibility) | The stored-document rule: a 0.4.x validator rejects `navigate` fail-closed. | Also a TypeScript source break: `TreeIntent`, `EventMeta.type` and `Events<D>` gained `navigate`, so code that rules out only `setLocal` must rule out `navigate` too (`docs/migration-0.5.md`, "Other changes to check"). |
| U.1 | Nullable items are refused. | A nullable array is refused too, since `null` and `[]` would share the empty text. A duplicate key is reported at `/urlState/<j>`, the later index. |
| U | The codec's validation on the way in. | Also: `encodeUrlState` throws `LiveframeFailure` at `/state/<key>` for a bound value its schema refuses. An optional bound key absent from `state` but present in `initialState` decodes to the `initialState` value: round trip holds when each bound key is present, or absent from both (spec §7.1). The codec vectors live in `url-state.test.ts`, not the corpus. |
| P.3 | One `CompiledStructure` method beside `forbidsChildren`. | The check lives inside `CompiledStructure.node`, which every walk already calls with the parent's kind, so no walk changed. No `catalogSuite` case: the corpus holds the rule. |
| §10 of this note | §14 is unchanged. | Task 6 added a sentence to §14: routing stays the app's. |
