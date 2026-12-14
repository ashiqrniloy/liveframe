#!/usr/bin/env bun
/**
 * Plan 055 Task 5 (LF-57), operator side: run or verify an agent edit-and-propose session over `liveframe mcp`.
 *
 *   bun --conditions liveframe:source scripts/agent-acceptance/edit-run.ts prepare --out <dir>
 *   bun --conditions liveframe:source scripts/agent-acceptance/edit-run.ts session --dir <dir> --calls <calls.json>
 *   bun --conditions liveframe:source scripts/agent-acceptance/edit-run.ts verify --dir <dir>
 *
 * `prepare` packs `fixtures/edit-template/` against `starter.ui@1` and `examples/demo-host/capabilities.json`,
 * writes `<dir>/installed-ref.json` and `<dir>/mcp.config.ts` (offering `loadPackage`, `proposeInstall` and
 * `proposePlacement` without installing or placing anything). `session` drives `liveframe mcp` in one stdio
 * session and records `<dir>/transcript.jsonl`. `verify` checks the transcript and proposal log.
 */
import { appendFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type Result, validateCapabilities, validateCatalog, validateManifest } from "@arnilo/liveframe";
import { pack } from "@arnilo/liveframe/pack";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import capabilitiesJson from "../../examples/demo-host/capabilities.json" with { type: "json" };
import catalogJson from "../../packages/starter/src/catalog.json" with { type: "json" };
import manifestJson from "./fixtures/edit-template/manifest.json" with { type: "json" };
import scenariosJson from "./fixtures/edit-template/scenarios.json" with { type: "json" };
import templateJson from "./fixtures/edit-template/template.json" with { type: "json" };

function valid<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const args = process.argv.slice(2);
const [mode] = args;
const option = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const root = resolve(new URL("../..", import.meta.url).pathname);

if (mode === "prepare") {
  const out = option("--out");
  if (!out) throw new Error("usage: edit-run.ts prepare --out <dir>");
  const dir = resolve(out);
  await mkdir(dir, { recursive: true });
  const catalog = valid(validateCatalog(catalogJson));
  const capabilities = valid(validateCapabilities(capabilitiesJson));
  const manifest = valid(validateManifest(manifestJson, { catalog, capabilities }));
  const pkg = valid(pack({ template: templateJson, manifest, scenarios: scenariosJson }, { catalog, capabilities }));
  const ref = { id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash };
  await Bun.write(join(dir, "installed-package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
  await Bun.write(join(dir, "installed-ref.json"), `${JSON.stringify(ref, null, 2)}\n`);
  const proposalsPath = join(dir, "proposals.jsonl");
  const configText = `import { appendFileSync } from "node:fs";
import type { AuthoringConfig } from "${join(root, "src/preview/index.ts")}";
import { inProcessRunner } from "${join(root, "src/preview/index.ts")}";
import catalog from "${join(root, "packages/starter/src/catalog.json")}" with { type: "json" };
import capabilities from "${join(root, "examples/demo-host/capabilities.json")}" with { type: "json" };
import installed from "./installed-package.json" with { type: "json" };

const proposalsLog = ${JSON.stringify(proposalsPath)};
let seq = 0;

const config: AuthoringConfig = {
  catalog,
  capabilities,
  runner: inProcessRunner(),
  async loadPackage(ref) {
    if (ref.id === installed.manifest.id && ref.version === installed.manifest.version && ref.hash === installed.hash)
      return { package: installed };
    return undefined;
  },
  async proposeInstall(pkg) {
    const proposalId = \`prop-install-\${++seq}\`;
    appendFileSync(proposalsLog, \`\${JSON.stringify({ kind: "install", proposalId, id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash })}\\n\`);
    return { proposalId };
  },
  async proposePlacement(input) {
    const proposalId = \`prop-placement-\${++seq}\`;
    appendFileSync(proposalsLog, \`\${JSON.stringify({ kind: "placement", proposalId, ...input })}\\n\`);
    return { proposalId };
  },
};

export default config;
`;
  await Bun.write(join(dir, "mcp.config.ts"), configText);
  console.log(JSON.stringify({ dir, ref }, null, 2));
} else if (mode === "session") {
  const dirArg = option("--dir");
  const callsPath = option("--calls");
  if (!dirArg || !callsPath) throw new Error("usage: edit-run.ts session --dir <dir> --calls <calls.json>");
  const dir = resolve(dirArg);
  const calls = (await Bun.file(resolve(callsPath)).json()) as { tool: string; arguments?: Record<string, unknown> }[];
  const transcript = join(dir, "transcript.jsonl");
  const client = new Client({ name: "agent-edit-acceptance", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: "bun",
      args: ["--conditions", "liveframe:source", join(root, "src/cli/liveframe.ts"), "mcp", join(dir, "mcp.config.ts")],
      stderr: "inherit",
    }),
  );
  try {
    let lastInstallPackage: { id: string; version: string; hash: string } | undefined;
    for (const call of calls) {
      const rawArgs = call.arguments ?? {};
      const resolvedArgs =
        rawArgs.package === "$LAST_PROPOSED_PACKAGE" && lastInstallPackage
          ? { ...rawArgs, package: lastInstallPackage }
          : rawArgs;
      const started = new Date().toISOString();
      const result = await client.callTool({ name: call.tool, arguments: resolvedArgs });
      const blocks = result.content as { type: string; text?: string }[];
      const record = {
        at: started,
        tool: call.tool,
        arguments: resolvedArgs,
        isError: result.isError === true,
        content: blocks,
      };
      await appendFile(transcript, `${JSON.stringify(record)}\n`);
      if (!record.isError && call.tool === "propose_install" && blocks[0]?.text) {
        const parsed = JSON.parse(blocks[0].text) as { package?: { id: string; version: string; hash: string } };
        if (parsed.package) lastInstallPackage = parsed.package;
      }
      console.log(`## ${call.tool}${record.isError ? " (error)" : ""}`);
      for (const block of blocks) console.log(block.text ?? JSON.stringify(block));
    }
  } finally {
    await client.close();
  }
} else if (mode === "verify") {
  const dirArg = option("--dir");
  if (!dirArg) throw new Error("usage: edit-run.ts verify --dir <dir>");
  const dir = resolve(dirArg);
  const installedRef = (await Bun.file(join(dir, "installed-ref.json")).json()) as {
    id: string;
    version: string;
    hash: string;
  };
  const transcript = (await Bun.file(join(dir, "transcript.jsonl")).text())
    .trim()
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          tool: string;
          arguments: Record<string, unknown>;
          isError: boolean;
          content: { text?: string }[];
        },
    );
  const proposals = (await Bun.file(join(dir, "proposals.jsonl")).text())
    .trim()
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          kind: string;
          proposalId: string;
          hash?: string;
          package?: { id: string; version: string; hash: string };
          slot?: string;
        },
    );

  const tools = transcript.map((t) => t.tool);
  const usedPackDraft = tools.includes("pack_draft");
  const sentWholeTemplate = transcript.some((t) => JSON.stringify(t.arguments).includes("liveframe-template/1"));
  const anyError = transcript.some((t) => t.isError);
  const installCall = transcript.find((t) => t.tool === "propose_install");
  const installBody = installCall?.content[0]?.text
    ? (JSON.parse(installCall.content[0].text) as { proposalId: string; package: { hash: string } })
    : undefined;
  const installLogged = proposals.find((p) => p.kind === "install");
  const placementLogged = proposals.find((p) => p.kind === "placement");

  const ok =
    !anyError &&
    !usedPackDraft &&
    !sentWholeTemplate &&
    tools.includes("open_package") &&
    tools.includes("patch_template") &&
    tools.includes("diff_packages") &&
    tools.includes("propose_install") &&
    Boolean(installBody?.package.hash) &&
    installBody?.package.hash !== installedRef.hash &&
    installLogged?.hash === installBody?.package.hash &&
    (!placementLogged || placementLogged.package?.hash === installBody?.package.hash);

  console.log(
    JSON.stringify(
      {
        ok,
        installedHash: installedRef.hash,
        proposedHash: installBody?.package.hash ?? null,
        tools,
        usedPackDraft,
        sentWholeTemplate,
        proposals,
      },
      null,
      2,
    ),
  );
  if (!ok) process.exit(1);
} else {
  throw new Error(
    "usage: edit-run.ts prepare --out <dir> | session --dir <dir> --calls <calls.json> | verify --dir <dir>",
  );
}
