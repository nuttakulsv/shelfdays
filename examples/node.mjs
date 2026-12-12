// Run: node examples/node.mjs http://localhost:8787 butter
const base = new URL(process.argv[2] ?? 'http://localhost:8787').origin;
const query = process.argv[3] ?? 'butter';

async function request(path, parameters = {}) {
  const response = await fetch(`${base}${path}?${new URLSearchParams(parameters)}`, { signal: AbortSignal.timeout(10000) });
  const body = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${body.error.message}`);
  return body;
}

try {
  const results = await request('/v1/foods', { q: query, limit: '1' });
  if (results.source.notice) console.log(results.source.notice);
  if (!results.foods.length) throw new Error('No matching food. Try a different search.');
  const food = await request(`/v1/foods/${results.foods[0].id}`);
  const place = Object.keys(food.storage)[0];
  if (!place) throw new Error('This record has no storage guidance.');
  const condition = Object.keys(food.storage[place])[0];
  const answer = await request('/v1/storage', { food: String(food.id), place, condition });
  console.log(answer.sentence);
  console.log(JSON.stringify(answer, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
