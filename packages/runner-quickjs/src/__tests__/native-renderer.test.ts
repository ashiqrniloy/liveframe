// The plain renderer inside QuickJS, over `surface.bundle.js`, judged by the published suite (spec §13).
import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { nativeRendererSuite } from "@arnilo/liveframe/conformance";
import { driverOf, suite, system } from "../../../../src/__tests__/fixtures/native-suite.ts";
import { openEngine } from "./surface-engine.ts";

const clientFile = fileURLToPath(new URL("../../../../src/__tests__/fixtures/plain-renderer.ts", import.meta.url));

test("the_plain_renderer_passes_in_quickjs", async () => {
  const engine = await openEngine(clientFile);
  const failures = async (faults: string[]) => {
    engine.call("configure", { system, faults });
    const failed: string[] = [];
    for (const { name, run } of nativeRendererSuite(suite(driverOf(engine.call, engine.runJobs))))
      await run().catch(() => failed.push(name));
    return failed;
  };
  try {
    expect(await failures([])).toEqual([]);
    expect(await failures(["draws-rejected"])).toEqual(["invalid_arrival_shows_only_the_fallback_and_recovers"]);
    expect(await failures(["raw-intent"])).toContain("interactions_raise_one_complete_intent");
  } finally {
    engine.close();
  }
}, 60_000);
