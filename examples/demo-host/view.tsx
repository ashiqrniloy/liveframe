import type { Intent, IntentOrigin, Manifest, UiTree } from "@arnilo/liveframe";
import { createRenderer } from "@arnilo/liveframe/react";
import { catalog, designSystem, theme, validatorFor } from "./app.ts";
import { implementations } from "./primitives/index.tsx";

const { Surface } = createRenderer({ catalog, implementations });
const fallback = <p>Widget unavailable</p>;

/** Draws a tree the server rendered. <Surface> validates every arrival against the widget's manifest (law 2). */
export function DemoSurface({
  tree,
  manifest,
  onIntent,
  onNavigate,
}: {
  tree: UiTree;
  manifest: Manifest;
  onIntent: (intent: Intent, origin: IntentOrigin) => void;
  /** The app's router: a widget's `navigate` arrives here, checked against `capabilities.navigation`, never as an intent. */
  onNavigate?: (to: string) => void;
}) {
  return (
    <Surface
      tree={tree}
      validator={validatorFor(manifest)}
      theme={theme}
      designSystem={designSystem}
      onIntent={onIntent}
      {...(onNavigate ? { onNavigate } : {})}
      fallback={fallback}
    />
  );
}
