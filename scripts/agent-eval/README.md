# Agent evaluation harness

Repository tooling for LF-60 (plan 055 Tasks 11–12, design `E.1`–`E.2`). It measures how often a model writes a
valid surface on each authoring path. It is not published, and nothing under `src/` imports it.

## What it runs

- `tasks/*.json`: nine tasks, one per authoring path (`elements`, `template`, `tsx`) and size (`small`, `medium`,
  `large`), against the starter catalog and the demo host's capabilities. Each task has a brief, the context an
  agent gets from Liveframe (`index`, `digest`, `{ "kinds": [...] }`, `elementsSchema`, `templateSchema`, `types`),
  a manifest and scenarios for template and TSX tasks, and structural assertions on the rendered tree. `kinds`
  counts are exact, so a valid but empty answer fails.
- `references/<task>.txt`: a reference answer per task. Only the offline `scripted` adapter reads them. They prove
  every task can be solved. Never send them to a model.
- `run.ts`: for each task it sends the brief and context, then checks the answer with the library.
  Element JSON goes through `checkElements`. Templates and TSX go through `packDraft` and `renderScenarios`. Then the
  assertions run. Rejections go back to the model as the next turn, at most 20 errors, each with its `kind`,
  `pointer`, `message` and, when the library gives them, `expected` and `debug`, as an MCP agent receives them. The
  report counts errors by kind only. The loop stops at success or
  after 4 turns, and an answer over 256 KiB counts as a failed turn. TSX answers run only under `isolatedRunner()`
  (`quickjsRunner()`), because their author is a model.
- `report.ts`: one row per `(family, model, path, size, mode)`. Each row has first-pass validity, final validity,
  repair turns, input and output tokens, and errors by kind. It is written as JSON (`version: 1`) and as Markdown.
- `compare.ts`: compares a report with the previous release's and lists every `(family, path, size, mode)` whose
  first-pass validity rate fell, plus any row found in only one report. Rows are matched without the model id, so a
  newer model of the same family is still compared. It refuses a report without `version: 1`.
- `strict-check.ts`: plan 055 Task 7's one-shot check that a provider accepts the strict schemas.

## Running it

```bash
# Offline, no keys: the reference answers through the whole loop. `bun run check` runs the same thing as a test.
bun run eval:agents -- --adapters scripted

# A real run. Keys come only from the environment. Name the model: there is no default.
ANTHROPIC_API_KEY=… OPENAI_API_KEY=… bun run eval:agents -- --adapters anthropic,openai \
  --anthropic-model <id> --openai-model <id> --mode both --out <report.json>

# The same run through the operator's installed CLIs, on their own login (no key passes through the harness).
bun run eval:agents -- --adapters claude-cli,codex-cli \
  --anthropic-model <id> --openai-model <id> --mode both --out <report.json>
```

`claude-cli` runs `claude -p` with its system prompt replaced and no tools, settings or MCP servers; a schema goes
to `--json-schema`. `codex-cli` runs `codex exec` read-only and ephemeral; a schema goes to `--output-schema`, and a
call that runs a command fails the turn. Both run in an empty scratch directory and are stateless: the turns so far
are written into one prompt. Their token counts include each CLI's own prompt (Codex's adds about 16k input tokens
a call), so compare tokens only between runs of the same adapter.

Compare a release's report with the last one (plan 056's readiness review includes the list):

```bash
bun scripts/agent-eval/compare.ts plans/evidence/055-agent-eval.json <next-release-report>.json
```

Options: `--mode ordinary|strict|both` (strict sends Task 7's strict schema as the structured-output format; TSX
tasks run only in ordinary mode), `--tasks <id,id>`, `--max-turns <1-4>`, `--out <report.json>` (default
`evidence/agent-eval/report.json`; the Markdown is written beside it), `--transcripts <dir>` (default
`evidence/agent-eval/`). `ANTHROPIC_MODEL` and `OPENAI_MODEL` may stand in for the model flags.

Keys are never written to a report, a transcript or a log. An adapter failure counts as `adapter-failed`, and its
message is not recorded. Transcripts hold the prompts and answers and stay local under the git-ignored `/evidence/`.
Neither `bun run check` nor CI ever starts a real run.

## Provider references (looked up 2026-12-16)

Looked up with `bunx ctx7@latest` (`/websites/platform_claude_en_api`, `/websites/developers_openai_api`):

- **Anthropic Claude**: `POST https://api.anthropic.com/v1/messages` with the headers `x-api-key` and
  `anthropic-version: 2023-06-01`, and the body `{ model, max_tokens, messages }`. Structured output is
  `output_config.format: { type: "json_schema", schema }`. The answer is the `text` blocks of `content`, and usage
  is `usage.input_tokens` and `usage.output_tokens`.
- **OpenAI**: `POST https://api.openai.com/v1/responses` with `Authorization: Bearer`, and the body
  `{ model, input, max_output_tokens }`. Structured output is
  `text.format: { type: "json_schema", name, strict: true, schema }`. Strict mode accepts only a subset of JSON
  Schema. The answer is the `output_text` parts of the `message` items in `output`, and usage is
  `usage.input_tokens` and `usage.output_tokens`.

Model ids are not written here from memory. Each run names its models, and the report records them. Task 12
confirms current ids before the recorded run.
