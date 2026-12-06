import { expect, test } from "bun:test";
import { ConformanceFailure, runnerSuite } from "@arnilo/liveframe/conformance";
import { quickjsRunner } from "../index.ts";
import { install, packages } from "./fixtures.ts";

// The contract cases, the isolation cases and the batch cases: the runner proves the claims it makes.
for (const c of runnerSuite({
  runner: () => quickjsRunner({ timeoutMs: 100 }),
  ...install,
  packages,
  isolation: true,
  renderMany: true,
}))
  test(c.name, c.run, c.timeout);

// The same claims with two children, and the concurrent case.
for (const c of runnerSuite({
  runner: () => quickjsRunner({ timeoutMs: 100, concurrency: 2 }),
  ...install,
  packages,
  isolation: true,
  renderMany: true,
  concurrent: true,
}))
  test(`concurrency_two: ${c.name}`, c.run, c.timeout);

test("suite_is_not_empty", () => {
  const cases = runnerSuite({ runner: () => quickjsRunner(), ...install, packages, isolation: true, renderMany: true });
  expect(cases.length).toBeGreaterThan(15);
  expect(cases.map((c) => c.name)).toContain("runner_isolation_render_many_held_job");
});

test("runner_suite_concurrent_fails_a_serial_runner", async () => {
  const name = "runner_concurrent_render_answers_while_one_is_held";
  const serial = runnerSuite({ runner: () => quickjsRunner(), ...install, packages, concurrent: true }).find(
    (c) => c.name === name,
  );
  expect(serial).toBeDefined();
  const failure = await serial?.run().then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(ConformanceFailure);
  expect(JSON.stringify((failure as ConformanceFailure).details)).toContain("waited until the held");
}, 15000);
