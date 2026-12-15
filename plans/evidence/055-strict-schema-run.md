# 055 Strict structured-output schema rules, measurements and provider run

Evidence for plan 055 Task 7 (LF-59; backlog "Make the template structured-output schema usable in strict modes").

## 1. Looked-up provider rules (2026-12-15)

Looked up before implementation via Context7 (`find-docs`) against current official provider documentation. No limit or keyword rule below is taken from memory.

### OpenAI Structured Outputs

- **Source:** `https://developers.openai.com/api/docs/guides/structured-outputs` (Context7 `/websites/developers_openai_api`, checked 2026-12-15)
- **API:** `POST https://api.openai.com/v1/responses` with `text.format: { type: "json_schema", name, strict: true, schema }`
- **Root requirement:** Root schema MUST have `type: "object"` (top-level `anyOf` is rejected with HTTP 400 `invalid_json_schema`).
- **Closed, all-required objects:** Every object schema MUST set `additionalProperties: false` and list every key in `properties` inside `required`.
- **Supported types and keywords:** `string`, `number`, `integer`, `boolean`, `object`, `array`, `null`, `enum` (with explicit `type`), `anyOf`, `$defs`/`$ref`.
- **Unsupported keywords:** `oneOf`, `allOf`, `not`, `const` (use single-element `enum` with explicit `type`), `dependentRequired`, `dependentSchemas`, `if`, `then`, `else`, `$schema`, `$id`, and (for fine-tuned models and cross-provider compatibility) `minLength`, `maxLength`, `pattern`, `format`, `minimum`, `maximum`, `multipleOf`, `patternProperties`, `minItems`, `maxItems`.
- **Published numeric limits:**
  - **Object properties:** at most **5,000** object properties total across the schema.
  - **Nesting depth:** at most **10** levels of nesting.
  - **Enum values:** at most **1,000** enum values across all enum properties; for a single string enum property with >250 values, total string length cannot exceed **15,000** characters.
  - **Total string size:** combined character count of all property names, definition names, enum values and `const` values cannot exceed **120,000** characters.

### Anthropic Claude Structured Outputs

- **Source:** `https://platform.claude.com/docs/en/build-with-claude/structured-outputs` (Context7 `/websites/platform_claude_en`, checked 2026-12-15)
- **API:** `POST https://api.anthropic.com/v1/messages` with `output_config: { format: { type: "json_schema", schema } }`
- **Supported types and keywords:** `object`, `array`, `string`, `integer`, `number`, `boolean`, `null`, `enum`, `const` (primitives only), `anyOf`, `allOf` (restricted), `$ref`, `$defs`, `definitions`, `default`, `required`, `additionalProperties: false`, string `format` (10 formats), `minItems` (`0` or `1` only).
- **Unsupported keywords and features:** **recursive schemas**, `oneOf` (use `anyOf`), `not`, `anyOf` mixed with `type`/`properties`, conflicting/complex `allOf`, complex values in `enum`, external `$ref`, numeric constraints (`minimum`, `maximum`, `multipleOf`), string constraints (`minLength`, `maxLength`), array constraints beyond `minItems` 0/1, `additionalProperties` other than `false`.
- **Published numeric limits:**
  - **Strict tools per request:** 20.
  - **Optional parameters:** at most **24** total optional parameters across all strict schemas (requiring every property keeps this at 0).
  - **Parameters with union types:** at most **16** parameters using `anyOf` or type arrays (`["string", "null"]`) across all strict schemas.
  - **Internal complexity limit & timeout:** grammar compilation ceiling ("The compiled grammar is too large") and 180-second compilation timeout.

### Live findings and cross-provider design (amended 2026-12-15)

Initial live tests against **Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`)** proved that per-kind discriminated-union unrolling (`25–38 kinds × depth` and 45 separate operator branches) hits Anthropic's compiled-grammar ceiling (`400: "The compiled grammar is too large"`) even at `depth=1` (`req_011Ci35WdFtRD7PzE2jWFX5r`, `req_011Ci35WfNPSzJsuKo581J9u`, `req_011Ci35XqrSxDYc4KqjRYmtw`, `req_011Ci35Xsg5uiR7wjERaE6K3`).

With owner approval on 2026-12-15 (amending `decision-logs/2026-12-14-0908-agent-editing-context-and-live-preview-for-0-5-0.md` §7), strict mode uses a **cross-provider flat node-table + uniform-operator schema**:
- **Flat adjacency list (`nodes: [{ id, parent, kind, variant, props, style, events, attrs/directives }]`):** arbitrary tree depth with one shared `node` definition (`parent: ""` is the root; `parent: "@ComponentName"` is a template component root).
- **Enum-constrained entry arrays:** `kind`, `variant`, prop names, style names, event names, intent types and all 45 template operators (`{ $op, args }`) are closed `enum`s with explicit `type: "string"`. Omitted props are absent from `props[]`, while explicit `null` on a nullable prop is `{ key, value: null }`.
- **Bounded value/expression nesting (`depth` 1..12, default `2` elements / `3` templates):** `val_0..val_<depth>` / `expr_0..expr_<depth>` are acyclic; outputs exceeding either provider's published limits (including Anthropic's 16 union-typed properties or OpenAI's 5,000 properties / 1,000 enum values / 120,000 string chars / 10 nesting levels) throw `LiveframeFailure` (`limit-exceeded` at `/depth`).
- **Normalisers:** `normalizeStrictElements` and `normalizeStrictTemplate` reconstruct the ordinary nested document while keeping `renderElements`, `renderBound` and `validateTemplate` as the sole validation authority (law 2).

## 2. Starter catalog size and limit measurements (`starter.ui@1`, depths 1–12)

Measured on `packages/starter/src/catalog.json` (38 kinds, 124 props, 5 optional nullable props). Static nesting depth is **3** at every depth `1..12` (within OpenAI's 10-level limit), total string chars < 3,000 (within 120,000).

| Depth | Elements bytes (compact) | Elements props | Elements enums | Elements unions | Template bytes (compact) | Template props | Template enums | Template unions |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 8,846 (4,141) | 27 | 161 | 6 | 11,113 (5,214) | 34 | 224 | 5 |
| 2 *(el default)* | 9,909 (4,550) | 30 | 161 | 7 | 11,774 (5,480) | 36 | 224 | 5 |
| 3 *(tmpl default)* | 10,972 (4,959) | 33 | 161 | 8 | 12,435 (5,746) | 38 | 224 | 5 |
| 4 | 12,035 (5,368) | 36 | 161 | 9 | 13,096 (6,012) | 40 | 224 | 5 |
| 5 | 13,098 (5,777) | 39 | 161 | 10 | 13,757 (6,278) | 42 | 224 | 5 |
| 6 | 14,161 (6,186) | 42 | 161 | 11 | 14,418 (6,544) | 44 | 224 | 5 |
| 7 | 15,224 (6,595) | 45 | 161 | 12 | 15,079 (6,810) | 46 | 224 | 5 |
| 8 | 16,287 (7,004) | 48 | 161 | 13 | 15,740 (7,076) | 48 | 224 | 5 |
| 9 | 17,350 (7,413) | 51 | 161 | 14 | 16,401 (7,342) | 50 | 224 | 5 |
| 10 | 18,418 (7,827) | 54 | 161 | 15 | 17,067 (7,613) | 52 | 224 | 5 |
| 11 | 19,484 (8,239) | 57 | 161 | 16 | 17,730 (7,881) | 54 | 224 | 5 |
| 12 | **Refused** (`limit-exceeded` at `/depth`: 17 unions > 16) | — | — | 17 | 18,393 (8,149) | 56 | 224 | 5 |

Live Anthropic `claude-haiku-5-5` probes on `starter.ui@1` also confirmed that depths `1..3` fit inside Anthropic's internal compiled-grammar ceiling (`HTTP 200 OK`), while `depth >= 4` on `starter.ui@1` exceeds Anthropic's internal grammar ceiling (`400`) while remaining valid for OpenAI Structured Outputs.

## 3. Recorded live provider run (2026-12-15)

- **Provider:** Anthropic Claude Messages API (`POST https://api.anthropic.com/v1/messages`, `output_config.format.type = "json_schema"`)
- **Model:** `claude-haiku-5-5` (Claude Haiku 5.5)
- **Regeneration script:** `scripts/agent-eval/strict-check.ts`

```sh
ANTHROPIC_API_KEY=... bun --conditions liveframe:source scripts/agent-eval/strict-check.ts --provider anthropic --model claude-haiku-5-5 --catalog proof
ANTHROPIC_API_KEY=... bun --conditions liveframe:source scripts/agent-eval/strict-check.ts --provider anthropic --model claude-haiku-5-5 --catalog starter
```

| Catalog | Schema | Depth | Schema bytes | HTTP status | Request ID | Accepted | Normalized & validated |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| `proof.ui@1` (25 kinds) | Elements (`--elements-schema --strict`) | 2 | 8,744 | **200** | `req_011Ci36mgfovwnHctfCSBQMK` | Yes | Yes (`renderElements` ok) |
| `proof.ui@1` (25 kinds, 45 ops) | Template (`--template-schema --strict`) | 3 | 11,586 | **200** | `req_011Ci36mpcnrjgXRgcy4XsQx` | Yes | Yes (`validateTemplate` ok) |
| `starter.ui@1` (38 kinds) | Elements (`--elements-schema --strict`) | 2 | 9,909 | **200** | `req_011Ci36jdjPcp9oypBJxop12` | Yes | Yes (`renderElements` ok) |
| `starter.ui@1` (38 kinds, 45 ops) | Template (`--template-schema --strict`) | 3 | 12,751 | **200** | `req_011Ci36k3cadcdJS6Nyt9Qef` | Yes | Yes (`validateTemplate` ok) |
