# Plan 058: does the table draw what the CSS drew?

Method: `proof/scripts/compare-structure.ts` mounts a tree on a host's own conformance page, applies the old structural CSS and the new (the table's sheet plus the remaining app CSS) to that one unchanged page, and compares every element's rectangle (0.1 px) and all its computed styles. Nothing else can differ between the two readings: no render, timer or observer runs between them. Transitions and animations are off in both.

## Proof

Regenerate: `bun --conditions liveframe:source proof/scripts/compare-structure.ts` (about 60 s). Old CSS: `proof/tests/fixtures/primitives-before-structure.css`.

Drawn: every scenario of every proof widget, the conformance examples, one drawing per styled state (menus, lists and dialogs open where the state needs it), and a gallery of what no scenario draws: grids taller than their rows, a word wider than its track, a disclosure inside a disclosure, and parts standing in a line of text. Certified and Rack, at 1,000, 600 and 360 px. Drawings of up to 150 elements are also read with `open`, `data-selected`, `data-disabled` and `data-hovered` forced on every slot.

| Result | |
|---|---|
| Elements compared | about 50,000 |
| Boxes that moved | **0** |
| Computed styles that changed | 1: a ghost button's `text-align` is `start`, was `left` |

`start` and `left` are the same in left-to-right text. In right-to-left text the label now starts on the right, as the decision's rule on edges asks.

**Certified parity** (`proof/scripts/parity.ts`, snapshots restored for the run from the commits in `proof/references/SOURCES.md`): 10,545, 7,921 and 5,802 pixels differ at 1,440, 1,024 and 390 px (0.78%, 0.84%, 1.007%). These are exactly the counts `proof/PARITY.md` has recorded since plan 021 Task 13.4. The plan's 0.72 / 0.75 / 0.97% are the older figures from before that task.

## Does the comparison see mistakes?

`the_comparison_finds_every_planted_mistake` (`proof/tests/structure-comparison.test.ts`) plants, one at a time:

- every word of the table dropped (83 words, one version each);
- six entries altered, those that only restate a browser default;
- a button 0.1 rem shorter, the thumb's app rule dropped, and the callout's column without its zero minimum.

All are found except 14 dropped words whose loss changes nothing here, because the browser or the parent already does the same. The test pins that list with the reason for each. They stay in the table for renderers without CSS; altered, they are found.

At least 17 planted mistakes move no box and are found by computed style alone, such as a heading that no longer balances its lines.

## Starter

Regenerate: the same script with `starter-react` or `starter-dom` (about 15 s each). Old CSS: `packages/starter/src/__tests__/primitives-0.5.0.css`, the sheet as published.

Drawn: the example with every kind, the hydration examples, one drawing per styled state, and a gallery (a rail in a box taller than its rows, a word wider than its track, parts in a line of text, a slider and a meter with a label longer than their column). 1,000, 600 and 360 px, by the React implementations and by the framework-free ones.

| | React | `/dom` |
|---|---|---|
| Elements compared | 5,179 | 4,743 |
| Boxes that moved | **0** | **0** |
| Computed styles that changed | 3 | the same 3 |

The three, none of which moves anything: `text-align: left` is `start` on a select's trigger; `align-items: flex-start` is `start` on an upload; `flex-direction: column` is `row` on `slider` and `meter`, which are grids and carried the word from an earlier rule.

With the generated part removed from `primitiveCss`, the same test reports more than 100 moved boxes.

| Sheet | 0.5.0 | Now | Growth |
|---|---|---|---|
| `primitiveCss`, raw | 7,072 B | 11,349 B | 60% |
| `primitiveCss`, gzip | 1,818 B | 2,153 B | **18%** |

The gzip growth is above the plan's 10% line, so it goes to the owner. The cause is one rule per class, each with its `:where([data-lf-ds])` scope, where the hand-written sheet joined classes that share a body.

## Demo host

Its own tests compare it, against the packed library (`bun run demo:test`, `tests/structure.test.ts`): every kind and styled state, and the two layout pages with three surfaces nested in slots. No box moved. One computed style changed, `text-align` on ghost buttons, as in the proof. The old CSS has no state rule, so a state forced on the outer surface that reached a surface in its slot would be a difference; there is none.
