// Run: node examples/node.mjs butter
// Set SHELFDAYS_BASE_URL=http://localhost:8787 to use a local server.
const clean = value => String(value).replace(/[\r\n\u2028\u2029]+/g, ' ');
const base = new URL(process.env.SHELFDAYS_BASE_URL ?? 'https://shelfdays.nuttakul-sv.workers.dev').origin;
const query = process.argv[2] ?? 'butter';

async function request(path, parameters = {}) {
  const response = await fetch(`${base}${path}?${new URLSearchParams(parameters)}`, { signal: AbortSignal.timeout(10000) });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('HTTP ' + response.status);
  const body = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${body.error.message}`);
  return body;
}

try {
  const answer = await request('/v1/storage', { food: query, place: 'fridge' });
  console.log(clean([answer.food.name, answer.food.subtitle ?? '', answer.sentence, answer.disclaimer].join(' ')));
  console.log(JSON.stringify(answer, null, 2));
} catch (error) {
  console.error(clean(error.message));
  process.exitCode = 1;
}
