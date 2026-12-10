import type { Intent, IntentOrigin, Manifest, UiTree } from "@arnilo/liveframe";
import { createRenderer, type Fill } from "@arnilo/liveframe/react";
import type { ResourceFetcher } from "@arnilo/liveframe/surface";
import { catalog, designSystem, theme, validatorFor } from "./app.ts";
import { implementations } from "./primitives/index.tsx";

const { Surface } = createRenderer({ catalog, implementations });
const fallback = <p>Widget unavailable</p>;

/**
 * The page fetcher: a handle prop's pages come from the app's own endpoint, which reads them as the signed-in viewer.
 * No page is an intent, and the surface validates each one before a primitive reads it.
 */
const fetchPage: ResourceFetcher = async ({ handle, cursor, limit }) => {
  const response = await fetch("/resources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handle, cursor, limit }),
  });
  if (!response.ok) throw new Error("Page unavailable");
  return response.json();
};

/** Draws a tree the server rendered. <Surface> validates every arrival against the widget's manifest (law 2). */
export function DemoSurface({
  tree,
  manifest,
  onIntent,
  onNavigate,
  fill,
}: {
  tree: UiTree;
  manifest: Manifest;
  onIntent: (intent: Intent, origin: IntentOrigin) => void;
  /** The app's router: a widget's `navigate` arrives here, checked against `capabilities.navigation`, never as an intent. */
  onNavigate?: (to: string) => void;
  /** For a layout widget: the surfaces to draw in each of its slot nodes, by the node's name. */
  fill?: Fill;
}) {
  return (
    <Surface
      tree={tree}
      validator={validatorFor(manifest)}
      theme={theme}
      designSystem={designSystem}
      onIntent={onIntent}
      resources={fetchPage}
      {...(onNavigate ? { onNavigate } : {})}
      {...(fill ? { fill } : {})}
      fallback={fallback}
    />
  );
}
