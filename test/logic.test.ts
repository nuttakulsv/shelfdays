import { describe, expect, it } from 'vitest';
import { attribution, cookingAnswer, fahrenheitToCelsius, resolveFood, search, storageAnswer } from '../src/lib/foods.ts';
import { addDays, currentDate, eatFirst, guidanceStatus, useBy } from '../src/lib/dates.ts';
import { choice, date, integer, locale, object, text, zone } from '../src/lib/validation.ts';
import { data } from './helpers.ts';

const food = data.foods[0];
describe('food search and answers', () => {
  it.each([['EGG', [4]], ['eggs', [4]], ['berry', [2, 6]], ['berries', [2, 6]], ['cafe', [2]], ['CAFÉ', [2]], ['salted', [1]], ['poultry', [3]]])('finds %s', (q, ids) => {
    expect(search(data.foods, q).map((f) => f.id)).toEqual(ids);
  });
  it('ranks exact, prefix, word, substring with stable ties', () => {
    const foods = ['Preapple', 'An Apple Pie', 'Apple Pie', 'Apple'].map((name, index) => ({ ...food, id: index + 1, name, keywords: [], subtitle: null }));
    expect(search(foods, 'apple').map((f) => f.id)).toEqual([4, 3, 2, 1]);
  });
  it('supports empty listings, no matches, and punctuation-only searches', () => {
    expect(search(data.foods, '')).toHaveLength(6);
    expect(search(data.foods, 'nonexistent')).toEqual([]);
    expect(search(data.foods, '!!!')).toEqual([]);
  });
  it('resolves IDs, exact names and unique keyword matches', () => {
    expect(resolveFood(data, '1').id).toBe(1);
    expect(resolveFood(data, 'test eggs').id).toBe(4);
    expect(resolveFood(data, 'broth').id).toBe(5);
  });
  it.each(['999', 'missing'])('rejects unknown food %s', (value) => expect(() => resolveFood(data, value)).toThrow());
  it('rejects ambiguous names', () => expect(() => resolveFood(data, 'berry')).toThrow('More than one'));
  it('does not switch storage conditions', () => expect(() => storageAnswer(data.foods[3], 'fridge', 'unopened', 'en')).toThrow('No guidance'));
  it('formats numbers without replacing original units or English text', () => {
    const custom = structuredClone(food);
    custom.storage.fridge!.opened!.min = 1.5;
    const answer = storageAnswer(custom, 'fridge', 'opened', 'de-DE');
    expect(answer.sentence).toBe('After opening, Test Butter keeps 1,5–2 months in the fridge.');
    expect(answer.window.unit).toBe('Months');
  });
  it('uses source phrases for nonnumeric windows', () => expect(storageAnswer(data.foods[1], 'pantry', 'unopened', 'en').sentence).toContain('When Ripe'));
  it('clearly attributes fixture and official records', () => {
    expect(attribution(data).source.notice).toContain('Fictional');
    expect(attribution(data).disclaimer).toBe('Fictional test data. Do not use for food decisions.');
    expect(attribution({ ...data, dataset: { ...data.dataset, source: 'USDA FSIS FoodKeeper' } }).disclaimer).toBe('US guidance from USDA FoodKeeper. Follow your local food safety authority. When in doubt, throw it out.');
    expect(attribution({ ...data, dataset: { ...data.dataset, source: 'USDA FSIS FoodKeeper' } }).source).not.toHaveProperty('notice');
  });
  it.each([[145, 62.8], [350, 176.7], [32, 0], [-40, -40], [0, -17.8]])('converts %s °F', (f, c) => expect(fahrenheitToCelsius(f)).toBe(c));
  it('returns both temperature units with localized formatting and source instructions', () => {
    const answer = cookingAnswer(data.foods[2], 'C', 'de-DE');
    expect(answer.tips[0]).toMatchObject({ min_temperature_f: 145, min_temperature_c: 62.8, temperature_formatted: '62,8 °C' });
    expect(answer.methods[1]).toMatchObject({ cooking_temperature_f: 'See package instructions', cooking_temperature_c: null, temperature_formatted: null });
    expect(cookingAnswer(data.foods[2], 'F', 'en').tips[0].temperature_formatted).toBe('145 °F');
  });
});

describe('calendar calculations', () => {
  it.each([['2024-02-28', 1, '2024-02-29'], ['2023-02-28', 1, '2023-03-01'], ['2026-12-31', 1, '2027-01-01'], ['0001-01-01', 0, '0001-01-01']])('adds days to %s', (from, days, expected) => expect(addDays(from, days)).toBe(expected));
  it('rejects overflowing dates and huge windows', () => {
    expect(() => addDays('2026-12-01', 0.5)).toThrow('start time');
    expect(() => addDays('9999-12-31', 1)).toThrow('beyond');
    expect(() => addDays('2026-12-01', Number.MAX_VALUE)).toThrow('beyond');
  });
  it('chooses today in UTC or an IANA zone', () => {
    const now = new Date('2026-12-11T23:30:00.000Z');
    expect(currentDate(now, 'UTC')).toBe('2026-12-11');
    expect(currentDate(now, 'Asia/Bangkok')).toBe('2026-12-12');
    expect(currentDate(new Date('2026-12-11T00:30:00Z'), 'America/Los_Angeles')).toBe('2026-12-10');
  });
  it.each([
    [10, 9, null, 'fresh'], [10, 3, null, 'fresh'], [10, 2, null, 'use_soon'], [100, 25, null, 'use_soon'],
    [100, 26, null, 'fresh'], [5, 0, null, 'use_soon'], [5, -1, null, 'past_guidance'],
    [null, null, null, 'unknown'], [null, null, 'Not Recommended', 'not_recommended'], [0, 0, null, 'use_soon'],
  ] as const)('classifies %s/%s/%s as %s', (days, remaining, note, status) => expect(guidanceStatus(days, remaining, note)).toBe(status));
  it('calculates a range and signed remaining days', () => {
    const answer = useBy(food, 'fridge', 'unopened', '2026-12-01', '2026-12-11', 'en', 'UTC');
    expect(answer).toMatchObject({ earliest: '2026-12-04', latest: '2026-12-06', days_remaining: -5, status: 'past_guidance' });
  });
  it('keeps missing dates and nonnumeric guidance unknown', () => {
    expect(useBy(data.foods[1], 'pantry', 'unopened', '2026-12-01', '2026-12-11', 'en', 'UTC')).toMatchObject({ earliest: null, latest: null, status: 'unknown' });
    expect(useBy(data.foods[5], 'freezer', 'unopened', '2026-12-01', '2026-12-11', 'en', 'UTC')).toMatchObject({ earliest: null, latest: '2027-03-01', status: 'fresh' });
  });
  it('rejects future start dates', () => expect(() => useBy(food, 'fridge', 'opened', '2026-12-12', '2026-12-11', 'en', 'UTC')).toThrow('after today'));
  it('uses locale dates without changing ISO dates', () => {
    const a = useBy(food, 'fridge', 'opened', '2026-12-01', '2026-12-11', 'th-TH', 'Asia/Bangkok');
    expect(a.latest).toBe('2027-01-30');
    expect(a.latest_formatted).toContain('2027');
  });
  it('sorts earliest expiration first, stable ties, then unknowns without mutation', () => {
    const items = [null, '2026-12-12', '2026-12-01', '2026-12-01'].map((latest, index) => ({ index, food, latest, days_remaining: null, status: 'unknown' as const }));
    expect(eatFirst(items).map((i) => i.index)).toEqual([2, 3, 1, 0]);
    expect(items[0].index).toBe(0);
  });
});

describe('strict validation', () => {
  it.each(['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-12-00', '0000-01-01', '10000-01-01', '2026-1-01', '2026-12-01T00:00:00Z', 'bad'])('rejects date %s', (value) => expect(() => date(value, 'from')).toThrow());
  it.each(['2024-02-29', '0001-01-01', '9999-12-31'])('accepts date %s', (value) => expect(date(value, 'from')).toBe(value));
  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '1e3', '9007199254740992'])('rejects ID %s', (value) => expect(() => integer(value, 'id', 1, Number.MAX_SAFE_INTEGER)).toThrow());
  it('rejects invalid strings and objects', () => {
    for (const value of [null, 3, '', ' ', '\u0000', 'x'.repeat(161)]) expect(() => text(value, 'food')).toThrow();
    for (const value of [null, [], 1]) expect(() => object(value, '', [])).toThrow();
    expect(() => object({ extra: true }, '', [])).toThrow();
    expect(() => choice('cold', ['fridge'], 'place')).toThrow();
  });
  it.each(['not_a_locale', 'en-123456789', 'x'.repeat(65)])('rejects locale %s', (value) => expect(() => locale(value)).toThrow());
  it.each(['en', 'fr-FR', 'ar-EG', 'th-TH-u-nu-thai'])('accepts locale %s', (value) => expect(locale(value)).toBeTruthy());
  it('rejects invalid zones and accepts supported zones', () => {
    expect(zone('Asia/Bangkok')).toBe('Asia/Bangkok');
    expect(() => zone('Moon/Sea')).toThrow();
    expect(() => zone('+07:00')).toThrow();
  });
});
