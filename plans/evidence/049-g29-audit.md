# G29: native Windows forced-colours and assistive-technology audit, 0.5.0

**Status: written 2026-12-03 (plan 049 Task 7) as the audit's definition for 0.5.0. Not run.** The owner declined the
run again for 0.5.0, verbatim: "For now, ignore windows. Record for later support"
([decision](../../decision-logs/2026-12-03-1257-benchmark-gate-rule-and-0-5-0-release-gates.md), point 3). The owner
owns the gap. G29 stays open at P2 in `plans/backlog.md` as later Windows support, and `CHANGELOG.md` 0.5.0 lists it as a
known limitation.

Every `Result` cell below is empty. The agent that wrote this file cannot run Windows or a screen reader, so it filled no
cell. Whoever runs the audit fills them and then fixes or defers each fail, as [Recording the result](#recording-the-result)
says.

This file extends [`020-g29-audit.md`](020-g29-audit.md), the 0.2.0 definition. That file's machine record, setup,
pages, sections 1–8 (61 rows) and automated baseline still apply as written and are not copied here. This file adds:

- the automated coverage added since 0.2.0 ([below](#automated-coverage-added-since-020));
- sections 9–14 (49 rows) for what shipped since 0.2.0: recipe motion under reduced motion, the `/dom` adapter, the
  starter's controls and table, and, from 0.5.0, plan 048's overlay helpers, announcement queue (LF-50) and layout props
  (LF-45);
- one result sheet for all 110 rows.

## Automated coverage added since 020

These tests extend 020's "What automation already covers" table. They run in Chromium on Linux, and Firefox and WebKit
where the file says so. They prove the projection and the adapters' DOM. They do not show the Windows palette, native
geometry or a screen reader's speech. If one of them fails on the auditor's machine, that is a release finding, not a
checklist row.

| Covered | Test |
| --- | --- |
| Reduced motion removes every added enter, exit and move transition, and disables named keyframe animations, in `/react` and `/dom` | `reduced_motion_removes_every_added_motion`, `reduced_motion_disables_named_animations` (`src/__tests__/fixtures/motion-browser.ts`, run by `react-motion-browser.test.tsx` and, prefixed `dom_`, `dom-motion-browser.test.ts`); `reduced_motion_removes_transitions` (`css-browser.test.ts`) |
| An exiting row is inert and hidden while its exit plays | `exiting_row_is_inert_and_hidden` (`fixtures/motion-browser.ts`) |
| A recipe gradient is dropped under forced colours | `gradient_is_dropped_in_forced_colours` (`css-design-system.test.ts`) |
| `/dom` portals keep the surface scope and pass the overlay conformance cases | `dom_overlay_keeps_surface_scope`, `helper_dialog_passes_the_overlay_conformance_cases_in_dom` (`conformance-dom-browser.test.ts`) |
| Focus follows a removed row to its neighbour, then the wrapper, inside one surface | `removed_focused_row_moves_focus_to_the_next_row_in_the_surface`, `removed_last_tabbable_falls_back_to_previous_then_wrapper` (`react-browser.test.tsx`) |
| A density switch swaps tokens without a widget render | `density_overlay_swaps_tokens_without_a_widget_render` (`dom-browser.test.ts`, `react-browser.test.tsx`) |
| Starter controls raise one complete intent each; bad input draws safely | `each_new_control_raises_one_complete_intent`, `slider_with_inverted_bounds_clamps`, `date_field_impossible_date_draws_empty`, `stray_radio_is_contained` (`packages/starter/src/__tests__/controls-browser.test.ts`) |
| Starter table headers carry their scope; a pinned column sticks and is opaque | `table_headers_carry_their_scope` (`rich-text.test.ts`); `starter_table_pins_a_column`, `pinned_cell_is_opaque` (`content-browser.test.ts`) |
| The starter chart has a name and a text alternative | `chart_has_a_name_and_a_text_alternative` (`content-browser.test.ts`) |
| Starter overlays open in the surface portal after hydration | `starter_overlays_open_in_the_surface_portal_after_hydration` (`packages/starter/src/__tests__/browser.test.ts`) |
| `openOverlay`: Tab cycles inside a modal; Escape dismisses only the top overlay; focus returns to the opener or its nearest sibling; `close()` waits for the exit motion, and not under reduced motion; scroll lock and inertness go when the surface unmounts | `tab_cycles_inside_a_modal_overlay`, `escape_dismisses_only_the_top_overlay`, `focus_returns_to_the_opener_or_its_nearest_sibling`, `close_resolves_after_exit_motion_and_at_once_under_reduced_motion`, `scroll_lock_and_inertness_are_removed_when_the_surface_unmounts_with_an_open_overlay` (`dom-overlay-browser.test.ts`) |
| Announcements reach the live region in order, repeats speak again, text is never markup, and they are spoken while a modal is open; the queue drops the oldest when full | `announcement_reaches_the_live_region_in_order_and_repeats_speak_again`, `announcement_text_is_never_parsed_as_markup`, `announcement_is_spoken_while_a_modal_is_open` (`surface-live-browser.test.ts`); `announcement_queue_drops_the_oldest_with_an_event_when_full` (`surface-announce.test.ts`) |
| Overlay responsive values follow the surface; a nested container in an overlay keeps resolving | `overlay_responsive_values_follow_the_surface`, `nested_container_in_an_overlay_keeps_container_resolution` (`surface-live-browser.test.ts`) |
| Layout props: a sticky inline inset holds under RTL; a layer orders positioned siblings; a grid child spans tracks; a responsive value follows the nearest container | `sticky_inline_inset_holds_under_rtl`, `layer_orders_two_positioned_siblings`, `grid_child_spans_two_tracks`, `responsive_value_follows_the_nearest_container` (`css-browser.test.ts`) |
| Capture renders a forced-colours cell and reports its media | `forced_colors_cell_differs_and_reports_media` (`preview-capture.test.ts`) |

## Pages for sections 9–14

Sections 1–8 use the proof host (`bun run proof`, `http://127.0.0.1:3000`) as 020 describes. No proof or demo page draws
the starter's kinds, a `/dom` surface, `openOverlay` or `announce`. The browser tests draw them from the fixture clients
below, each served by its test on a random port that closes when the test ends. **The first step of a run is to give
each one an auditor page**: serve the client the way its test does, on a fixed port, and record the URL here. Until
then, sections 9–14 cannot be run, and this is part of the gap the owner holds.

| Section | Fixture client | Served by |
| --- | --- | --- |
| 9. Motion | `src/__tests__/fixtures/dom-motion-client.ts`, `src/__tests__/fixtures/react-motion-client.tsx` | `src/__tests__/fixtures/motion-browser.ts` |
| 10. `/dom` adapter | `src/__tests__/fixtures/dom-client.ts` | `src/__tests__/dom-browser.test.ts` |
| 11. Starter controls and table | `packages/starter/src/__tests__/controls-client.tsx`, `client.tsx`, `windowed-client.tsx` | `controls-browser.test.ts`, `content-browser.test.ts`, `browser.test.ts`, `windowed-browser.test.ts` |
| 12. Overlay helpers | `src/__tests__/fixtures/dom-overlay-client.tsx` | `src/__tests__/dom-overlay-browser.test.ts` |
| 13. Announcements | `src/__tests__/fixtures/surface-live-client.tsx` | `src/__tests__/surface-live-browser.test.ts` |
| 14. Layout props | the pages `css-browser.test.ts` builds for its layout cases | `src/__tests__/css-browser.test.ts` |

Windows' reduced-motion switch is Settings → Accessibility → Visual effects → Animation effects **off**; Edge and Chrome
then report `(prefers-reduced-motion: reduce)`. Check it once in DevTools → Rendering.

## 9. Recipe motion under reduced motion

| ID | Page / control | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| MO-01 | motion page, `/react` and `/dom` | Animation effects on: add, remove and reorder rows | Rows enter, exit and move as the recipe declares; an exiting row cannot be focused and the screen reader does not read it | |
| MO-02 | same | Animation effects off, reload, repeat MO-01 | Every change lands at once: no transition and no keyframe animation | |
| MO-03 | a recipe with a named animation | Animation effects off, enter the state that names it | The animation does not run; the state's other cues still show | |
| MO-04 | motion page, forced colours on | Repeat MO-01 | Moving and exiting rows stay legible in the OS palette; nothing flashes theme colours | |
| MO-05 | motion page | Switch theme or design system during a pass | No motion plays on the switch; focus and the caret stay where they were | |
| MO-06 | motion page, screen reader | Remove the focused row with motion on | Focus moves to the neighbouring row once the exit starts; the reader announces that row, not the leaving one | |

## 10. The `/dom` adapter

Run the same tree through `/dom` and `/react` where both pages exist, and compare.

| ID | Page / control | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| DM-01 | `/dom` page, both systems, forced colours on | Hover, focus, press and select each control | Each state that differs from rest is visible in the OS palette, as FC-07 to FC-12 expect for `/react` | |
| DM-02 | `/dom` page | Tab through, then remove the focused row through an intent | Focus lands on the next row, else the previous, else the surface wrapper; never on `<body>` | |
| DM-03 | `/dom` page | Switch density, then design system, with focus in a field | Focus, caret and typed text survive; no new content is announced | |
| DM-04 | `/dom` page, screen reader (both) | Browse the surface top to bottom | Roles, names and states match the `/react` page for the same tree | |
| DM-05 | `/dom` page | Open each portal overlay | The overlay keeps the surface's design system and theme, and forced colours apply inside it | |
| DM-06 | `/dom` page, 200% and 400% zoom | Reload | Nothing clipped; responsive values follow the surface | |

## 11. The starter's controls and table

The starter's implementations use React Aria Components. Run each row under the starter's design system, light and dark.

| ID | Page / control | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| ST-01 | `radioGroup` | Tab in, then use the arrow keys | One tab stop; the arrows move and check; the reader announces the group name, the radio name, checked and position | |
| ST-02 | `slider` | Arrows, Page Up/Down, Home, End | The value moves within its bounds; the reader announces the value on each move; the thumb and track are visible under forced colours | |
| ST-03 | `dateField` | Tab through the segments, type a date, then an impossible one | Each segment is reachable and named; the impossible date draws empty, not a wrong date | |
| ST-04 | `select` | Open with the keyboard and the mouse, choose, close | Announced as a button with a popup; options are read with their selected state; focus returns to the trigger | |
| ST-05 | `checkbox`, `switch` | Toggle with Space | The role and the checked state are announced; both states are visible under forced colours | |
| ST-06 | `textField` (single and multiline) | Type, then commit | As KB-04 and AT-09 | |
| ST-07 | `table` | Table navigation (NVDA Ctrl+Alt+arrows; Narrator table commands) | The reader announces the row and column headers with each cell | |
| ST-08 | `table`, pinned column | Scroll the table sideways | The pinned column stays put and is opaque; nothing slides visibly under it; table navigation still reads every cell | |
| ST-09 | `table`, alternate rows, forced colours on | Look at the striped rows | The stripes may disappear; no row's meaning depends on them | |
| ST-10 | `menu`, `popover`, `dialog`, `tooltip`, `disclosure`, `tabs` | Run OV-01 to OV-04, KB-02 and AT-05 to AT-08 on the starter's versions | As those rows expect | |
| ST-11 | `chart` | Read with the screen reader; view under forced colours | The chart's name and text alternative are read; record what the series look like in the OS palette | |
| ST-12 | windowed list | Focus a row, then scroll the window range | The focused row keeps focus; the scroll position does not jump; the reader does not re-read the list | |
| ST-13 | `progress` | Read with the screen reader | The role and the value are announced; the bar is visible under forced colours | |

## 12. The overlay helpers (`openOverlay`, LF-50)

| ID | Page / control | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| OH-01 | modal overlay | Open it with the keyboard | Focus moves inside; Tab and Shift+Tab stay inside | |
| OH-02 | modal overlay, screen reader (both) | Browse mode, try to leave the overlay | The background is inert: the virtual cursor cannot reach it; the page does not scroll behind the overlay | |
| OH-03 | nested overlays | Open two, press Escape, then press outside the remaining one | Escape closes only the top one; the outside press closes the next; each dismissal is the app's (`onDismiss`), never an intent | |
| OH-04 | any overlay | Close it with its own control, then remove its opener and close again | Focus returns to the opener, or to its nearest surviving neighbour when the opener is gone | |
| OH-05 | any overlay, animation effects off | Close it | It closes at once and focus returns at once | |
| OH-06 | any overlay, forced colours on | Open it over the page | Its edge is visible; its text is legible in the OS palette | |
| OH-07 | overlay in a narrow surface | Set the surface narrower than the window | The overlay's responsive values follow the surface width, not the window | |
| OH-08 | any overlay | Unmount the surface while it is open | Scroll returns and the page is interactive again | |

## 13. The announcement queue (`announce`, LF-50)

Run with NVDA and Narrator where possible; name the reader in each Result.

| ID | Page / control | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| AN-01 | announce page | Send three polite messages in a row | Each is spoken once, in order, without interrupting the user's own reading | |
| AN-02 | same | Send the same message twice | It is spoken twice | |
| AN-03 | same | Send an assertive message while the reader is speaking | The assertive message interrupts the current speech; queued messages keep their order | |
| AN-04 | same, modal overlay open | Send a message | It is spoken although the background is inert | |
| AN-05 | same | Send a message that contains `<b>` and `&amp;` | The characters are spoken as text; nothing is rendered as markup | |
| AN-06 | same | Send nine messages at once | At most eight wait: the oldest waiting one is dropped and the rest are spoken in order; the page does not stall | |
| AN-07 | same, browse mode | Read the page top to bottom between announcements | The live regions are silent and are not a Tab stop; nothing shows on screen | |
| AN-08 | same, forced colours on | Repeat AN-01 | Same speech; the regions stay invisible | |

## 14. The layout props (LF-45)

| ID | Page / control | Steps | Expected | Result |
| --- | --- | --- | --- | --- |
| LY-01 | grid with `placeArea`, `columnSpan`, `rowSpan` | Tab through, then browse with the reader | Record where visual order and DOM order differ; Tab and reading follow DOM order | |
| LY-02 | positioned siblings with `layer` | Focus a control in the lower layer | The focus ring is not hidden by a higher layer, or record where it is | |
| LY-03 | `position: relative` with `insetLeft`/`insetRight`, `dir="rtl"` page | Look at the inset content in LTR and RTL | The inset follows the reading direction; nothing overlaps text | |
| LY-04 | `overflow: "clip"` region | Tab to a control near the clipped edge | Record whether any focusable control is clipped out of view; sticky children still stick | |
| LY-05 | `container: "inline"` below the surface, 100%, 200% and 400% zoom | Reload at each zoom | Descendants switch at the container's width; nothing clipped or overlapping | |
| LY-06 | density switch | Switch to each declared density | Text and controls stay legible and reachable; focus stays put | |
| LY-07 | all of the above, forced colours on | Repeat LY-01 to LY-06 | Edges and layer order stay visible in the OS palette | |
| LY-08 | `basis` with `ch`, `%` and `size.*` at 400% zoom | Reload | Items wrap or shrink; no horizontal scroll unless the content needs it | |

## Machine

Fill 020's "Prepare the machine" table here for this run.

| Item | Value |
| --- | --- |
| Auditor (owner or named) | |
| Date and commit | |
| Windows edition and build (`winver`) | |
| Display scale and screen size | |
| Browser and version | |
| Screen reader(s) and version | |
| Contrast theme | |
| Transparency effects, animation effects | |
| Zoom levels used | |
| Auditor page URLs for sections 9–14 | |

## Results

Sections 1–8 are the rows of [`020-g29-audit.md`](020-g29-audit.md); record their results here, not in that file.

| ID | Result | ID | Result | ID | Result | ID | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FC-01 | | FC-02 | | FC-03 | | FC-04 | |
| FC-05 | | FC-06 | | FC-07 | | FC-08 | |
| FC-09 | | FC-10 | | FC-11 | | FC-12 | |
| FC-13 | | ED-01 | | ED-02 | | ED-03 | |
| ED-04 | | ED-05 | | OV-01 | | OV-02 | |
| OV-03 | | OV-04 | | OV-05 | | OV-06 | |
| KB-01 | | KB-02 | | KB-03 | | KB-04 | |
| KB-05 | | KB-06 | | KB-07 | | NP-01 | |
| NP-02 | | NP-03 | | NP-04 | | NP-05 | |
| NP-06 | | NP-07 | | NP-08 | | NS-01 | |
| NS-02 | | NS-03 | | NS-04 | | NS-05 | |
| NS-06 | | NS-07 | | AT-01 | | AT-02 | |
| AT-03 | | AT-04 | | AT-05 | | AT-06 | |
| AT-07 | | AT-08 | | AT-09 | | AT-10 | |
| AT-11 | | AT-12 | | AT-13 | | AT-14 | |
| BA-01 | | | | | | | |

Sections 9–14 record their results in their own tables above.

## Recording the result

- Fill `Result` with `pass`, `fail` or `n/a — <reason>`. A fail names the page, the control, the browser and the
  reader in the same cell.
- Screenshots stay local-only under `/evidence/049-g29/` and are not named here: a manual Windows capture has no script
  to regenerate it.
- Each fail is fixed in a numbered task before the release that claims the audit, with a regression test in the owning
  suite where automation can reach it, or deferred with the owner's approval and listed in that release's known
  limitations.
- Close or narrow the G29 line of the backlog entry "Later-phase gaps from the Phase 0 reports" with this record.

## Summary

| Section | Rows | Pass | Fail | n/a |
| --- | --- | --- | --- | --- |
| 1–8 (020) | 61 | | | |
| 9. Motion | 6 | | | |
| 10. `/dom` adapter | 6 | | | |
| 11. Starter controls and table | 13 | | | |
| 12. Overlay helpers | 8 | | | |
| 13. Announcements | 8 | | | |
| 14. Layout props | 8 | | | |
| **Total** | **110** | | | |
