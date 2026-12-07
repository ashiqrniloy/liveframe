import { expect, test } from "bun:test";
import { cellText, nextSelection, rowKeyOf, windowOf } from "../data-table.tsx";

test("a_row_is_keyed_by_a_string_or_integer_member_that_fits_the_carry", () => {
  expect(rowKeyOf({ id: "t1" }, "id")).toBe("t1");
  expect(rowKeyOf({ id: 42 }, "id")).toBe("42");
  // Absent, fractional, structured or too long: the row cannot be selected.
  expect(rowKeyOf({ title: "x" }, "id")).toBeUndefined();
  expect(rowKeyOf({ id: 1.5 }, "id")).toBeUndefined();
  expect(rowKeyOf({ id: ["a"] }, "id")).toBeUndefined();
  expect(rowKeyOf({ id: "k".repeat(129) }, "id")).toBeUndefined();
});

test("a_cell_draws_a_scalar_member_as_text_and_anything_else_empty", () => {
  const row = { title: "Done", count: 3, open: false, owner: null, tags: ["a"] };
  expect(["title", "count", "open"].map((key) => cellText(row, key))).toEqual(["Done", "3", "false"]);
  // A key the row schema does not declare, a null and a structured member draw an empty cell.
  expect(["missing", "owner", "tags", "toString"].map((key) => cellText(row, key))).toEqual(["", "", "", ""]);
});

test("the_drawn_window_starts_at_an_even_index", () => {
  for (const top of [0, 36, 37 * 36, 1001 * 36 + 5]) {
    const slice = windowOf(top, 360, 36, 100000);
    expect(slice.start % 2).toBe(0);
    expect(slice.start).toBeLessThanOrEqual(Math.floor(top / 36));
    expect(slice.end).toBeGreaterThanOrEqual(slice.last);
  }
  // Never past what is loaded.
  expect(windowOf(10000, 360, 36, 31)).toEqual({ start: 30, end: 31, last: 288 });
});

test("select_all_stays_all_except_these_over_rows_not_drawn", () => {
  const none = { mode: "include", keys: [] } as const;
  const all = nextSelection("all", none, ["a", "b"]);
  expect(all).toEqual({ mode: "exclude", keys: [] });
  // Clearing a drawn row excludes it; rows outside the slice keep their exclusion.
  const cleared = nextSelection(new Set(["a"]), { mode: "exclude", keys: ["z"] }, ["a", "b"]);
  expect(cleared).toEqual({ mode: "exclude", keys: ["z", "b"] });
  // Selecting it again removes it from the exclusions.
  expect(nextSelection(new Set(["a", "b"]), { mode: "exclude", keys: ["z", "b"] }, ["a", "b"])).toEqual({
    mode: "exclude",
    keys: ["z"],
  });
  // Clearing every box is "none"; a plain selection lists its keys.
  expect(nextSelection(new Set(), { mode: "exclude", keys: [] }, ["a"])).toEqual(none);
  expect(nextSelection(new Set(["a"]), none, ["a", "b"])).toEqual({ mode: "include", keys: ["a"] });
  // More keys than the carry holds is refused, not truncated.
  const many = Array.from({ length: 257 }, (_, i) => `k${i}`);
  expect(nextSelection(new Set(many), none, many)).toBeUndefined();
});
