/**
 * Model adapters over the operator's installed agent CLIs: `claude -p` (Anthropic Claude) and `codex exec` (OpenAI).
 * They use the operator's own CLI login, so no key passes through the harness. Each call is stateless: the turns are
 * written into one prompt. Both run in an empty scratch directory: Claude Code with no tools, no settings, no MCP
 * servers and its system prompt replaced; Codex in a read-only, ephemeral session that must answer without running a
 * command. A Codex call that runs one fails the turn, so an answer is never read from the repository.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Json } from "@arnilo/liveframe";
import type { ModelAdapter, Turn } from "../run.ts";

const SYSTEM = "You write Liveframe surfaces. Reply with the answer only: no prose and no code fences.";

/** One prompt from the conversation so far. A single turn is sent as it is. */
export function promptFromTurns(turns: readonly Turn[]): string {
  const [only] = turns;
  if (turns.length === 1 && only) return only.content;
  return turns
    .map(
      ({ role, content }) =>
        `<${role === "user" ? "user" : "your-answer"}>\n${content}\n</${role === "user" ? "user" : "your-answer"}>`,
    )
    .join("\n\n");
}

async function run(argv: string[], stdin: string, cwd: string): Promise<string> {
  const child = Bun.spawn(argv, { cwd, stdin: new Blob([stdin]), stdout: "pipe", stderr: "ignore" });
  const [out, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  // The CLI's own message may quote a provider response: report only the exit code.
  if (code !== 0) throw new Error(`${argv[0]} exited with ${code}`);
  return out;
}

async function inScratch<T>(body: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-agent-eval-"));
  try {
    return await body(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function claudeCliAdapter(model: string): ModelAdapter {
  return {
    id: model,
    family: "anthropic",
    complete: (turns, { schema }) =>
      inScratch(async (dir) => {
        const argv = ["claude", "-p", "--output-format", "json", "--model", model, "--system-prompt", SYSTEM];
        argv.push("--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence");
        if (schema !== undefined) argv.push("--json-schema", JSON.stringify(schema));
        const body = JSON.parse(await run(argv, promptFromTurns(turns), dir)) as {
          is_error?: boolean;
          result?: string;
          structured_output?: Json;
          usage?: Record<string, number>;
        };
        if (body.is_error) throw new Error("claude reported an error");
        const usage = body.usage ?? {};
        return {
          text: body.structured_output === undefined ? (body.result ?? "") : JSON.stringify(body.structured_output),
          usage: {
            input:
              (usage.input_tokens ?? 0) +
              (usage.cache_creation_input_tokens ?? 0) +
              (usage.cache_read_input_tokens ?? 0),
            output: usage.output_tokens ?? 0,
          },
        };
      }),
  };
}

export function codexCliAdapter(model: string): ModelAdapter {
  return {
    id: model,
    family: "openai",
    complete: (turns, { schema }) =>
      inScratch(async (dir) => {
        const argv = ["codex", "exec", "--json", "--ephemeral", "--skip-git-repo-check", "-s", "read-only"];
        argv.push("-C", dir, "-m", model);
        if (schema !== undefined) {
          await Bun.write(join(dir, "schema.json"), JSON.stringify(schema));
          argv.push("--output-schema", join(dir, "schema.json"));
        }
        argv.push("-");
        const events = (await run(argv, `${SYSTEM}\n\n${promptFromTurns(turns)}`, dir))
          .split("\n")
          .filter((line) => line.startsWith("{"))
          .map(
            (line) =>
              JSON.parse(line) as {
                type: string;
                item?: { type: string; text?: string };
                usage?: Record<string, number>;
              },
          );
        let text = "";
        let input = 0;
        let output = 0;
        for (const event of events) {
          if (event.type === "item.completed" && event.item?.type === "command_execution")
            throw new Error("codex ran a command");
          if (event.type === "item.completed" && event.item?.type === "agent_message") text = event.item.text ?? "";
          if (event.type === "turn.completed") {
            input += event.usage?.input_tokens ?? 0;
            output += event.usage?.output_tokens ?? 0;
          }
        }
        return { text, usage: { input, output } };
      }),
  };
}
