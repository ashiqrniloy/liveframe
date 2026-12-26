# Proposal: one Rust core for everything that receives a Liveframe tree

Status: **draft for the owner, 2026-12-26. Nothing here is approved.** It is separate from [plan 058](../058-Phase-7-Part-AS-Catalog-Structure.md), which goes ahead either way.

## In short

- Write the half of Liveframe that **receives** a tree once, in Rust: check it, apply updates, check what the user does, and work out how each part looks.
- Widgets stay in TSX, and React keeps drawing them on the web.
- Do it in three stages, each with its own go or no-go. **Stage 1, the checker, is worth doing even if Clay never leaves React.** Stage 2 waits for Clay to choose a native client. Stage 3 moves the web to the same core and removes the TypeScript copy.
- The rewrite is only right if it ends with **one** implementation. Stages 1 and 2 leave two for a while, and that is the main risk.

## Why

The receiving half decides what an untrusted widget may show and do. Today it exists only in TypeScript, so every host needs a JavaScript engine to use it.

1. **Clay's server** is Rust. It runs the checker in an embedded engine, and has decided to replace V8 with QuickJS-NG, which has no JIT. Clay's own probe at its largest tree (1,536 nodes) took 86–110 ms at p95, against a limit of 100 ms, and 9.4–10.0 ms for a one-row update, against a limit of 10 ms.
2. **A native client**, if Clay chooses one, needs the same rules without a browser.
3. **A second, unofficial port** is what appears if neither is served: Clay deferred one in November because it would duplicate the rules. A core that Liveframe itself owns removes that objection.

## What moves and what stays

| Part | Today | Proposed |
|---|---|---|
| Widget code, SDK, `render()`, templates, packages, authoring tools, CLI | TypeScript | TypeScript |
| Checking definitions, catalogs, manifests, themes, design systems and trees (`src/formats`, `src/validate`) | TypeScript | Rust |
| Applying updates; checking an intent against what was offered | TypeScript | Rust |
| Surface core: revisions, local state, bindings, per-node changes (`src/surface`) | TypeScript | Rust, stage 2 |
| Resolving recipes, the catalog's `structure` and style props to plain values | TypeScript, straight to CSS | Rust, stage 2 |
| Writing CSS from those values (`src/css`) | TypeScript | TypeScript, reading the core's values |
| Drawing: React, `/dom`, focus, overlays, motion | TypeScript | TypeScript; each native client has its own |
| Formats, JSON Schemas, conformance corpus | Shared data | Unchanged; they judge both versions |

For scale, `src/formats`, `src/validate` and `src/surface` are about 13,800 lines of TypeScript. The trial core was about 1,060 lines of Rust and covers a part of that.

**The hard case is the SDK.** `render()` checks each node while it builds the tree, using the same TypeScript checker, and so do templates. If that stays, two implementations stay. The proposed end state is that the SDK builds the tree and hands its JSON to the core once. That must keep today's errors, which point at the failing node, and the render budget. It is unproven, and stage 3 is where it is decided.

## How each host uses it

- **A Rust server or native client** links the crate. No JavaScript engine is needed for checking.
- **Bun and Node hosts** load it as WebAssembly.
- **React and plain web pages** load the same WebAssembly under today's `<Surface>` and `/dom` interfaces. Apps and their components should not have to change.

## What is known

All measured on one busy Linux machine; the trial code is not in this repository.

| Question | Result |
|---|---|
| Can one core drive React and a native client? | Yes. One live widget ran in both at once, with updates, typing and recovery from damaged updates. React's output matched today's in every compared box and style. |
| Does it follow the same rules? | On what it covers: 8,000 random updates and 123 aimed cases gave the same verdict, tree and completed intents. Error kinds, pointers and messages were **not** compared. |
| Speed, 1,536 nodes, native | Whole tree 3.7–4.5 ms median, 6.2–7.3 ms p95. One changed text 1.0–1.1 ms median, 1.9–2.1 ms p95. This includes parsing and resolving styles. |
| Same tree, today's checker in Bun, which has a JIT | Whole tree 4.4–5.1 ms median, 8.5–16.9 ms p95. One changed text 4.1–4.6 ms median, 7.8–18.3 ms p95. |
| Download, compressed with gzip | Trial core 163 KB. Today's whole React client is 55 KB, of which the checker accounts for most. Compiling for size made it slower and saved only 3 KB. |

What this means:

- **The gain is large where there is no JIT.** Against Clay's QuickJS-NG figures it is roughly ten times faster, though the trees and the machine load differ and the trial checks fewer rules.
- **Against a browser or Bun it is not faster on whole trees.** It is about four times faster on small updates.
- **For the web it costs download size.** The trial core is about three times today's whole client, and it does not yet cover every feature.

**Not covered by the trial core:** conditions and bindings inside the tree, shortcuts, drag and drop, files and resource handles, responsive changes in full, screen-reader announcements, server-side rendering, and checking the definition, theme and design-system documents themselves.

## Alternatives

1. **Keep TypeScript everywhere; embed QuickJS in native hosts.** Cheapest, and it works: Clay's GPUI spike ran the surface core unmodified, passed all 51 tree cases, and used 2.5 to 2.6 MB. It keeps one implementation today. Its weakness is speed at large sizes, and the server figures above. **This is the option to beat, and the right one if stage 1 fails.**
2. **Rust for native hosts, TypeScript for the web, for good.** No download cost, but two implementations of security rules for ever. Acceptable only as the way through stages 1 and 2, or as a knowing fallback if stage 3 fails.
3. **All of Liveframe in Rust.** Rejected: widgets are JavaScript, so an engine is still needed to run them, and authoring gains nothing.
4. **Rust for everything that receives a tree, in stages.** Proposed.

## Stages and gates

### Stage 1: the checker

A crate in this repository that checks trees and updates and answers "was this intent offered?". Clay's server is the first user.

Go on only if:
- every corpus, patch and hash vector passes, with the same error kinds and pointers;
- random and aimed comparisons with the TypeScript checker show no difference, and mistakes planted in the crate are caught;
- at 1,536 nodes on Clay's reference machine, p95 is at most 20 ms for a whole tree and 5 ms for a patch;
- malformed, oversized and deeply nested input never crashes it or exceeds a stated memory bound.

If it fails, stop, and keep QuickJS for checking. Clay loses nothing, because its plan already works that way.

### Stage 2: surface and look, for a native client

Starts only when Clay has decided on a native client. It adds local state, bindings, per-node changes and resolved look, including `structure` from plan 058.

Go on only if the renderer conformance cases that do not depend on a browser pass, and one real Clay widget works in the native client with a screen reader.

### Stage 3: the web, and the end of the TypeScript copy

React, `/dom` and the SDK move to the WebAssembly build.

Go on only if:
- the compressed client, all of it, is no larger than a budget the owner sets first; I suggest 150 KB with gzip, against 55 KB today;
- the existing render, switch and streaming budgets pass in three browsers;
- server rendering and hydration work with no visible delay before the first draw;
- `render()` keeps its budget and its error positions;
- both hosts accept the content-security change below.

If it fails, the owner chooses between alternative 2 and stopping. Until it passes, a release gate runs both versions against the same vectors and random comparisons, and a rule change is not done until both have it.

## Costs and risks

- **Two versions during stages 1 and 2.** In the trial, random testing alone missed five of six planted mistakes; aimed cases were needed. Drift here is a security problem, not a cosmetic one.
- **Content security policy.** Browsers block WebAssembly under a strict `script-src` unless it lists `'wasm-unsafe-eval'` ([MDN](https://developer.mozilla.org/docs/Web/HTTP/Headers/Content-Security-Policy/script-src)). Clay's window policy does not list it today, and Liveframe avoids `eval` for the same kind of policy. Support in Safari and WebKitGTK must be tested.
- **Loading.** WebAssembly is normally started asynchronously, while today's validator is ready at once. Browser limits on starting it synchronously have changed over time and need checking.
- **Patterns.** A `pattern` can mean slightly different things to JavaScript and Rust. The format must define its own small pattern language first.
- **Tools.** This repository uses only Bun. A crate adds a Rust toolchain to development, CI and releases, and a fifth package in lockstep.
- **Contributors** need both languages.

## Decisions this would reopen

- **In Clay:** the checker "runs on in-process QuickJS-NG" (2026-12-24, two days old) and "Rust port deferred" (2026-11-01). The new evidence is the native timing above and an upstream-owned crate. QuickJS-NG stays for configuration and hooks either way. Clay's plan 243 task 6 is where the two meet, so stage 1 is best decided before that task starts.
- **Here:** Bun as the only toolchain, and spec §13's package list. Spec §14 lists renderers other than React and `/dom` as non-goals; stage 2 supplies a core for them and still ships no native renderer.

## Recommendation

Approve **stage 1 only**, as its own decision and plan. It has a user today, its gates are clear, and it can be dropped without loss. Decide stage 2 with Clay's choice of client, and stage 3 on measurements from a complete core.

Run plan 058 first or alongside. Its format, schema, tables, comparison and conformance case serve both versions; only its TypeScript checking and resolving would later be replaced.

## Questions for the owner

1. Is stage 1 worth a second language in this repository, for Clay's server alone?
2. Is a larger web download acceptable for a single implementation, and up to what size?
3. If stage 3 fails its gate, would you accept two versions for good, or go back to one in TypeScript?
