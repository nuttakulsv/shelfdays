import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { diffDataset } from '../scripts/diff-dataset.mjs';
import sample from './fixtures/foodkeeper.sample.json' with { type: 'json' };
import { data } from './helpers.ts';

describe('dataset release notes', () => {
  it('reports changes by product ID and nested field', () => {
    const output = execFileSync(process.execPath, [
      'scripts/diff-dataset.mjs', 'test/fixtures/diff-old.json', 'test/fixtures/diff-new.json',
    ], { encoding: 'utf8' });
    expect(JSON.parse(output)).toEqual({
      added: [{ id: 4, name: 'Test Apples' }],
      removed: [{ id: 2, name: 'Test Berries' }],
      changed: [{ id: 1, name: 'Test Jam', fields: [{ field: 'storage.fridge.opened.max', before: 3, after: 5 }] }],
    });
  });
  it('ignores metadata and product order across raw and normalized inputs', () => {
    expect(diffDataset(sample, { foods: [...data.foods].reverse() })).toEqual({ added: [], removed: [], changed: [] });
  });
  it('rejects duplicate product IDs', () => {
    expect(() => diffDataset(data, { foods: [data.foods[0], data.foods[0]] })).toThrow('distinct');
  });
});
