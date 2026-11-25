import type { AuthoringConfig } from "../../preview/authoring.ts";
import catalog from "./proof/catalog.json" with { type: "json" };
import capabilities from "./widgets/capabilities.json" with { type: "json" };

// No runner and trusted drafts: the server owns a `workerRunner()`.
const config: AuthoringConfig = { catalog, capabilities, trustDrafts: true };

export default config;
