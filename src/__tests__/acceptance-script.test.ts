import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  generate,
  isNotApplicable,
  listBullets,
  type Proof,
  planFiles,
  titleMatches,
} from "../../scripts/release/acceptance.ts";

const fixture = `# Plan

## Expected Outcome

- First outcome.
- Second outcome
  continues here.

## Tasks

- [x] Task 1: One
  - Acceptance Criteria:
    - Functional:
      - Does a.
      - Does b,
        over two lines.
    - Performance: n/a — docs.
    - Code Quality: one script.
    - Security: the laws hold.
  - Approach:
    - Skills to Use: none.

- [ ] Task 2a: Two
  - Acceptance Criteria:
    - Functional: a single bullet.
    - Compatibility: adds no surface.
  - Test Cases to Write:
    - not a bullet.

## Verification (whole plan)

- not a bullet either
`;

test("acceptance_script_lists_every_bullet", () => {
  const rows = listBullets(fixture, "999");
  const text = (i: number) => rows[i]?.text ?? "";
  expect(rows.map((r) => r.id)).toEqual([
    "999.EO.1",
    "999.EO.2",
    "999.T1.F1",
    "999.T1.F2",
    "999.T1.P1",
    "999.T1.Q1",
    "999.T1.S1",
    "999.T2a.F1",
    "999.T2a.C1",
  ]);
  expect(text(1)).toBe("Second outcome continues here.");
  expect(text(3)).toBe("Does b, over two lines.");
  expect(text(7)).toBe("a single bullet.");
  expect(rows[7]?.taskTitle).toBe("Two");
  expect(isNotApplicable(text(4))).toBe(true);
  expect(isNotApplicable(text(5))).toBe(false);
});

const release040 = {
  plans: "033-039",
  map: "plans/evidence/040-acceptance-map.json",
  plansDir: "plans",
  benchRecord: "plans/evidence/040-bench.md",
  skipRuns: true,
};

test("acceptance_map_covers_every_bullet_of_plans_033_to_039", () => {
  const { counts, problems } = generate(release040);
  expect(problems).toEqual([]);
  expect(counts.unmapped).toBe(0);
  expect(counts.fail).toBe(0);
}, 20000);

test("acceptance_log_header_names_the_given_map", () => {
  const header = generate(release040).markdown.split("## Run")[0];
  expect(header).toContain(`joined to its proof by \`${release040.map}\``);
  expect(header).toContain(`--bench ${release040.benchRecord}`);
}, 20000);

test("acceptance_map_covers_every_bullet_of_plans_026_to_031", () => {
  // Joins the real plan files to the real mapping file without running any proof.
  const { counts, problems } = generate({
    plans: "026-031",
    map: "plans/evidence/032-acceptance-map.json",
    plansDir: "plans",
    benchRecord: "plans/evidence/032-bench.md",
    skipRuns: true,
  });
  expect(problems).toEqual([]);
  expect(counts.unmapped).toBe(0);
  expect(counts.fail).toBe(0);
}, 20000);

test("acceptance_map_covers_every_bullet_of_plans_041_to_042", () => {
  // Plan 042 maps its own later tasks with `due`: their rows stay pending until that task writes its evidence.
  const { counts, problems } = generate({
    plans: "041-042",
    map: "plans/evidence/042-acceptance-map.json",
    plansDir: "plans",
    benchRecord: "plans/evidence/042-bench.md",
    skipRuns: true,
  });
  expect(problems).toEqual([]);
  expect(counts.unmapped).toBe(0);
  expect(counts.fail).toBe(0);
}, 20000);

test("acceptance_map_covers_every_bullet_of_plans_043_to_049", () => {
  // Plan 049 maps its own later tasks with `due`, and the bench rows wait on Task 10's record.
  const { counts, problems } = generate({
    plans: "043-049",
    map: "plans/evidence/049-acceptance-map.json",
    plansDir: "plans",
    benchRecord: "plans/evidence/049-bench.md",
    skipRuns: true,
  });
  expect(problems).toEqual([]);
  expect(counts.unmapped).toBe(0);
  expect(counts.fail).toBe(0);
}, 20000);

test("acceptance_map_covers_every_bullet_of_plans_050_to_055_and_057", () => {
  // Plan 057 is numbered after the release plan, so the range skips 056. Bench rows wait on 056 Task 6's record.
  const { counts, problems } = generate({
    plans: "050-055,057",
    map: "plans/evidence/056-acceptance-map.json",
    plansDir: "plans",
    benchRecord: "plans/evidence/056-bench.md",
    skipRuns: true,
  });
  expect(problems).toEqual([]);
  expect(counts.unmapped).toBe(0);
  expect(counts.fail).toBe(0);
}, 20000);

test("acceptance_map_covers_every_bullet_of_plans_058_and_059", () => {
  // The bench row waits on plan 060 Task 8's record.
  const { counts, problems } = generate({
    plans: "058-059",
    map: "plans/evidence/060-acceptance-map.json",
    plansDir: "plans",
    benchRecord: "plans/evidence/060-bench.md",
    skipRuns: true,
  });
  expect(problems).toEqual([]);
  expect(counts.unmapped).toBe(0);
  expect(counts.fail).toBe(0);
}, 20000);

test("plans_option_takes_comma_separated_ranges", () => {
  const plans = (range: string) => planFiles("plans", range).map((p) => p.plan);
  expect(plans("050-055,057")).toEqual(["050", "051", "052", "053", "054", "055", "057"]);
  expect(plans("026-031")).toEqual(["026", "027", "028", "029", "030", "031"]);
  expect(plans("057")).toEqual(["057"]);
});

test("a_declined_row_names_an_existing_decision_log", () => {
  const dir = mkdtempSync(join(tmpdir(), "acceptance-"));
  const run = (declined: string) => {
    const map = join(dir, "map.json");
    writeFileSync(join(dir, "999-plan.md"), fixture);
    const rows = Object.fromEntries(
      listBullets(fixture, "999").map((r) => [r.id, { docs: ["package.json"] }] as [string, Proof]),
    );
    rows["999.T1.F1"] = { declined };
    writeFileSync(map, JSON.stringify({ commands: {}, rows }));
    return generate({ plans: "999", map, plansDir: dir, benchRecord: join(dir, "bench.md"), skipRuns: true });
  };
  const kept = run("decision-logs/2026-11-24-2209-release-0-5-0-scope.md");
  expect(kept.problems).toEqual([]);
  expect(kept.counts.declined).toBe(1);
  expect(kept.markdown).toContain("| declined |");

  const missing = run("decision-logs/no-such-decision.md");
  expect(missing.ok).toBe(false);
  expect(missing.counts.declined).toBe(0);
  expect(missing.problems.join("\n")).toContain("no-such-decision.md");
  rmSync(dir, { recursive: true, force: true });
});

test("carried_rows_list_every_pending_row_of_the_earlier_log", () => {
  const dir = mkdtempSync(join(tmpdir(), "acceptance-"));
  writeFileSync(join(dir, "999-plan.md"), fixture);
  const log = join(dir, "earlier.md");
  writeFileSync(
    log,
    "| 900.T1.P1 | a | b | pending |\n| 900.T1.P2 | a | b | pending |\n| 900.T1.F1 | a | b | pass |\n",
  );
  const run = (carried: Record<string, string>) => {
    const map = join(dir, "map.json");
    const rows = Object.fromEntries(listBullets(fixture, "999").map((r) => [r.id, { docs: ["package.json"] }]));
    writeFileSync(map, JSON.stringify({ commands: {}, rows, carried: { log, rows: carried } }));
    return generate({ plans: "999", map, plansDir: dir, benchRecord: join(dir, "bench.md"), skipRuns: true });
  };
  const all = run({ "900.T1.P1": "bench/host.bench.ts", "900.T1.P2": "bench/render.bench.ts" });
  expect(all.problems).toEqual([]);
  expect(all.markdown).toContain("| 900.T1.P1 | bench/host.bench.ts | pending |");
  expect(run({ "900.T1.P1": "bench/host.bench.ts" }).problems).toEqual([
    `${log}: pending row 900.T1.P2 is not carried`,
  ]);
  rmSync(dir, { recursive: true, force: true });
});

test("acceptance_test_titles_match_their_parameterized_cases", () => {
  expect(titleMatches("fan_out (10 components)", "fan_out")).toBe(true);
  expect(titleMatches("parity: agent-home/default", "parity")).toBe(true);
  expect(titleMatches("suite > fan_out", "fan_out")).toBe(true);
  expect(titleMatches("fan_out_more", "fan_out")).toBe(false);
  expect(titleMatches("not_fan_out", "fan_out")).toBe(false);
});
