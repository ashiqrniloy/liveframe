/** Every surface root, the outer one's portal and a nested surface's alike, ends the scope around it. */
const LIMIT = "[data-lf-ds]";
/** The conditional blocks whose rules are rewritten in place; `@keyframes` and `@property` are left as they are. */
const GROUPING = /^@(?:media|container|starting-style|supports)\b/;

/** Splits `text` on `separator` outside quotes, brackets and parentheses. */
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  return [...parts, text.slice(start)];
}

/** The top-level rules of `css`, each with the whitespace before it, and the text after the last one. */
function topRules(css: string): { rules: { lead: string; prelude: string; body: string }[]; tail: string } {
  const rules: { lead: string; prelude: string; body: string }[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  let open = 0;
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "{" && depth++ === 0) open = i;
    else if (char === "}" && --depth === 0) {
      const head = css.slice(start, open);
      const prelude = head.trimStart();
      rules.push({ lead: head.slice(0, head.length - prelude.length), prelude, body: css.slice(open + 1, i) });
      start = i + 1;
    }
  }
  return { rules, tail: css.slice(start) };
}

/** The index of the `)` closing the parenthesis open before `from`; quoted text (a version) may hold any character. */
function closing(text: string, from: number): number {
  let depth = 1;
  let quote = "";
  for (let i = from; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")" && --depth === 0) return i;
  }
  return text.length;
}

/** `:where(<root>) <selector>` as its root and selector; any other item (a root rule, `>`) stays as it is. */
function descendant(item: string): { root: string; selector: string } | undefined {
  const open = ":where(".length;
  if (!item.startsWith(":where(")) return undefined;
  const close = closing(item, open);
  const rest = item.slice(close + 1);
  return rest.startsWith(" ") ? { root: item.slice(open, close), selector: rest.slice(1) } : undefined;
}

/** One style rule: root items keep the rule, and each root's descendant items move into one `@scope` block. */
function scopeRule(prelude: string, body: string): string {
  const kept: string[] = [];
  const scoped = new Map<string, string[]>();
  for (const item of splitTop(prelude, ",")) {
    const found = descendant(item);
    if (!found) kept.push(item);
    else scoped.set(found.root, [...(scoped.get(found.root) ?? []), found.selector]);
  }
  return [
    ...(kept.length ? [`${kept.join(",")}{${body}}`] : []),
    ...[...scoped].map(([root, selectors]) => `@scope (${root}) to (${LIMIT}){${selectors.join(",")}{${body}}}`),
  ].join("");
}

/**
 * The nested projection (spec §6.4): each descendant rule `:where(<root>) <selector>{…}` of a projected sheet
 * becomes `@scope (<root>) to ([data-lf-ds]){<selector>{…}}`, so no rule crosses into a surface nested inside.
 * Rules that match the root itself stay unscoped, and conditional blocks are rewritten inside. Specificity is
 * unchanged: a scoped selector without `:scope` or `&` adds nothing. It reads only the projection's own output.
 */
export function nestedRules(css: string): string {
  const { rules, tail } = topRules(css);
  return (
    rules
      .map(({ lead, prelude, body }) => {
        if (!prelude.startsWith("@")) return lead + scopeRule(prelude, body);
        return `${lead}${prelude}{${GROUPING.test(prelude) ? nestedRules(body) : body}}`;
      })
      .join("") + tail
  );
}
