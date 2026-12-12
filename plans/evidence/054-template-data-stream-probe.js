// Plan 054 Task 1: one JSON line of lowercase, toFixed and code-point sort results. Compare the output of
//   bun plans/evidence/054-template-data-stream-probe.js, node plans/evidence/054-template-data-stream-probe.js,
// and the same text evaluated in QuickJS (quickjs-emscripten-core 0.32.0, release-sync variant).
// Pure probe, run in every engine: prints one JSON line.
const strings = [
  "Ship The Importer",
  "ÀÉÎÕÜ Çß",
  "İstanbul",
  "STRASSE ß ẞ",
  "𐐀𐐁 Deseret",
  "ΟΔΟΣ ΣΑΣ",
  "Ǆ ǅ ǆ",
  "K Ω Å",
  "Ⅻ Ⓐ",
  "Ꭰ",
  "ᲀ",
];
const lower = strings.map((s) => [...s.toLowerCase()].map((c) => c.codePointAt(0).toString(16)).join(" "));
const fixed = [1.005, 2.5, -2.5, 0.125, 1234567.891, 1e20, 123.456e-7, -0.0001, 0.5, 1.45].map((x) => [
  x.toFixed(2),
  x.toFixed(0),
  x.toFixed(6),
]);
const cp = (a, b) => {
  for (let i = 0; ; ) {
    const x = a.codePointAt(i),
      y = b.codePointAt(i);
    if (x === undefined || y === undefined) return (x === undefined ? 0 : 1) - (y === undefined ? 0 : 1);
    if (x !== y) return x - y;
    i += x > 0xffff ? 2 : 1;
  }
};
const sorted = ["b", "a", "\u{1F600}", "￿", "B", "é", "e"].sort(cp);
const out = JSON.stringify({ lower, fixed, sorted });
typeof print === "function" && typeof console === "undefined" ? print(out) : console.log(out);
