// Shadow-piercing DOM helpers shared by the conformance browser cases (spec §11, §13).
import type { Page } from "playwright";

/** The conformance host's drawn HTML, piercing its open shadow root when mounted through `<lf-surface>`. */
export function conformanceHtml(page: Page): Promise<string> {
  return page.evaluate(() => {
    const host = document.querySelector("[data-lf-conformance]");
    return (host?.shadowRoot ?? host)?.innerHTML ?? "";
  });
}
