// Number and date formatting over a locale record the host supplies as source data (spec §7.1, §7.6).
// Pure arithmetic: no `Intl`, no `toLocaleString`, no `Date`, so every engine draws the same string.
import { arr, type Infer, int, type LanguageSchema, obj, str, union } from "../schema.ts";

const text = (maxLength: number) => str({ maxLength });
const list = (items: LanguageSchema, n: number) => arr(items, { minItems: n, maxItems: n });

/** The fields a `{ part: "field" }` may name. */
const FIELDS = [
  "year",
  "year2",
  "month",
  "month2",
  "monthName",
  "monthShort",
  "day",
  "day2",
  "weekday",
  "weekdayShort",
  "hour",
  "hour2",
  "hour12",
  "minute2",
  "second2",
  "period",
] as const;
type Field = (typeof FIELDS)[number];

const part = union("part", {
  text: obj({ text: text(16) }),
  field: obj({ field: str({ maxLength: 12, enum: FIELDS }) }),
  number: obj({}),
  date: obj({}),
  time: obj({}),
});
const parts = (maxItems: number) => arr(part, { maxItems });

/**
 * One locale's separators, digits, names and patterns, as data (design N.8). The host answers it from its own
 * locale data for the viewer's locale, through a source whose `result` is this schema. Every shape is closed and
 * every string bounded, so a record carries no markup and no pattern the formatter interprets.
 */
export const localeRecordSchema = obj({
  number: obj({
    decimal: text(8),
    group: text(8),
    minus: text(8),
    digits: list(text(8), 10),
    primary: int({ minimum: 0, maximum: 9 }),
    secondary: int({ minimum: 0, maximum: 9 }),
    percent: parts(8),
  }),
  calendar: obj({
    months: list(text(32), 12),
    monthsShort: list(text(32), 12),
    days: list(text(32), 7),
    daysShort: list(text(32), 7),
    periods: list(text(16), 2),
  }),
  date: obj({ short: parts(16), medium: parts(16), long: parts(16), full: parts(16) }),
  time: obj({ short: parts(16), medium: parts(16) }),
  dateTime: parts(8),
});
export type LocaleRecord = Infer<typeof localeRecordSchema>;
type Part = LocaleRecord["dateTime"][number];

const sorted = (entries: [string, unknown][]) =>
  Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** A schema's keywords with sorted keys and without `description` and `deprecated`, at every level. */
function bare(schema: LanguageSchema): unknown {
  return sorted(
    Object.entries(schema)
      .filter(([key]) => key !== "description" && key !== "deprecated")
      .map(([key, value]): [string, unknown] => {
        if (key === "items") return [key, bare(value as LanguageSchema)];
        if (key === "properties" || key === "mapping")
          return [key, sorted(Object.entries(value as object).map(([name, child]) => [name, bare(child)]))];
        return [key, value];
      }),
  );
}
const RECORD = JSON.stringify(bare(localeRecordSchema));

/** Whether `schema` is `localeRecordSchema`, annotations aside (design N.3). */
export const isLocaleRecordSchema = (schema: LanguageSchema) => JSON.stringify(bare(schema)) === RECORD;

/** Reports a formatting failure at one operand: 0 the value, 1 the options, 2 the record. */
export type Bad = (operand: 0 | 1 | 2, message: string, member?: string) => never;

export type NumberOptions = {
  readonly style?: "decimal" | "percent";
  readonly minFraction?: number;
  readonly maxFraction?: number;
  readonly grouping?: boolean;
};

/** `maxFraction` when the options leave it out: 3, or 0 for a percent, and never below `minFraction`. */
export const maxFractionOf = (o: NumberOptions) =>
  o.maxFraction ?? Math.max(o.style === "percent" ? 0 : 3, o.minFraction ?? 0);

function localDigits(digits: string, record: LocaleRecord): string {
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    const code = digits.charCodeAt(i) - 48;
    out += code >= 0 && code <= 9 ? record.number.digits[code] : digits[i];
  }
  return out;
}

function grouped(whole: string, record: LocaleRecord): string {
  const { primary, secondary, group } = record.number;
  const n = whole.length;
  if (primary === 0 || n <= primary) return localDigits(whole, record);
  const size = secondary || primary;
  // The leading group holds what the primary group and the whole secondary groups leave.
  const first = (n - primary) % size || size;
  let out = localDigits(whole.slice(0, first), record);
  for (let i = first; i < n - primary; i += size) out += group + localDigits(whole.slice(i, i + size), record);
  return out + group + localDigits(whole.slice(n - primary), record);
}

/** `x` in the record's digits and separators (design N.4–N.5). */
export function formatNumber(x: number, o: NumberOptions, record: LocaleRecord, bad: Bad): string {
  const percent = o.style === "percent";
  const value = percent ? x * 100 : x;
  if (!Number.isFinite(value) || Math.abs(value) >= 1e21) bad(0, "Expected a finite number below 1e21 in magnitude");
  const minFraction = o.minFraction ?? 0;
  // `toFixed` is exact in every engine: the nearest decimal, the larger on a tie (ECMA-262).
  const fixed = Math.abs(value).toFixed(maxFractionOf(o));
  const point = fixed.indexOf(".");
  const whole = point < 0 ? fixed : fixed.slice(0, point);
  let fraction = point < 0 ? "" : fixed.slice(point + 1);
  let end = fraction.length;
  while (end > minFraction && fraction.charCodeAt(end - 1) === 48) end--;
  fraction = fraction.slice(0, end);
  const negative = value < 0 && /[1-9]/.test(fixed);
  let number = o.grouping === false ? localDigits(whole, record) : grouped(whole, record);
  if (fraction) number += record.number.decimal + localDigits(fraction, record);
  if (negative) number = record.number.minus + number;
  if (!percent) return number;
  let out = "";
  for (const p of record.number.percent) {
    if (p.part === "text") out += p.text;
    else if (p.part === "number") out += number;
    else bad(2, `A "${p.part}" part is not allowed in number.percent`);
  }
  return out;
}

export type DateOptions = {
  readonly date?: "short" | "medium" | "long" | "full";
  readonly time?: "short" | "medium";
};

/** A parsed date value: the civil fields in UTC, and whether it has a time. */
type Civil = { year: number; month: number; day: number; minutes: number; seconds: number; instant: boolean };

const DIGIT = (s: string, i: number) => {
  const d = s.charCodeAt(i) - 48;
  return d >= 0 && d <= 9 ? d : Number.NaN;
};
const field = (s: string, from: number, width: number) => {
  let n = 0;
  for (let i = from; i < from + width; i++) n = n * 10 + DIGIT(s, i);
  return n;
};
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y: number, m: number) =>
  m === 2 ? (leap(y) ? 29 : 28) : m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;

/** `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]Z`, by fixed width (design N.6). */
function parseDate(s: string, bad: Bad): Civil {
  const n = s.length;
  const instant = n === 20 || n === 24;
  const shaped =
    (n === 10 || instant) &&
    s[4] === "-" &&
    s[7] === "-" &&
    (!instant || (s[10] === "T" && s[13] === ":" && s[16] === ":" && s[n - 1] === "Z" && (n === 20 || s[19] === ".")));
  const year = field(s, 0, 4);
  const month = field(s, 5, 2);
  const day = field(s, 8, 2);
  const hour = instant ? field(s, 11, 2) : 0;
  const minute = instant ? field(s, 14, 2) : 0;
  const second = instant ? field(s, 17, 2) : 0;
  const millis = n === 24 ? field(s, 20, 3) : 0;
  if (
    !shaped ||
    !(year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= monthDays(year, month)) ||
    !(hour <= 23 && minute <= 59 && second <= 59 && millis >= 0)
  )
    bad(0, "Expected a date YYYY-MM-DD or an instant YYYY-MM-DDTHH:MM:SS[.fff]Z, years 0001–9999");
  return { year, month, day, minutes: hour * 60 + minute, seconds: second, instant };
}

/** Days since 1970-01-01 in the proleptic Gregorian calendar (H. Hinnant's `days_from_civil`). */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The civil date of a day number (`civil_from_days`). */
function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day: doy - Math.floor((153 * mp + 2) / 5) + 1 };
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** `value` in the record's names and patterns, in UTC or at `offset` minutes (design N.6–N.7). */
export function formatDate(value: string, o: DateOptions, offset: number, record: LocaleRecord, bad: Bad): string {
  const parsed = parseDate(value, bad);
  if (o.time !== undefined && !parsed.instant) bad(1, "A calendar date has no time", "time");
  let days = daysFromCivil(parsed.year, parsed.month, parsed.day);
  let minutes = parsed.minutes;
  if (parsed.instant) {
    if (!(Number.isInteger(offset) && offset >= -840 && offset <= 840))
      bad(1, "Expected an offset from -840 to 840 minutes", "offset");
    minutes += offset;
    days += Math.floor(minutes / 1440);
    minutes -= Math.floor(minutes / 1440) * 1440;
  }
  const { year, month, day } = civilFromDays(days);
  if (year < 1 || year > 9999) bad(0, "The offset moves the date outside years 0001–9999");
  const m: Moment = { year, month, day, weekday: (((days + 4) % 7) + 7) % 7, minutes, seconds: parsed.seconds };
  const date = o.date === undefined ? "" : pattern(record.date[o.date], "date", m, record, bad);
  const time = o.time === undefined ? "" : pattern(record.time[o.time], "time", m, record, bad);
  if (o.time === undefined) return date;
  if (o.date === undefined) return time;
  let out = "";
  for (const p of record.dateTime) {
    if (p.part === "text") out += p.text;
    else if (p.part === "date") out += date;
    else if (p.part === "time") out += time;
    else bad(2, `A "${p.part}" part is not allowed in dateTime`);
  }
  return out;
}

/** A civil date and time of day, in the zone the offset chose. */
type Moment = { year: number; month: number; day: number; weekday: number; minutes: number; seconds: number };

function fieldText(field: Field, m: Moment, record: LocaleRecord): string {
  const c = record.calendar;
  const hour = Math.floor(m.minutes / 60);
  switch (field) {
    case "year":
      return localDigits(String(m.year), record);
    case "year2":
      return localDigits(pad2(m.year % 100), record);
    case "month":
      return localDigits(String(m.month), record);
    case "month2":
      return localDigits(pad2(m.month), record);
    case "monthName":
      return c.months[m.month - 1] as string;
    case "monthShort":
      return c.monthsShort[m.month - 1] as string;
    case "day":
      return localDigits(String(m.day), record);
    case "day2":
      return localDigits(pad2(m.day), record);
    case "weekday":
      return c.days[m.weekday] as string;
    case "weekdayShort":
      return c.daysShort[m.weekday] as string;
    case "hour":
      return localDigits(String(hour), record);
    case "hour2":
      return localDigits(pad2(hour), record);
    case "hour12":
      return localDigits(String(hour % 12 || 12), record);
    case "minute2":
      return localDigits(pad2(m.minutes % 60), record);
    case "second2":
      return localDigits(pad2(m.seconds), record);
    case "period":
      return c.periods[hour < 12 ? 0 : 1] as string;
  }
}

function pattern(parts: readonly Part[], where: "date" | "time", m: Moment, record: LocaleRecord, bad: Bad): string {
  let out = "";
  for (const p of parts) {
    if (p.part === "text") out += p.text;
    else if (p.part === "field") out += fieldText(p.field, m, record);
    else bad(2, `A "${p.part}" part is not allowed in a ${where} pattern`);
  }
  return out;
}
