import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const key = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const clean = (value) => value == null || String(value).trim() === '' ? null : String(value).trim();
const numericText = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const numeric = (value) => {
  if (typeof value !== 'number' && !(typeof value === 'string' && numericText.test(value.trim()))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 1e7 ? number : null;
};
const scalar = (value) => numeric(value) ?? clean(value);
const id = (value, label) => {
  const number = numeric(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`Invalid ${label}.`);
  return number;
};
const row = (input) => {
  const entries = Array.isArray(input) ? input : [input];
  const result = {};
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Invalid sheet row.');
    for (const [name, value] of Object.entries(entry)) result[key(name)] = value;
  }
  return result;
};

export function normalize(input, metadata) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a FoodKeeper object with sheets.');
  const document = row(input);
  if (!Array.isArray(document.sheets)) throw new Error('Expected a FoodKeeper object with sheets.');
  const sheets = new Map(document.sheets.map((input) => {
    const sheet = row(input);
    return [key(String(sheet.name)), sheet.data];
  }));
  const rows = (name, required = false) => {
    const values = sheets.get(key(name)) ?? sheets.get(key(name === 'Category' ? 'Categories' : `${name}s`));
    if (values === undefined && !required) return [];
    if (!Array.isArray(values)) throw new Error(`Missing or invalid ${name} sheet.`);
    return values.map(row);
  };
  const categories = rows('Category', true).map((r) => ({
    id: id(r.id, 'category ID'), name: clean(r.categoryname) ?? 'Uncategorized', subcategory: clean(r.subcategoryname),
  })).sort((a, b) => a.id - b.id);
  const unique = (values, label) => {
    if (new Set(values.map((v) => v.id)).size !== values.length) throw new Error(`Duplicate ${label} ID.`);
  };
  unique(categories, 'category');
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const prefixes = { pantry: 'pantry', fridge: 'refrigerate', freezer: 'freeze' };
  const variants = {
    unopened: ['', '', 'package_date_or_preparation'],
    purchase: ['dop', '', 'purchase_date'],
    opened: ['', 'afteropening', 'opening_date'],
    thawed: ['', 'afterthawing', 'thawing_date'],
    cooked: ['', 'aftercooking', 'cooking_date'],
  };
  const factors = new Map([['hour', 1 / 24], ['day', 1], ['week', 7], ['month', 30], ['year', 365]]);
  const foods = rows('Product', true).map((r) => {
    const productId = id(r.id, 'product ID');
    const category = categoryMap.get(id(r.categoryid, 'product category ID'));
    if (!category) throw new Error(`Unknown category for product ${productId}.`);
    const name = clean(r.name);
    if (!name) throw new Error(`Missing name for product ${productId}.`);
    const storage = {};
    for (const [place, prefix] of Object.entries(prefixes)) {
      const windows = {};
      for (const [condition, [before, after, basis]] of Object.entries(variants)) {
        const base = `${before}${prefix}${after}`;
        const values = ['min', 'max', 'metric', 'tips'].map((suffix) => r[`${base}${suffix}`]);
        if (values.every((value) => clean(value) === null)) continue;
        const [rawMin, rawMax, rawUnit, rawTips] = values;
        for (const value of [rawMin, rawMax]) {
          if ((typeof value === 'number' || (typeof value === 'string' && numericText.test(value.trim()))) && numeric(value) === null) {
            throw new Error(`Invalid storage quantity for product ${productId}.`);
          }
        }
        const min = numeric(rawMin);
        const max = numeric(rawMax);
        if (min !== null && max !== null && min > max) throw new Error(`Reversed storage range for product ${productId}.`);
        const unit = clean(rawUnit);
        const factor = unit ? factors.get(unit.toLowerCase().replace(/s$/, '')) : undefined;
        const notes = [];
        if (unit && factor === undefined) notes.push(unit);
        if (min === null && clean(rawMin)) notes.push(clean(rawMin));
        if (max === null && clean(rawMax)) notes.push(clean(rawMax));
        windows[condition] = {
          min, max, unit,
          min_days: factor === undefined || min === null ? null : Number((min * factor).toFixed(4)),
          max_days: factor === undefined || max === null ? null : Number((max * factor).toFixed(4)),
          note: [...new Set(notes)].join('; ') || null,
          tips: clean(rawTips), basis,
        };
      }
      if (Object.keys(windows).length) storage[place] = windows;
    }
    return {
      id: productId, name, subtitle: clean(r.namesubtitle),
      keywords: [...new Set((clean(r.keywords) ?? '').split(/[,;|]+/).map((v) => v.trim()).filter(Boolean))],
      category, storage, cooking: { tips: [], methods: [] },
    };
  }).sort((a, b) => a.id - b.id);
  if (!foods.length) throw new Error('The Product sheet is empty.');
  unique(foods, 'product');
  const foodMap = new Map(foods.map((food) => [food.id, food]));
  for (const r of rows('CookingTips')) {
    const food = foodMap.get(id(r.productid, 'cooking tip product ID'));
    if (!food) throw new Error('Cooking tip refers to an unknown product.');
    food.cooking.tips.push({
      text: clean(r.tips), min_temperature_f: numeric(r.safeminimumtemperature),
      rest_time: numeric(r.resttime), rest_time_unit: clean(r.resttimemetric),
    });
  }
  for (const r of rows('CookingMethods')) {
    const food = foodMap.get(id(r.productid, 'cooking method product ID'));
    if (!food) throw new Error('Cooking method refers to an unknown product.');
    food.cooking.methods.push({
      id: id(r.id, 'cooking method ID'), method: clean(r.cookingmethod),
      measure_from: scalar(r.measurefrom), measure_to: scalar(r.measureto), size_unit: clean(r.sizemetric),
      cooking_temperature_f: scalar(r.cookingtemperature), timing_from: scalar(r.timingfrom),
      timing_to: scalar(r.timingto), timing_unit: clean(r.timingmetric), timing_per: clean(r.timingper),
    });
  }
  for (const food of foods) food.cooking.methods.sort((a, b) => a.id - b.id);
  return { dataset: { ...metadata, version: clean(document.filename) }, categories, foods };
}

export async function importFile(inputPath, outputPath, { fixture = false, retrieved = new Date().toISOString().slice(0, 10) } = {}) {
  const bytes = await readFile(inputPath);
  const result = normalize(JSON.parse(bytes.toString('utf8')), {
    source: fixture ? 'fixture' : 'USDA FSIS FoodKeeper',
    url: fixture ? null : 'https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json',
    license: fixture ? 'MIT' : 'CC0-1.0', retrieved,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(result)}\n`);
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fixture = process.argv.includes('--fixture');
  if (process.argv.slice(2).some((arg) => arg !== '--fixture')) {
    console.error('Usage: node scripts/import-foodkeeper.mjs [--fixture]');
    process.exitCode = 1;
  } else {
    try {
      const result = await importFile(
        resolve(fixture ? 'test/fixtures/foodkeeper.sample.json' : 'data/foodkeeper.json'),
        resolve('src/data/foods.json'), { fixture },
      );
      console.log(`Imported ${result.foods.length} products (${result.dataset.source}).`);
    } catch (error) {
      console.error(`Import failed: ${error.message} Place the official file at data/foodkeeper.json, or use --fixture for tests.`);
      process.exitCode = 1;
    }
  }
}
