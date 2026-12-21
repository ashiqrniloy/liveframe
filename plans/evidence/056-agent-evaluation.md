# Agent evaluation, 0.5.0 release

Run 2026-12-21 on checkout `b9ec40b` plus Task 7’s uncommitted acceptance-script changes; the evaluation harness (`scripts/agent-eval/`) is unchanged from plan 055. Command:

```sh
bun run eval:agents -- --adapters claude-cli,codex-cli --anthropic-model claude-haiku-5-5 --openai-model gpt-6-luna --mode both --out plans/evidence/056-agent-eval.json
```

Models: `claude-haiku-5-5` (anthropic) through `claude-cli` (Claude Code 2.1.353) and `gpt-6-luna` (openai) through `codex-cli` (codex-cli 0.179.0), on the operator’s own logins. No API key was present in the environment (`ANTHROPIC_API_KEY` and `OPENAI_API_KEY` both unset) and no API spend was made. The report is `plans/evidence/056-agent-eval.json`.

Model ids were confirmed current on 2026-12-21 with `bunx ctx7@latest docs` (the Context7 IDs found by `ctx7 library`):
- Anthropic Claude, `/websites/platform_claude_en`, source `https://platform.claude.com/docs/en/about-claude/model-deprecations`: `claude-haiku-5-5` is Active, tentative retirement not sooner than 2027-10-07; the release-note/system-prompt pages also list it as the current Haiku model. No replacement needed.
- OpenAI API, `/websites/developers_openai_api`, source `https://developers.openai.com/api/docs/deprecations`: `gpt-6-luna` is the current replacement for the deprecated `gpt-5.4-nano`, deprecated 2026-10-01 with shutdown 2027-04-01; the API docs show current examples using it. No replacement needed.

## Comparison with plan 055

`bun scripts/agent-eval/compare.ts plans/evidence/055-agent-eval.json plans/evidence/056-agent-eval.json` lists two first-pass validity falls (same table):

| Family | Mode | Path | Size | Before | After |
| --- | --- | --- | --- | --- | --- |
| anthropic | ordinary | template | medium | 1/1 (`claude-haiku-5-5`) | 0/1 (`claude-haiku-5-5`) |
| openai | ordinary | template | medium | 1/1 (`gpt-6-luna`) | 0/1 (`gpt-6-luna`) |

No rows appear in only one report. Every other cell kept its first-pass rate or improved.

## Per path, size and model beside plan 055

Figures are `first-pass/final valid; repair turns; input/output tokens; errors by kind` (the table columns separate them). Plan 055’s 2026-12-16 run is the baseline; its harness fed no `expected` or `debug` hints (fixed in plan 055 Task 12a), so some improvement is the fuller feedback, not only the checkout.

### claude-haiku-5-5 (anthropic)

| Mode | Path | Size | 055 first→final | 056 first→final | 055 repairs | 056 repairs | 055 in/out | 056 in/out | 055 errors | 056 errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ordinary | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 5191/77 | 5242/77 | none | none |
| ordinary | elements | medium | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 5634/411 | 5687/388 | none | none |
| ordinary | elements | large | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 11535/766 | 11586/799 | none | none |
| ordinary | template | small | 0/1 → 0/1 | 0/1 → 0/1 | 3 | 3 | 22957/2087 | 23199/3571 | invalid-document 3, parse 1 | assertion 3, invalid-prop 1 |
| ordinary | template | medium | 1/1 → 1/1 | **0/1 → 1/1** | 0 | 1 | 58920/843 | 118297/967 | none | invalid-document 1 |
| ordinary | template | large | 0/1 → 1/1 | 0/1 → 1/1 | 2 | 1 | 197572/14080 | 130972/8392 | assertion 6, parse 1 | unknown-name 4 |
| ordinary | tsx | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 31372/508 | 31424/396 | none | none |
| ordinary | tsx | medium | 0/1 → 1/1 | 1/1 → 1/1 | 1 | 0 | 71033/1734 | 35401/1154 | render-failed 1 | none |
| ordinary | tsx | large | 0/1 → 1/1 | 0/1 → 1/1 | 3 | 1 | 172274/4336 | 85279/2151 | limit-exceeded 1, render-failed 2 | render-failed 1 |
| strict | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 7851/386 | 7860/626 | none | none |
| strict | elements | medium | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 29561/4296 | 27578/4153 | missing-key 2 | missing-key 2 |
| strict | elements | large | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 49542/9183 | 30556/7027 | missing-key 4 | missing-key 4 |
| strict | template | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 8114/832 | 8122/634 | none | none |
| strict | template | medium | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 61934/2306 | 192242/3491 | none | none |
| strict | template | large | 0/1 → 1/1 | 0/1 → 1/1 | 2 | 2 | 282630/39887 | 473588/59081 | invalid-prop 1, missing-key 1 | invalid-prop 2, missing-key 1 |

### gpt-6-luna (openai)

| Mode | Path | Size | 055 first→final | 056 first→final | 055 repairs | 056 repairs | 055 in/out | 056 in/out | 055 errors | 056 errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ordinary | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 19262/49 | 19219/49 | none | none |
| ordinary | elements | medium | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 19560/205 | 19519/205 | none | none |
| ordinary | elements | large | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 46997/752 | 46943/752 | missing-key 4 | missing-key 4 |
| ordinary | template | small | 0/1 → 1/1 | 0/1 → 1/1 | 3 | 1 | 78278/218 | 38838/106 | assertion 2, invalid-document 1 | assertion 1 |
| ordinary | template | medium | 1/1 → 1/1 | **0/1 → 1/1** | 0 | 1 | 54449/124 | 109026/257 | none | invalid-document 1 |
| ordinary | template | large | 0/1 → 0/1 | 0/1 → 0/1 | 3 | 3 | 236809/1776 | 236153/1838 | invalid-prop 2, unknown-name 19 | invalid-document 1, invalid-prop 4 |
| ordinary | tsx | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 31195/94 | 31150/94 | none | none |
| ordinary | tsx | medium | 0/1 → 0/1 | 0/1 → 1/1 | 3 | 1 | 137322/592 | 68216/305 | render-failed 4 | render-failed 1 |
| ordinary | tsx | large | 0/1 → 0/1 | 0/1 → 1/1 | 3 | 2 | 155117/950 | 116144/696 | render-failed 4 | render-failed 2 |
| strict | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 20274/164 | 20233/120 | none | none |
| strict | elements | medium | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 41337/1081 | 41677/1091 | missing-key 2 | missing-key 2 |
| strict | elements | large | 0/1 → 0/1 | 0/1 → 1/1 | 3 | 1 | 104024/4113 | 49628/2141 | invalid-prop 1, missing-key 16 | missing-key 4 |
| strict | template | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 20418/134 | 20379/134 | none | none |
| strict | template | medium | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 55600/302 | 55555/302 | none | none |
| strict | template | large | 0/1 → 0/1 | 0/1 → 0/1 | 3 | 3 | 242092/2906 | 241942/2953 | invalid-document 1, invalid-prop 1, missing-key 1, unknown-name 20 | invalid-document 2, invalid-prop 3 |

## Totals

| Model | Ordinary first pass (055 → 056) | Ordinary final (055 → 056) | Strict first pass (055 → 056) | Strict final (055 → 056) |
| --- | --- | --- | --- | --- |
| `claude-haiku-5-5` | 5/9 → 5/9 | 8/9 → 8/9 | 3/6 → 3/6 | 6/6 → 6/6 |
| `gpt-6-luna` | 4/9 → 3/9 | 6/9 → 8/9 | 3/6 → 3/6 | 4/6 → 5/6 |

Every cell is one run (`tasks: 1`); a single 0/1 is a baseline, not a measured rate, as plan 055’s report says. Input tokens include each CLI’s own prompt (Codex adds about 16k per call), so compare tokens only within an adapter between runs.

## Findings for plan 056 Task 10

1. **First-pass validity fell in two cells, both ordinary template/medium.** `claude-haiku-5-5` fell from 1/1 to 0/1 (repaired to 1/1 in 1 repair; `invalid-document 1`); `gpt-6-luna` fell from 1/1 to 0/1 (repaired to 1/1 in 1 repair; `invalid-document 1`). The compare output lists both. No other cell fell; one cell improved first-pass validity (anthropic ordinary tsx/medium, 0→1). This is one run per cell on two fixed model ids, so the owner decides whether it is noise or a regression; it is carried into Task 10’s readiness review per the gate decision.
2. **Totals: final validity rose for `gpt-6-luna` (ordinary 6/9 → 8/9, strict 4/6 → 5/6); `claude-haiku-5-5` stayed level (ordinary 5/9 first, 8/9 final; strict 3/6, 6/6).** `gpt-6-luna`’s ordinary first pass fell 4/9 → 3/9. Strict-mode template/large and ordinary template/large remain the weak cells for both families, as in 055. The runs are one-sample comparisons and not release thresholds.
3. **Evidence hygiene.** No prompt, answer, key or transcript is in the committed report or this record. The raw transcripts stay local under the git-ignored `evidence/agent-eval/transcripts-2026-12-21-b9ec40b.jsonl`, and `056-agent-eval.json` was scanned for key prefixes before saving.
