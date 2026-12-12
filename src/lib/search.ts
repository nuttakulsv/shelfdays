import type { Dataset, Food } from './types.ts';
import { ApiError, integer } from './validation.ts';

export function fold(value: string): string {
  return value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}

function normalized(value: string): string {
  return fold(value).split(' ').map((word) => {
    if (word.length > 3 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
    return word;
  }).join(' ');
}

function indexFood(food: Food) {
  const raw = [food.name, food.subtitle ?? '', ...food.keywords];
  const fields = raw.map(normalized).filter(Boolean);
  const completions = [...new Set([...raw.map(fold), ...fields].filter(Boolean))];
  const words = [...new Set(fields.flatMap((field) => field.split(' ')))];
  return { fields, words, completions, full: fold(food.name + ' ' + (food.subtitle ?? '')), name: fold(food.name) };
}

// Cache only immutable dataset fields, never client queries.
const index = new WeakMap<Food, ReturnType<typeof indexFood>>();
function entry(food: Food) {
  let item = index.get(food);
  if (!item) {
    item = indexFood(food);
    index.set(food, item);
  }
  return item;
}

function buildIndex(data: Dataset) {
  const ids = new Map<number, Food>();
  const categories = new Map<number, Food[]>();
  const names = new Map<string, Food[]>();
  const full = new Map<string, Food[]>();
  const folded = new Map<string, Food[]>();
  const prefixes = new Map<string, Food[]>();
  const append = <K>(map: Map<K, Food[]>, key: K, food: Food) => {
    const list = map.get(key);
    if (list) list.push(food);
    else map.set(key, [food]);
  };
  for (const food of data.foods) {
    const item = entry(food);
    ids.set(food.id, food);
    append(categories, food.category.id, food);
    append(names, food.name.toLowerCase(), food);
    if (food.subtitle) append(full, item.full, food);
    append(folded, item.name, food);
    const keys = new Set<string>();
    for (const field of item.completions) {
      for (const word of field.split(' ')) {
        for (let length = 1; length <= Math.min(3, word.length); length++) keys.add(word.slice(0, length));
      }
    }
    for (const prefix of keys) append(prefixes, prefix, food);
  }
  return { ids, categories, names, full, folded, prefixes };
}

const catalogs = new WeakMap<Dataset, ReturnType<typeof buildIndex>>();
export function foodIndex(data: Dataset) {
  let catalog = catalogs.get(data);
  if (!catalog) {
    catalog = buildIndex(data);
    catalogs.set(data, catalog);
  }
  return catalog;
}

// Only the first difference can start an edit. The small budget bounds recursion.
function near(a: string, b: string, budget: number): boolean {
  if (Math.abs(a.length - b.length) > budget) return false;
  if (budget === 0) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length || i === b.length) return true;
  return (a[i] === b[i + 1] && a[i + 1] === b[i] && near(a.slice(i + 2), b.slice(i + 2), budget - 1))
    || near(a.slice(i + 1), b.slice(i + 1), budget - 1)
    || near(a.slice(i), b.slice(i + 1), budget - 1)
    || near(a.slice(i + 1), b.slice(i), budget - 1);
}

export function candidate({ id, name, subtitle }: Food) {
  return { id, name, subtitle };
}

export function suggest(foods: Food[], query: string, limit: number) {
  const q = fold(query);
  if (!q) return [];
  const matches: Food[][] = [[], [], []];
  for (const food of foods) {
    const { name, completions, full } = entry(food);
    if (name.startsWith(q)) matches[0].push(food);
    else if (full.startsWith(q) || full.includes(' ' + q)) matches[1].push(food);
    else if (completions.some((field) => (' ' + field).includes(' ' + q))) matches[2].push(food);
    if (matches[0].length >= limit) break;
  }
  return matches.flat().slice(0, limit).map(candidate);
}

export function search(foods: Food[], query: string, fuzzy = true): Food[] {
  const q = normalized(query);
  if (!q) return query.trim() ? [] : [...foods].sort((a, b) => a.id - b.id);
  const terms = [...new Set(q.split(' '))];
  const scored = foods.map((food) => {
    const { fields, words } = entry(food);
    let score = Infinity;
    for (const field of fields) {
      if (field === q) score = 0;
      else if (field.startsWith(q)) score = Math.min(score, 1);
      else if ((' ' + field + ' ').includes(' ' + q + ' ')) score = Math.min(score, 2);
      else if (field.includes(q)) score = Math.min(score, 3);
    }
    if (!Number.isFinite(score)) {
      if (terms.every((word) => words.includes(word))) score = 2;
      else if (fuzzy && terms.every((term) => words.includes(term) ||
        (term.length >= 5 && words.some((word) => near(term, word, 1))))) score = 4;
    }
    return { food, score };
  });
  return scored.filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => a.score - b.score || a.food.id - b.food.id).map(({ food }) => food);
}

export function corrections(foods: Food[], query: string) {
  const terms = [...new Set(normalized(query).split(' '))];
  if (terms.some((term) => !term)) return [];
  const hints = new Set<string>();
  for (const food of foods) {
    const { words } = entry(food);
    if (terms.every((term) => words.some((word) => near(term, word, term.length >= 5 ? 2 : 1)))) {
      hints.add(food.name);
      if (hints.size === 3) break;
    }
  }
  return [...hints];
}

export function resolveFood(data: Dataset, input: string, onScan?: () => void): Food {
  const catalog = foodIndex(data);
  if (/^\d+$/u.test(input)) {
    const id = integer(input, 'food', 1, Number.MAX_SAFE_INTEGER);
    const food = catalog.ids.get(id);
    if (food) return food;
    throw new ApiError(422, 'FOOD_NOT_FOUND', 'No food has this ID.', 'food');
  }
  const q = fold(input);
  const exact = catalog.names.get(input.toLowerCase()) ?? catalog.full.get(q) ?? catalog.folded.get(q) ?? [];
  if (!exact.length) onScan?.();
  // Never silently select a different food based on a spelling correction.
  const results = exact.length ? exact : search(data.foods, input, false);
  if (results.length === 1) return results[0];
  if (!results.length) throw new ApiError(422, 'FOOD_NOT_FOUND', 'No matching food was found.', 'food');
  const ranked = exact.length && exact.length < 10
    ? [...exact, ...search(data.foods, input, false).filter((food) => !exact.includes(food))]
    : results;
  throw new ApiError(422, 'AMBIGUOUS_FOOD', 'More than one food matches. Choose a food by ID or include its subtitle.', 'food',
    { candidates: ranked.slice(0, 10).map(candidate) });
}
