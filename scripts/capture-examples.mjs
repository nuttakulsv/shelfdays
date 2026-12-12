import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from '../src/index.ts';
import data from '../src/data/foods.json' with { type: 'json' };

export function exampleRequests(data) {
  const windows = data.foods.flatMap((food) => Object.entries(food.storage).flatMap(([place, conditions]) =>
    Object.entries(conditions).map(([condition, window]) => ({ food, place, condition, window })),
  ));
  const selected = windows.find((item) => item.place === 'fridge' && item.condition === 'opened' && item.window.max_days !== null)
    ?? windows.find((item) => item.window.max_days !== null)
    ?? windows[0];
  if (!selected) throw new Error('Cannot capture storage examples: the dataset has no storage windows.');
  const search = new URLSearchParams({ q: selected.food.name.slice(0, 120).trim(), limit: '1' });
  const storage = new URLSearchParams({ food: String(selected.food.id), place: selected.place, condition: selected.condition });
  const useBy = new URLSearchParams(storage);
  useBy.set('from', '2026-12-01');
  useBy.set('today', '2026-12-11');
  return [
    { name: 'search', path: `/v1/foods?${search}` },
    { name: 'storage', path: `/v1/storage?${storage}` },
    { name: 'use-by', path: `/v1/use-by?${useBy}` },
  ];
}

export async function captureExamples(data) {
  const app = createApp(data);
  const captured = [];
  for (const example of exampleRequests(data)) {
    const response = await app.request(example.path);
    if (!response.ok) throw new Error(`Example failed: ${example.path}`);
    captured.push({ ...example, output: await response.text() });
  }
  return captured;
}

export function renderExamples(readme, captured, data) {
  const status = data.dataset.source === 'fixture'
    ? '**Current data: fictional fixture.** The test products and all their values are arbitrary. Responses identify them as `fixture` and use the disclaimer "Fictional test data. Do not use for food decisions." Import the official dataset before public deployment or submission to a directory.'
    : '**Current data: imported USDA FSIS FoodKeeper.** See `/v1/dataset` for the source version, import date, record counts and input checksum. The examples below use the bundled import.';
  const statusPattern = /<!-- dataset:status:start -->[\s\S]*?<!-- dataset:status:end -->/;
  if (!statusPattern.test(readme)) throw new Error('Missing README dataset status markers.');
  readme = readme.replace(statusPattern, () => `<!-- dataset:status:start -->\n${status}\n<!-- dataset:status:end -->`);
  for (const example of captured) {
    const block = `<!-- example:${example.name}:start -->\n\`\`\`sh\ncurl "$BASE_URL${example.path}"\n\`\`\`\n\n\`\`\`json\n${example.output}\n\`\`\`\n<!-- example:${example.name}:end -->`;
    const pattern = new RegExp(`<!-- example:${example.name}:start -->[\\s\\S]*?<!-- example:${example.name}:end -->`);
    if (!pattern.test(readme)) throw new Error(`Missing README example marker: ${example.name}`);
    readme = readme.replace(pattern, () => block);
  }
  return readme;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const captured = await captureExamples(data);
  const readme = await readFile('README.md', 'utf8');
  await writeFile('README.md', renderExamples(readme, captured, data));
  console.log(`Captured ${captured.length} responses (${data.dataset.source}) in README.md.`);
}
