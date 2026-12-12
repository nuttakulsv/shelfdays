import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { app, data, get, post } from './helpers.ts';
import { createApp } from '../src/app.ts';
import { foodIndex, suggest } from '../src/lib/search.ts';
import { normalize } from '../scripts/import-foodkeeper.mjs';
import { captureExamples, captureReference } from '../scripts/capture-examples.mjs';
import { createOpenApi, openapi, origin } from '../src/openapi.ts';
import raw from './fixtures/foodkeeper.sample.json' with { type: 'json' };

const item = { food: '1', place: 'fridge', from: '2026-12-10' };
const docs = origin + '/#errors';

describe('errors and lookup', () => {
  it.each([
    ['/missing', 404, 'NOT_FOUND', null, null],
    ['/v1/foods/999', 404, 'FOOD_NOT_FOUND', 'id', null],
    ['/v1/foods?category=999', 422, 'CATEGORY_NOT_FOUND', 'category', 'category'],
    ['/v1/foods?limit=oops', 400, 'INVALID_INTEGER', 'limit', 'limit'],
    ['/v1/foods?limit=101', 422, 'INVALID_INTEGER', 'limit', 'limit'],
    ['/v1/cooking?food=berry', 422, 'AMBIGUOUS_FOOD', 'food', 'food'],
  ])('identifies the error at %s', async (path,status,code,field,pointer) => {
    const response = await get(path);
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: { code, message: expect.any(String), field, pointer, docs } });
  });
  it('separates a body pointer from a POST query error and escapes literal keys', async () => {
    const missing = await post({ items: [item, { ...item, food: '999' }] });
    expect(await missing.json()).toMatchObject({ error: { field: 'items.1.food', pointer: '/items/1/food', docs } });
    const invalid = await post({ items: [{ ...item, 'a.b~/c': true }] });
    expect(await invalid.json()).toMatchObject({ error: { pointer: '/items/0/a.b~0~1c' } });
    const query = await post({ items: [item] }, '/v1/pantry?format=pdf');
    expect(await query.json()).toMatchObject({ error: { field: 'format', pointer: null } });
  });
  it.each([
    ['zz-ZZ','en'], ['en-ZZ','en'], ['sr-Latn-ZZ','sr-Latn'], ['zz-ZZ-u-nu-thai','en-u-nu-thai'],
    ['x-private','en'], ['i-klingon','en'], ['en-u-nu-unknown','en'], ['fr-ca','fr-CA'],
  ])('uses lookup for %s', async (requested, used) => {
    for (const path of ['/v1/locales?', '/v1/storage?food=1&place=fridge&', '/v1/foods/1?']) {
      const response = await get(path + 'locale=' + requested);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ locale: used, locale_requested: requested });
    }
  });
  it('preserves the requested tag when digits change and omits redundant metadata', async () => {
    const response = await post({ items: [item] }, '/v1/pantry?locale=zz-ZZ&numbering_system=arab');
    expect(await response.json()).toMatchObject({ locale_requested: 'zz-ZZ', locale: 'en-u-nu-arab' });
    expect(await (await get('/v1/cooking?food=3&locale=de')).json()).not.toHaveProperty('locale_requested');
  });
});

describe('public validators', () => {
  it.each(['/', '/?mode=pantry', '/openapi.json', '/llms.txt', '/v1/places', '/v1/conditions',
    '/v1/categories', '/v1/categories/1/foods', '/v1/locales?locale=fr', '/v1/foods', '/v1/foods/1', '/v1/dataset'])('validates the exact response bytes for %s', async path => {
    const response = await get(path);
    const tag = response.headers.get('etag');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(tag).toBe('"' + createHash('sha256').update(bytes).digest('base64') + '"');
    const policy = response.headers.get('cache-control');
    expect(policy).toContain('stale-while-revalidate=');
    for (const value of [tag, '*', '"other", W/' + tag]) {
      const checked = await app.request(path, { headers: { 'If-None-Match': value } });
      expect(checked.status).toBe(304);
      expect(checked.body).toBeNull();
      expect(checked.headers.get('etag')).toBe(tag);
      expect(checked.headers.get('cache-control')).toBe(policy);
      expect(checked.headers.get('access-control-expose-headers')).toContain('ETag');
      if (path === '/') expect(checked.headers.get('content-security-policy')).toContain('sha256-');
    }
  });
  it('keeps representations distinct and never revalidates sensitive requests', async () => {
    const tag = (await get('/v1/foods')).headers.get('etag');
    for (const path of ['/v1/foods?pretty=1','/v1/foods?page=2']) {
      const response = await app.request(path, { headers: { 'If-None-Match': tag } });
      expect(response.status).toBe(200);
      expect(response.headers.get('etag')).not.toBe(tag);
    }
    for (const path of ['/?food=1','/v1/health','/v1/foods?q=eggs','/v1/cooking?food=3']) {
      const r = await app.request(path, { headers: { 'If-None-Match': '*' } });
      expect(r.status).toBe(200);
      expect(r.headers.has('etag')).toBe(false);
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
  });
});

describe('OpenAPI and coverage', () => {
  it('documents exactly the registered application paths and methods', () => {
    const actual = app.routes.filter(r => r.method !== 'ALL').map(r => r.method + ' ' + r.path.replace(/:(\w+)/g, '{$1}'));
    const documented = Object.entries(openapi.paths).flatMap(([path,methods]) =>
      Object.keys(methods).filter(method => method !== 'options').map(method => method.toUpperCase() + ' ' + path));
    expect(actual.sort()).toEqual(documented.sort());
    const ids = new Set();
    for (const methods of Object.values(openapi.paths)) {
      expect(methods.options).toBeDefined();
      for (const operation of Object.values(methods)) {
        expect(operation.operationId).toMatch(/^[a-z][a-zA-Z]+$/);
        expect(ids.has(operation.operationId)).toBe(false);
        ids.add(operation.operationId);
        expect(operation.summary.length).toBeGreaterThan(0);
        expect(operation.tags.length).toBeGreaterThan(0);
      }
    }
  });
  it('resolves every local reference and keeps shared errors equal to runtime responses', async () => {
    const samples = await captureReference(data, await captureExamples(data));
    const spec = createOpenApi(samples);
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (node.$ref) {
        expect(node.$ref.startsWith('#/')).toBe(true);
        const target = node.$ref.slice(2).split('/').reduce((v, key) => v?.[key], spec);
        expect(target, node.$ref).toBeDefined();
      }
      Object.values(node).forEach(visit);
    }
    visit(spec);
    expect(spec.components.responses.Error422.content['application/json'].examples.invalidItem.value.error.pointer).toBe('/items/0/food');
    for (const status of [400,404,405,413,415,422,429,500]) {
      const json = spec.components.responses['Error' + status].content['application/json'];
      expect(json.example ?? json.examples.unavailable.value).toEqual(samples[status].output);
      expect(Object.keys(samples[status].output.error)).toEqual(expect.arrayContaining(['code','message','field','pointer','docs']));
    }
  });
  it('counts each product once per group, including text guidance and missing storage', async () => {
    const input = structuredClone(raw);
    input.sheets.find(sheet => sheet.name === 'Product').data.push([{ID: 7},{Category_ID: 1},{Name:'Test Blank'}]);
    const dataset = normalize(input, data.dataset);
    const response = await createApp(dataset).request('/v1/dataset');
    const { coverage } = await response.json();
    expect(coverage.by_category[0]).toMatchObject({ with_guidance: 2, without_guidance: 1 });
    expect(coverage.by_place.pantry).toEqual({ with_guidance: 3, without_guidance: 4 });
    expect(coverage.by_condition.cooked).toEqual({ with_guidance: 1, without_guidance: 6 });
    for (const group of [coverage.by_place, coverage.by_condition]) {
      for (const count of Object.values(group)) expect(count.with_guidance + count.without_guidance).toBe(7);
    }
    expect(coverage.approximate_only).toBe(0);
    const custom = normalize({ sheets: [
      { name:'Category', data: [{ID:1,Category_Name:'Test'}] },
      { name:'Product', data: [{ID:1,Category_ID:1,Name:'Test',Freeze_Metric:'Months',Freeze_Max:5}] },
    ] }, data.dataset);
    expect(custom.dataset.coverage.approximate_only).toBe(1);
  });
  it('indexes every completion prefix including plural keywords and accented text', () => {
    const catalog = foodIndex(data);
    expect(foodIndex(data)).toBe(catalog);
    for (const q of ['egg','eggs','café','chi','ber','prepared','fic','pre','sou']) {
      const matches = suggest(data.foods, q, 8);
      expect(matches.length).toBeGreaterThan(0);
      expect(suggest(catalog.prefixes.get(q.slice(0,3)), q, 8)).toEqual(matches);
    }
  });
});
