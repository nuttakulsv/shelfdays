import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { importFile, normalize } from '../scripts/import-foodkeeper.mjs';
import sample from './fixtures/foodkeeper.sample.json' with { type: 'json' };
import { metadata, data } from './helpers.ts';

const fixture = (product) => ({ sheets: [
  { name: 'CATEGORIES', data: [{ ID: 1, Category_Name: 'Test' }] },
  { name: 'PRODUCTS', data: [{ ID: 1, Category_ID: 1, Name: 'Test Item', ...product }] },
] });

describe('FoodKeeper import', () => {
  it('merges official single-key rows and retains provenance', () => {
    expect(data.foods).toHaveLength(6);
    expect(data.categories).toHaveLength(3);
    expect(data.dataset).toEqual({ ...metadata, version: 'fictional-fixture-1.0.0' });
    expect(data.foods[0].keywords).toEqual(['butter', 'spread']);
  });
  it.each(['single-key arrays', 'flat objects', 'mixed rows'])('accepts %s in every sheet', (shape) => {
    const input = structuredClone(sample);
    for (const sheet of input.sheets) {
      sheet.data = sheet.data.map((entries, index) => shape === 'flat objects' || (shape === 'mixed rows' && index % 2 === 0)
        ? Object.assign({}, ...entries) : entries);
    }
    expect(normalize(input, metadata)).toEqual(data);
  });
  it('ignores field-name case in document, sheet and row fields', () => {
    const input = {
      FILENAME: sample.fileName,
      SHEETS: sample.sheets.map((sheet) => ({
        NAME: sheet.name.toUpperCase(),
        DATA: sheet.data.map((entries) => entries.map((entry) => Object.fromEntries(
          Object.entries(entry).map(([name, value]) => [name.toUpperCase(), value]),
        ))),
      })),
    };
    expect(normalize(input, metadata)).toEqual(data);
  });
  it('parses numeric strings across IDs, storage ranges and cooking data', () => {
    const input = structuredClone(sample);
    for (const sheet of input.sheets) {
      sheet.data = sheet.data.map((entries) => entries.map((entry) => Object.fromEntries(
        Object.entries(entry).map(([name, value]) => [name, typeof value === 'number' ? ` ${value}.0 ` : value]),
      )));
    }
    expect(normalize(input, metadata)).toEqual(data);
  });
  it.each([['.5', 0.5], ['1.', 1], ['2e1', 20]])('parses decimal numeric string %s', (value, expected) => {
    const food = normalize(fixture({ Pantry_Min: value, Pantry_Max: value, Pantry_Metric: 'Days' }), metadata).foods[0];
    expect(food.storage.pantry.unopened).toMatchObject({ min: expected, max: expected, min_days: expected, max_days: expected, note: null });
  });
  it.each(['When Ripe', 'Not Recommended', 'Package use-by date', 'constructor'])('preserves metric phrase %s without calculating days', (phrase) => {
    const food = normalize(fixture({ Pantry_Min: '1', Pantry_Max: '2', Pantry_Metric: phrase }), metadata).foods[0];
    expect(food.storage.pantry.unopened).toMatchObject({ unit: phrase, note: phrase, min_days: null, max_days: null });
  });
  it.each([
    { missing: ['CookingTips'] }, { missing: ['CookingMethods'] }, { missing: ['CookingTips', 'CookingMethods'] },
  ])('allows absent optional sheets: %j', ({ missing }) => {
    const input = structuredClone(sample);
    input.sheets = input.sheets.filter((sheet) => !missing.includes(sheet.name));
    const result = normalize(input, metadata);
    for (const food of result.foods) {
      const expected = data.foods.find((record) => record.id === food.id).cooking;
      expect(food.cooking.tips).toEqual(missing.includes('CookingTips') ? [] : expected.tips);
      expect(food.cooking.methods).toEqual(missing.includes('CookingMethods') ? [] : expected.methods);
    }
  });
  it('discards repeated keyword separators, blank entries and duplicate keywords', () => {
    const food = normalize(fixture({ Keywords: ' ,,butter;;| ;spread,|||butter; ; ' }), metadata).foods[0];
    expect(food.keywords).toEqual(['butter', 'spread']);
  });
  it('keeps package and purchase ranges separate', () => {
    const storage = data.foods[0].storage.fridge;
    expect(storage.unopened).toMatchObject({ min_days: 3, max_days: 5, basis: 'package_date_or_preparation' });
    expect(storage.purchase).toMatchObject({ min_days: 30, max_days: 60, basis: 'purchase_date' });
    expect(storage.opened).toMatchObject({ unit: 'Months', min: 1, max: 2, min_days: 30, max_days: 60, basis: 'opening_date' });
  });
  it('preserves every supported date basis', () => {
    expect(data.foods[2].storage.fridge?.cooked?.basis).toBe('cooking_date');
    expect(data.foods[2].storage.fridge?.thawed?.basis).toBe('thawing_date');
  });
  it.each([
    ['Days', 2, 2], ['Weeks', 2, 14], ['Months', 2, 60], ['Years', 2, 730], ['Hours', 1, 0.0417], ['day', 0, 0],
  ])('converts %s without numeric noise', (unit, amount, expected) => {
    const food = normalize(fixture({ Pantry_Min: amount, Pantry_Max: amount, Pantry_Metric: unit }), metadata).foods[0];
    expect(food.storage.pantry?.unopened?.min_days).toBe(expected);
  });
  it('keeps phrases as notes with null day counts', () => {
    expect(data.foods[1].storage.pantry?.unopened).toMatchObject({ note: 'When Ripe', min_days: null, max_days: null });
    expect(data.foods[1].storage.freezer?.unopened?.note).toBe('Not Recommended');
    expect(data.foods[3].storage.pantry?.unopened?.note).toBe('Package use-by date');
  });
  it('tolerates key casing, object rows, numeric strings and missing sheets', () => {
    const food = normalize(fixture({ FREEZE_MIN: '2.5', freeze_MAX: '3', Freeze_mEtRiC: 'weeks', FREEZE_tIpS: 'Keep this tip' }), metadata).foods[0];
    expect(food.storage.freezer?.unopened).toMatchObject({ min: 2.5, max: 3, min_days: 17.5, max_days: 21, tips: 'Keep this tip' });
    expect(food.cooking).toEqual({ tips: [], methods: [] });
  });
  it('keeps nonnumeric range values as notes', () => {
    const food = normalize(fixture({ Pantry_Min: 'Until opened', Pantry_Metric: 'Package date' }), metadata).foods[0];
    expect(food.storage.pantry?.unopened).toMatchObject({ min: null, note: 'Package date; Until opened', max_days: null });
  });
  it('does not infer a missing range endpoint', () => {
    expect(data.foods[5].storage.freezer?.unopened).toMatchObject({ min: null, min_days: null, max: 3, max_days: 90 });
  });
  it('preserves source temperatures, rest times and cooking method phrases', () => {
    expect(data.foods[2].cooking.tips[0]).toMatchObject({ min_temperature_f: 145, rest_time: 3, rest_time_unit: 'minutes' });
    expect(data.foods[2].cooking.methods[1].cooking_temperature_f).toBe('See package instructions');
  });
  it.each([
    { Pantry_Min: -1 }, { Pantry_Max: '10000001' }, { Pantry_Min: 3, Pantry_Max: 2 },
  ])('rejects invalid numeric source ranges: %j', (values) => {
    expect(() => normalize(fixture(values), metadata)).toThrow();
  });
  it.each([null, {}, { sheets: [] }, { sheets: [{ name: 'Product', data: [] }] }])('rejects malformed data: %j', (input) => {
    expect(() => normalize(input, metadata)).toThrow();
  });
  it('rejects duplicate IDs and dangling relationships', () => {
    const input = structuredClone(sample);
    input.sheets[1].data.push(input.sheets[1].data[0]);
    expect(() => normalize(input, metadata)).toThrow('Duplicate product ID');
    expect(() => normalize(fixture({ Category_ID: 99 }), metadata)).toThrow('Unknown category');
    expect(() => normalize(fixture({ ID: 0 }), metadata)).toThrow('Invalid product ID');
  });
  it('writes compact sorted data with the input SHA-256 and explicit fixture source', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'shelfdays-import-'));
    try {
      const input = new URL('./fixtures/foodkeeper.sample.json', import.meta.url);
      const bytes = await readFile(input);
      const output = join(directory, 'foods.json');
      const result = await importFile(input.pathname, output, { fixture: true, retrieved: '2026-12-11' });
      expect(result.dataset.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
      expect(result.dataset.source).toBe('fixture');
      expect(result.foods.map((f) => f.id)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(JSON.parse(await readFile(output, 'utf8'))).toEqual(result);
      const official = await importFile(input.pathname, output, { retrieved: '2026-12-11' });
      expect(official.dataset).toMatchObject({ source: 'USDA FSIS FoodKeeper', license: 'CC0-1.0', url: 'https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json' });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});

describe('README examples', () => {
  it('captures and renders genuine responses from the independent fixture app', async () => {
    const { captureExamples, renderExamples } = await import('../scripts/capture-examples.mjs');
    const { app } = await import('./helpers.ts');
    const template = await readFile(new URL('../README.md', import.meta.url), 'utf8');
    const examples = await captureExamples(data);
    const readme = renderExamples(template, examples, data);
    expect(examples).toHaveLength(3);
    for (const example of examples) {
      const pattern = new RegExp(`<!-- example:${example.name}:start -->[\\s\\S]*?\`\`\`json\\n([\\s\\S]*?)\\n\`\`\``);
      const match = readme.match(pattern);
      expect(match, example.name).not.toBeNull();
      const response = await app.request(example.path);
      expect(response.status).toBe(200);
      expect(match[1]).toBe(await response.text());
      expect(JSON.parse(example.output).disclaimer).toBe('Fictional test data. Do not use for food decisions.');
    }
    expect(renderExamples(readme, examples, data)).toBe(readme);
  });
  it('selects available imported records rather than relying on fixture IDs or conditions', async () => {
    const { captureExamples, renderExamples } = await import('../scripts/capture-examples.mjs');
    const input = normalize(fixture({ ID: '42', Pantry_Metric: 'Package use-by date' }), {
      ...metadata, source: 'USDA FSIS FoodKeeper', license: 'CC0-1.0',
    });
    const examples = await captureExamples(input);
    const storage = examples.find((example) => example.name === 'storage');
    expect(storage.path).toContain('food=42&place=pantry&condition=unopened');
    expect(JSON.parse(storage.output).disclaimer).toBe('General guidance from USDA FoodKeeper. When in doubt, throw it out.');
    const template = await readFile(new URL('../README.md', import.meta.url), 'utf8');
    const readme = renderExamples(template, examples, input);
    expect(readme).toContain('**Current data: imported USDA FSIS FoodKeeper.**');
    expect(readme).not.toContain('**Current data: fictional fixture.**');
  });
});
