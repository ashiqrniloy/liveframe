# 054 Template language, data-bound surfaces and stream repair design

Design for plan 054 Task 1 (`0.5.0`, 2026-12-12). It answers the seven open points of Task 1, fixes the shapes of Tasks 2–9, gives each new operator's charge with a measured worst render, and corrects the plan's citations against the tree at `9bf6528` (after plans 049–053). Rules are numbered per item so the tasks can cite them: `A.*` collection operators, `K.*` case-insensitive matching, `N.*` number and date formatting, `T.*` template libraries, `D.*` data-bound surfaces (and their stream and generators), `E.*` stream errors, `P.*` progressive references and fragments.

Every change is an optional addition under an existing format id: new rows in the closed operator table (`liveframe-template/1`, and the tree-expression allow-list of the tree format), a widened `$use` name pattern, `exports` and `dependencies` allowed on a template package (`liveframe-package/1`), an optional `sources` argument to `ephemeralManifest`, and optional fields on `push()`'s result and `streamElements`'s options. A document that is valid in 0.4.1 stays valid and keeps its meaning (plan 043's stability rule). A 0.4.x validator rejects every new form: an unknown operator is `unknown-name`, a `$use` with a `/` fails the name pattern, and a template package with `exports` or `dependencies` is `invalid-document` (`src/formats/package.ts:102-105`). So stored documents fail closed on a downgrade. No stored-document break, so nothing goes back to the owner under the 2026-12-05 amendment. Extends `docs/spec.md` §7.1, §7.2, §7.3, §7.6, §8, §10 and §13. Spec §7.6 rule 4 (`docs/spec.md:1262`) keeps its meaning and is not restated.

---

## Summary of open questions (with proposed answers and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | Forms of `$sort`, `$groupBy`, `$min`, `$max`; sort order; group order; empty `$min`/`$max` | **`$sort: { in, as?, by?, order? }`**: `as` and `by` together or not at all. Without them the items are the keys. Keys are all numbers (ascending numeric) or all strings (by code point, never `localeCompare`). `order` is the literal `"asc"` (default) or `"desc"`. The sort is stable in both directions and runs the library's own bottom-up merge sort, not `Array.prototype.sort`. **`$groupBy: { in, as, index?, key }`** returns `[{ key, items }]` in first-seen order. Keys are scalars compared by type and value, so `1`, `"1"` and `true` are three groups. **`$min` and `$max`** take one array of numbers, like `$sum`, and return nothing (absent) on an empty array. | The engine's sort algorithm is not specified by ECMA-262, and QuickJS's is not a merge sort. Our own merge sort makes at most `n·⌈log₂ n⌉` comparisons in every engine, which gives the same order, the same step count and the same `limit-exceeded` point everywhere. Absent on empty fits `$at` and `$get`, which already return nothing for a missing item. `Infinity` is not JSON. |
| 2 | `$count`: predicate form, or declined? | **Declined in favour of `{ "$len": { "$filter": … } }`.** | It counts exactly what `$len` over `$filter` counts, at the same step order (`$filter` pays `n` plus one per match). One row fewer in a closed table, and nothing new for an agent to learn. The digest shows the idiom. **Amends Task 2** (four operators). |
| 3 | Case-insensitive matching: which form, and which folding rule? | **One eager operator `$lower: <string>` in the template table and in `TREE_OPERATORS`.** Rule: ECMA-262's `String.prototype.toLowerCase`, the Unicode default full lowercase mapping. It is locale-independent, includes the locale-insensitive `SpecialCasing.txt` mappings, and `İ` becomes `i̇`. | `$lower` also serves `$eq` and `$sort` keys, and `$contains` keeps its operand list. Measured: Bun 1.4.5, Node 26.13.1 and QuickJS (quickjs-emscripten 0.32.0) give byte-identical results for ASCII, Latin-1, `İ`, `ß`/`ẞ`, Deseret surrogate pairs, final sigma, `ǅ`, Kelvin sign, Cherokee and `ᲀ` (§3). A mapping can differ only for characters the older engine's Unicode version does not know, or whose case mapping changed between Unicode versions. Case Pair Stability (Unicode 5.0+) fixes the existing pairs, but no policy freezes every lowercase mapping. The spec states this residual risk, and the conformance table uses characters from Unicode 15.0 or earlier. |
| 4 | How do `$formatNumber` and `$formatDate` stay deterministic? Where are locale records declared? What if a locale has no record? | **The library ships the arithmetic and one locale record schema (`localeRecordSchema`). It never calls `Intl`, `toLocaleString` or `Date`. A record reaches a template as source data: the app declares a source whose `result` is `localeRecordSchema` and binds its `locale` param to `context.locale`. The host answers the record for the viewer's locale, including its own fallback. The record is the operators' last operand: `[value, options, record]`.** Dates are the strings `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]Z`, parsed by fixed width and formatted in UTC or at an `offset` in minutes. | A record in the capabilities document would change the tree without changing `renderKey`, which covers only the package hash and the inputs (`src/pack/hash.ts:483-502`). A record in `data` is covered by `renderKey`, checked by the source's `result` schema (law 2), resolved as the viewer (law 4), and needs no new document or field. The library never sees a locale string, so it has no unknown-locale rule: choosing a fallback is the host's job. **Amends Task 4**: the record is an operand. The "context has no `locale`" rejection becomes "the record operand is not `localeRecordSchema`". The unknown-locale test becomes a host-fallback example. The record document home becomes a schema export. |
| 5 | Template libraries: exports, pins, `$use` names, limits across a graph | **A template package may declare `manifest.exports` (names in its `template.components`) and `manifest.dependencies` (`{ id, version, hash }`, recorded by `pack()` exactly as for code). `$use: "<libraryId>/<Component>"` names an export of the pinned library with that id. Code and template libraries do not mix in either direction. The 64-component bound applies per package and also to the components reachable from one root across the graph. `useDepth` 16 counts every `$use` hop across packages. The graph keeps the code bounds: 32 packages, depth 4.** | It reuses the code-library pin, walk and `hash-mismatch` path (`src/pack/verify.ts:93-135`). The id-only prefix lets an upgrade change one pin, not every `$use`. One version per id is already enforced by `pinsFor` (`src/pack/pack.ts:47-75`). The two runtimes link differently, so mixing would need a second link model. |
| 6 | Data-bound surfaces: the bound form, who declares sources, the error kind, what the model sees | **The bound form is the template node grammar (a template's `root`, with no `components` and no `$use`), rendered by `renderTemplate` against a validator compiled with `ephemeralManifest({ sources })`. A new `/sdk` function `renderBound(input, { data, state?, context? }, options)` wraps it. The caller declares sources. A read of a source the manifest lacks is `unknown-name` at the `$path` pointer, the kind `resolvePath` gives today (`src/template/scope.ts:180-187`). No new `undeclared-source` kind. The model sees schemas and `data` paths, never rows.** | One evaluator, one checker, one input check (`checkInputs` validates `data` against the source schemas before expansion). A template node is already element JSON whose values may be expressions. Plan 053 also chose `unknown-name` for an undeclared source (053 design question 8). A `sources` member in the document is `invalid-document`, because the node schema is closed (`src/template/schema.ts:90-104`). |
| 7 | Stream repair: `push()` shape, pointer rule, bound, the stop-or-continue option, `end()` | **`push(chunk): Result<{ changed; errors?; lateMember? }>`. `errors` holds the dropped nodes' errors, with `renderElements`' kinds, pointers and `nodeId`, reported at the chunk that closed or opened the node. At most `maxErrors` over the stream (default 20), then the bound marker once. Option `onInvalid: "continue" \| "stop"`, default `"continue"`. `end()` is unchanged under `"continue"`. Under `"stop"`, the first report becomes the stream's failure, as for malformed JSON.** | It is a widening of plan 046's object (settled handoff). The errors already exist: `checked()` clears them (`src/sdk/stream.ts:694-700`), and the build keeps its own in `ctx.errors`. `"continue"` is today's behaviour, so the default changes nothing. |
| 8 | Progressive references and fragments; a member after `children` | **A node holding a reference is drawn once each target has been accepted by the build, along with every ancestor of the target that is not also an ancestor of the node. Until then it holds back its later siblings too, so every patch stays an append. A fragment under an element draws its children as they close; a root fragment still draws at close. A member after `children` still ends progressive drawing, and `push()` reports it once as `lateMember: <pointer>`.** | Document order makes the backward case free: when the node closes, every ancestor of an earlier target that the node does not share has already closed. A shell cannot be recovered after a late member, because the build has already numbered the children under the shell's kind and key. |

---

## 1. Tree facts the shapes rest on

From the re-check of 2026-12-12 against `9bf6528`. Plan citations that moved are listed in §11.

- **Expression engine.** `EXPR_LIMITS` `src/template/expr/types.ts:9-16` (steps 1,000,000). `RATE` `:19-38` (plan 041's per-operator rates; one step is about 10 ns, §2). `tick` `:67-69`. `charge(f, p, units, rate)` `:72-75`. `MAX_ITEMS` 65,536 and `MAX_STRING` 1,048,576 `src/template/scope.ts:20-21`.
- **Operators.** `Eager` `src/template/expr/operators.ts:65-76`. `EAGER` `:86`. `$contains` `:131-153`. `$round` `:241-256`. `$sum` `:257-271`. `iterate` (the binder for `$filter`, `$map`, `$findIndex`) `src/template/expr/forms.ts:389-477`. `OPERATORS` `:363`. Name reuse is `invalid-document` at `…/as` (`nameProblem`, used at `:410-414`). An operand of the wrong kind is `invalid-prop`.
- **Tree expressions.** `TREE_OPERATORS` `src/validate/bindings.ts:14-21` (24 operators). `TREE_EXPRESSION` `:27` (depth 16, 64 nodes). Renderer fuel 256 `src/surface/bindings.ts:15`. Compiled through `compileExpression` `:81`.
- **Templates.** `Template` `src/template/document.ts:106-110`. `TEMPLATE_LIMITS` `:113-120` (`components` `:116`, `useDepth` `:117`). `Context` (catalog, capabilities, manifest, limits) `:121-126`. Component count check `:246-247`. `$use` depth `:308-309`. Unknown component `:473`. `$use` name pattern `^[A-Z][A-Za-z0-9]{0,63}$` `src/template/schema.ts:14`, `:99`. The node schema is closed `:102`. `compile` (cached per frozen template and validator) `src/template/render.ts:511-523`. `renderTemplate` `:558-589`.
- **Packages.** A template package refuses `exports` and `dependencies` `src/formats/package.ts:102-105`. `indexLibraries` refuses a template library `src/pack/libraries.ts:40`. `pinsFor` `src/pack/pack.ts:47-75`. `pack` `:77-111` (a template draft seals at `:89` before reading `libraries`). `checkDependencies` `src/pack/verify.ts:93-135` (`not-found` `:109`, `hash-mismatch` `:110`, export check `:111-113`, bounds `:125-132`). `MAX_GRAPH_PACKAGES` 32 and `MAX_GRAPH_DEPTH` 4 `src/pack/libraries.ts:7-8`.
- **Ephemeral surfaces.** `renderElements` `src/sdk/elements.ts:228-232`. `ephemeralManifest` `:268-302` (`sources: {}` `:298`). `bindSources` `src/formats/manifest.ts:427-470`. Undeclared source in `bindSources` `:454`, and in the manifest install check `:285`. `renderExpansion` `src/sdk/render.ts:115-134`. `renderKey` `src/pack/hash.ts:483-502`.
- **Stream.** Options `src/sdk/stream.ts:15-22`. `ElementStream` `:24-41`. `Reader` `:140-540`. `Stream` `:563-757`. `new Reject(1)` `:567`. `push` `:598-602`. `end` `:613-618`. `childrenStart` (fragments skipped `:637`) `:634-648`. `late` `:650-652`. `closed` (references held `:676-688`) `:658-690`. `checked` `:694-700`. `fatal` `:702-710`. `conclude` (re-renders a dirty stream with `renderElements` `:754`) `:750-755`. The `streamElements` doc comment `:820-833`.
- **Build.** `Placed` `src/sdk/render.ts:139`. `StreamBuild` `:144-176`. `streamBuild` `:184-306` (`whole` `:229-242`, `close` `:243-254`, `shell` refuses a shell with references `:255`). The reference list `:327`. `resolveReferences` `:677-705`. `emitFragment` `:1125-1162`. `authorReference` `:1237-1265`: a `$ref` marker leaves `""` and resolves at the end, and an anchor is registered when its node's own fields are read.
- **Errors.** `LiveframeError["kind"]` `src/errors.ts:4-31` (`undeclared-event` and `undeclared-action` `:25-26`). `DEFAULT_MAX_ERRORS` 20 `:45`. `addBoundMarker` `:64-72`.
- **Generators.** `treeExpressionDefs` `src/sdk/gen.ts:683`. `generateElementsSchema` `:736`. `operatorOperands` `:845`. `knownPaths` `:929`. `generateTemplateSchema` `:1222`. `digestExpressions` `:1638`. `generateDigest` `:1749`.

---

## 2. A — Collection operators (LF-53, Task 2)

- **A.1 `$sort`.** `{ "$sort": { "in": Arr, "as"?: name, "by"?: Expr, "order"?: "asc" | "desc" } }`. `as` and `by` come together or not at all (`invalid-document` at the object). `order` must be a literal (`invalid-prop` at `/order`, expected `"asc" or "desc"`). The type is the input array's type (same `maxItems`).
- **A.2 Keys.** With `by`, its static type must be a present, non-nullable number, integer or string. Without `by`, the item type must be one of those. Anything else is `invalid-prop` at `/by` (or `/in`). A dynamic key type is guarded at render. Keys that turn out mixed (numbers and strings) are `invalid-prop` at `/by`, expected "keys of one type".
- **A.3 Order.** Numbers ascend numerically (`-0` ties `0`). Strings compare by code point: code units are compared, and on the first difference two units ≥ U+D800 are remapped so that surrogates sort above U+E000–U+FFFF. `desc` reverses the comparison, not the result, so ties keep input order in both directions. The library's own bottom-up merge sort over the indexes makes at most `n·⌈log₂ n⌉` comparisons.
- **A.4 `$groupBy`.** `{ "$groupBy": { "in": Arr, "as": name, "index"?: name, "key": Expr } }`. The key must be a scalar (`scalar` kind: string, number, boolean, null; present). The type is `array` of `{ key: <key schema>, items: <input array schema> }`, both required, with the input's `maxItems`. Groups come in first-seen order; items keep input order. Keys are compared by type and value (a `Map`, SameValueZero; JSON has no `NaN`).
- **A.5 `$min`, `$max`.** `single`, `args: ["numArr"]`, like `$sum`. Type: the item schema, optional (absent on an empty array). Integer items give an integer.
- **A.6 `$count`** is declined (question 2).
- **A.7 Binder.** `$sort` and `$groupBy` extend `iterate`'s binder (`src/template/expr/forms.ts:389-477`), with no second copy.

### Charges (provisional rates; Task 2 calibrates them in `bench/template.bench.ts`)

| Operator | Steps | New `RATE` entries |
| --- | --- | --- |
| `$sort` | `1 + 2n` (keys, as `$map`) `+ 3·n·⌈log₂ n⌉` charged **before** sorting `+ ⌈u/6⌉` per string comparison, where `u` is the code units it read | `compare: 3`, `compareUnit: 1/6` |
| `$groupBy` | `1 + 2n` (keys) `+ 4n + ⌈Σ key units / 16⌉` | `groupItem: 4` (key units at `objectKey`) |
| `$min`, `$max` | `1 + ⌈n/4⌉` | reuses `sum` |

All string comparisons run in the library's own merge sort, so the comparison sequence, and with it the steps, is the same in every engine. The result is capped by `MAX_ITEMS` like the input.

### Worst renders under the default 1,000,000 steps (measured)

Script: `plans/evidence/054-template-data-stream-cost.ts` (copied from the throwaway scratch scripts; run `timeout 300s bun --conditions liveframe:source plans/evidence/054-template-data-stream-cost.ts`). Bun 1.4.5, x86-64 Linux, AMD Ryzen 9 PRO 7940HS, light load, median of 9 after 5 warmups.

| Workload | Steps | Time | ns/step |
| --- | ---: | ---: | ---: |
| Baseline: nested `$map` over 1,000 × 1,000 (`limit-exceeded`) | 1,000,000 | 9.77 ms | 9.8 |
| `$sort` of 20,000 numbers (the most the budget allows: 47n ≤ 1M) | 940,001 charged up front (267,338 comparisons made ≤ 300,000) | 2.77 ms | 2.9 |
| `$sort` of 20,000 strings, 16-unit keys with a shared prefix | 1,468,992 (over budget, so it stops earlier) | 11.89 ms | 8.1 |
| `$sort` of 20,000 strings, 256-unit keys with a shared prefix | 12,160,209 | 79.85 ms | 6.6 |
| `$groupBy` over 65,536 items into 1,000 groups (bounded by `MAX_ITEMS`) | ≈ 410,000 (6.25 per item) | 2.87 ms (43.8 ns/item) | 7.0 |
| `$min` / `$max` over 65,536 numbers | 16,385 | 0.17 ms | 10.7 |

A second run on the same machine gave a 6.1 ns/step baseline and per-step figures 10–40% lower across the rows, so the ratios, not the absolute times, are the evidence. The script's last line still lowers non-ASCII text at 1/6 a unit to show why K.4 charges it at 1/2. At the charged rates no workload costs more per step than the baseline, so the worst render the default budget allows stays at about 10 ms, inside plan 041's 50 ms gate. The over-budget rows show the time a run would take if unbounded. A real render stops at 1,000,000 steps, about 8 ms for these.

---

## 3. K — Case-insensitive matching (LF-53, backlog "Give live filters a case-insensitive match", Task 3)

- **K.1** `{ "$lower": Str }`, `single`, `args: ["str"]`, type `STR`. It is a row in `EAGER` and a member of `TREE_OPERATORS`, so `when` and `bind` may use it in a tree, a template and element JSON. The tree operator count goes from 24 to 25. (Corrected by Task 3: `TREE_OPERATORS` held 27 names, so it goes from 27 to 28.)
- **K.2 Folding rule.** The result is `String.prototype.toLowerCase()` (ECMA-262, 16th edition, ES2025: the locale-insensitive Unicode default case conversion, which includes `SpecialCasing.txt`'s unconditional and locale-insensitive conditional mappings, such as final sigma). It is not Unicode case folding: `ß` stays `ß`, `ẞ` becomes `ß`, and a word-final `Σ` becomes `ς`, so `$lower("ΟΔΟΣ")` does not equal `$lower("οδοσ")`. The docs say so.
- **K.3 Same answer in every engine.** Measured with `probe.js` (in the cost script's folder; prints one JSON line per engine): Bun, Node `vm` and QuickJS give the same MD5 over the lowered code points of the Task 3 table (`aad6a14a…` for all three). Browsers run the same table in the renderer suites (Task 3). The spec text: "`$lower` applies the Unicode default lowercase mapping of the engine. Results agree for characters that are encoded, with the same case mapping, in every engine's Unicode version. The conformance table uses characters from Unicode 15.0 or earlier."
- **K.4 Charge.** `1 + ⌈a/6⌉ + ⌈(len − a)/2⌉`, where `a` is the length of the leading ASCII run (`text.search(/[^\x00-\x7f]/)`). Measured: ASCII lowers at 0.41 ns/unit and non-ASCII at 6.83 ns/unit. One rate of 1/6 would have cost 41 ns/step on non-ASCII text, four times the baseline. The output (at most twice the input, since only `İ` grows) is capped by `MAX_STRING`. In a tree, the fuel of 256 then lets `{ "$contains": [{ "$lower": title }, { "$lower": q }] }` run on titles up to about 1,200 ASCII or 400 non-ASCII units (measured by Task 3: 1,086 ASCII or 444 non-ASCII units with a four-unit query, so the docs say about 1,000 and 440). A longer text exhausts the fuel and the node's expression faults, as every expression does today. The docs state the length.
- **K.5** A 0.4.x validator rejects a tree that uses `$lower` with `unknown-name` at the operator (it is not in that version's `TREE_OPERATORS`). A corpus case records it. (Corrected by Task 3: an unknown operator is `invalid-prop` at the operator, "Unknown operator"; `ui-tree/when-operator-unknown.json` records that shape.)

---

## 4. N — Number and date formatting (LF-53, Task 4)

- **N.1 Forms.** `{ "$formatNumber": [value, options, record] }` and `{ "$formatDate": [value, options, record] }`. `options` is an object whose members are listed below. `record` is any expression whose static type is `localeRecordSchema`.
- **N.2 Where records come from.** The library exports `localeRecordSchema` (a `LanguageSchema`) from the root and publishes `schemas/locale-record.schema.json`. The app declares a source, for example `app.locale: { params: { locale: str({ maxLength: 35 }) }, result: localeRecordSchema }`, and a manifest binds `params.locale` to `context.locale`. The host resolves it as the viewer from its own data (CLDR or its own tooling) and picks its own fallback for a locale it has no record for. A failing locale source follows §7.1 rule 4: without the `sourceOutcome` envelope, the render fails at `/data/<alias>`. The library has no locale strings, no fallback rule and no unknown-locale error.
- **N.3 Static checks (install).** The record operand's schema must equal `localeRecordSchema` in canonical JSON, with `description` and `deprecated` removed. The value of a narrowed `ok` envelope qualifies. Anything else, a dynamic type included, is `invalid-prop` at `/2`, expected "the locale record schema (localeRecordSchema)". An options member outside the closed set, or a style member that is not a literal, is `invalid-prop` at the member. The value must be a number (`$formatNumber`) or a string (`$formatDate`).
- **N.4 Number options.** `{ style?: "decimal" | "percent", minFraction?: 0–6, maxFraction?: 0–6, grouping?: boolean }`. The defaults are `decimal`, 0, 3 and `true`; `percent` defaults `maxFraction` to 0. `minFraction > maxFraction` is `invalid-prop`.
- **N.5 Number arithmetic.** A non-finite value or `|x| ≥ 1e21` is `invalid-prop` at the operand (`toFixed` switches to exponent form at 1e21). `percent` multiplies by 100 (IEEE, deterministic). Digits come from `Math.abs(x).toFixed(maxFraction)`. ECMA-262 specifies `toFixed` exactly: it picks the `n` closest to the exact binary value, and the larger one on a tie, so half away from zero after the sign is split off. Trailing fraction zeros are trimmed down to `minFraction`. A result whose digits are all zero has no minus sign. Integer digits are grouped by the record's `primary` and then `secondary` size (0 means no grouping). Digits, separators and the minus sign are substituted from the record, and `percent` places the number through the record's `percent` parts. Measured in Bun, Node and QuickJS: identical `toFixed` output for 1.005, ±2.5, 0.125, 1234567.891, 1e20, 1.2345e-5, −0.0001, 0.5 and 1.45 at 0, 2 and 6 digits.
- **N.6 Date values.** Exactly `YYYY-MM-DD` (a calendar date; no offset applies) or `YYYY-MM-DDTHH:MM:SS[.fff]Z` (a UTC instant), with years 0001–9999, parsed by fixed width with range checks. Anything else is `invalid-prop` at the operand. There is no `Date`, no `Date.parse` and no free text. Civil dates come from integer day arithmetic (days from 1970-01-01 by the proleptic Gregorian calendar), and the weekday from the day number.
- **N.7 Date options.** `{ date?: "short" | "medium" | "long" | "full", time?: "short" | "medium", offset?: Expr }`. At least one of `date` and `time` is required. `offset` is an integer expression in minutes, −840 to 840, applied to an instant. `time` on a calendar date is `invalid-prop` at render. There are no IANA zones (they need a time-zone database the library does not ship): the host passes the offset for the instant, or formats in the source when one list crosses a daylight-saving change.
- **N.8 The record** (all fields required; every string bounded; the schema forbids `pattern`):

  | Field | Shape |
  | --- | --- |
  | `number` | `{ decimal, group, minus: str ≤ 8; digits: 10 × str ≤ 8; primary, secondary: int 0–9; percent: parts ≤ 8 }` |
  | `calendar` | `{ months, monthsShort: 12 × str ≤ 32; days, daysShort: 7 × str ≤ 32 (Sunday first); periods: 2 × str ≤ 16 }` |
  | `date` | `{ short, medium, long, full: parts ≤ 16 }` |
  | `time` | `{ short, medium: parts ≤ 16 }` |
  | `dateTime` | parts ≤ 8 |

  A part is a discriminated object on `part`: `{ part: "text", text: str ≤ 16 }`, `{ part: "field", field: <enum> }` (`year`, `year2`, `month`, `month2`, `monthName`, `monthShort`, `day`, `day2`, `weekday`, `weekdayShort`, `hour`, `hour2`, `hour12`, `minute2`, `second2`, `period`), `{ part: "number" }` (in `percent` only), and `{ part: "date" }` and `{ part: "time" }` (in `dateTime` only). (Settled by Task 4: a `secondary` of 0 repeats `primary`; an omitted `maxFraction` is never below `minFraction`, so `{ minFraction: 5 }` alone means five digits; the published file is `schemas/locale-record.json`, the registry's naming, not `locale-record.schema.json`.) A misplaced part is `invalid-prop` at render. The schema closes every shape, so a record is data the formatter reads by enum, never a pattern it interprets, and it cannot carry markup. A full record is under 8 KiB of JSON.
- **N.9 Charges.** `$formatNumber`: `1 + 32 + ⌈2·out/32⌉`. `$formatDate`: `1 + 12 + ⌈2·out/32⌉`. Output is at most about 300 units. Measured with prototypes: 324 ns per number and 114 ns per date, so 32 and 12 steps match the 10 ns/step baseline. Task 4 calibrates them. Settled: Task 4 measured both at 48 under load; plan 054 Task 9a raised both to 64 after a quiet rerun put the 1 MiB rows at 23.5–24.3 ns/step against the 25 ns gate (impact analysis F8). A hostile `$map` over 65,536 items formats about 25,000 numbers before `limit-exceeded`. (Corrected by Task 4: the shipped formatter measured about 1.4× and 2.8× the provisional rates' cost per step against `lowerAscii` and `map` in the same run, so both rates are 48: `1 + 48 + ⌈2·out/32⌉`, about 11 ns/step, and the default budget formats about 19,000 values.)
- **N.10 Decline path.** If the owner declines N, Task 4 closes as declined and `docs/localisation.md` "Let the host format" stays the answer.

---

## 5. T — Template libraries (LF-53, Task 5)

- **T.1 A library.** A template package may declare `manifest.exports`: a sorted, unique list of names in its `template.components`. A name that is not a component is `unknown-name` at `/manifest/exports/<i>`. A library still has a `root` (the format requires one) and renders its own scenarios.
- **T.2 A dependent.** `$use: "<libraryId>/<Component>"`. The pattern widens to `^(?:[a-z][a-zA-Z0-9.-]{0,127}/)?[A-Z][A-Za-z0-9]{0,63}$`, `maxLength` 192. `pack()` collects the prefixed names of a template draft, finds the supplied library for each id (two supplied versions of one id is `invalid-document` at `/manifest/dependencies`, as `pinsFor` says today), and records the pins ascending by id. A draft's declared pins must equal them. A name the library does not export is `unknown-name` at the `$use` pointer. A template package with no prefixed `$use` records no `dependencies`, so its hash is unchanged.
- **T.3 Verify.** `verifyPackage` and `pack()`'s `checkLibraries` run the same `checkDependencies` walk: `not-found`, `hash-mismatch` (before any expansion), `unknown-name`, a cycle (`invalid-document`), 32 packages and depth 4. A pin whose library has the other body (code to template or template to code) is `invalid-document` at `/manifest/dependencies/<i>`. A library whose `catalogId` differs from the dependent's is `catalog-mismatch` at the same pointer. `indexLibraries` accepts template libraries (`src/pack/libraries.ts:40` goes). (Settled by Task 5: without `libraries`, `verifyPackage` checks a dependent template only against its pins, because `loadPlacement` verifies a package before it reads the libraries; with them, the template is checked again with each imported component in place after the graph walk.)
- **T.4 Compile.** An imported component is compiled in the dependent's context (its catalog, manifest actions, state and local) as if it were declared locally. It sees only its params. An error inside it is reported at the dependent's `$use` pointer, with the library pointer in the message. Its own `$use` of an internal name resolves inside its library. `validateTemplate`'s `Context` gains optional `libraries` (`ReadonlyMap<string, WidgetPackage>` by `id@version`). `compile` caches per frozen template and validator as today, so a library's components compile once per dependent package object. (Settled by Task 5: linking copies each reached imported component into the dependent's component table as `<id>@<version>/<Component>`, a name the `$use` pattern never accepts from an author, so the validator and the compiler run their existing graph check over the whole graph. Render-time errors inside an imported component are moved to the dependent's `$use` too.)
- **T.5 Limits across a graph.** `TEMPLATE_LIMITS.components` (64) bounds each package's own components and the distinct components reachable from one root through `$use`, own and imported together. `useDepth` (16) counts every hop on a chain, across packages. Expansion is bounded by the existing `limits.steps` and `limits.nodes` (plan 041), whoever wrote the component. (Changed by Task 5: the bound counts all of the package's own components plus every imported component the template reaches, not only those reachable from one root. It is stricter only for own components no root reaches, and it needs no second walk.)
- **T.6 Runners.** The template path takes the libraries the code path already loads (`loadPlacement`'s `libraries`, the store's `load` answer): `templateRunner()`, the reference runners, the runner kit, the QuickJS runner, `createPreview`, `createAuthoring`, MCP `pack_draft` and `checkPackages`. The QuickJS runner extends its own copy of the walk (`packages/runner-quickjs/src/load.ts`); the backlog item "Share the library-graph walk…" has not landed. (Settled by Task 5: the QuickJS copy extended is `collect` in `packages/runner-quickjs/src/load.ts`, now exported and run for template packages too.)

---

## 6. D — Data-bound ephemeral surfaces (LF-54, Tasks 6 and 7)

- **D.1 Sources.** `ephemeralManifest({ …, sources? })` takes `Record<alias, { source, params }>`, the manifest `sources` shape: literal params or `{ from: "state", path }`. The ephemeral `params` and `context` schemas stay empty, so a binding `from` either of them fails the manifest check. `compileValidator` checks the manifest against the capabilities, so a source the capabilities lack is `unknown-name` at `/sources/<alias>/source` (`src/formats/manifest.ts:285`) and nothing is compiled.
- **D.2 The bound document.** A template node: `kind`, `key`, `props`, `children`, `when`, `bind`, intents, and the directives `$let`, `$if` and `$each`, with expressions over `data`, `state` and `context`. It has no `components` and no `$use`. The root is one node, the same top-level shape as element JSON. A `$use` is `invalid-document` at its pointer. A `sources` (or any other unknown) member is `invalid-document`, because the node schema is closed. A plain element JSON document still renders only through `renderElements`, unchanged: an object prop value with a `$`-key keeps its meaning there.
- **D.3 Render.** `renderBound(input, inputs: { data, state?, context? }, options: TemplateRenderOptions): Result<UiTree>` in `/sdk` (`src/sdk/elements.ts`, next to `renderElements`). It wraps the node as `{ format: "liveframe-template/1", root }` and calls `renderTemplate` with `params: {}` and `state` defaulting to the manifest's `initialState`. The manifest is the validator's. `checkInputs` validates `data` against each source's `result` schema before expansion (law 2). A failed or pending source follows the `sourceOutcome` rules. A `$path` into a source the manifest does not declare is `unknown-name` at that `$path`.
- **D.4 Host loop.** `bindSources(manifest, capabilities, { state })`, then the host's resolver as the viewer, then `renderBound`. The library resolves nothing. A handle a source answers (plan 051) is one more value of `data`.
- **D.5 Stream (Task 7).** `streamElements({ …, bound?: { data, state?, context? } })` reads a bound document with the same reader. Element nodes bind no names, so every open shell's expressions run in the root scope. A shell opens when its own fields are in, with its prop expressions evaluated. A directive node (`$let`, `$if`, `$each`) and everything under it waits until it closes, then expands through the compiled template engine and is emitted with `build.whole` (zero or more elements, like a fragment). `end()` returns what `renderBound` returns for the whole text. `data` is resolved once per stream; a host restarts the stream when the data changes.
- **D.6 Generators (Task 7).** `generateTemplateSchema(catalog, { manifest, capabilities, bound: true })` emits a schema whose top level is a bound node: no `components`, no `$use`, and `$path` enumerating `knownPaths` over the ephemeral manifest's `data`. `generateDigest(catalog, { capabilities, manifest, bound: true })` lists the `data` paths with their schemas and the expression grammar. `generateElementsSchema` is unchanged: element JSON carries no expressions. `liveframe gen --template-schema --bound --manifest … --capabilities …` and `--digest --bound`; MCP `generated_types` gains `bound`. No generator output holds a source value. **Amends Task 7**, which named `generateElementsSchema`.

---

## 7. E — Stream errors (LF-58, Task 8)

- **E.1 Shape.** `push(chunk): Result<{ readonly changed: boolean; readonly errors?: readonly LiveframeError[]; readonly lateMember?: string }>`. `errors` is present only when non-empty.
- **E.2 What is reported.** The errors of each node the stream itself checked and dropped in this chunk: conversion errors (`convertShell`, `convertElement`, collected with a `Reject` bounded by the budget left instead of `Reject(1)`) and build errors (`build.open`, `build.whole`, `build.close`: the new slice of the build's `errors`). A node under a dropped node is not checked, so `push` does not report it; `end()` does.
- **E.3 Pointer rule.** Each error carries the kind, the JSON pointer into the whole document and the `nodeId` that `renderElements` gives the same node. This holds because the stream runs the same conversion and build steps with the same pointers. References are resolved at the end, so `not-found` arrives only from `end()`.
- **E.4 Bound.** At most `maxErrors` (default 20) reported over the stream, then `addBoundMarker` once. Reporting never changes what is drawn. The build keeps its own bound and fails the stream when it stops, as today.
- **E.5 Policy.** `onInvalid?: "continue" | "stop"`, default `"continue"`. Under `"stop"`, the first push that reports errors returns `{ ok: false, errors }`, and so do every later push and `end()`, as for malformed JSON.
- **E.6 `end()` is unchanged.** Under `"continue"`, the stream's state machine is untouched. Reporting reads errors that `checked()` cleared and that the build already kept. A dirty stream still ends in `renderElements(reader.root)` (`src/sdk/stream.ts:754`). Proof: Task 8's differential over the elements corpus compares `end()` and the taken trees with reporting on and off, byte for byte.

---

## 8. P — Progressive references and fragments (LF-58, backlog item, Task 9)

- **P.1 When a referencing node draws.** A node that holds a `$ref` marker or a relation prop naming a node is drawn once, for each target, the target node has been accepted by the build, along with every ancestor of it that is not an ancestor of the referencing node, and the target is not gated (no `when` on it or an ancestor). For a backward reference this holds as soon as the node closes, because those ancestors closed before the node opened. A forward reference draws when that subtree of its anchor closes.
- **P.2 Resolution.** The build resolves an anchored `$ref` as soon as the anchor is registered and its node accepted, with the same byte accounting as `resolveReferences`. `resolveReferences` at the end checks only what is left (`not-found` at the same pointer as today).
- **P.3 Order.** A held node holds its later siblings in the same parent, so every patch stays an append (`streamPatch`). The `Placed.references` flag becomes the list of target ids the placed nodes still wait for, and `shell` stops refusing a shell that has references.
- **P.4 Dropped target.** A drawn referencing node whose target is later removed by an ancestor's failed close ends progressive drawing for the rest of the stream. Nothing more is drawn, `end()` gives the answer, and the dropped close's errors are reported (E.2). This is rare: an invalid container holding a referenced anchor.
- **P.5 Fragments.** A fragment under an element opens a transparent frame once its own fields (`key` only) are in. Its children go into the nearest opened element's drawn list under the fragment's id scope, as `emitFragment` emits them. A root fragment still draws at close, because only the whole fragment shows whether it is one root.
- **P.6 Late member.** It still ends progressive drawing (`late` → poisoned). The push that meets it returns `lateMember` set to the element's pointer, once.
- **P.7 Bracket matching** (the backlog item's second part) stays in the backlog unless Task 9's measured `stream-elements` ratio against `renderElements` exceeds 2.5× (within 20% of the 3× gate). Task 9 records the ratio either way.

---

## 9. Error kinds

No new kind. `undeclared-source` (in the plan) is `unknown-name`. Task 2's "`invalid-prop` or `unknown-name`" is `invalid-prop` for operand types and `invalid-document` for a reused name, the kinds `iterate` gives today.

## 10. Spec text

- **§7.6 operator list** (Task 2, 3, 4): add `$sort`, `$groupBy`, `$min`, `$max` (Collections and Numbers), `$lower` (Text), `$formatNumber` and `$formatDate` (a new Formatting group), each with its type and charge formula from §2–§4. **Rule 4 is not restated.** Add to "Rendering": "`$sort` uses a stable merge sort defined by the library, so its comparisons and steps are the same in every runtime."
- **§7.1 determinism** (Task 4): "Formatting operators read a locale record from `data`, never the runtime's locale data. Dates format in UTC or at an offset the template supplies."
- **§8 tree expressions** (Task 3): add `$lower` to the allow-list with K.2–K.3's rule.
- **§7.3 and §7.6 libraries** (Task 5): "A template package may export components and pin template libraries; a `$use` names `<libraryId>/<Component>`. Code and template libraries do not mix."
- **§7.2 bound surfaces and streams** (Tasks 6–9): D.1–D.5, E.1–E.6 and P.1–P.6 in short form. "The caller declares an ephemeral surface's sources; a document cannot." §13 generators: D.6.

## 11. Citation corrections (plan written against `547a649`; checked at `9bf6528`)

| Plan citation | Now |
| --- | --- |
| `operators.ts:224-238` (`$sum`) | `:257-271` |
| `operators.ts:116-133` (`$contains`) | `:131-153` |
| `operators.ts:51-62` (`Eager`), `:72` (`EAGER`) | `:65-76`, `:86` |
| `operators.ts:208-223` (`$round`) | `:241-256` |
| `types.ts:9-16` (`EXPR_LIMITS`) | unchanged |
| `types.ts:45-54`, `:50-54` (`tick`, `charge`, "one step per 64 units") | `:67-75`; plan 041 replaced the rate with the `RATE` table `:19-38` |
| `forms.ts:387-468` (`iterate`) | `:389-477` |
| `validate/bindings.ts:14-21`, `:27`, `:14-27` | unchanged |
| `surface/bindings.ts:14` (fuel) | `:15`; `:77-81` unchanged |
| `template/document.ts:100-106` (`TEMPLATE_LIMITS`) | `:113-120` |
| `pack/pack.ts:77-88` | `:77-111` (template seal `:89`); `:37-105` → `:37-111` |
| `pack/verify.ts:87-129` | `:93-135` |
| `formats/manifest.ts:420-422` (undeclared source) | `:454` (`bindSources`), `:285` (install check) |
| `formats/manifest.ts:404-430` (`bindSources`) | `:427-470` |
| `template/render.ts:498-533` | `:511-589` (`compile`, `expand`, `renderTemplate`) |
| `sdk/elements.ts:294`, `:267-298` | `:298`, `:268-302` |
| `stream.ts:546` (`Reject(1)`) | `:567` |
| `stream.ts:555-556` (open fails) | `:640-643` |
| `stream.ts:603-608`, `:632-638` (`build.open`, `build.whole`) | `:638-639`, `:664-670` |
| `stream.ts:613-615` (late member) | `:650-652` |
| `stream.ts:641-652` (references held) | `:676-688` |
| `stream.ts:657-662` (`checked`) | `:694-700` |
| `stream.ts:693-698` (`end`) | `:613-618`, `conclude` `:750-755` |
| `stream.ts:542-699`, `:121-521`, `:701-717` | `:563-757`, `:140-540`, `:820-833` |
| `render.ts:135` (`Placed`), `:135-220`, `:137-163`, `:163-220` | `:139`, `:139-306`, `:144-176`, `:184-306` |
| `render.ts:281`, `:476-490`, `:418-490` (reference list, resolution) | `:327`, `:677-705`, `:1237-1265` |
| `gen.ts:539`, `:1010`, `:1457` (the three generators) | `:736`, `:1222`, `:1749` |
| `gen.ts:645-703` (`operatorOperands`), `:493-519` (`treeExpressionDefs`), `:1384-1414` (`digestExpressions`), `:729-746` (`knownPaths`) | `:845`, `:683`, `:1638`, `:929` |
| `gen.ts:539-614`, `:1010-1130` | from `:736`, from `:1222` |
| `docs/templates.md:158-167`, `:169-171`, `:181-186` | table `:159-168`, determinism `:178-180`, compile cache `:204-208` |
| `docs/spec.md:1098`, `:1129` (§7.6 rule 4, Rendering) | `:1262`, `:1295` |
| `docs/adopters-0.3.md:35` (W6a) | `:43` (`:35` is W2a) |

## 12. Limits

| Limit | Value | Where |
| --- | --- | --- |
| Sort comparisons | ≤ `n·⌈log₂ n⌉`, charged up front | A.3 |
| Group and sort results | `MAX_ITEMS` 65,536 | A.1, A.4 |
| `$lower` output | `MAX_STRING`, at most 2 × input | K.4 |
| Number magnitude | `< 1e21`; fraction 0–6 | N.4–N.5 |
| Date years; offset | 0001–9999; −840..840 minutes | N.6–N.7 |
| Locale record | the N.8 schema bounds (< 8 KiB) | N.8 |
| Components per package and reachable from one root | 64 | T.5 |
| `$use` hops across packages | 16 | T.5 |
| Library graph | 32 packages, depth 4 | T.3 |
| Streamed errors reported | `maxErrors` (20) + marker | E.4 |

## 13. Security (law table)

| Item | Law | Rejection that holds it |
| --- | --- | --- |
| A, K, N operators | §7.6 rule 4 (counted work, no function values, closed table) | `hostile_*_hit_limit_exceeded` per operator: outcome and steps, never elapsed time |
| K in trees | 1 (no author code in the browser): `$lower` is data under `TREE_EXPRESSION` | `tree_with_lower_is_rejected_by_the_0_4_validator_shape`; fuel 256 unchanged |
| N records | 2: a record is source data, validated by the source's `result` schema before expansion; closed enums, no pattern, no markup | `locale_record_is_validated_and_bounded`; `format_operators_never_reach_intl` |
| T libraries | content addressing: a swapped library fails `hash-mismatch` before expansion; a component sees only its params | `swapped_template_library_is_hash_mismatch_before_expansion`; `template_library_graph_limits_are_enforced` |
| D sources | 4: the caller declares sources and the host resolves them as the viewer. **A document cannot widen its own sources**: there is no field, and the node schema is closed | `document_cannot_declare_or_widen_sources`; `document_reading_an_undeclared_source_is_refused` |
| D data | 2: `checkInputs` validates `data` against each source schema | `bound_data_is_checked_against_the_source_schema_before_expansion` |
| D generators | the model sees schemas and paths, never rows | `generators_emit_the_bound_form_and_no_row_values` |
| E reporting | 2: a dropped node is never drawn; errors carry no more input than `renderElements`' do | `end_result_is_unchanged_by_reporting` |
| P references | 2: a node draws only when every target is in the same tree and ungated | `every_streamed_tree_validates_with_references_and_fragments` |

## 14. Benches each task adds

Task 2: `bench/template.bench.ts` rows for the §2 worst renders. Task 3: none new (`bench/validator.bench.ts` and the selection bench must not regress). Task 4: one formatted-table row in `bench/template.bench.ts`. Task 5: a template-library row in `bench/pack-libraries.bench.ts`. Task 6: a bound-surface row in `bench/template.bench.ts`. Tasks 7 and 9: rows in `bench/stream-e2e.bench.ts` (bound, reference-heavy and fragment-heavy). No new bench file.

## 15. Out of scope

Currency, compact and unit number styles; plurals and messages (the host's, `docs/localisation.md`); IANA time zones; `$count`; components and `$use` in bound documents; strings in `$min`/`$max`; recovering a shell after a late member; bracket matching unless P.7's margin is met.

## 16. Sources

- ECMA-262, 16th edition (ES2025): `String.prototype.toLowerCase` (locale-insensitive Unicode default case conversion, including `SpecialCasing.txt`), `Number.prototype.toFixed` (exact decimal, tie to the larger `n`), and `Array.prototype.sort` (implementation-defined algorithm).
- ECMA-402, 12th edition (2025): locale data and formatting output are implementation-dependent (the reason `Intl` is not used).
- Unicode Character Encoding Stability Policies (unicode.org/policies/stability_policy.html, read 2026-12-12): Case Pair Stability (Unicode 5.0+). Identity Stability allows case mappings to change, and Case Folding Stability does not cover lowercasing.
- `plans/evidence/041-template-cost.md` (the rate model and the 50 ms gate); `plans/evidence/053-layout-and-customization-design.md` question 8 (`unknown-name` for an undeclared source).
- `plans/evidence/054-template-data-stream-cost.ts` and `plans/evidence/054-template-data-stream-probe.js` (the measurements above).
