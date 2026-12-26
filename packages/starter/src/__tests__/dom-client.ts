import { domConformancePage } from "@arnilo/liveframe/conformance/dom";
import { domImplementations, primitiveCss } from "../dom/index.ts";
import { pageOptions } from "./host.ts";

const query = new URLSearchParams(location.search);
const element = query.has("element");

domConformancePage({
  catalog: pageOptions.catalog,
  capabilities: pageOptions.capabilities,
  manifest: pageOptions.manifest,
  themes: pageOptions.themes,
  designSystems: pageOptions.designSystems,
  implementations: domImplementations,
  // The structure comparison supplies its own.
  sheets: query.has("bare") ? [] : [primitiveCss],
  element,
  fallback() {
    const p = document.createElement("p");
    p.textContent = "Unavailable";
    return p;
  },
});
