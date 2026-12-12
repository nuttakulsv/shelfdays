import { describe, expect, it } from 'vitest';
import { app, data, get, post } from './helpers.ts';
import { createApp } from '../src/app.ts';
import { openapi } from '../src/openapi.ts';
import { attribution, cookingAnswer, summary } from '../src/lib/foods.ts';
import { useBy } from '../src/lib/dates.ts';

type Payload = ReturnType<typeof useBy> & ReturnType<typeof cookingAnswer> & ReturnType<typeof attribution> & {
  foods: ReturnType<typeof summary>[];
  total: number;
  categories: { food_count: number }[];
  items: { index: number }[];
  eat_first: { index: number }[];
  error: { code: string; message: string; field?: string };
};

const item = { food: '1', place: 'fridge', condition: 'opened', from: '2026-12-01' };
const valid = [
  '/', '/openapi.json', '/llms.txt', '/v1/health', '/v1/foods', '/v1/foods/1', '/v1/categories', '/v1/categories/1/foods',
  '/v1/storage?food=1&place=fridge&condition=opened',
  '/v1/use-by?food=1&place=fridge&condition=opened&from=2026-12-01&today=2026-12-11',
  '/v1/cooking?food=3', '/v1/dataset',
];

describe('public routes', () => {
  it.each(valid)('serves %s with CORS and cache headers', async (path) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    const policy = /^\/v1\/(health|storage|use-by|cooking)/.test(path) ? 'no-store'
      : path.startsWith('/v1/') ? 'public, max-age=3600, stale-while-revalidate=86400' : 'public, max-age=300, stale-while-revalidate=3600';
    expect(response.headers.get('cache-control')).toBe(policy);
    expect(response.headers.get('set-cookie')).toBeNull();
    if (path !== '/' && path !== '/llms.txt') expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });
  it('serves a self-contained accessible page with fixture warning and live origin fetch', async () => {
    const response = await get('/');
    const html = await response.text();
    expect(html).toContain('Fixture data only');
    expect(html).toContain('fetch(location.origin +');
    expect(html).toContain('prefers-color-scheme:dark');
    expect(html).toContain('<noscript>');
    expect(html).toContain('label for="food"');
    expect(html).not.toMatch(/<(script|link|img)[^>]+(?:src|href)="https?:/u);
    expect(response.headers.get('content-security-policy')).toContain("connect-src 'self'");
  });
  it('serves a complete text reference using the request origin', async () => {
    const response = await app.request('https://example.org/llms.txt');
    const text = await response.text();
    expect(text).toContain('Base URL: https://example.org');
    expect(text).toContain('POST /v1/pantry');
    expect(text).toContain('fixture');
    expect(text).toContain('Fictional test data. Do not use for food decisions.');
    expect(text).not.toContain('US guidance from USDA FoodKeeper. Follow your local food safety authority.');
  });
  it('returns health and pretty JSON', async () => {
    expect(await (await get('/v1/health')).json<Payload>()).toEqual({ status: 'ok', version: '1.4.0' });
    expect(await (await get('/v1/health?pretty=1')).text()).toBe('{\n  "status": "ok",\n  "version": "1.4.0"\n}');
  });
  it('searches, filters and paginates', async () => {
    const response = await (await get('/v1/foods?q=berries&limit=1&page=2&category=2')).json<Payload>();
    expect(response).toMatchObject({ total: 2, limit: 1, page: 2, foods: [{ id: 6, places: ['pantry', 'fridge', 'freezer'] }] });
    expect((await (await get('/v1/foods?page=1000000')).json<Payload>()).foods).toEqual([]);
    expect((await (await get('/v1/foods?q=absent')).json<Payload>()).total).toBe(0);
  });
  it('returns complete records and categories with counts', async () => {
    const response = await (await get('/v1/foods/1')).json<Payload>();
    expect(response).toMatchObject({ id: 1, name: 'Test Butter', storage: { fridge: { opened: { min_days: 30, max_days: 60 } } } });
    const categories = await (await get('/v1/categories')).json<Payload>();
    expect(categories.categories.map((c: { food_count: number }) => c.food_count)).toEqual([2, 2, 2]);
    const category = await (await get('/v1/categories/1/foods?limit=1&page=2')).json<Payload>();
    expect(category.foods[0].id).toBe(4);
  });
  it('attributes all food and category responses', async () => {
    for (const path of valid.filter((p) => p.startsWith('/v1/') && p !== '/v1/health' && p !== '/v1/dataset')) {
      const body = await (await get(path)).json<Payload>();
      expect(body.source).toMatchObject({ name: 'fixture', notice: 'Fictional test data. Do not use for food decisions.' });
      expect(body.disclaimer).toBe('Fictional test data. Do not use for food decisions.');
    }
  });
  it('answers a name-based storage request', async () => {
    const body = await (await get('/v1/storage?food=butter&place=fridge&condition=opened')).json<Payload>();
    expect(body.sentence).toBe('After opening, Test Butter keeps 1–2 months in the fridge.');
    expect(body.window.basis).toBe('opening_date');
  });
  it('prefers unopened when a numeric package window exists', async () => {
    const body = await (await get('/v1/storage?food=1&place=fridge')).json<Payload>();
    expect(body.condition).toBe('unopened');
    expect(body.window.max_days).toBe(5);
  });
  it('calculates ISO and formatted dates with localized output', async () => {
    const body = await (await get('/v1/use-by?food=1&place=fridge&condition=opened&from=2026-12-01&today=2026-12-11&locale=de-DE')).json<Payload>();
    expect(body).toMatchObject({ earliest: '2026-12-31', latest: '2027-01-30', days_remaining: 50, status: 'fresh', locale: 'de-DE', earliest_formatted: '31.12.2026' });
  });
  it('handles unknown and not recommended without inventing dates', async () => {
    for (const [place, status] of [['pantry', 'unknown'], ['freezer', 'not_recommended']]) {
      const body = await (await get(`/v1/use-by?food=2&place=${place}&from=2026-12-01&today=2026-12-11`)).json<Payload>();
      expect(body).toMatchObject({ earliest: null, latest: null, days_remaining: null, status });
    }
  });
  it('keeps fractional source days without inferring a timestamp', async () => {
    const body = await (await get('/v1/use-by?food=5&place=fridge&from=2026-12-11&today=2026-12-11')).json<Payload>();
    expect(body).toMatchObject({ window: { min_days: 0, max_days: 0.5 }, earliest: null, latest: null, status: 'insufficient_time_information' });
  });
  it('uses the clock and time zone without caching a changing date', async () => {
    const path = '/v1/use-by?food=1&place=fridge&from=2026-12-01';
    const response = await get(path);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json<Payload>()).today).toBe('2026-12-11');
    expect((await (await get(`${path}&tz=Asia/Bangkok`)).json<Payload>()).today).toBe('2026-12-12');
  });
  it('returns cooking values in both units and respects the display choice', async () => {
    const body = await (await get('/v1/cooking?food=3&temp_unit=F')).json<Payload>();
    expect(body.tips[0]).toMatchObject({ min_temperature_f: 145, min_temperature_c: 62.8, temperature_formatted: '145 °F', rest_time: 3 });
    expect(body.methods[0]).toMatchObject({ cooking_temperature_f: 350, cooking_temperature_c: 176.7 });
    expect((await (await get('/v1/cooking?food=1')).json<Payload>()).tips).toEqual([]);
  });
  it('exposes dataset metadata, warning, and record counts', async () => {
    expect(await (await get('/v1/dataset')).json<Payload>()).toMatchObject({ source: 'fixture', license: 'MIT', retrieved: '2026-12-11', sha256: '0'.repeat(64), counts: { foods: 6, categories: 3, cooking_tips: 1, cooking_methods: 2 }, notice: 'Fictional test data. Do not use for food decisions.', disclaimer: 'Fictional test data. Do not use for food decisions.' });
  });
  it('handles official provenance without a fixture warning', async () => {
    const official = createApp({ ...data, dataset: { ...data.dataset, source: 'USDA FSIS FoodKeeper', license: 'NOASSERTION' } });
    const response = await official.request('/v1/dataset');
    const body = await response.json<Payload>();
    expect(body).not.toHaveProperty('notice');
    expect(body.disclaimer).toBe('US guidance from USDA FoodKeeper. Follow your local food safety authority. When in doubt, throw it out.');
    const storage = await (await official.request('/v1/storage?food=1&place=fridge&condition=opened')).json<Payload>();
    expect(storage.disclaimer).toBe(body.disclaimer);
    const summary = await (await official.request('/llms.txt')).text();
    expect(summary).toContain(body.disclaimer);
    expect(summary).not.toContain('Fictional test data.');
  });
});

describe('batch pantry', () => {
  it('returns per-item use-by, attribution and urgency order', async () => {
    const response = await post({ items: [item, { ...item, food: '3', condition: 'cooked' }, { ...item, food: '2', place: 'pantry', condition: 'unopened' }], today: '2026-12-11' });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json<Payload>();
    expect(body.items).toHaveLength(3);
    expect(body.disclaimer).toBe('Fictional test data. Do not use for food decisions.');
    for (const result of body.items) expect(result).toHaveProperty('disclaimer', body.disclaimer);
    expect(body.items[1]).toMatchObject({ index: 1, status: 'past_guidance', source: { name: 'fixture' } });
    expect(body.eat_first.map((i: { index: number }) => i.index)).toEqual([1, 0, 2]);
  });
  it('accepts 100 items and defaults today in the selected zone', async () => {
    const response = await post({ items: Array.from({ length: 100 }, () => item), tz: 'Asia/Bangkok' });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json<Payload>()).today).toBe('2026-12-12');
  });
  it.each([
    [null, 400], [[], 400], [{}, 400], [{ items: [] }, 422], [{ items: Array.from({ length: 101 }, () => item) }, 422],
    [{ items: [null] }, 400], [{ items: [item], extra: true }, 400], [{ items: [{ ...item, extra: true }] }, 400],
    [{ items: [{ ...item, food: 1 }] }, 400], [{ items: [{ ...item, condition: null }] }, 400],
    [{ items: [{ ...item, from: '2026-02-29' }] }, 422], [{ items: [{ ...item, food: '999' }] }, 422],
    [{ items: [{ ...item, condition: 'thawed' }] }, 422], [{ items: [item], today: null }, 400], [{ items: [item], tz: null }, 400],
  ])('rejects invalid batch %j', async (body, status) => {
    const response = await post(body);
    expect(response.status).toBe(status);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json<Payload>()).error.code).toMatch(/^[A-Z_]+$/u);
  });
  it('reports the failing item field and fails atomically', async () => {
    const response = await post({ items: [item, { ...item, food: '999' }] });
    expect(await response.json<Payload>()).toMatchObject({ error: { code: 'FOOD_NOT_FOUND', field: 'items.1.food' } });
  });
  it('rejects wrong content type and malformed JSON', async () => {
    expect((await app.request('/v1/pantry', { method: 'POST', body: '{}' })).status).toBe(415);
    const response = await app.request('/v1/pantry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken' });
    expect((await response.json<Payload>()).error.code).toBe('INVALID_JSON');
  });
});

describe('errors and protocol', () => {
  it.each([
    ['/v1/foods?limit=0', 422, 'INVALID_INTEGER'], ['/v1/foods?limit=101', 422, 'INVALID_INTEGER'], ['/v1/foods?page=-1', 422, 'INVALID_INTEGER'],
    ['/v1/foods?category=999', 422, 'CATEGORY_NOT_FOUND'], ['/v1/foods?q=', 400, 'INVALID_PARAMETER'],
    ['/v1/foods/0', 422, 'INVALID_INTEGER'], ['/v1/foods/1.5', 400, 'INVALID_INTEGER'], ['/v1/foods/999', 404, 'FOOD_NOT_FOUND'],
    ['/v1/categories/999/foods', 404, 'CATEGORY_NOT_FOUND'], ['/v1/categories/-1/foods', 422, 'INVALID_INTEGER'],
    ['/v1/storage?food=1&place=oven', 400, 'INVALID_PARAMETER'], ['/v1/storage?food=1&place=fridge&condition=sealed', 400, 'INVALID_PARAMETER'],
    ['/v1/storage?food=1&place=pantry', 422, 'STORAGE_UNAVAILABLE'], ['/v1/storage?food=berry&place=fridge', 422, 'AMBIGUOUS_FOOD'],
    ['/v1/storage?food=999&place=fridge', 422, 'FOOD_NOT_FOUND'], ['/v1/storage?place=fridge', 400, 'INVALID_PARAMETER'],
    ['/v1/use-by?food=1&place=fridge&from=bad', 400, 'INVALID_DATE'], ['/v1/use-by?food=1&place=fridge&from=2026-12-01&today=bad', 400, 'INVALID_DATE'],
    ['/v1/use-by?food=1&place=fridge&from=2026-12-01&tz=Invalid/Zone', 422, 'INVALID_TIME_ZONE'],
    ['/v1/use-by?food=1&place=fridge&from=2026-12-12&today=2026-12-11', 422, 'FUTURE_FROM_DATE'],
    ['/v1/use-by?food=1&place=freezer&from=9999-12-31&today=9999-12-31', 422, 'DATE_OUT_OF_RANGE'],
    ['/v1/cooking?food=3&temp_unit=K', 400, 'INVALID_PARAMETER'], ['/v1/cooking', 400, 'INVALID_PARAMETER'],
    ['/v1/health?locale=bad_locale', 400, 'INVALID_LOCALE'], ['/v1/health?pretty=0', 400, 'INVALID_PARAMETER'],
    ['/v1/health?unexpected=1', 400, 'UNKNOWN_PARAMETER'], ['/v1/foods?limit=1&limit=2', 400, 'DUPLICATE_PARAMETER'],
    ['/v1/health?locale=en&locale=fr', 400, 'DUPLICATE_PARAMETER'], ['/missing', 404, 'NOT_FOUND'], ['/missing?locale=bad_locale', 404, 'NOT_FOUND'],
    ['/v1/storage?food=0&place=fridge', 422, 'INVALID_INTEGER'],
    ['/v1/storage?food=9007199254740992&place=fridge', 422, 'INVALID_INTEGER'],
    ['/v1/use-by?food=1&place=fridge&from=2026-12-01&tz=%2B07:00', 422, 'INVALID_TIME_ZONE'],
  ])('returns a structured error for %s', async (path, status, code) => {
    const response = await get(path);
    expect(response.status).toBe(status);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect((await response.json<Payload>()).error).toMatchObject({ code, message: expect.any(String) });
  });
  it.each(valid)('rejects unsupported methods at %s', async (path) => {
    const response = await app.request(path, { method: 'PUT' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, OPTIONS');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
  it('rejects GET on the batch endpoint, and returns 404 for unknown methods on unknown routes', async () => {
    const response = await get('/v1/pantry');
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST, OPTIONS');
    expect((await app.request('/missing', { method: 'DELETE' })).status).toBe(404);
  });
  it.each(['/', '/v1/foods', '/v1/pantry', '/missing'])('answers preflight for %s', async (path) => {
    const response = await app.request(path, { method: 'OPTIONS', headers: { Origin: 'https://example.org', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Content-Type' } });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
    expect(response.headers.get('access-control-allow-headers')).toBe('Content-Type, If-None-Match');
  });
  it.each([false, true])('limits actual streamed bytes even if Content-Length is absent or understated: %s', async (understated) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (understated) headers['Content-Length'] = '1';
    const response = await app.request('/v1/pantry', { method: 'POST', headers, body: 'x'.repeat(102401) });
    expect(response.status).toBe(413);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect((await response.json<Payload>()).error.code).toBe('BODY_TOO_LARGE');
  });
  it('rejects declared oversized bodies and invalid UTF-8', async () => {
    expect((await app.request('/v1/pantry', { method: 'POST', headers: { 'Content-Length': '102401' }, body: '{}' })).status).toBe(413);
    const response = await app.request('/v1/pantry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: new Uint8Array([255]) });
    expect(response.status).toBe(400);
    expect((await response.json<Payload>()).error.code).toBe('INVALID_BODY');
  });
  it('answers preflight before consuming an oversized body', async () => {
    const response = await app.request('/v1/pantry', { method: 'OPTIONS', body: 'x'.repeat(102401) });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
  it('accepts exactly 100 KB of valid JSON', async () => {
    const body = JSON.stringify({ items: [item], today: '2026-12-11' });
    const response = await app.request('/v1/pantry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body.padEnd(102400, ' ') });
    expect(response.status).toBe(200);
  });
});

// This checks the subset used by this hand-written document, including every response property.
type Schema = { minimum?: number; maximum?: number; format?: string; pattern?: string; $ref?: string; type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean; items?: Schema; enum?: unknown[]; const?: unknown };
function assertSchema(value: unknown, schema: Schema): void {
  if (schema.$ref) {
    const name = schema.$ref.split('/').at(-1)!;
    assertSchema(value, (openapi.components.schemas as Record<string, Schema>)[name]);
    return;
  }
  expect(schema).toBeDefined();
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    expect(types.includes(type) || (types.includes('integer') && typeof value === 'number' && Number.isInteger(value))).toBe(true);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined) expect(value).toBeGreaterThanOrEqual(schema.minimum);
    if (schema.maximum !== undefined) expect(value).toBeLessThanOrEqual(schema.maximum);
  }
  if (typeof value === 'string') {
    if (schema.pattern) expect(value).toMatch(new RegExp(schema.pattern));
    if (schema.format === 'date') expect(new Date(value).toISOString().slice(0, 10)).toBe(value);
  }
  if ('const' in schema) expect(value).toEqual(schema.const);
  if (schema.enum) expect(schema.enum).toContain(value);
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) expect(record).toHaveProperty(key);
    if (schema.additionalProperties === false) expect(Object.keys(record).every((key) => key in (schema.properties ?? {}))).toBe(true);
    for (const [key, child] of Object.entries(schema.properties ?? {})) if (key in record) assertSchema(record[key], child);
  }
  if (Array.isArray(value) && schema.items) for (const element of value) assertSchema(element, schema.items);
}

describe('OpenAPI contract', () => {
  it('responds on every documented path and conforms to its success schema', async () => {
    for (const [path, methods] of Object.entries(openapi.paths)) {
      const query = path === '/v1/suggest' ? '?q=chi' : path === '/v1/storage' ? '?food=1&place=fridge' : path === '/v1/use-by' ? '?food=1&place=fridge&from=2026-12-01&today=2026-12-11' : path === '/v1/cooking' ? '?food=3' : '';
      const url = path.replace('{id}', '1') + query;
      const response = 'post' in methods ? await post({ items: [item], today: '2026-12-11' }) : await get(url);
      expect(response.status, path).toBe(200);
      const operation = ('post' in methods ? methods.post : methods.get) as { responses: Record<'200', { content: Record<string, { schema: Schema; example?: unknown }> }> };
      const contentType = response.headers.get('content-type')!.split(';')[0];
      const documented = operation.responses['200'].content[contentType];
      if (contentType === 'application/json') assertSchema(await response.json<Payload>(), documented.schema);
      if (documented.example !== undefined) assertSchema(documented.example, documented.schema);
      expect((await app.request(url, { method: 'OPTIONS' })).status).toBe(204);
    }
  });
});
