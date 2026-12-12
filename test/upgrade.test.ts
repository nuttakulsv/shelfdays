import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { app, data, get, post } from './helpers.ts';
import { localeCatalog } from '../src/lib/catalog.ts';
import { conditionOptions, placeOptions } from '../src/lib/foods.ts';
import { origin, version } from '../src/openapi.ts';

const today = '2026-12-11';
const dates = '&from=2026-12-10&today=' + today;
const entry = { food: '4', place: 'fridge', from: '2026-12-10' };
const reference = { fridge_temp: { f: 40, c: 4 }, freezer_temp: { f: 0, c: -18 } };
describe('food lookup', () => {
  it('uses the purchase window when no unopened guidance exists', async () => {
    for (const path of ['/v1/storage', '/v1/use-by']) {
      const response = await get(path + '?food=4&place=fridge' + dates);
      expect(await response.json()).toMatchObject({
        condition: 'purchase', condition_auto: true, earliest: '2026-12-17', latest: '2026-12-24',
        window: { basis: 'purchase_date', min_days: 7, max_days: 14, min_weeks: 1, max_weeks: 2, min_months: 0.2333, max_months: 0.4667 },
        ...reference,
      });
    }
  });
  it('prefers numeric durations to tips when choosing automatically', async () => {
    const input = structuredClone(data);
    input.foods[3].storage.fridge!.unopened = data.foods[1].storage.pantry!.unopened;
    const response = await createApp(input).request('/v1/storage?food=4&place=fridge');
    expect(await response.json()).toMatchObject({ condition: 'purchase' });
  });
  it('lists alternatives without changing an explicit request, including inside a batch', async () => {
    const available = { pantry: ['unopened'], fridge: ['purchase'], freezer: [] };
    for (const path of ['/v1/storage', '/v1/use-by']) {
      const response = await get(path + '?food=4&place=fridge&condition=opened' + dates);
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({ error: { available, code: 'STORAGE_UNAVAILABLE', field: 'condition' } });
    }
    const response = await post({ items: [entry, { ...entry, place: 'freezer' }], today });
    expect(await response.json()).toMatchObject({ error: { available, field: 'items.1.condition' } });
  });
  it('accepts exact case-insensitive display names and caps ambiguous candidates at ten', async () => {
    const foods = Array.from({ length: 14 }, (_, i) => ({ ...data.foods[2], id: i + 1, name: 'Chicken', subtitle: i ? 'cut ' + i : 'whole' }));
    const testApp = createApp({ ...data, foods });
    for (const path of ['/v1/cooking?', '/v1/storage?place=fridge&', '/v1/use-by?place=fridge' + dates + '&']) {
      const ambiguous = await testApp.request(path + 'food=Chicken');
      expect(ambiguous.status).toBe(422);
      const { error } = await ambiguous.json<{ error: { code: string; candidates: unknown[] } }>();
      expect(error.code).toBe('AMBIGUOUS_FOOD');
      expect(error.candidates).toHaveLength(10);
      expect(error.candidates[0]).toEqual({ id: 1, name: 'Chicken', subtitle: 'whole' });
      const exact = await testApp.request(path + 'food=CHICKEN%20(Whole)');
      expect(await exact.json()).toMatchObject({ food: { id: 1 } });
    }
    const ambiguous = await post({ items: [{ ...entry, food: 'berry' }], today });
    expect(await ambiguous.json()).toMatchObject({ error: { field: 'items.0.food', candidates: [{ id: 2 }, { id: 6 }] } });
    const exact = await post({ items: [{ ...entry, food: 'Test Chicken (fictional prepared item)' }], today });
    expect(await exact.json()).toMatchObject({ items: [{ food: { id: 3 } }] });
  });
  it.each(['chikcen','chickne','chickn','chickenn','chickan','test chikcen'])('matches a single edit for %s', async (q) => {
    expect(await (await get('/v1/foods?q=' + encodeURIComponent(q))).json()).toMatchObject({ foods: [{ id: 3 }] });
  });
  it('suggests plausible alternatives without using typos for food decisions', async () => {
    expect(await (await get('/v1/foods?q=chikcn')).json()).toMatchObject({ total: 0, did_you_mean: ['Test Chicken'] });
    expect(await (await get('/v1/foods?q=sopu')).json()).toMatchObject({ total: 0, did_you_mean: ['Test Soup'] });
    expect((await get('/v1/cooking?food=chikcen')).status).toBe(422);
    expect(await (await get('/v1/foods?q=chikcn&category=2')).json()).toMatchObject({ did_you_mean: [] });
  });
  it('completes word prefixes, subtitles and keywords, without infix matches', async () => {
    for (const q of ['chi','poul','prepa']) {
      const response = await get('/v1/suggest?q=' + q);
      expect(await response.json()).toMatchObject({ suggestions: [{ id: 3, name: 'Test Chicken', subtitle: 'Fictional prepared item' }] });
    }
    expect(await (await get('/v1/suggest?q=hick')).json()).toMatchObject({ suggestions: [] });
    const result = await (await get('/v1/suggest?q=te&limit=1')).json<{ suggestions: unknown[] }>();
    expect(result.suggestions).toHaveLength(1);
  });
  it('returns a complete uncached random card within the requested category', async () => {
    const response = await get('/v1/random?category=1&temp_unit=F');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ category: { id: 1 }, storage: expect.any(Object), temp_unit: 'F', source: { name: 'fixture' }, ...reference });
  });
  it('returns dual units on cooking, full cards and place options, including oven ranges', async () => {
    const input = structuredClone(data);
    input.foods[2].cooking.methods[0].cooking_temperature_f = '425-450';
    const response = await createApp(input).request('/v1/foods/3?temp_unit=C');
    expect(await response.json()).toMatchObject({ ...reference, cooking: { tips: [{ min_temperature_c: 62.8, min_temperature_f: 145 }],
      methods: [{ cooking_temperature_f: '425-450', cooking_temperature_c: '218.3–232.2' }, { cooking_temperature_c: null }] } });
    expect(await (await get('/v1/cooking?food=3')).json()).toMatchObject(reference);
    expect(await (await get('/v1/places?temp_unit=F')).json()).toMatchObject({ ...reference, places: placeOptions, temp_unit: 'F' });
    expect(await (await get('/v1/conditions')).json()).toEqual({ conditions: conditionOptions });
  });
});

describe('formatting and validation', () => {
  it('accepts the complete catalog on number and date endpoints', async () => {
    const result = await (await get('/v1/locales?locale=es-MX')).json<ReturnType<typeof localeCatalog>>();
    expect(result.locales.length).toBeGreaterThanOrEqual(120);
    const tags = result.locales.map(item => item.tag);
    expect(tags).toEqual(expect.arrayContaining(['ar-EG-u-nu-arab','hi-IN-u-nu-deva','th-TH-u-nu-thai','bn-BD-u-nu-beng','fa-IR-u-nu-arabext']));
    expect(new Set(tags).size).toBe(tags.length);
    for (const item of result.locales) {
      for (const value of Object.values(item)) expect(value.length).toBeGreaterThan(0);
      const tag = item.tag;
      const formatted = await get('/v1/use-by?food=4&place=fridge&locale=' + tag + dates);
      expect(await formatted.json(), tag).toMatchObject({ latest_formatted: expect.any(String), sentence: expect.any(String) });
      expect((await get('/v1/cooking?food=3&locale=' + tag)).status, tag).toBe(200);
    }
  });
  it.each(['short','medium','long','full'] as const)('honors date_style=%s and explicit digits over locale extensions', async (style) => {
    const response = await get('/v1/use-by?food=4&place=fridge&locale=en-u-nu-thai&numbering_system=deva&date_style=' + style + dates);
    expect(await response.json()).toMatchObject({
      sentence: expect.stringContaining('१–२'), date_style: style,
      latest_formatted: new Intl.DateTimeFormat('en-u-nu-deva', { dateStyle: style, timeZone: 'UTC' }).format(new Date('2026-12-24')),
    });
  });
  it('uses numbering extensions in temperature and catalog samples', async () => {
    expect(await (await get('/v1/places?locale=en-u-nu-thai')).json()).toMatchObject({ fridge_temp: { formatted: '๔ °C' } });
    const catalog = await (await get('/v1/locales?numbering_system=deva')).json<ReturnType<typeof localeCatalog>>();
    expect(catalog.locales[0].sample_number).toContain('१');
  });
  it.each([
    ['/v1/suggest',400], ['/v1/suggest?q=',400], ['/v1/suggest?q=abc&limit=0',422], ['/v1/suggest?q=a&limit=101',422],
    ['/v1/places?temp_unit=K',400], ['/v1/conditions?q=a',400], ['/v1/random?category=0',422], ['/v1/random?category=999',422],
    ['/v1/locales?numbering_system=invalid',422], ['/v1/locales?locale=bad_locale',400], ['/v1/storage?food=1&place=fridge&date_style=tiny',400],
    ['/v1/storage?food=1&place=fridge&from=bad',400], ['/v1/foods/1?temp_unit=K',400],
  ] as const)('rejects %s with CORS', async (path, status) => {
    const response = await get(path);
    expect(response.status).toBe(status);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
});

describe('pantry reminders', () => {
  const items = [
    entry, { ...entry, food: '5', from: today }, { ...entry, food: '3', from: '2026-12-01' },
    { ...entry, food: '2', place: 'pantry' }, { ...entry, food: '2', place: 'freezer' },
  ];
  it('groups original indices in urgency order and counts every status', async () => {
    const response = await post({ items, today }, '/v1/pantry?date_style=full&temp_unit=F&numbering_system=thai');
    const result = await response.json<{items: unknown[]}>();
    expect(result).toMatchObject({ by_place: { fridge: [2,0,1], pantry: [3], freezer: [4] },
      counts: { fresh: 1, use_soon: 0, insufficient_time_information: 1, past_guidance: 1, unknown: 1, not_recommended: 1 } });
    expect(result.items[0]).toMatchObject({ condition: 'purchase', date_style: 'full', temp_unit: 'F', sentence: expect.stringContaining('๑') });
  });
  it('filters inclusively, retaining original row indices and excluding undated and overdue items', async () => {
    const body = await (await post({ items, today, expiring_within_days: 0 })).json();
    expect(body).toMatchObject({ items: [], by_place: { fridge: [] }, counts: { fresh: 0, use_soon: 0, past_guidance: 0 } });
    const query = await (await post({ items, today }, '/v1/pantry?expiring_within_days=13')).json();
    expect(query).toMatchObject({ items: [{ index: 0 }] });
  });
  it('exports all-day events only for dated entries with one alarm each', async () => {
    const response = await post({ items, today }, '/v1/pantry?format=ics');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/calendar');
    expect(response.headers.get('content-disposition')).toContain('shelfdays.ics');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.text();
    expect(body).toContain('DTSTART;VALUE=DATE:20261224\r\nDURATION:P1D');
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(body.endsWith('END:VCALENDAR\r\n')).toBe(true);
    const filtered = await (await post({ items, today }, '/v1/pantry?format=ics&expiring_within_days=0')).text();
    expect(filtered).not.toContain('BEGIN:VEVENT');
  });
  it('escapes text and folds long UTF-8 names without splitting characters', async () => {
    const input = structuredClone(data);
    input.foods[3].name = 'Café, test; \\ eggs\r\n' + 'ไข่'.repeat(40);
    const response = await createApp(input).request('/v1/pantry?format=ics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [entry, entry], today }) });
    const body = await response.text();
    for (const line of body.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(body.replace(/\r\n /g, '')).toContain('Café\\, test\\; \\\\ eggs\\n' + 'ไข่'.repeat(40));
    expect(new Set(body.match(/^UID:.*$/gm)).size).toBe(2);
  });
  it.each([null, -1, 1.1, '1', true, Number.MAX_SAFE_INTEGER + 1])('rejects invalid filter %j', async filter => {
    expect((await post({ items, today, expiring_within_days: filter })).status).toBe(filter === -1 ? 422 : 400);
  });
  it('rejects duplicate filters and unsupported formats', async () => {
    expect((await post({ items, today, expiring_within_days: 2 }, '/v1/pantry?expiring_within_days=2')).status).toBe(400);
    expect((await post({ items, today }, '/v1/pantry?format=csv')).status).toBe(400);
  });
});

describe('published tool', () => {
  it('has populated controls, the full locale catalog, four tabs and no-script documentation', async () => {
    const html = await (await app.request('/?mode=pantry&items=%5B%5D')).text();
    const lists = [...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)];
    expect(lists.length).toBeGreaterThanOrEqual(9);
    for (const [, attributes, options] of lists) expect(options, attributes).toMatch(/<option value="[^"]+"/);
    const options = lists.find(([,attr]) => attr.includes('id="locale"'))![2];
    const tags = [...options.matchAll(/value="([^"]+)"/g)].map(match => match[1]);
    expect(tags).toEqual(localeCatalog('en').locales.map(item => item.tag));
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html).toContain('Demo data');
    const spec = await (await get('/openapi.json')).json<{paths: Record<string, unknown>; servers: {url:string}[]}>();
    expect(spec.servers.map(s => s.url)).toEqual([origin,'/']);
    for (const path of Object.keys(spec.paths)) expect(html.split('<script>')[0]).toContain('<code>' + path + '</code>');
    expect(version).toBe('1.4.0');
  });
});
