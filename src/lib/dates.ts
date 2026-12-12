import type { Condition, Food, Place } from './types.ts';
import { storageAnswer, type TempUnit } from './foods.ts';
import { ApiError, date } from './validation.ts';

const DAY = 86_400_000;
const timestamp = (date: string) => Date.parse(`${date}T00:00:00.000Z`);
export function currentDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', calendar: 'gregory', numberingSystem: 'latn' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
}
export function addDays(from: string, days: number): string {
  if (!Number.isInteger(days)) throw new ApiError(422, 'TIME_REQUIRED', 'A fractional day needs a start time.', 'from_datetime');
  const stamp = timestamp(from) + days * DAY;
  if (!Number.isFinite(stamp) || stamp > timestamp('9999-12-31') || stamp < timestamp('0001-01-01')) {
    throw new ApiError(422, 'DATE_OUT_OF_RANGE', 'The storage window extends beyond years 0001–9999.', 'from');
  }
  return new Date(stamp).toISOString().slice(0, 10);
}
export type GuidanceStatus = 'fresh' | 'use_soon' | 'past_guidance' | 'not_recommended' | 'unknown' | 'insufficient_time_information';
export function guidanceStatus(maxDays: number | null, remaining: number | null, note: string | null): GuidanceStatus {
  if (note && /not\s+recommended/iu.test(note)) return 'not_recommended';
  if (maxDays === null || remaining === null) return 'unknown';
  if (remaining < 0) return 'past_guidance';
  if (remaining <= Math.max(2, maxDays / 4)) return 'use_soon';
  return 'fresh';
}
export const dateStyles = ['short', 'medium', 'long', 'full'] as const;
export function datetime(value: unknown, field: string): string {
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) {
    date(value.slice(0, 10), field);
    const stamp = Date.parse(value);
    if (Number.isFinite(stamp) && stamp >= timestamp('0001-01-01') && stamp < timestamp('9999-12-31') + DAY) return value;
  }
  throw new ApiError(400, 'INVALID_DATETIME', 'Provide an ISO date and time with Z or a numeric offset such as +07:00.', field);
}

export function referenceClock(today: unknown, instant: unknown, tz: string, now: () => Date) {
  if (today !== undefined && instant !== undefined) throw new ApiError(400, 'DUPLICATE_PARAMETER', 'Supply today or now_datetime once.', 'today');
  if (today !== undefined) return { today: date(today, 'today'), instant: null };
  const clock = instant === undefined ? now() : new Date(datetime(instant, 'now_datetime'));
  return { today: currentDate(clock, tz), instant: clock.toISOString() };
}

export function startClock(from: unknown, instant: unknown, prepared: unknown) {
  const start = instant === undefined ? null : datetime(instant, 'from_datetime');
  const preparation = prepared === undefined ? null : datetime(prepared, 'prepared_datetime');
  if (start && from !== undefined && date(from, 'from') !== start.slice(0, 10)) {
    throw new ApiError(400, 'INVALID_DATE', 'The starting dates must agree.', 'from');
  }
  return { from: start?.slice(0, 10) ?? date(from, 'from'), start, preparation };
}

type Times = { start: string | null; instant: string | null; preparation: string | null };

function hourly(answer: ReturnType<typeof storageAnswer>, { start, instant, preparation }: Times) {
  const feeding = answer.time_basis === 'feeding_started';
  const hours = answer.time_basis === 'immediate_refrigeration_at_preparation' ? 24 : answer.window.max;
  const begin = start ? Date.parse(start) : null;
  const reference = instant ? Date.parse(instant) : null;
  if (begin !== null && reference !== null && begin > reference) {
    throw new ApiError(422, 'FUTURE_FROM_DATE', 'Start time must not be in the future.', 'from_datetime');
  }
  if (preparation && begin !== null && Date.parse(preparation) > begin) {
    throw new ApiError(422, 'INVALID_PREPARATION', 'Preparation must precede feeding.', 'prepared_datetime');
  }
  let end = begin === null || hours === null || (feeding && !preparation) ? null : begin + hours * 3600000;
  if (end !== null && preparation) end = Math.min(end, Date.parse(preparation) + 7200000);
  if (end !== null && (!Number.isFinite(end) || end >= timestamp('9999-12-31') + DAY)) {
    throw new ApiError(422, 'DATE_OUT_OF_RANGE', 'The storage window extends beyond year 9999.', 'from_datetime');
  }
  const status: GuidanceStatus = answer.not_recommended ? 'not_recommended'
    : end === null || reference === null ? 'insufficient_time_information'
    : reference >= end ? 'past_guidance' : 'use_soon';
  return { latest_datetime: end === null ? null : new Date(end).toISOString(), status };
}

type Formats = { date: Intl.DateTimeFormat; number: Intl.NumberFormat };
export function dateFormats(locale: string, dateStyle: typeof dateStyles[number]): Formats {
  return {
    date: new Intl.DateTimeFormat(locale, { dateStyle, timeZone: 'UTC', calendar: 'gregory' }),
    number: new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }),
  };
}

export function useBy(food: Food, place: Place, condition: Condition | undefined, from: string, today: string,
  locale: string, tz: string, dateStyle: typeof dateStyles[number] = 'medium', unit: TempUnit = 'C',
  times: Times = { start: null, instant: null, preparation: null }, formats?: Formats) {
  if (!times.start && from > today) throw new ApiError(422, 'FUTURE_FROM_DATE', 'The starting date must not be after today.', 'from');
  const answer = storageAnswer(food, place, condition, locale, unit, formats?.number);
  if (times.preparation && (answer.time_basis !== 'feeding_started' || !times.start)) {
    throw new ApiError(400, 'INVALID_PREPARATION', 'Use prepared_datetime only with the feeding start time for prepared formula.', 'prepared_datetime');
  }
  const base = { ...answer, from, today, tz, date_style: dateStyle, from_datetime: times.start,
    prepared_datetime: times.preparation, now_datetime: answer.requires_time ? times.instant : null };
  if (answer.requires_time) {
    return { ...base, earliest: null, latest: null, earliest_formatted: null, latest_formatted: null,
      days_remaining: null, ...hourly(answer, times) };
  }
  if (from > today) throw new ApiError(422, 'FUTURE_FROM_DATE', 'The starting date must not be after today.', 'from');
  const { window } = answer;
  const earliest = window.min_days === null ? null : addDays(from, window.min_days);
  const latest = window.max_days === null ? null : addDays(from, window.max_days);
  const remaining = latest === null ? null : Math.round((timestamp(latest) - timestamp(today)) / DAY);
  const status = answer.not_recommended ? 'not_recommended' : guidanceStatus(window.max_days, remaining, window.note);
  const formatter = formats?.date ?? new Intl.DateTimeFormat(locale, { dateStyle, timeZone: 'UTC', calendar: 'gregory' });
  const formatted = (value: string | null) => value === null ? null : formatter.format(new Date(timestamp(value)));
  return {
    ...base, latest_datetime: null,
    earliest, latest, earliest_formatted: formatted(earliest), latest_formatted: formatted(latest),
    days_remaining: remaining, status,
  };
}
export function eatFirst<T extends { index: number; food: { id: number; name: string }; latest: string | null; latest_datetime?: string | null; days_remaining: number | null; status: GuidanceStatus }>(items: T[]) {
  const deadline = (item: T) => item.latest_datetime ?? item.latest ?? '9999-99-99';
  return [...items].sort((a, b) => deadline(a).localeCompare(deadline(b)) || a.index - b.index)
    .map((item) => ({ index: item.index, food_id: item.food.id, name: item.food.name, latest: item.latest, latest_datetime: item.latest_datetime ?? null, days_remaining: item.days_remaining, status: item.status }));
}
