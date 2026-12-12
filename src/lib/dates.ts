import type { Condition, Food, Place } from './types.ts';
import { selectWindow, storageAnswer } from './foods.ts';
import { ApiError } from './validation.ts';

const DAY = 86_400_000;
const timestamp = (date: string) => Date.parse(`${date}T00:00:00.000Z`);
export function currentDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', calendar: 'gregory', numberingSystem: 'latn' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
}
export function addDays(from: string, days: number): string {
  // Date-only inputs cannot locate an hour window within a day; use its earlier calendar date.
  const stamp = timestamp(from) + Math.floor(days) * DAY;
  if (!Number.isFinite(stamp) || stamp > timestamp('9999-12-31') || stamp < timestamp('0001-01-01')) {
    throw new ApiError(422, 'DATE_OUT_OF_RANGE', 'The storage window extends beyond years 0001–9999.', 'from');
  }
  return new Date(stamp).toISOString().slice(0, 10);
}
export type GuidanceStatus = 'fresh' | 'use_soon' | 'past_guidance' | 'not_recommended' | 'unknown';
export function guidanceStatus(maxDays: number | null, remaining: number | null, note: string | null): GuidanceStatus {
  if (note && /not\s+recommended/iu.test(note)) return 'not_recommended';
  if (maxDays === null || remaining === null) return 'unknown';
  if (remaining < 0) return 'past_guidance';
  if (remaining <= Math.max(2, maxDays / 4)) return 'use_soon';
  return 'fresh';
}
export function useBy(food: Food, place: Place, condition: Condition, from: string, today: string, locale: string, tz: string) {
  if (from > today) throw new ApiError(422, 'FUTURE_FROM_DATE', 'The starting date must not be after today.', 'from');
  const window = selectWindow(food, place, condition);
  const earliest = window.min_days === null ? null : addDays(from, window.min_days);
  const latest = window.max_days === null ? null : addDays(from, window.max_days);
  const remaining = latest === null ? null : Math.round((timestamp(latest) - timestamp(today)) / DAY);
  const status = guidanceStatus(window.max_days, remaining, window.note);
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC', calendar: 'gregory' });
  const formatted = (value: string | null) => value === null ? null : formatter.format(new Date(timestamp(value)));
  return {
    ...storageAnswer(food, place, condition, locale), from, today, tz,
    earliest, latest, earliest_formatted: formatted(earliest), latest_formatted: formatted(latest),
    days_remaining: remaining, status,
  };
}
export function eatFirst<T extends { index: number; food: { id: number; name: string }; latest: string | null; days_remaining: number | null; status: GuidanceStatus }>(items: T[]) {
  return [...items].sort((a, b) => (a.latest ?? '9999-99-99').localeCompare(b.latest ?? '9999-99-99') || a.index - b.index)
    .map((item) => ({ index: item.index, food_id: item.food.id, name: item.food.name, latest: item.latest, days_remaining: item.days_remaining, status: item.status }));
}
