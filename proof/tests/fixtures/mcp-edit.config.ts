import { appendFileSync } from "node:fs";
import type { WidgetPackage } from "@arnilo/liveframe/pack";
import { pack } from "@arnilo/liveframe/pack";
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { inProcessRunner } from "@arnilo/liveframe/preview";
import type { Template } from "@arnilo/liveframe/template";
import { validateCapabilities, validateCatalog, validateManifest } from "@arnilo/liveframe";
import catalogJson from "../../../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import capabilitiesJson from "../../../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };

const catalog = validateCatalog(catalogJson);
const capabilities = validateCapabilities(capabilitiesJson);
if (!catalog.ok || !capabilities.ok) throw new Error("Invalid proof catalog or capabilities");

export const editTemplateManifest = validateManifest(
  {
    format: "liveframe-manifest/1",
    id: "proof.banner",
    version: "1.0.0",
    catalogId: catalog.value.catalogId,
    description: "A simple status banner template for the scripted edit loop",
    params: {
      type: "object",
      properties: {
        heading: { type: "string", maxLength: 80 },
      },
      required: ["heading"],
      additionalProperties: false,
    },
    state: { type: "object", properties: {}, required: [], additionalProperties: false },
    context: { type: "object", properties: {}, required: [], additionalProperties: false },
    initialState: {},
    sources: {},
    actions: [],
  },
  { catalog: catalog.value, capabilities: capabilities.value },
);
if (!editTemplateManifest.ok) throw new Error("Invalid editTemplateManifest");

export const editTemplate: Template = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    props: { semantics: "section" },
    style: { gap: "space.3" },
    children: [
      { kind: "heading", key: "title", props: { text: { $path: "params.heading" }, level: 2 } },
      { kind: "text", key: "status", props: { text: "Draft status" } },
    ],
  },
};

export const editScenarios = [{ name: "ready", params: { heading: "Operations" }, state: {}, context: {}, data: {} }];

const packed = pack(
  { template: editTemplate, manifest: editTemplateManifest.value, scenarios: editScenarios },
  { catalog: catalog.value, capabilities: capabilities.value },
);
if (!packed.ok) throw new Error(JSON.stringify(packed.errors));

export const installedBanner: WidgetPackage = packed.value;
export const installedBannerRef = {
  id: installedBanner.manifest.id,
  version: installedBanner.manifest.version,
  hash: installedBanner.hash,
};

const proposalLog = process.env.LF_MCP_PROPOSAL_LOG;
const record = (entry: unknown) => {
  if (proposalLog) appendFileSync(proposalLog, `${JSON.stringify(entry)}\n`);
};

const config: AuthoringConfig = {
  catalog: catalogJson,
  capabilities: capabilitiesJson,
  runner: inProcessRunner(),
  async loadPackage(ref) {
    if (
      ref.id === installedBannerRef.id &&
      ref.version === installedBannerRef.version &&
      ref.hash === installedBannerRef.hash
    )
      return { package: installedBanner };
    return undefined;
  },
  async proposeInstall(pkg) {
    const proposalId = `proposal-install-${pkg.hash.slice(7, 15)}`;
    record({ kind: "install", proposalId, hash: pkg.hash, id: pkg.manifest.id, version: pkg.manifest.version });
    return { proposalId };
  },
  async proposePlacement(input) {
    const proposalId = `proposal-placement-${input.slot}`;
    record({ kind: "placement", proposalId, ...input });
    return { proposalId };
  },
};

export default config;
