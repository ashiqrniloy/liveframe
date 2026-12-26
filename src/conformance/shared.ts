// What the browser suites and the suite for renderers without a browser judge by the same rule. No DOM.
import type { StructureEntry } from "../formats/structure.ts";
import type { TreeIntent, UiNode, UiTree } from "../index.ts";

/** Every node of `tree`, breadth first. */
export function nodesOf(tree: UiTree): UiNode[] {
  const nodes: UiNode[] = [tree.root];
  for (const node of nodes) nodes.push(...(node.children ?? []));
  return nodes;
}

/** Every intent of every node in a tree. */
export const intentsOf = (tree: UiTree): TreeIntent[] =>
  nodesOf(tree).flatMap((node) => Object.values(node.events ?? {}));

/** A kind the catalog does not declare. */
export function unknownKind(definitions: readonly { readonly kind: string }[]): string {
  let kind = "conformanceUnknownKind";
  while (definitions.some((definition) => definition.kind === kind)) kind += "X";
  return kind;
}

/** Whether nothing can stretch or squeeze a part, so its width and height are the table's; `own` words are not. */
export function rigid(words: StructureEntry, own: (word: keyof StructureEntry | "position") => boolean): boolean {
  const flexible = ["minWidth", "maxWidth", "minHeight", "maxHeight", "grow", "basis"] as const;
  return (
    flexible.every((word) => !words[word] && !own(word)) &&
    ((words.shrink === 0 && !own("shrink")) || (words.place === "over" && !own("position")))
  );
}

/** A size in `px`, `rem` or `em` as pixels; undefined for one that depends on more than the table. */
export function pixels(size: unknown, rem: number, em: number): number | undefined {
  const [, amount, unit] = /^([\d.]+)(px|rem|em)$/.exec(String(size)) ?? [];
  return amount ? Number(amount) * (unit === "px" ? 1 : unit === "rem" ? rem : em) : undefined;
}
