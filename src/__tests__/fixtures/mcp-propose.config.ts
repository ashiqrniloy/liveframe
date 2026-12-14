import type { AuthoringConfig } from "../../preview/authoring.ts";
import { inProcessRunner } from "../../preview/index.ts";
import catalog from "./proof/catalog.json" with { type: "json" };
import capabilities from "./widgets/capabilities.json" with { type: "json" };

/** Config for testing propose_install and propose_placement over MCP (plan 055 Task 5). */
const config: AuthoringConfig = {
  catalog,
  capabilities,
  runner: inProcessRunner(),
  async proposeInstall(pkg) {
    if (process.env.LF_PROPOSE_MODE === "throw") throw new Error("secret host database failure");
    if (process.env.LF_PROPOSE_MODE === "bad-id") return { proposalId: "" };
    return { proposalId: `inst:${pkg.manifest.id}@${pkg.manifest.version}` };
  },
  async proposePlacement(input) {
    if (process.env.LF_PROPOSE_MODE === "throw") throw new Error("secret host placement failure");
    if (process.env.LF_PROPOSE_MODE === "bad-id") return { proposalId: "x".repeat(257) };
    return { proposalId: `place:${input.slot}:${input.package.id}` };
  },
};

export default config;
