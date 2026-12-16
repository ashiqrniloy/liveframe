/** Offline adapters: no network, deterministic answers, token counts estimated at four characters a token. */
import { join } from "node:path";
import type { EvalTask, ModelAdapter, Turn } from "../run.ts";

const estimate = (text: string) => Math.ceil(text.length / 4);

/** Answers each request with what `script` returns for the turns so far. */
export function scriptedAdapter(script: (turns: readonly Turn[]) => string, id = "scripted"): ModelAdapter {
  return {
    id,
    family: "scripted",
    async complete(turns) {
      const text = script(turns);
      return { text, usage: { input: estimate(turns.map((turn) => turn.content).join("")), output: estimate(text) } };
    },
  };
}

/** Answers every task with its reference answer (`references/<task id>.txt`), proving each task can be solved. */
export function referenceAdapter(tasks: readonly EvalTask[], dir: string): ModelAdapter {
  return {
    id: "reference",
    family: "scripted",
    async complete(turns) {
      const brief = turns[0]?.content ?? "";
      const task = tasks.find((each) => brief.startsWith(each.brief));
      if (!task) throw new Error("No task matches the first turn");
      const text = await Bun.file(join(dir, `${task.id}.txt`)).text();
      return { text, usage: { input: estimate(turns.map((turn) => turn.content).join("")), output: estimate(text) } };
    },
  };
}
