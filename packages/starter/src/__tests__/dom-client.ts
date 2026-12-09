import { domConformancePage } from "@arnilo/liveframe/conformance/dom";
import { domImplementations, primitiveCss } from "../dom/index.ts";
import { pageOptions } from "./host.ts";

const element = new URLSearchParams(location.search).has("element");

domConformancePage({
  catalog: pageOptions.catalog,
  capabilities: pageOptions.capabilities,
  manifest: pageOptions.manifest,
  themes: pageOptions.themes,
  designSystems: pageOptions.designSystems,
  implementations: domImplementations,
  sheets: [primitiveCss],
  element,
  fallback() {
    const p = document.createElement("p");
    p.textContent = "Unavailable";
    return p;
  },
});
