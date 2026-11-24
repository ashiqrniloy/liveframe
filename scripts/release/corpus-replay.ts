#!/usr/bin/env bun
/**
 * Corpus replay: the stored-document rule's proof (`docs/compatibility.md`, "Stored documents").
 *
 * Reads `conformance/corpus/` from each release tag from `--from` onward (`git archive <tag>`), and runs
 * every case that release expected valid through the checkout's validators. A case that is now invalid
 * fails the replay unless `corpus-replay.exceptions.json` lists its tag and case file with the register
 * break entry (`changed` or `removed`, same migration heading) that allowed it. An exception that names
 * no such entry, or that names a replayed case that is still valid, also fails. Cases that were invalid
 * are not replayed: a release may accept what an older one rejected.
 *
 *   timeout 300s bun --conditions liveframe:source scripts/release/corpus-replay.ts --from v0.2.3
 *
 * Release candidates are skipped: the rule covers published releases.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { type CorpusCase, loadCases, runCase } from "../../src/__tests__/corpus-cases.ts";
import type { RegisterEntry } from "./api-surface.ts";

export type ReplayException = {
  readonly tag: string;
  /** The case file relative to the corpus root, such as `ui-tree/valid.json`. */
  readonly file: string;
  /** A register file under `scripts/release/api/`, such as `register-0.3.0.json`. */
  readonly register: string;
  /** The migration heading of the register's break entry. */
  readonly migration: string;
};

export type ReplayCorpus = { readonly tag: string; readonly root: string };

export type ReplayReport = {
  /** Once-valid cases run, per tag. */
  readonly replayed: Readonly<Record<string, number>>;
  /** Cases invalid now and covered by an exception, as `<tag> <file>`. */
  readonly excepted: readonly string[];
  readonly failures: readonly string[];
};

const BREAKS = new Set<RegisterEntry["change"]>(["changed", "removed"]);

/** Why a once-valid case is invalid now, or `undefined` when it still passes. */
function rejection(corpusCase: CorpusCase): string | undefined {
  let outcome: ReturnType<typeof runCase>;
  try {
    outcome = runCase(corpusCase);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const describe = (result: typeof outcome.result) =>
    result.ok ? "" : result.errors.map((error) => `${error.kind} ${error.pointer}`).join("; ");
  if (!outcome.result.ok) return describe(outcome.result);
  if (corpusCase.render?.expect.ok && outcome.render && !outcome.render.ok)
    return `render: ${describe(outcome.render)}`;
  return undefined;
}

/** Replays each corpus against the checkout. Pure apart from reading the corpora; no git. */
export async function replayCorpora(
  corpora: readonly ReplayCorpus[],
  exceptions: readonly ReplayException[],
  registers: Readonly<Record<string, readonly RegisterEntry[]>>,
): Promise<ReplayReport> {
  const failures: string[] = [];
  const allowed = new Map<string, ReplayException>();
  for (const exception of exceptions) {
    const key = `${exception.tag} ${exception.file}`;
    const entries = registers[exception.register];
    const entry = entries?.find((item) => BREAKS.has(item.change) && item.migration === exception.migration);
    if (!entry)
      failures.push(
        `exception ${key} names no break entry in ${exception.register} with migration "${exception.migration}"`,
      );
    else allowed.set(key, exception);
  }
  const replayed: Record<string, number> = {};
  const excepted: string[] = [];
  for (const { tag, root } of corpora) {
    let cases: readonly CorpusCase[];
    try {
      cases = await loadCases(root);
    } catch (error) {
      failures.push(`${tag}: cannot read the corpus: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const valid = cases.filter((corpusCase) => corpusCase.expect.ok);
    replayed[tag] = valid.length;
    for (const corpusCase of valid) {
      const key = `${tag} ${corpusCase.label}`;
      const reason = rejection(corpusCase);
      if (reason === undefined) {
        if (allowed.has(key)) failures.push(`exception ${key} is stale: the case is valid`);
      } else if (allowed.has(key)) excepted.push(key);
      else failures.push(`${key} was valid and is now rejected: ${reason}`);
    }
    for (const exception of exceptions)
      if (exception.tag === tag && !valid.some((corpusCase) => corpusCase.label === exception.file))
        failures.push(`exception ${tag} ${exception.file} names no once-valid case`);
  }
  return { replayed, excepted, failures };
}

type Version = readonly [number, number, number];

/** `vX.Y.Z` release tags only; release candidates and other tags give `undefined`. */
export function releaseVersion(tag: string): Version | undefined {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function compare(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Release tags at or after `from`, oldest first. */
export function releaseTags(tags: readonly string[], from: string): readonly string[] {
  const floor = releaseVersion(from);
  if (!floor) throw new Error(`--from must be a release tag such as v0.2.3, got ${from}`);
  return tags
    .flatMap((tag) => {
      const version = releaseVersion(tag);
      return version && compare(version, floor) >= 0 ? [{ tag, version }] : [];
    })
    .sort((a, b) => compare(a.version, b.version))
    .map(({ tag }) => tag);
}

async function main(argv: readonly string[]): Promise<number> {
  let from = "v0.2.3";
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--from" && argv[index + 1]) from = argv[++index] as string;
    else {
      console.error("usage: corpus-replay.ts [--from <release tag>]");
      return 2;
    }
  }
  const repo = new URL("../../", import.meta.url).pathname;
  const tags = releaseTags((await $`git -C ${repo} tag --list ${"v*"}`.text()).split("\n").filter(Boolean), from);
  if (tags.length === 0 || tags[0] !== from) {
    console.error(`no tag ${from}: fetch tags (actions/checkout with fetch-tags: true and fetch-depth: 0)`);
    return 2;
  }
  const api = join(repo, "scripts/release/api");
  const exceptions = (await Bun.file(
    join(repo, "scripts/release/corpus-replay.exceptions.json"),
  ).json()) as ReplayException[];
  const registers: Record<string, RegisterEntry[]> = {};
  for (const name of new Set(exceptions.map((exception) => exception.register))) {
    const file = Bun.file(join(api, name));
    if (await file.exists()) registers[name] = (await file.json()) as RegisterEntry[];
  }
  const scratch = await mkdtemp(join(tmpdir(), "liveframe-corpus-replay-"));
  try {
    const corpora: ReplayCorpus[] = [];
    for (const tag of tags) {
      const dir = join(scratch, tag);
      await $`mkdir -p ${dir}`;
      await $`git -C ${repo} archive ${tag} conformance/corpus | tar -x -C ${dir}`;
      corpora.push({ tag, root: join(dir, "conformance/corpus") });
    }
    const started = performance.now();
    const report = await replayCorpora(corpora, exceptions, registers);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    for (const [tag, count] of Object.entries(report.replayed)) console.log(`${tag}: ${count} once-valid cases`);
    for (const key of report.excepted) console.log(`excepted: ${key}`);
    for (const failure of report.failures) console.error(`FAIL ${failure}`);
    console.log(
      `${report.failures.length === 0 ? "ok" : "failed"}: ${tags.length} tags, ${report.excepted.length} exceptions, ${seconds}s`,
    );
    return report.failures.length === 0 ? 0 : 1;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
