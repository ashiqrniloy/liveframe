# Agent evaluation, 0.6.0 release

Run 2026-12-27 on checkout `7204c69` (same shipped source as `f7f14ed`); the evaluation harness (`scripts/agent-eval/`) is unchanged from plan 055. Command:

```sh
bun run eval:agents -- --adapters claude-cli,codex-cli --anthropic-model claude-haiku-5-5 --openai-model gpt-6-luna --mode both --out plans/evidence/060-agent-eval.json
```

Models: `claude-haiku-5-5` (anthropic) through `claude-cli` (Claude Code 2.1.358) and `gpt-6-luna` (openai) through `codex-cli` (codex-cli 0.180.0), on the operator's own logins. No API key was present in the environment (`ANTHROPIC_API_KEY` and `OPENAI_API_KEY` both unset) and no API spend was made. The report is `plans/evidence/060-agent-eval.json`.

Model ids were confirmed current on 2026-12-27 with `bunx ctx7@latest docs`:
- Anthropic Claude, `/websites/platform_claude_en`, source `https://platform.claude.com/docs/en/about-claude/model-deprecations`: `claude-haiku-5-5` is Active, tentative retirement not sooner than 2027-10-07. No replacement needed.
- OpenAI API, `/websites/developers_openai_api`, source `https://developers.openai.com/api/docs/deprecations`: `gpt-6-luna` is Active and listed as the recommended replacement for deprecated GPT-4 series models. No replacement needed.

## Comparison with 0.5.0 (`056-agent-eval.json`)

`bun scripts/agent-eval/compare.ts plans/evidence/056-agent-eval.json plans/evidence/060-agent-eval.json` output:

## First-pass validity falls

| Family | Mode | Path | Size | Before | After |
| --- | --- | --- | --- | --- | --- |
| anthropic | ordinary | tsx | medium | 1/1 (`claude-haiku-5-5`) | 0/1 (`claude-haiku-5-5`) |
| anthropic | strict | template | small | 1/1 (`claude-haiku-5-5`) | 0/1 (`claude-haiku-5-5`) |
| anthropic | strict | template | medium | 1/1 (`claude-haiku-5-5`) | 0/1 (`claude-haiku-5-5`) |
| openai | ordinary | elements | small | 1/1 (`gpt-6-luna`) | 0/1 (`gpt-6-luna`) |
| openai | strict | template | medium | 1/1 (`gpt-6-luna`) | 0/1 (`gpt-6-luna`) |

No rows appear in only one report. Two cells improved first-pass validity for `gpt-6-luna` (`ordinary/template/medium` 0/1 → 1/1; `strict/elements/medium` 0/1 → 1/1).

## Per path, size and model beside 0.5.0

### claude-haiku-5-5 (anthropic)

| Mode | Path | Size | 056 first→final | 060 first→final | 056 repairs | 060 repairs | 056 in/out | 060 in/out | 056 errors | 060 errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ordinary | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 5242/77 | 5296/77 | none | none |
| ordinary | elements | medium | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 5687/388 | 5738/541 | none | none |
| ordinary | elements | large | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 11586/799 | 11640/1272 | none | none |
| ordinary | template | small | 0/1 → 0/1 | 0/1 → 1/1 | 3 | 1 | 23199/3571 | 11473/752 | assertion 3, invalid-prop 1 | invalid-document 1 |
| ordinary | template | medium | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 118297/967 | 118404/1493 | invalid-document 1 | invalid-document 1 |
| ordinary | template | large | 0/1 → 1/1 | 0/1 → 0/1 | 1 | 3 | 130972/8392 | 265119/14186 | unknown-name 4 | missing-key 1, parse 3 |
| ordinary | tsx | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 31424/396 | 31477/168 | none | none |
| ordinary | tsx | medium | 1/1 → 1/1 | **0/1 → 1/1** | 0 | 1 | 35401/1154 | 71287/1588 | none | render-failed 1 |
| ordinary | tsx | large | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 3 | 85279/2151 | 172751/3979 | render-failed 1 | limit-exceeded 2, render-failed 1 |
| strict | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 7860/626 | 7911/530 | none | none |
| strict | elements | medium | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 27578/4153 | 17869/3789 | missing-key 2 | missing-key 2 |
| strict | elements | large | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 30556/7027 | 30680/7313 | missing-key 4 | missing-key 4 |
| strict | template | small | 1/1 → 1/1 | **0/1 → 0/1** | 0 | 3 | 8122/634 | 45102/7193 | none | assertion 9, invalid-document 1, unknown-name 1 |
| strict | template | medium | 1/1 → 1/1 | **0/1 → 1/1** | 0 | 1 | 192242/3491 | 189384/4788 | none | invalid-document 1, missing-key 1 |
| strict | template | large | 0/1 → 1/1 | 0/1 → 1/1 | 2 | 3 | 473588/59081 | 284696/74991 | invalid-prop 2, missing-key 1 | invalid-prop 5, missing-key 1, unknown-name 8 |

### gpt-6-luna (openai)

| Mode | Path | Size | 056 first→final | 060 first→final | 056 repairs | 060 repairs | 056 in/out | 060 in/out | 056 errors | 060 errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ordinary | elements | small | 1/1 → 1/1 | **0/1 → 1/1** | 0 | 1 | 19219/49 | 38925/90 | none | invalid-prop 1 |
| ordinary | elements | medium | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 19519/205 | 19712/205 | none | none |
| ordinary | elements | large | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 46943/752 | 47325/752 | missing-key 4 | missing-key 4 |
| ordinary | template | small | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 38838/106 | 39375/109 | assertion 1 | invalid-document 1 |
| ordinary | template | medium | 0/1 → 1/1 | 1/1 → 1/1 | 1 | 0 | 109026/257 | 54597/124 | invalid-document 1 | none |
| ordinary | template | large | 0/1 → 0/1 | 0/1 → 0/1 | 3 | 3 | 236153/1838 | 236204/1684 | invalid-document 1, invalid-prop 4 | parse 4 |
| ordinary | tsx | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 31150/94 | 31349/94 | none | none |
| ordinary | tsx | medium | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 68216/305 | 68602/301 | render-failed 1 | render-failed 1 |
| ordinary | tsx | large | 0/1 → 1/1 | 0/1 → 1/1 | 2 | 2 | 116144/696 | 116727/696 | render-failed 2 | render-failed 2 |
| strict | elements | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 20233/120 | 20426/120 | none | none |
| strict | elements | medium | 0/1 → 1/1 | 1/1 → 1/1 | 1 | 0 | 41677/1091 | 20728/557 | missing-key 2 | none |
| strict | elements | large | 0/1 → 1/1 | 0/1 → 1/1 | 1 | 1 | 49628/2141 | 50020/2282 | missing-key 4 | missing-key 4 |
| strict | template | small | 1/1 → 1/1 | 1/1 → 1/1 | 0 | 0 | 20379/134 | 20572/134 | none | none |
| strict | template | medium | 1/1 → 1/1 | **0/1 → 1/1** | 0 | 2 | 55555/302 | 168687/1155 | none | invalid-prop 4, unknown-name 2 |
| strict | template | large | 0/1 → 0/1 | 0/1 → 0/1 | 3 | 3 | 241942/2953 | 243814/5240 | invalid-document 2, invalid-prop 3 | invalid-prop 10, unknown-name 8 |

## Totals

| Model | Ordinary first pass (056 → 060) | Ordinary final (056 → 060) | Strict first pass (056 → 060) | Strict final (056 → 060) |
| --- | --- | --- | --- | --- |
| `claude-haiku-5-5` | 5/9 → 4/9 | 8/9 → 8/9 | 3/6 → 1/6 | 6/6 → 5/6 |
| `gpt-6-luna` | 3/9 → 3/9 | 8/9 → 8/9 | 3/6 → 3/6 | 5/6 → 5/6 |

Every cell is one run (`tasks: 1`), so single-sample fluctuations are expected; input tokens include each CLI's own system prompt, so compare tokens only within an adapter between runs.

## Findings for plan 060 Task 11

1. **Five first-pass validity falls listed by `compare.ts` (carried to Task 11):**
   - `claude-haiku-5-5`: `ordinary/tsx/medium` (1/1 → 0/1, repaired to 1/1 in 1 turn; `render-failed 1`), `strict/template/small` (1/1 → 0/1, stayed 0/1 after 3 repairs; `assertion 9, invalid-document 1, unknown-name 1`), `strict/template/medium` (1/1 → 0/1, repaired to 1/1 in 1 turn; `invalid-document 1, missing-key 1`).
   - `gpt-6-luna`: `ordinary/elements/small` (1/1 → 0/1, repaired to 1/1 in 1 turn; `invalid-prop 1`), `strict/template/medium` (1/1 → 0/1, repaired to 1/1 in 2 turns; `invalid-prop 4, unknown-name 2`).
2. **Other final-validity changes:** `claude-haiku-5-5` improved `ordinary/template/small` (0/1 → 1/1 final) and fell on `ordinary/template/large` (1/1 → 0/1 final, `missing-key 1, parse 3`) and `strict/template/small` (1/1 → 0/1 final). `gpt-6-luna` kept the same overall totals (ordinary 3/9 first, 8/9 final; strict 3/6 first, 5/6 final), gaining first-pass on `ordinary/template/medium` and `strict/elements/medium`.
3. **No authoring path changed in 0.6.0.** Plans 058 and 059 added the optional catalog `structure` table and native-renderer APIs; the starter digest/schema/SDK authoring paths tested here are unchanged from 0.5.0. All five falls are carried to Task 11 for the owner's review.
4. **Evidence hygiene.** No prompt, answer, key, token or account name is in the committed report or this record. Raw transcripts stay local under the git-ignored `evidence/agent-eval/transcripts-2026-12-27-7204c69.jsonl`.
