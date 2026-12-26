/**
 * Compares each host's structural CSS before and after its catalog had a `structure` table (`compare-sheets.ts`).
 * Exits 1 when a box moved.
 *
 * bun --conditions liveframe:source proof/scripts/compare-structure.ts [proof | starter-react | starter-dom]
 *
 * The demo host uses the packed library only, so its own tests compare it (`bun run demo:test`).
 */
import { chromium } from "playwright";
import { starterSubjects } from "../../packages/starter/src/__tests__/structure-subjects.ts";
import { proofSubject } from "../tests/fixtures/structure-subject.ts";
import { compareSheets, summary, WIDTHS } from "./compare-sheets.ts";

const starter = await starterSubjects();
const subjects = {
  proof: await proofSubject(),
  "starter-react": starter.react,
  "starter-dom": starter.dom,
};
const only = Bun.argv[2];
if (only && !Object.hasOwn(subjects, only)) throw new Error(`Expected one of ${Object.keys(subjects).join(", ")}`);
const browser = await chromium.launch();
let failed = false;
try {
  for (const [name, subject] of Object.entries(subjects)) {
    if (only && only !== name) continue;
    const start = performance.now();
    const { elements, found } = await compareSheets(browser, { ...subject, after: [subject.after] });
    const lines = summary(found[0] ?? []);
    console.log(
      `${name}: ${subject.drawings.length} drawings, ${subject.styles.length} design systems, ${WIDTHS.join("/")} px, ${elements} elements, ${lines.length} kinds of difference, ${((performance.now() - start) / 1000).toFixed(1)} s`,
    );
    for (const line of lines) console.log(`  ${line}`);
    failed ||= (found[0] ?? []).some(({ property }) => property === "box");
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
