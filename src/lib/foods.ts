import type { Condition, Dataset, Food, Place, StorageWindow } from './types.ts';
import { ApiError, integer } from './validation.ts';

export const disclaimer = 'General guidance from USDA FoodKeeper. When in doubt, throw it out.';
export const fixtureNotice = 'Fictional test data. Do not use for food decisions.';
export function attribution(data: Dataset) {
  return {
    source: {
      name: data.dataset.source, url: data.dataset.url, license: data.dataset.license,
      ...(data.dataset.source === 'fixture' ? { notice: fixtureNotice } : {}),
    },
    disclaimer: data.dataset.source === 'fixture' ? fixtureNotice : disclaimer,
  };
}

export function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function singular(value: string): string {
  return value.split(' ').map((word) => {
    if (word.length > 3 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
    if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
    return word;
  }).join(' ');
}
function normalized(value: string): string { return singular(fold(value)); }

export function search(foods: Food[], query: string): Food[] {
  const q = normalized(query);
  if (!q) return query.trim() ? [] : [...foods].sort((a, b) => a.id - b.id);
  const scores = foods.map((food) => {
    const fields = [food.name, food.subtitle ?? '', ...food.keywords].map(normalized);
    let score = Infinity;
    for (const field of fields) {
      if (field === q) score = Math.min(score, 0);
      else if (field.startsWith(q)) score = Math.min(score, 1);
      else if (` ${field} `.includes(` ${q} `)) score = Math.min(score, 2);
      else if (field.includes(q)) score = Math.min(score, 3);
    }
    if (!Number.isFinite(score) && q.split(' ').every((word) => fields.some((field) => field.split(' ').includes(word)))) score = 2;
    return { food, score };
  });
  return scores.filter(({ score }) => Number.isFinite(score)).sort((a, b) => a.score - b.score || a.food.id - b.food.id).map(({ food }) => food);
}

export function resolveFood(data: Dataset, input: string): Food {
  if (/^\d+$/u.test(input)) {
    const id = integer(input, 'food', 1, Number.MAX_SAFE_INTEGER);
    const food = data.foods.find((food) => food.id === id);
    if (food) return food;
    throw new ApiError(404, 'FOOD_NOT_FOUND', 'No food has this ID.', 'food');
  }
  const exact = data.foods.filter((food) => normalized(food.name) === normalized(input));
  const results = exact.length ? exact : search(data.foods, input);
  if (results.length === 1) return results[0];
  if (!results.length) throw new ApiError(404, 'FOOD_NOT_FOUND', 'No matching food was found.', 'food');
  throw new ApiError(422, 'AMBIGUOUS_FOOD', 'More than one food matches. Search /v1/foods and use an ID.', 'food');
}

export function summary(food: Food) {
  return { id: food.id, name: food.name, subtitle: food.subtitle, category: food.category, places: Object.keys(food.storage) };
}

export function selectWindow(food: Food, place: Place, condition: Condition): StorageWindow {
  const window = food.storage[place]?.[condition];
  if (!window) throw new ApiError(422, 'STORAGE_UNAVAILABLE', 'No guidance exists for this place and condition. Select a condition listed on the food record.', 'condition');
  return window;
}

const labels: Record<Condition, string> = {
  unopened: 'From the package date or after preparation', purchase: 'From purchase', opened: 'After opening',
  thawed: 'After thawing', cooked: 'After cooking',
};
export function storageAnswer(food: Food, place: Place, condition: Condition, locale: string) {
  const window = selectWindow(food, place, condition);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  let duration: string | null = null;
  const { min, max, unit } = window;
  if (unit && (min !== null || max !== null) && (window.min_days !== null || window.max_days !== null)) {
    const range = min !== null && max !== null
      ? min === max ? number.format(min) : `${number.format(min)}–${number.format(max)}`
      : min !== null ? `at least ${number.format(min)}` : `up to ${number.format(max!)}`;
    duration = `${range} ${unit.toLowerCase()}`;
  }
  const location = place === 'pantry' ? 'the pantry' : `the ${place}`;
  const sentence = duration
    ? `${labels[condition]}, ${food.name} keeps ${duration} in ${location}.`
    : `${labels[condition]}, ${food.name} in ${location}: ${window.note ?? window.tips ?? 'No numeric storage window is available.'}`;
  return { food: summary(food), place, condition, window, sentence, locale };
}

export function fahrenheitToCelsius(value: number): number {
  return Number(((value - 32) * 5 / 9).toFixed(1));
}
export function cookingAnswer(food: Food, tempUnit: 'C' | 'F', locale: string) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const temperature = (f: number | string | null) => {
    const c = typeof f === 'number' ? fahrenheitToCelsius(f) : null;
    const selected = tempUnit === 'C' ? c : typeof f === 'number' ? f : null;
    return { c, formatted: selected === null ? null : `${number.format(selected)} °${tempUnit}` };
  };
  return {
    food: summary(food), temp_unit: tempUnit, locale,
    tips: food.cooking.tips.map((tip) => {
      const t = temperature(tip.min_temperature_f);
      return { ...tip, min_temperature_c: t.c, temperature_formatted: t.formatted };
    }),
    methods: food.cooking.methods.map((method) => {
      const t = temperature(method.cooking_temperature_f);
      return { ...method, cooking_temperature_c: t.c, temperature_formatted: t.formatted };
    }),
  };
}
