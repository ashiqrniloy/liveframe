/**
 * Anthropic Claude Messages API (`POST /v1/messages`) over Bun's `fetch`. A schema becomes
 * `output_config.format: { type: "json_schema", schema }`; usage is `usage.input_tokens` and `usage.output_tokens`.
 * The key is read from `ANTHROPIC_API_KEY` at each call and never appears in a result or an error.
 */
import type { ModelAdapter } from "../run.ts";

export function anthropicAdapter(model: string, { maxTokens = 8192 }: { maxTokens?: number } = {}): ModelAdapter {
  return {
    id: model,
    family: "anthropic",
    async complete(turns, { schema }) {
      const key = process.env.ANTHROPIC_API_KEY;
      if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          messages: turns,
          ...(schema === undefined ? {} : { output_config: { format: { type: "json_schema", schema } } }),
        }),
      });
      const body = (await response.json()) as {
        content?: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number };
        error?: { type?: string };
      };
      if (!response.ok) throw new Error(`Anthropic answered ${response.status} ${body.error?.type ?? ""}`.trim());
      const text = (body.content ?? []).flatMap((block) => (block.type === "text" ? [block.text ?? ""] : [])).join("");
      return { text, usage: { input: body.usage?.input_tokens ?? 0, output: body.usage?.output_tokens ?? 0 } };
    },
  };
}
