// Run: node examples/node.mjs http://localhost:8787 butter
const base = new URL(process.argv[2] ?? 'https://shelfdays.nuttakul-sv.workers.dev').origin;
const query = process.argv[3] ?? 'butter';

async function request(path, parameters = {}) {
  const response = await fetch(`${base}${path}?${new URLSearchParams(parameters)}`, { signal: AbortSignal.timeout(10000) });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('HTTP ' + response.status);
  const body = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${body.error.message}`);
  return body;
}

try {
  const answer = await request('/v1/storage', { food: query, place: 'fridge' });
  console.log(answer.food.name, answer.food.subtitle ?? '', answer.sentence, answer.disclaimer);
  console.log(JSON.stringify(answer, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
