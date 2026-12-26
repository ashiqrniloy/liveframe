// Plan 060 Task 2: resident memory of the QuickJS runner's child while widgets allocate until they are stopped.
// Run: bun --conditions liveframe:source plans/evidence/060-memory.ts   (Linux: reads /proc)
import { readFileSync } from "node:fs";
import * as f from "../../packages/runner-quickjs/src/__tests__/fixtures.ts";
import { quickjsRunner } from "../../packages/runner-quickjs/src/index.ts";

const kids = () =>
  Bun.spawnSync(["pgrep", "-P", String(process.pid)])
    .stdout.toString()
    .split("\n")
    .filter(Boolean)
    .map(Number);
const mib = (pid: number, k: string) =>
  Math.round(
    Number(
      readFileSync(`/proc/${pid}/status`, "utf8")
        .split("\n")
        .find((l) => l.startsWith(k))
        ?.match(/\d+/)?.[0],
    ) / 1024,
  );
const bomb = f.widget(
  "b.b",
  "const held: unknown[] = []; export default () => { for (;;) held.push(new Uint8Array(1 << 20).fill(1)); };",
);
const ok = (i: number) =>
  f.widget(`b.k${i}`, "const held = new Uint8Array(40 << 20).fill(1); export default () => show(held.length);");
const o = { ...f.renderOptions, timeoutMs: 20000 };
for (const reuse of ["none", "package"] as const) {
  const r = await quickjsRunner({ reuse });
  const pid = kids()[0] as number;
  let bad = 0;
  for (let i = 0; i < 40; i++) {
    const x = await r.render(bomb, f.inputs, o);
    if (x.ok || x.errors[0]?.kind !== "limit-exceeded") bad++;
  }
  console.log(reuse, "40 bombs: wrong", bad, "rss", mib(pid, "VmRSS"), "peak", mib(pid, "VmHWM"));
  if (reuse === "package") {
    for (let i = 0; i < 17; i++) await r.render(ok(i), f.inputs, o);
    console.log("17 kept packages of 40 MiB: rss", mib(pid, "VmRSS"), "peak", mib(pid, "VmHWM"));
  }
  r.close();
  await Bun.sleep(200);
}
