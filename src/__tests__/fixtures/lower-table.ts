// Plan 054 Task 3: design §3's probe strings and what `$lower` makes of them (ECMA-262 `toLowerCase`, the Unicode
// default lowercase mapping). Every character is from Unicode 15.0 or earlier, so every engine must agree.
export const LOWER_TABLE: readonly (readonly [string, string])[] = [
  ["Ship The Importer", "ship the importer"],
  ["\u{c0}\u{c9}\u{ce}\u{d5}\u{dc} \u{c7}\u{df}", "\u{e0}\u{e9}\u{ee}\u{f5}\u{fc} \u{e7}\u{df}"],
  // Dotted capital I keeps its dot as a combining mark.
  ["\u{130}stanbul", "i\u{307}stanbul"],
  // Capital sharp s lowers to ß; ß stays.
  ["STRASSE \u{df} \u{1e9e}", "strasse \u{df} \u{df}"],
  // Deseret: surrogate pairs.
  ["\u{10400}\u{10401} Deseret", "\u{10428}\u{10429} deseret"],
  // A word-final capital sigma lowers to ς.
  ["\u{39f}\u{394}\u{39f}\u{3a3} \u{3a3}\u{391}\u{3a3}", "\u{3bf}\u{3b4}\u{3bf}\u{3c2} \u{3c3}\u{3b1}\u{3c2}"],
  // Title case ǅ.
  ["\u{1c4} \u{1c5} \u{1c6}", "\u{1c6} \u{1c6} \u{1c6}"],
  ["K \u{3a9} \u{c5}", "k \u{3c9} \u{e5}"],
  // Kelvin, ohm and angstrom signs.
  ["\u{212a} \u{2126} \u{212b}", "k \u{3c9} \u{e5}"],
  ["\u{216b} \u{24b6}", "\u{217b} \u{24d0}"],
  // Cherokee capital letters lower to the small letters Unicode 8.0 added.
  ["\u{13a0}", "\u{ab70}"],
  // Already lowercase: unchanged.
  ["\u{1c80}", "\u{1c80}"],
];
