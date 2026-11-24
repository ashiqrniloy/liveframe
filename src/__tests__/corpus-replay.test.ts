import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RegisterEntry } from "../../scripts/release/api-surface.ts";
import { type ReplayException, releaseTags, replayCorpora } from "../../scripts/release/corpus-replay.ts";

const scratch = await mkdtemp(join(tmpdir(), "liveframe-replay-test-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

const placement = { id: "home-1", slot: "home.main", widget: { id: "agent-home", version: "1.0.0" }, params: {} };
/** A placement the checkout rejects: `params` is required. */
const { params: _params, ...rejected } = placement;

/** Writes a one-format corpus: `placement/<name>.json` cases whose documents sit under `placement/docs/`. */
async function corpus(
  tag: string,
  cases: Record<string, { doc: unknown; ok: boolean }>,
): Promise<{ tag: string; root: string }> {
  const root = join(scratch, tag);
  for (const [name, { doc, ok }] of Object.entries(cases)) {
    await Bun.write(join(root, "placement/docs", `${name}.json`), JSON.stringify(doc));
    const expectation = ok ? { ok: true } : { ok: false, errors: [{ kind: "invalid-document", pointer: "" }] };
    await Bun.write(
      join(root, "placement", `${name}.json`),
      JSON.stringify({ inputs: { doc: `docs/${name}.json` }, options: {}, expect: expectation }),
    );
  }
  return { tag, root };
}

const breakEntry: RegisterEntry = {
  subpath: "./schemas/*",
  name: "schemas/placement.json",
  change: "changed",
  reason: "fixture",
  hostAction: "fixture",
  task: "fixture",
  migration: "Placements need params",
};
const registers = { "register-9.0.0.json": [breakEntry] };

test("replay_fails_when_a_once_valid_case_is_now_invalid", async () => {
  const old = await corpus("v9.0.0", { valid: { doc: placement, ok: true }, gone: { doc: rejected, ok: true } });
  const report = await replayCorpora([old], [], registers);
  expect(report.replayed).toEqual({ "v9.0.0": 2 });
  expect(report.failures).toEqual([
    expect.stringContaining("v9.0.0 placement/gone.json was valid and is now rejected: invalid-document"),
  ]);
});

test("replay_exception_needs_a_register_break_entry", async () => {
  const old = await corpus("v9.0.1", { gone: { doc: rejected, ok: true } });
  const exception: ReplayException = {
    tag: "v9.0.1",
    file: "placement/gone.json",
    register: "register-9.0.0.json",
    migration: "Placements need params",
  };
  expect(await replayCorpora([old], [exception], registers)).toMatchObject({
    excepted: ["v9.0.1 placement/gone.json"],
    failures: [],
  });

  const unknownHeading = { ...exception, migration: "No such heading" };
  const unknownRegister = { ...exception, register: "register-0.0.0.json" };
  const additive = { "register-9.0.0.json": [{ ...breakEntry, change: "added" as const }] };
  for (const [exceptions, entries] of [
    [[unknownHeading], registers],
    [[unknownRegister], registers],
    [[exception], additive],
  ] as const) {
    const report = await replayCorpora([old], exceptions, entries);
    expect(report.failures).toContainEqual(expect.stringContaining("names no break entry"));
    expect(report.failures).toContainEqual(expect.stringContaining("was valid and is now rejected"));
  }
});

test("replay_ignores_cases_that_were_invalid", async () => {
  const old = await corpus("v9.0.2", { valid: { doc: placement, ok: true }, accepted: { doc: placement, ok: false } });
  expect(await replayCorpora([old], [], registers)).toEqual({ replayed: { "v9.0.2": 1 }, excepted: [], failures: [] });
});

test("replay_rejects_a_stale_or_dangling_exception", async () => {
  const old = await corpus("v9.0.3", { valid: { doc: placement, ok: true } });
  const base = { tag: "v9.0.3", register: "register-9.0.0.json", migration: "Placements need params" };
  const report = await replayCorpora(
    [old],
    [
      { ...base, file: "placement/valid.json" },
      { ...base, file: "placement/missing.json" },
    ],
    registers,
  );
  expect(report.failures).toEqual([
    "exception v9.0.3 placement/valid.json is stale: the case is valid",
    "exception v9.0.3 placement/missing.json names no once-valid case",
  ]);
});

test("replay_reads_release_tags_only_from_the_floor", () => {
  const tags = ["v0.4.1", "v0.2.3-rc.1", "v0.2.2", "v0.10.0", "v0.3.0-rc.1", "v0.2.3", "nightly", "v0.3.0"];
  expect(releaseTags(tags, "v0.2.3")).toEqual(["v0.2.3", "v0.3.0", "v0.4.1", "v0.10.0"]);
  expect(() => releaseTags(tags, "v0.2.3-rc.1")).toThrow("--from must be a release tag");
});

test("replay_exceptions_file_names_register_break_entries", async () => {
  const api = new URL("../../scripts/release/api/", import.meta.url);
  const exceptions = (await Bun.file(
    new URL("../../scripts/release/corpus-replay.exceptions.json", import.meta.url),
  ).json()) as ReplayException[];
  for (const exception of exceptions) {
    const entries = (await Bun.file(new URL(exception.register, api)).json()) as RegisterEntry[];
    expect(
      entries.some((entry) => ["changed", "removed"].includes(entry.change) && entry.migration === exception.migration),
      `${exception.tag} ${exception.file}`,
    ).toBe(true);
  }
});
