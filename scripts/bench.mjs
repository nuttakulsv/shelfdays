import { performance } from 'node:perf_hooks';
import { threadCpuUsage, memoryUsage } from 'node:process';

const start = performance.now();
const { default: app } = await import('../src/index.ts');
const { default: data } = await import('../src/data/foods.json', { with: { type: 'json' } });
const { default: spec } = await import('../src/data/examples.json', { with: { type: 'json' } });
const { MAX_ITEMS, MAX_EXPANDED_ITEMS } = await import('../src/lib/policy.ts');
const count = MAX_ITEMS;
// Account for Node's lazy web API initialization separately from the first application request.
const init = new Request('https://example.org/');
await new Response(init.url).arrayBuffer();
const iterations = Number(process.argv[2] ?? 100);
if (!Number.isInteger(iterations) || iterations < 1) throw new Error('Provide a positive iteration count.');
const startup = performance.now() - start;
const heap = () => (memoryUsage().heapUsed / 1048576).toFixed(1);
console.log('Node import and initialization ' + startup.toFixed(2) + ' ms, heap ' + heap() + ' MiB');
console.log('Main thread CPU ms/request, first, warm p50, p95, p99 (' + iterations + ' runs), bytes');
const cases = [];
function add(path, options, status = 200, label = path) {
  cases.push({ path, options, status, label });
}
const fmt = 'locale=ar-EG&numbering_system=thai&date_style=full&pretty=1';
const cooking = data.foods.reduce((a,b) => JSON.stringify(a.cooking).length > JSON.stringify(b.cooking).length ? a : b, data.foods[0]);
const largest = data.categories.map(c => ({ id: c.id, size: data.foods.filter(f => f.category.id === c.id).length }))
  .sort((a,b) => b.size - a.size)[0];
const named = data.foods.filter(f => f.storage.fridge && data.foods.filter(g => g.name.toLowerCase() === f.name.toLowerCase()).length === 1)
  .sort((a,b) => JSON.stringify(b.storage.fridge).length - JSON.stringify(a.storage.fridge).length);
const items = Array.from({ length: count }, (_, i) => ({ food: named[i % named.length].name, place: 'fridge', from: '2026-12-10' }));
const pad = text => text + ' '.repeat(102400 - Buffer.byteLength(text));
const post = (rows, clock = { today: '2026-12-11' }) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: pad(JSON.stringify({ items: rows, tz: 'Pacific/Auckland', ...clock })) });
add('/');
add('/openapi.json?pretty=1');
add('/llms.txt');
add('/openapi.json?pretty=1', { headers: { 'If-None-Match': '*' } }, 304, 'revalidate pretty OpenAPI');
add('/v1/locales?locale=zz-ZZ-u-nu-arab', { headers: { 'If-None-Match': '*' } }, 304, 'locale fallback and revalidation');
add('/v1/health');
add('/v1/dataset');
add('/v1/foods?q=a&limit=100&pretty=1');
add('/v1/foods?q=zzzzz');
add('/v1/foods?q=' + 'chikcen'.padEnd(120, 'z'));
add('/v1/foods/' + cooking.id + '?pretty=1');
add('/v1/categories');
add('/v1/categories/' + largest.id + '/foods?limit=100&pretty=1');
add('/v1/suggest?q=s&limit=100&pretty=1');
add('/v1/places?locale=hi-IN-u-nu-deva');
add('/v1/conditions');
add('/v1/locales?locale=es-MX&numbering_system=deva&pretty=1');
add('/v1/random?category=' + largest.id);
add('/v1/cooking?food=' + cooking.id + '&locale=ar-EG&pretty=1');
add(spec.storage.path);
add(spec.useBy.path);
add('/v1/use-by?food=' + encodeURIComponent(items[0].food) + '&place=fridge&from=2020-01-01&tz=Asia%2FBangkok&' + fmt);
add('/v1/pantry?locale=ar-EG&numbering_system=thai&date_style=full', post(items), 200, count + ' distinct named items, 100 KiB JSON');
const rich = items.slice(0, MAX_EXPANDED_ITEMS);
add('/v1/pantry?' + fmt, post(rich), 200, 'pretty batch at limit');
add('/v1/pantry?format=ics&' + fmt, post(rich), 200, 'calendar at limit');
add('/v1/pantry?format=ics', post(items), 422, 'over calendar limit');
if (data.dataset.source !== 'fixture') {
  add('/v1/foods?q=chikcn', undefined, 200, 'two-edit spelling hints');
  add('/v1/storage?food=chicken&place=fridge', undefined, 422, 'ambiguous search');
  add('/v1/storage?food=348&place=pantry&condition=unopened&pretty=1');
  const formula = { food: '368', place: 'pantry', from_datetime: '2026-12-11T11:00:00+07:00', prepared_datetime: '2026-12-11T10:00:00+07:00' };
  const timed = post(Array(count).fill(formula), { now_datetime: '2026-12-11T06:30Z' });
  add('/v1/pantry', timed, 200, 'full batch with two timestamp checks per item');
  add('/v1/pantry', post(Array(count).fill({food:'348',place:'pantry',condition:'unopened',from:'2026-12-01'})), 200, 'full batch with long source tips');
  const partial = { food: 'lobster live', place: 'fridge', from: '2026-12-01' };
  add('/v1/pantry', post([...items.slice(4), ...Array(4).fill(partial)]), 200, 'full batch with four partial names');
  add('/v1/pantry', post(Array(count).fill(partial)), 422, 'too many partial names');
}
add('/v1/pantry', post([...items,items[0]]), 422, 'over batch limit');
add('/v1/pantry', { method: 'OPTIONS' }, 204, 'preflight');
add('/v1/foods', { method: 'POST' }, 405, 'method error');
add('/v1/foods?q=' + 'x'.repeat(4096), undefined, 413, 'oversized URL');
for (const {path,options,status,label} of cases) {
  const run = async () => {
    const before = threadCpuUsage();
    const res = await app.request(path, options);
    const bytes = (await res.arrayBuffer()).byteLength;
    const cpu = threadCpuUsage(before);
    if (res.status !== status) throw new Error(label + ' returned ' + res.status);
    return { ms: (cpu.user + cpu.system) / 1000, bytes };
  };
  const first = await run();
  for (let n = 0; n < 5; n++) await run();
  const samples = [];
  for (let n = 0; n < iterations; n++) samples.push((await run()).ms);
  samples.sort((a,b) => a-b);
  const quantile = p => samples[Math.ceil(p * iterations) - 1];
  console.log([first.ms, quantile(.5), quantile(.95), quantile(.99)].map(n => n.toFixed(3).padStart(8)).join(' '),
    String(first.bytes).padStart(7), label.slice(0,80));
}
console.log('Final heap ' + heap() + ' MiB. Node estimates exclude network and platform bindings.');
