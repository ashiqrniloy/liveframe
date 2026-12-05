import { expect, test } from "bun:test";
import { runnerSuite } from "@arnilo/liveframe/conformance";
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

test("suite_is_not_empty", () => {
  const cases = runnerSuite({ runner: () => quickjsRunner(), ...install, packages, isolation: true, renderMany: true });
  expect(cases.length).toBeGreaterThan(15);
  expect(cases.map((c) => c.name)).toContain("runner_isolation_render_many_held_job");
});
