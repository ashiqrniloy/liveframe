# Plan 048 Task 12: drawing layout under a strict style CSP

Backlog: "Evaluate an atomic-class route for strict style CSP" (plan 007 F4). Measured 2026-12-03 on `1d80a48` (after
plan 048 Task 11), Bun 1.4.5, Playwright's Chromium, WebKit and Firefox, headless, on one developer machine.

Regenerate:

```bash
timeout 600 bun --conditions liveframe:source bench/css-csp.bench.ts        # bytes, determinism, revisions, client
timeout 120 bun test --conditions liveframe:source src/__tests__/css-csp-browser.test.ts   # the policy record
LIVEFRAME_BROWSER=firefox timeout 120 bun test --conditions liveframe:source src/__tests__/css-csp-browser.test.ts
LIVEFRAME_BROWSER=webkit timeout 120 bun test --conditions liveframe:source src/__tests__/css-csp-browser.test.ts
```

## 1. What a strict policy blocks today

Policy: `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-…' 'report-sample'`, with no
`style-src-attr`, so attributes fall back to `style-src`, where a nonce never applies. The page carries a
server-rendered surface (`renderToString`), then the client hydrates it, renders the same tree with `createRoot` and
with `/dom`, and probes raw writes. The tree's root sets `gap: "space.2"` (scalar) and
`padding: { base: "space.1", "bp.md": "space.3" }` (responsive custom properties).
`src/__tests__/css-csp-browser.test.ts` (`strict_style_csp_blocks_exactly_the_recorded_writes`) asserts the record. It
passes in all three engines.

| Write | Applied | Violation |
| --- | --- | --- |
| Server-rendered `style` attribute (scalar and responsive custom properties) | no | `style-src-attr` |
| The same after `hydrateRoot` | no — hydration keeps the attribute and never rewrites a matching style | — |
| A later revision changing `gap` after hydration | `gap` yes, `padding` no — React writes only the changed property | — |
| React `createRoot`, `style={input.style}` (scalar and `--lf-r-*`) | yes | — |
| `/dom`, `element.style.setProperty(name, value)` (scalar and `--lf-r-*`) | yes | — |
| `/dom` test fixture's `setAttribute("style", "display: contents;")` (app code, not library code) | no | `style-src-attr` ×3 |
| `element.setAttribute("style", …)` | no | `style-src-attr` |
| `element.style.cssText = …` | **yes** in all three engines, though MDN lists it as blocked | — |
| `element.style.display = …`, `style.setProperty("--x", …)` | yes | — |
| `<style nonce>` sheet, and `insertRule` into it | yes | — |
| `<style>` without a nonce (parsed, or created by script) | no | `style-src-elem` |
| Constructed sheet in `document.adoptedStyleSheets` | yes | — |

Findings:

- **The library's own client writes already pass.** `/react` hands `input.style` to the implementation and React
  writes it through the CSSOM. `/dom` documents `element.style.setProperty`, and its only library write
  (`src/dom/overlay.ts`, the scroll lock) is a CSSOM property. A surface rendered only in the browser runs under the
  strict policy today, responsive custom properties included.
- **Only server-rendered markup needs `style-src-attr 'unsafe-inline'`.** Hydration then leaves a surface partly
  styled: a node keeps its unapplied styles until a revision changes that exact property.
- An implementation that writes `style` as an attribute string (`setAttribute`) is blocked; that is app code.
- `docs/styling.md` said "rendered layout uses inline style attributes", which is imprecise. It now says server-rendered
  layout does, and that browser-only surfaces need no allowance.

## 2. Routes compared

| Route | Server output | Client |
| --- | --- | --- |
| **inline** (today) | `style="…"` per styled node | CSSOM property writes |
| **atomic** | one class per distinct declaration, `lf_a_<hash(property:value)>`, plus one sheet of the declarations the tree uses, sorted | class tokens; new declarations `insertRule`d into a constructed, adopted sheet |
| **per-node** | one class per styled node, `lf_n_<hash(surfaceId, nodeId)>`, plus one rule per node | class token; a patch edits the node's rule through `CSSStyleRule.style` |

Both class routes take their declarations from `styleDeclarations` unchanged, so the responsive route is the same:
an atom sets a `--lf-r-*` custom property and the design-system sheet's `.lf_r_<prop>` chain resolves it. The
prototype is `bench/css-csp.bench.ts` with `bench/css-csp-client.tsx`; nothing is exported and `src/css/` is
unchanged.

Workloads: the agent-home tree (679 nodes, 604 styled, 8 responsive values) and a 5,000-node tree made of
agent-home's root repeated under one stack. The 5,000-node tree is a style workload: it is over the 1 MiB byte limit
with its props, and its atoms repeat agent-home's.

### 2.1 Bytes (route-specific text only)

"Markup" is the `style` attributes (inline) or the added class tokens (class routes); slot and `lf_r_*` classes are
common to all routes and excluded.

| Tree | Route | Markup B (gzip) | Sheet B (gzip) | Rules |
| --- | --- | --- | --- | --- |
| agent-home | inline | 121,741 (2,669) | 0 | 0 |
| agent-home | atomic | 39,455 (1,422) | 7,602 (1,745) | 133 |
| agent-home | per-node | 7,559 (3,226) | 125,675 (6,440) | 604 |
| 5,000 nodes | inline | 894,966 (16,920) | 0 | 0 |
| 5,000 nodes | atomic | 289,901 (8,190) | 7,602 (1,745) | 133 |
| 5,000 nodes | per-node | 55,378 (23,186) | 923,709 (43,990) | 4,439 |

Gzipped totals: agent-home 2.7 KB inline, 3.2 KB atomic, 9.7 KB per-node; at 5,000 nodes 16.9 KB, 9.9 KB and 67.2 KB.

### 2.2 Determinism and cacheability

- **Determinism.** Each route's output is identical when projected again with a fresh catalog object (no cache), and
  the printed hashes match across two separate runs.
- **Across revisions.** Over 51 agent-home revisions that each change one row's status, every route's output is
  identical: status changes no style. A revision changing one node's `gap` (`space.2` → `space.4`) leaves the inline
  and atomic sheets unchanged (the `space.4` atom already exists) and changes the per-node sheet.
- **Across trees.** The atomic sheet is shared: core-queue (473 nodes) uses 125 atoms, 124 already in agent-home's
  sheet; rack-module 22 of 31; git-status 2 of 3. All four proof trees together use 143 atoms (8,070 B), so one sheet
  per catalog and design system would be cached once and grow little. The per-node sheet is never shared.

### 2.3 Server cost (Bun, median of 200, `styleDeclarations` plus route output)

| Tree | inline | atomic | per-node |
| --- | --- | --- | --- |
| agent-home | 2.86 ms | 5.49 ms | 4.07 ms |
| 5,000 nodes | 27.8 ms | 51.1 ms | 33.4 ms |

The atomic prototype hashes every declaration on every call; a cache keyed by declaration would remove most of the gap.

### 2.4 Client cost (production bundle; mount = build, apply, forced layout; median of 15)

Patch = toggle one node's `gap` and force layout, mean of 200.

| Engine | Tree | inline mount / patch | atomic mount / patch | per-node mount / patch |
| --- | --- | --- | --- | --- |
| Chromium | agent-home | 5.1 ms / 19 µs | 1.7 ms / 35 µs | 2.8 ms / 300 µs |
| Chromium | 5,000 | 27.9 ms / 38 µs | 9.5 ms / 54 µs | 19.9 ms / 2.35 ms |
| WebKit | agent-home | 11 ms / 190 µs | 10 ms / 125 µs | 13 ms / 8.7 ms |
| WebKit | 5,000 | 98 ms / 365 µs | 41 ms / 335 µs | 72 ms / 57 ms |
| Firefox | agent-home | 11 ms / 450 µs | 6 ms / 435 µs | 12 ms / 1.2 ms |
| Firefox | 5,000 | 59 ms / 370 µs | 25 ms / 375 µs | 75 ms / 3.7 ms |

WebKit and Firefox clamp timers to 1 ms, so their agent-home figures are coarse. In every engine and on both trees, the
computed values of the 25 properties style props map to are identical across the three routes for every element. The
figures isolate the style layer; a real mount adds the adapter's cost on top (`bench/dom.bench.ts`).

- **Atomic** is the cheapest mount in every engine (×1.1–3.0 faster than inline) and patches at inline's cost.
- **Per-node** edits a rule, which invalidates style for the whole sheet: a one-node patch costs 2.4 ms in Chromium
  and 57 ms in WebKit at 5,000 nodes. It is ruled out.

## 3. Security

- **Laws.** Both class routes keep every law. The declarations come from `styleDeclarations`, which validates each
  value before mapping it, so colour props still reach CSS only as `var(--lf-c-*)` of a declared role (law 3), and the
  existing rejection and injection tests in `css-style-props.test.ts` cover the only input. A class name is a hash
  of the mapped declaration (atomic) or of the validated node id (per-node); no tree text reaches a selector or a
  rule. The sheet text is generated by the library, not by widget code (law 1), and gives nothing authority (law 4).
- **A strict policy is reachable with every law intact**: today for browser-rendered surfaces (§1), and for
  server-rendered ones with the atomic route.
- **The risk the stricter policy removes.** `style-src-attr 'unsafe-inline'` lets any HTML injected into the host
  page (a markup injection that cannot run script) style its own elements: cover or hide the real UI, fake controls,
  or position content for clickjacking. Liveframe's tree validation does not create this risk, but the allowance a
  server-rendering host must grant keeps it open for the whole page.

## 4. What building the atomic route would take

Found by the prototype, beyond the API:

1. **Cascade order.** A node can carry a shorthand and its longhand (`padding` and `paddingTop`). Inline order keeps
   the longhand last; the sheet must too. The prototype sorts shorthands before longhands (fewer hyphens first).
2. **Specificity.** An inline declaration beats every app rule. An atom at `(0,1,0)` beats only the rules before it:
   it must follow the design-system sheet (whose `.lf_r_<prop>` resets have the same specificity), and an app's
   primitive CSS with a more specific selector for a style-prop property would now win. The route needs a defined
   priority (a cascade layer the host places, or doubled class selectors), and the spec must say it.
3. **Names.** A 32-bit hash can collide; the route needs an injective encoding or a collision check.
4. **Hydration and lifecycle.** The server sends the sheet in a nonced `<style>`; the client adopts one constructed
   sheet per document and only adds rules. The measured bound is a few hundred rules per catalog and design system.

Proposed API, if built (a minor release, additive): `@arnilo/liveframe/css` gains
`styleClasses(style, catalog, sheet)` returning the node's atom classes and adding their rules to an `AtomSheet`
(`text()` for the server, `insert(CSSStyleSheet)` for the client); `<Surface>` and `/dom`'s `mount` gain
`styles: "inline" | "classes"`, under which `slot("root")` carries the atoms and `style` is empty. Spec §6.4 would drop
"an atomic-class CSP route" from "Outside this projection" and state the priority rule.

## 5. Recommendation

**Do not build now.** The strict policy is already reachable for browser-rendered surfaces, so the requirement binds
only hosts that server-render. No adopter has asked for that combination, and the route has four design obligations
(§4), one of which changes how app primitive CSS and style props interact. The roadmap adds such work when a
measurement or an adopter calls for it.

Keep the backlog entry open at P3, rewritten with this result: build the atomic route (§4's API, a minor release) when
a server-rendering adopter needs a policy without `style-src-attr`. The per-node route is ruled out by its patch cost.
The atomic route's 2–3× cheaper client mount is a secondary reason to revisit it, not a reason to build it alone.

## 6. Owner's answer

**Build** (owner, 2026-12-03), overriding the recommendation. The work is not part of plan 048: the backlog entry
"Evaluate an atomic-class route for strict style CSP" becomes "Build the atomic-class route for strict style CSP",
to be scheduled by a later plan as an additive minor release. That plan's first task designs and decides §4's four
obligations (cascade order, priority over app primitive CSS, injective names, the client sheet lifecycle) and the
API, starting from §4's proposal, before any code. The per-node route stays ruled out.
