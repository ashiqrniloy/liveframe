// The upload cases of the shared renderer suite (spec §11): a primitive hands a file to the app's uploader, and the
// handle it answered reaches the host only through an event that carries a file handle. A failed upload, a malformed
// answer or a missing uploader is reported without the uploader's text, and nothing is emitted (law 2, law 4).
import type { Page } from "playwright";
import { compileValidator, type UiTree, validateCatalog } from "../../index.ts";
import type { SurfaceEvent } from "../../surface/index.ts";
import { check } from "../case.ts";
import { FETCHER_SECRET, type PageSettings, type Styles, type SuiteOptions } from "./page.ts";
import type { ResourceHarness } from "./resources.ts";

export type UploadFixtures = {
  /**
   * `tree` binds an event that carries a file handle to an action; `act` makes its primitive upload a file and raise
   * that event with the handle it got back. Needed when the catalog declares an event that carries a handle.
   */
  upload?: { tree: UiTree; act(page: Page): Promise<unknown> };
};

/** The token the page's uploader issues; only an intent may carry it, never an event. */
const TOKEN = "lf-conformance-upload";

const configure = (page: Page, settings: PageSettings) =>
  page.evaluate((next) => window.liveframeConformance.configure(next), settings as never);
const events = (page: Page): Promise<SurfaceEvent[]> => page.evaluate(() => window.liveframeConformance.events());
const emissions = (page: Page) => page.evaluate(() => window.liveframeConformance.emissions());
const asked = (page: Page) => page.evaluate(() => window.liveframeConformance.uploads());

export function uploadCases(
  options: SuiteOptions & { fixtures: UploadFixtures },
  { mount, settle }: Pick<ResourceHarness, "mount" | "settle">,
) {
  /** The fixture, or undefined when no event carries a handle and every case passes. */
  function fixtureFor(rule: string) {
    const catalog = validateCatalog(options.catalog);
    const carried =
      catalog.ok &&
      catalog.value.definitions.some((definition) =>
        Object.values(definition.events).some(({ carries }) => typeof carries === "object" && "handle" in carries),
      );
    if (!carried) return undefined;
    const fixture = options.fixtures.upload;
    check(fixture, rule, "§13", ["Missing upload fixture: the catalog declares an event that carries a handle"]);
    check(compileValidator(options).validateTree(fixture.tree).ok, rule, "§13", [
      "The upload fixture's tree must be valid",
    ]);
    return fixture;
  }
  async function attempt(
    page: Page,
    styles: Styles,
    settings: PageSettings,
    fixture: { tree: UiTree; act(page: Page): Promise<unknown> },
  ) {
    await configure(page, settings);
    await mount(page, fixture.tree, styles);
    await settle(page);
    await fixture.act(page);
    await settle(page);
  }

  return {
    async upload_emits_the_uploaders_handle(page: Page, styles: Styles, rule: string) {
      const fixture = fixtureFor(rule);
      if (!fixture) return;
      await attempt(page, styles, { uploads: { token: TOKEN } }, fixture);
      const [resource] = await asked(page);
      check(resource !== undefined, rule, "§11", ["The fixture's act did not reach the app's uploader"]);
      const sent = await emissions(page);
      const handle = JSON.stringify({ $handle: TOKEN, of: resource });
      check(sent.length === 1 && JSON.stringify(sent[0]?.intent).includes(handle), rule, "§11", [
        `Expected one intent carrying the uploader's handle ${handle}, got ${sent.length}`,
      ]);
      const reported = await events(page);
      check(!reported.some((event) => event.type === "upload-rejected"), rule, "§11", ["A good upload was rejected"]);
      check(!JSON.stringify(reported).includes(TOKEN), rule, "§11", ["A SurfaceEvent carried the handle's token"]);
    },
    async rejected_upload_raises_upload_rejected(page: Page, styles: Styles, rule: string) {
      const fixture = fixtureFor(rule);
      if (!fixture) return;
      const refusals: [string, PageSettings][] = [
        ["a failing uploader", { uploads: { fail: true } }],
        ["a missing uploader", {}],
        ["an answer of another resource", { uploads: { answer: { $handle: TOKEN, of: "lf.conformance.other" } } }],
        ["an answer that is not a handle", { uploads: { answer: TOKEN } }],
      ];
      for (const [what, settings] of refusals) {
        await attempt(page, styles, settings, fixture);
        const reported = await events(page);
        check(
          reported.some((event) => event.type === "upload-rejected"),
          rule,
          "§11",
          [`${what} raised no upload-rejected`],
        );
        check(!JSON.stringify(reported).includes(FETCHER_SECRET), rule, "§11", [
          `upload-rejected carried the uploader's error text after ${what}`,
        ]);
        check(!(await emissions(page)).length, rule, "§11", [`${what} still raised an intent`]);
      }
    },
  };
}
