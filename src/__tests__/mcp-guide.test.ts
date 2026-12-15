import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

test("mcp_guide_config_starts_and_lists_the_tools", async () => {
  const source = await Bun.file(new URL("./fixtures/mcp-guide.config.ts", import.meta.url)).text();
  const example = source.replaceAll("./mcp-guide-host.ts", "./host.ts");
  const guide = await Bun.file(new URL("../../docs/mcp.md", import.meta.url)).text();
  expect(guide).toContain(`\`\`\`ts\n${example}\`\`\``);
  // The guide's first config is the one agents copy: it must run drafts isolated (Task 11 finding F6).
  expect(guide.indexOf(example)).toBeLessThan(guide.indexOf("workerRunner()"));
  expect(example).toContain("runner: await quickjsRunner()");

  const client = new Client({ name: "guide", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: "bun",
      args: [
        "--conditions",
        "liveframe:source",
        "src/cli/liveframe.ts",
        "mcp",
        "src/__tests__/fixtures/mcp-guide.config.ts",
      ],
    }),
  );
  try {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "capture_preview",
      "check_elements",
      "diff_packages",
      "generated_types",
      "list_capabilities",
      "list_libraries",
      "list_primitives",
      "list_vocabulary",
      "open_package",
      "pack_draft",
      "patch_template",
      "propose_install",
      "propose_placement",
      "render_scenarios",
      "set_state",
    ]);
    const capabilities = await client.callTool({ name: "list_capabilities", arguments: {} });
    expect(capabilities.isError).toBeUndefined();
  } finally {
    await client.close();
  }
}, 30000);
