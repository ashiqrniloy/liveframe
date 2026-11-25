import type { AuthoringConfig } from "../../preview/authoring.ts";
import catalog from "./proof/catalog.json" with { type: "json" };
import capabilities from "./widgets/capabilities.json" with { type: "json" };

// No runner. `LF_TRUST_DRAFTS`, when set, is the JSON value of `trustDrafts`, so a test can pass `"true"` or `1`.
// `LF_URL_HOSTS`, when set, is the JSON value of `urlHosts`.
const trust = process.env.LF_TRUST_DRAFTS;
const urlHosts = process.env.LF_URL_HOSTS;
const config: AuthoringConfig = {
  catalog,
  capabilities,
  ...(trust === undefined ? {} : { trustDrafts: JSON.parse(trust) as boolean }),
  ...(urlHosts === undefined ? {} : { urlHosts: JSON.parse(urlHosts) as string[] }),
};

export default config;
