// Plan 057 Task 9: a seeded stream of node ids and of trees with broken ids, for the key-path tests of
// `validator-rules.test.ts`. `broken-ids-baseline.json` holds the validator's errors for these trees, captured
// before the key-path check stopped using a regular expression.

/** The key-path grammar as `src/validate/structure.ts` held it before plan 057 Task 9: the oracle. */
export const keyPathGrammar = /^(?:[a-zA-Z0-9_.!~*'():-]|%[0-9A-F]{2})+(?:\/(?:[a-zA-Z0-9_.!~*'():-]|%[0-9A-F]{2})+)*$/;

/** mulberry32: a fixed seed keeps every run on the same stream. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Every class the grammar tells apart: each kept character, `/` alone and doubled, escapes with upper, lower,
// non-hex and missing digits, and characters it refuses (space, control, 2-, 3- and 4-byte, a lone surrogate).
const pieces = [
  ..."azAZ09_.!~*'():-",
  "row",
  "/",
  "//",
  "%",
  "%2F",
  "%2f",
  "%af",
  "%AF",
  "%G1",
  "%A",
  "%%41",
  " ",
  "\n",
  "é",
  "中",
  "😀",
  "\uD800",
  "#",
  "+",
];

/** `count` strings of zero to six pieces. */
export function seededIds(seed: number, count: number): string[] {
  const next = random(seed);
  return Array.from({ length: count }, () =>
    Array.from({ length: Math.floor(next() * 7) }, () => pieces[Math.floor(next() * pieces.length)]).join(""),
  );
}

type Node = { id: string; kind: string; props: Record<string, unknown>; children?: Node[] };

/**
 * `count` trees of a stack, its child stacks and their text leaves. Most ids are correct; the rest are a seeded
 * suffix under the parent, the parent's id without its `/`, another parent's prefix, a duplicate, or a changed
 * root id. One tree in four names a seeded `focus`.
 */
export function seededBrokenTrees(seed: number, count: number, base: Record<string, unknown>): unknown[] {
  const next = random(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] as T;
  const suffixes = seededIds(seed + 1, 64);
  const idUnder = (parentId: string, key: string, siblings: readonly Node[]): string => {
    const roll = next();
    if (roll < 0.6) return `${parentId}/${key}`;
    if (roll < 0.75) return `${parentId}/${pick(suffixes)}`;
    if (roll < 0.82) return `${parentId}${key}`;
    if (roll < 0.89) return `root/elsewhere/${key}`;
    if (roll < 0.95 && siblings.length) return pick(siblings).id;
    return key;
  };
  return Array.from({ length: count }, () => {
    const root: Node = { id: next() < 0.95 ? "root" : pick(["Root", "root/", ""]), kind: "stack", props: {} };
    root.children = [];
    for (let i = 0; i < 1 + Math.floor(next() * 4); i++) {
      const group: Node = { id: idUnder(root.id, `g${i}`, root.children), kind: "stack", props: {}, children: [] };
      for (let j = 0; j < Math.floor(next() * 4); j++)
        group.children?.push({
          id: idUnder(group.id, `t${j}`, group.children),
          kind: "text",
          props: { text: `${i}.${j}` },
        });
      root.children.push(group);
    }
    const tree: Record<string, unknown> = { ...base, root };
    if (next() < 0.25) tree.focus = pick([`root/${pick(suffixes)}`, pick(suffixes), "root", "root/g0"]);
    return tree;
  });
}
