import { readWidget } from "./widgets/draft.ts";

/**
 * Install a widget directory on a running host: `bun install-widget.ts widgets/hello [http://127.0.0.1:3300]`. A
 * directory with a template.json installs a template widget. `--upgrade <placement>` then moves that placement to
 * the installed version: the host prints what the version changes and whether the placement still fits, and writes
 * it only with `--approve` (the upgrade loop: classify, rebase, your approval, compare-and-set).
 */
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args.splice(i, name === "--approve" ? 1 : 2).at(1);
};
const approve = args.includes("--approve");
flag("--approve");
const upgrade = flag("--upgrade");
const [dir, host = "http://127.0.0.1:3300"] = args;
if (!dir) {
  console.error("Usage: bun install-widget.ts <widget directory> [host url] [--upgrade <placement> [--approve]]");
  process.exit(2);
}
const response = await fetch(new URL("/widgets", host), {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(await readWidget(dir)),
});
const installed = await response.text();
console.log(response.status, installed);
if (!response.ok || !upgrade) process.exit(response.ok ? 0 : 1);
const { version } = JSON.parse(installed) as { version: string };
const moved = await fetch(new URL(`/placements/${encodeURIComponent(upgrade)}/upgrade`, host), {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ version, approve }),
});
console.log(moved.status, JSON.stringify(await moved.json(), null, 2));
process.exit(moved.ok ? 0 : 1);
