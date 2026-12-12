// Plan 054 Task 1 cost script (throwaway: prototypes of the proposed operators, not the shipped code).
//   timeout 300s bun --conditions liveframe:source plans/evidence/054-template-data-stream-cost.ts
import { evaluate } from "../../src/template/expr.ts";

const time = (f: () => unknown, runs = 9) => {
  for (let i = 0; i < 5; i++) f();
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const s = Bun.nanoseconds();
    f();
    t.push(Bun.nanoseconds() - s);
  }
  return t.sort((a, b) => a - b)[runs >> 1] as number;
};
// Baseline: nested maps that spend all 1,000,000 steps.
const a = Array.from({ length: 1000 }, (_, i) => i);
const nested = {
  $map: {
    in: { $path: "a" },
    as: "x",
    value: { $map: { in: { $path: "a" }, as: "y", value: { $add: [{ $path: "x" }, { $path: "y" }] } } },
  },
};
const r = evaluate(nested, { a });
const base = time(() => evaluate(nested, { a }));
console.log(
  "baseline nested maps",
  r.ok ? "ok" : r.errors[0]?.kind,
  (base / 1e6).toFixed(3),
  "ms",
  (base / 1e6).toFixed(2),
  "ns/step",
);
// Native unit costs.
const n = 65536;
const nums = Array.from({ length: n }, () => Math.random() * 1e6);
const strs = nums.map((x) => `row-${x.toString(36)}`);
const cp = (x: string, y: string) => {
  for (let i = 0; ; ) {
    const p = x.codePointAt(i),
      q = y.codePointAt(i);
    if (p === undefined || q === undefined) return (p === undefined ? 0 : 1) - (q === undefined ? 0 : 1);
    if (p !== q) return p - q;
    i += p > 0xffff ? 2 : 1;
  }
};
const lg = Math.ceil(Math.log2(n));
const tn = time(() =>
  nums.map((v, i) => [v, i]).sort((x, y) => (x[0] as number) - (y[0] as number) || (x[1] as number) - (y[1] as number)),
);
const ts = time(() => strs.slice().sort(cp));
console.log(
  "sort numbers",
  (tn / (n * lg)).toFixed(2),
  "ns/comparison;",
  "strings",
  (ts / (n * lg)).toFixed(2),
  "ns/comparison (keys ~15 units)",
);
const keys = nums.map((x) => `k${Math.floor(x) % 1000}`);
const tg = time(() => {
  const m = new Map<string, unknown[]>();
  for (let i = 0; i < n; i++) {
    const k = keys[i] as string;
    const g = m.get(k);
    if (g) g.push(i);
    else m.set(k, [i]);
  }
  return [...m].map(([key, items]) => ({ key, items }));
});
console.log("groupBy", (tg / n).toFixed(2), "ns/item (1000 groups)");
const tm = time(() => {
  let m = -Infinity;
  for (const v of nums) if (v > m) m = v;
  return m;
});
console.log("min/max", (tm / n).toFixed(2), "ns/item");
const big = "Ship The Importer ÀÉÎ ".repeat(50_000);
const tl = time(() => big.toLowerCase());
console.log("toLowerCase", (tl / big.length).toFixed(3), "ns/unit over", big.length, "units");
// formatNumber prototype: toFixed, grouping, digit and separator substitution.
const rec = {
  decimal: ",",
  group: ".",
  minus: "-",
  digits: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
  primary: 3,
  secondary: 3,
};
const fmt = (x: number, d: number) => {
  const neg = x < 0;
  const s = Math.abs(x).toFixed(d);
  const dot = s.indexOf(".");
  let int = dot < 0 ? s : s.slice(0, dot);
  const frac = dot < 0 ? "" : s.slice(dot + 1);
  let out = "";
  let size = rec.primary;
  while (int.length > size) {
    out = rec.group + int.slice(-size) + out;
    int = int.slice(0, -size);
    size = rec.secondary;
  }
  out = int + out;
  if (frac) out += rec.decimal + frac;
  let mapped = "";
  for (const ch of out) {
    const c = ch.charCodeAt(0) - 48;
    mapped += c >= 0 && c <= 9 ? rec.digits[c] : ch;
  }
  return neg && /[1-9]/.test(s) ? rec.minus + mapped : mapped;
};
const tf = time(() => {
  let k = 0;
  for (let i = 0; i < n; i++) k += fmt(nums[i] as number, 2).length;
  return k;
});
console.log("formatNumber prototype", (tf / n).toFixed(1), "ns/call", fmt(1234567.891, 2), fmt(-0.001, 2));
// formatDate prototype: fixed-width parse, civil-from-days, parts.
const days = (y: number, m: number, d: number) => {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
};
const parts = [["day2"], [". "], ["monthName"], [" "], ["year"]];
const months = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
const fd = (s: string) => {
  const y = +s.slice(0, 4),
    m = +s.slice(5, 7),
    d = +s.slice(8, 10);
  const w = ((days(y, m, d) % 7) + 11) % 7;
  let o = "";
  for (const [p] of parts)
    o += p === "day2" ? String(d).padStart(2, "0") : p === "monthName" ? months[m - 1] : p === "year" ? String(y) : p;
  return o + w;
};
const tdz = time(() => {
  let k = 0;
  for (let i = 0; i < n; i++) k += fd("2026-12-12T10:00:00Z").length;
  return k;
});
console.log("formatDate prototype", (tdz / n).toFixed(1), "ns/call", fd("2026-12-12T10:00:00Z"));

// --- merge sort and $lower under the proposed charges ---
{
  let steps = 0;
  let units = 0;
  const cmpNum = (a: number, b: number) => {
    steps += 3;
    return a - b;
  };
  const cmpStr = (a: string, b: string) => {
    steps += 3;
    const n = Math.min(a.length, b.length);
    let i = 0;
    while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
    units += i + 1;
    if (i === n) return a.length - b.length;
    let x = a.charCodeAt(i),
      y = b.charCodeAt(i);
    if (x >= 0xd800 && y >= 0xd800) {
      x = x >= 0xe000 ? x - 0x800 : x + 0x2000;
      y = y >= 0xe000 ? y - 0x800 : y + 0x2000;
    }
    return x - y;
  };
  function msort<T>(keys: T[], cmp: (a: T, b: T) => number): number[] {
    const n = keys.length;
    let src = Array.from({ length: n }, (_, i) => i);
    let dst = new Array<number>(n);
    for (let w = 1; w < n; w *= 2) {
      for (let lo = 0; lo < n; lo += 2 * w) {
        const mid = Math.min(lo + w, n),
          hi = Math.min(lo + 2 * w, n);
        let i = lo,
          j = mid,
          k = lo;
        while (i < mid && j < hi) dst[k++] = cmp(keys[src[j]!]!, keys[src[i]!]!) < 0 ? src[j++]! : src[i++]!;
        while (i < mid) dst[k++] = src[i++]!;
        while (j < hi) dst[k++] = src[j++]!;
      }
      [src, dst] = [dst, src];
    }
    return src;
  }
  const n = 20000,
    lg = Math.ceil(Math.log2(n));
  const nums = Array.from({ length: n }, () => Math.random());
  const tn = time(() => {
    steps = 1 + 2 * n;
    msort(nums, cmpNum);
  });
  console.log(
    `numbers n=${n}: charged ${1 + 2 * n + 3 * n * lg} steps up front, comparisons made ${(steps - 1 - 2 * n) / 3} <= ${n * lg}; ${(tn / 1e6).toFixed(2)} ms`,
  );
  for (const L of [16, 256]) {
    const prefix = "x".repeat(L - 6);
    const strs = Array.from({ length: n }, () => prefix + Math.random().toString(36).slice(2, 8));
    let total = 0;
    const ts = time(() => {
      steps = 0;
      units = 0;
      msort(strs, cmpStr);
      total = 1 + 2 * n + 3 * n * lg + Math.ceil(units / 6);
    });
    console.log(
      `strings L=${L} n=${n}: ${total} steps, ${(ts / 1e6).toFixed(2)} ms, ${(ts / total).toFixed(2)} ns/step`,
    );
  }
  const eng = time(() => nums.slice().sort((a, b) => a - b));
  console.log(`engine sort numbers n=${n}: ${(eng / 1e6).toFixed(2)} ms`);
  const ascii = "ship the importer ".repeat(58000),
    mixed = "ÀÉÎÕÜ ΟΔΟΣ İ ".repeat(80000);
  for (const [name, s] of [
    ["ascii", ascii],
    ["non-ascii", mixed],
  ] as const) {
    const t = time(() => s.toUpperCase().toLowerCase());
    const t2 = time(() => s.toLowerCase());
    console.log(
      `toLowerCase ${name}: ${(t2 / s.length).toFixed(2)} ns/unit, ${s.length} units, charged ${Math.ceil(s.length / 6)} steps -> ${(t2 / Math.ceil(s.length / 6)).toFixed(2)} ns/step`,
    );
    void t;
  }
}
