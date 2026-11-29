import type { Page } from "playwright";
import { Suspense } from "react";
import { renderToString } from "react-dom/server";
import { compileValidator, type IntentOrigin } from "../../index.ts";
import { binding } from "../../react/implement.ts";
import { createRenderer } from "../../react/index.ts";
import { type ConformanceCase, check } from "../case.ts";
import { type BrowserFixtures, browserCases, browserSuiteCases, settle } from "../renderer/browser.ts";
import type { PageOptions, Styles } from "./page.tsx";
import { recording, streamToString } from "./server.tsx";

export type { BrowserFixtures };

/** Cases drive the adopter's page; this module never launches a browser or a server. */
export function rendererBrowserSuite(
  options: PageOptions & {
    page(): Page | Promise<Page>;
    url: string;
    examples: readonly unknown[];
    fixtures: BrowserFixtures;
  },
): ConformanceCase[] {
  return browserSuiteCases(options, {
    async every_example_hydrates_without_mismatch(page: Page, styles: Styles, rule: string) {
      const { Surface } = createRenderer(options);
      const validator = compileValidator(options);
      check(options.examples.length, rule, "§13", ["Missing hydration examples"]);
      for (const tree of options.examples) {
        const checked = validator.validateTree(tree);
        check(checked.ok, rule, "§11", checked.ok ? [] : checked.errors);
        const markup = renderToString(
          <Surface {...styles} validator={validator} tree={tree} fallback={options.fallback} onIntent={() => {}} />,
        );
        const messages: string[] = [];
        const capture = (message: { type(): string; text(): string }) => {
          if (message.type() === "error") messages.push(message.text());
        };
        page.on("console", capture);
        try {
          const result = await page.evaluate(
            async ({ markup, tree, styles }) =>
              (window.liveframeConformance.hydrate as NonNullable<typeof window.liveframeConformance.hydrate>)(
                markup,
                tree,
                styles,
              ),
            { markup, tree, styles },
          );
          check(!result.errors.length && result.retained && !messages.length, rule, "§11", [
            ...result.errors,
            ...messages,
            `Server nodes retained: ${result.retained}`,
          ]);
        } finally {
          page.off("console", capture);
        }
      }
    },
    async surface_hydrates_inside_suspense_without_recoverable_errors(page: Page, styles: Styles, rule: string) {
      const recorder = recording(options.implementations);
      const { Surface } = createRenderer({ ...options, implementations: recorder.implementations });
      const validator = compileValidator(options);
      const declared = new Set(
        options.implementations.flatMap((implementation) =>
          implementation[binding].portal ? [implementation[binding].definition.kind] : [],
        ),
      );
      const [interaction] = options.fixtures.interactions;
      check(options.examples.length && interaction, rule, "§13", ["Missing hydration examples or interactions"]);
      for (const tree of [...options.examples, interaction.tree]) {
        const checked = validator.validateTree(tree);
        check(checked.ok, rule, "§11", checked.ok ? [] : checked.errors);
        recorder.take();
        const markup = await streamToString(
          <Suspense fallback={null}>
            <Surface {...styles} validator={validator} tree={tree} fallback={options.fallback} onIntent={() => {}} />
          </Suspense>,
        );
        const served = recorder.take();
        const messages: string[] = [];
        const capture = (message: { type(): string; text(): string }) => {
          if (message.type() === "error") messages.push(message.text());
        };
        page.on("console", capture);
        try {
          const result = await page.evaluate(
            async ({ markup, tree, styles }) =>
              (window.liveframeConformance.hydrate as NonNullable<typeof window.liveframeConformance.hydrate>)(
                markup,
                tree,
                styles,
                true,
              ),
            { markup, tree, styles },
          );
          await settle(page);
          check(!result.errors.length && result.retained && !messages.length, rule, "§11", [
            ...result.errors,
            ...messages,
            `Server nodes retained: ${result.retained}`,
          ]);
          // Each node the server drew draws once while hydrating; only a declared one draws again, given the portal.
          const draws = await page.evaluate(() =>
            (window.liveframeConformance.draws as NonNullable<typeof window.liveframeConformance.draws>)(),
          );
          const redrawn = served.filter(
            ({ kind, domId }) => draws[domId] !== 1 && !(declared.has(kind) && draws[domId] === 2),
          );
          check(!redrawn.length, rule, "§11", [
            `Drawn other than once while hydrating: ${redrawn.map(({ kind, domId }) => `${kind} ${domId} (${draws[domId] ?? 0})`).join(", ")}`,
          ]);
          if (tree !== interaction.tree) continue;
          // An intent raised after hydration carries the revision the surface accepted.
          await interaction.act(page);
          await settle(page);
          const origins: IntentOrigin[] = await page.evaluate(() =>
            window.liveframeConformance.emissions().map(({ origin }) => origin),
          );
          check(origins.length && origins.every((origin) => origin.revision === checked.value.revision), rule, "§8", [
            `Expected intents at revision ${checked.value.revision}; received ${JSON.stringify(origins)}`,
          ]);
        } finally {
          page.off("console", capture);
        }
      }
    },
    ...browserCases(options, {
      // The fallback as React renders it, parsed by the page as the wrapper's markup is.
      fallbackMarkup: (page) =>
        page.evaluate((markup) => {
          const template = document.createElement("template");
          template.innerHTML = markup;
          return template.innerHTML;
        }, renderToString(options.fallback)),
    }),
  });
}
