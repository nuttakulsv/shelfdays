import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './import-foodkeeper.mjs';

function products(input) {
  const { foods } = Array.isArray(input?.foods) ? input : normalize(input, {});
  const index = new Map();
  for (const food of foods) {
    if (!Number.isSafeInteger(food.id) || food.id < 1 || index.has(food.id)) {
      throw new Error('Each product must have a distinct positive integer ID.');
    }
    index.set(food.id, food);
  }
  return index;
}

function fields(before, after, path = '') {
  if (before === after) return [];
  if (before && after && typeof before === 'object' && typeof after === 'object'
      && Array.isArray(before) === Array.isArray(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].sort((a, b) => a.localeCompare(b, "en")).flatMap(key => {
      const field = path ? path + '.' + key : key;
      return fields(Object.hasOwn(before, key) ? before[key] : undefined,
        Object.hasOwn(after, key) ? after[key] : undefined, field);
    });
  }
  return [{ field: path, before, after }];
}

export function diffDataset(oldData, newData) {
  const oldFoods = products(oldData);
  const newFoods = products(newData);
  const result = { added: [], removed: [], changed: [] };
  const ids = new Set([...oldFoods.keys(), ...newFoods.keys()]);
  for (const id of [...ids].sort((a, b) => a - b)) {
    const before = oldFoods.get(id);
    const after = newFoods.get(id);
    const { name, subtitle } = after ?? before;
    const product = { id, name, subtitle };
    if (!before) result.added.push(product);
    else if (!after) result.removed.push(product);
    else {
      const changes = fields(before, after);
      if (changes.length) result.changed.push({ ...product, fields: changes });
    }
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node scripts/diff-dataset.mjs <old.json> <new.json>');
    const read = async path => {
      const full = resolve(path);
      if (!full.startsWith(process.cwd() + sep)) throw new Error('Dataset files must be inside the current folder.');
      return JSON.parse(await readFile(full, 'utf8'));
    };
    const result = diffDataset(await read(process.argv[2]), await read(process.argv[3]));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
