import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildLocaleDefaults } from '../src/lib/locale-defaults.ts';
import { origin } from '../src/openapi.ts';

export function exampleRequests(data) {
  const windows = data.foods.flatMap((food) => Object.entries(food.storage).flatMap(([place, conditions]) =>
    Object.entries(conditions).map(([condition, window]) => ({ food, place, condition, window })),
  ));
  const selected = windows.find((item) => item.place === 'fridge' && item.condition === 'opened' && item.window.max_days !== null)
    ?? windows.find((item) => item.window.max_days !== null)
    ?? windows[0];
  if (!selected) throw new Error('Cannot capture storage examples: the dataset has no storage windows.');
  if (data.dataset.source !== 'fixture' && data.foods.some((f) => f.id === 113 && f.name === 'Chicken')) {
    return [
      { name: 'search', path: '/v1/foods?q=chikcen&limit=1&locale=en-GB' },
      { name: 'storage', path: '/v1/storage?food=butter&place=fridge&locale=fr-CA' },
      { name: 'use-by', path: '/v1/use-by?food=Chicken%20%28whole%29&place=fridge&from=2026-12-10&today=2026-12-11&locale=th-TH-u-nu-thai&date_style=long' },
    ];
  }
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
  const { createApp } = await import('../src/app.ts');
  const app = createApp(data);
  const captured = [];
  for (const example of exampleRequests(data)) {
    const response = await app.request(example.path);
    if (!response.ok) throw new Error(`Example failed: ${example.path}`);
    captured.push({ ...example, output: await response.text() });
  }
  return captured;
}

export function renderExamples(readme, captured, data, errorExample) {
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
  if (errorExample) {
    const example = ['<!-- error:start -->', 'Missing or invalid parameters produce a structured response. This example uses an unsupported storage place.', '', '```json', JSON.stringify(errorExample.output), '```', '<!-- error:end -->'].join('\n');
    readme = readme.replace(/<!-- error:start -->[\s\S]*?<!-- error:end -->/, () => example);
  }
  return readme;
}

export async function captureReference(data, captured) {
  const { createApp } = await import('../src/app.ts');
  const app = createApp(data, () => new Date('2026-12-11T12:00:00Z'));
  const samples = {};
  const [search, storage, useBy] = captured;
  const food = JSON.parse(storage.output).food;
  const cooked = data.foods.find((entry) => entry.name === 'Chicken' && entry.subtitle === 'whole') ??
    data.foods.find((entry) => entry.cooking.tips.length) ?? food;
  const item = JSON.parse(useBy.output);
  const body = { items: [{ food: String(item.food.id), place: item.place, condition: item.condition, from: item.from }], today: item.today };
  const routes = {
    searchFoods: search.path, storage: storage.path, useBy: useBy.path,
    health: '/v1/health', dataset: '/v1/dataset', getFood: '/v1/foods/' + food.id,
    suggest: '/v1/suggest?q=' + encodeURIComponent(cooked.name.slice(0, 3)) + '&limit=3',
    categories: '/v1/categories', categoryFoods: '/v1/categories/' + food.category.id + '/foods?limit=2',
    cooking: '/v1/cooking?food=' + cooked.id + '&locale=de-DE&temp_unit=C',
    random: '/v1/random?category=' + food.category.id, places: '/v1/places', conditions: '/v1/conditions',
    locales: '/v1/locales?locale=es-MX', pantry: '/v1/pantry?locale=hi-IN&numbering_system=deva',
    calendar: '/v1/pantry?format=ics', textSummary: '/llms.txt', documentation: '/', specification: '/openapi.json',
    400: '/v1/storage?food=' + food.id + '&place=oven', 404: '/v1/foods/9999999',
    500: '/v1/use-by?food=' + food.id + '&place=' + item.place + '&from=2020-01-01',
    405: '/v1/pantry', 413: '/v1/pantry', 415: '/v1/pantry', 429: '/v1/foods',
    422: '/v1/storage?food=' + food.id + '&place=fridge&condition=' + (data.dataset.source === 'fixture' ? 'thawed' : 'opened'),
  };
  for (const [id, path] of Object.entries(routes)) {
    const payload = ['pantry', 'calendar'].includes(id) ? body : undefined;
    const init = payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
      : id === '415' ? { method: 'POST', body: '{}' }
      : id === '413' ? { method: 'POST', body: ' '.repeat(102401) } : {};
    const env = id === '429' ? { RATE_LIMITER: { limit: async () => ({ success: false }) } } : {};
    const target = id === '500' ? createApp(data, () => { throw new Error('Clock unavailable'); }) : app;
    const response = await target.request(origin + path, init, env);
    if (response.status !== (Number(id) || 200)) throw new Error('Unexpected example status for ' + path + ': ' + response.status);
    let output = response.headers.get('content-type').includes('application/json') ? await response.json() : await response.text();
    if (id === 'documentation') output = output.split('<style>')[0];
    if (id === 'specification') output = { openapi: output.openapi, info: output.info, servers: output.servers };
    samples[id] = { path, body: payload, output };
  }
  const badItem = { ...body, items: [{ ...body.items[0], food: '9999999' }] };
  const invalid = await app.request(origin + '/v1/pantry', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(badItem),
  });
  if (invalid.status !== 422) throw new Error('Expected a pantry validation error.');
  samples.invalidItem = { path: '/v1/pantry', body: badItem, output: await invalid.json() };
  const ambiguous = data.dataset.source === 'fixture' ? 'berry' : 'chicken';
  const path = '/v1/cooking?food=' + ambiguous;
  const response = await app.request(path);
  if (response.status === 422) samples.ambiguous = { path, output: await response.json() };
  return samples;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(await readFile('src/data/foods.json', 'utf8'));
  await writeFile('src/data/locales.json', JSON.stringify(buildLocaleDefaults()) + '\n');
  const captured = await captureExamples(data);
  const samples = await captureReference(data, captured);
  await writeFile('src/data/examples.json', JSON.stringify(samples) + '\n');
  const readme = await readFile('README.md', 'utf8');
  await writeFile('README.md', renderExamples(readme, captured, data, samples[400]));
  console.log(`Captured ${captured.length} responses (${data.dataset.source}) in README.md.`);
}
