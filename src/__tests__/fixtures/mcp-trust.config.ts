import type { AuthoringConfig } from "../../preview/authoring.ts";
import catalog from "./proof/catalog.json" with { type: "json" };
import capabilities from "./widgets/capabilities.json" with { type: "json" };

// No runner. `LF_TRUST_DRAFTS`, when set, is the JSON value of `trustDrafts`, so a test can pass `"true"` or `1`.
const trust = process.env.LF_TRUST_DRAFTS;
const config: AuthoringConfig = {
  catalog,
  capabilities,
  ...(trust === undefined ? {} : { trustDrafts: JSON.parse(trust) as boolean }),
};

export default config;
