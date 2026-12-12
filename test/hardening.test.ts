import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { fold, storageAnswer } from '../src/lib/foods.ts';
import { openapi } from '../src/openapi.ts';
import { app, data, get, post } from './helpers.ts';

const day = '2026-12-11';
const item = { food: '1', place: 'fridge', from: day };
const timed = { food: '5', place: 'fridge', from_datetime: '2026-12-11T22:00:00+07:00' };
const query = '/v1/use-by?' + new URLSearchParams(timed);
const deadline = '2026-12-12T03:00:00.000Z';

describe('hour-level guidance', () => {
  it.each([
    ['2026-12-12T02:59:59Z', 'use_soon'], [deadline, 'past_guidance'],
    ['2026-12-12T04:00:00Z', 'past_guidance'],
  ])('compares elapsed time across midnight at %s', async (time, status) => {
    const response = await get(query + '&now_datetime=' + time);
    expect(await response.json()).toMatchObject({
      status, requires_time: true, guidance_precision: 'hour', time_basis: 'package_date_or_preparation',
      latest_datetime: deadline, earliest: null, latest: null, days_remaining: null,
    });
  });
  it('uses the live clock or reports an absent reference instant', async () => {
    expect(await (await get(query)).json()).toMatchObject({ now_datetime: '2026-12-11T23:30:00.000Z', status: 'use_soon' });
    expect(await (await get(query + '&today=' + day)).json()).toMatchObject({ status: 'insufficient_time_information', latest_datetime: deadline });
    expect(await (await get(query.replace('use-by','storage'))).json()).toMatchObject({ latest_datetime: deadline });
  });
  it.each(['2026-02-29T12:00Z', '2026-12-11T24:00Z', '2026-12-11T12:60Z', '2026-12-11T01:10', '2026-12-11T05:00+25:00'])('rejects invalid or ambiguous timestamps %s', async value => {
    const r = await post({ items: [{ ...timed, from_datetime: value }] });
    expect(r.status).toBe(value.startsWith('2026-02-29') ? 422 : 400);
    expect(await r.json()).toMatchObject({ error: { field: 'items.0.from_datetime' } });
  });
  it('rejects conflicting clocks, irrelevant preparation times and future starts', async () => {
    expect((await get(query + '&from=2026-12-10')).status).toBe(400);
    expect((await get(query + '&today=' + day + '&now_datetime=' + deadline)).status).toBe(400);
    expect((await get(query + '&prepared_datetime=' + deadline)).status).toBe(400);
    expect((await get(query + '&now_datetime=2026-12-11T00:00Z')).status).toBe(422);
  });
  it('preserves exact deadlines and never exports an hourly event', async () => {
    const body = { items: [timed, { ...item, food: '5' }, item], now_datetime: deadline };
    const response = await post(body);
    expect(await response.json()).toMatchObject({ counts: { past_guidance: 1, insufficient_time_information: 1 } });
    const calendar = await (await post(body, '/v1/pantry?format=ics')).text();
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(calendar).not.toContain('Soup');
    const estimated = await post({ items: [{ ...item, place: 'freezer' }] }, '/v1/pantry?format=ics');
    const event = (await estimated.text()).replace(/\r\n /g, '');
    expect(event).toContain('US guidance. Estimated date');
    expect(event).toContain('describe quality');
  });
  it('requires both clocks for prepared formula and takes the earlier deadline', async () => {
    const sample = structuredClone(data);
    const food = sample.foods[4];
    food.name = 'Formula';
    food.subtitle = 'prepared';
    food.storage.pantry = { opened: { ...food.storage.fridge!.unopened!, max: 1, min: 1 } };
    food.storage.fridge = { opened: { ...food.storage.fridge!.unopened!, max: 1, min: 1, unit: 'Days' } };
    const testApp = createApp(sample);
    const path = '/v1/use-by?food=5&place=pantry&from_datetime=2026-12-11T12:00Z&now_datetime=2026-12-11T12:40Z';
    const result = async (suffix: string) => (await testApp.request(path + suffix)).json();
    expect(await result('')).toMatchObject({ latest_datetime: null, time_basis: 'feeding_started', status: 'insufficient_time_information' });
    expect(await result('&prepared_datetime=2026-12-11T10:30Z')).toMatchObject({ latest_datetime: '2026-12-11T12:30:00.000Z', status: 'past_guidance' });
    expect(await result('&prepared_datetime=2026-12-11T11:30Z')).toMatchObject({ latest_datetime: '2026-12-11T13:00:00.000Z' });
    expect(await result('&prepared_datetime=2026-12-11T12:30Z')).toMatchObject({ error: { code: 'INVALID_PREPARATION' } });
    expect(await (await testApp.request(path.replace('pantry','fridge'))).json()).toMatchObject({
      latest_datetime: '2026-12-12T12:00:00.000Z', time_basis: 'immediate_refrigeration_at_preparation',
    });
  });
});

describe('scope and conditions', () => {
  it('keeps US quality guidance independent of display locale', async () => {
    const path = '/v1/use-by?food=1&place=freezer&from=' + day + '&today=' + day + '&locale=ja-JP';
    expect(await (await get(path + '&guidance_region=US')).json()).toMatchObject({
      guidance_region: 'US', jurisdiction: 'US', guidance_kind: 'quality', date_precision: 'approximate',
      safety_guaranteed: false, sentence: expect.stringContaining('continuous storage'),
    });
    expect((await get(path + '&guidance_region=JP')).status).toBe(400);
    const rice = storageAnswer({ ...data.foods[0], name: 'Cooked rice' }, 'fridge', 'unopened', 'en-GB');
    expect(rice.sentence).toContain('Local recommendations');
    expect(rice.sentence).toContain('Fictional tip');
  });
  it.each([['fridge','Refrigeration not recommended.'], ['freezer','Freezing not recommended.']] as const)('preserves conflicting %s conditions', async (place, tips) => {
    const sample = structuredClone(data);
    const food = sample.foods[0];
    food.storage[place] = {
      unopened: { ...data.foods[1].storage.pantry!.unopened!, note: null, tips, unit: null },
      purchase: food.storage.fridge!.purchase,
    };
    const testApp = createApp(sample);
    const path = '/v1/use-by?food=1&place=' + place + '&from=' + day + '&today=' + day;
    expect(await (await testApp.request(path)).json()).toMatchObject({ condition: 'unopened', status: 'not_recommended' });
    expect(await (await testApp.request(path + '&condition=purchase')).json()).toMatchObject({
      condition: 'purchase', status: 'fresh', sentence: expect.stringContaining(tips),
    });
    food.storage[place]!.unopened!.tips = 'Thawing in the refrigerator is not recommended.';
    expect(storageAnswer(food, place, 'unopened', 'en').not_recommended).toBe(false);
  });
  it('keeps conditional reheating instructions and alternative temperatures together', async () => {
    const sample = structuredClone(data);
    sample.foods[2].cooking.tips[0] = {
      text: 'Test cooked ham from USDA-inspected plants to 140°F and all others to 165°F.',
      min_temperature_f: 140, rest_time: null, rest_time_unit: null,
    };
    const testApp = createApp(sample);
    const tip = { conditional: true, instruction_required: true, rest_required: null,
      temperature_formatted: expect.stringContaining('USDA-inspected'), applies_when: expect.stringContaining('ham'),
      alternatives: [{ min_temperature_f: 165, min_temperature_c: 73.9 }] };
    expect(await (await testApp.request('/v1/cooking?food=3')).json()).toMatchObject({ tips: [tip] });
    expect(await (await testApp.request('/v1/foods/3')).json()).toMatchObject({ cooking: { tips: [tip] } });
  });
  it('retains non-Latin combining marks while folding Latin accents', () => {
    expect(fold('น้ำ')).not.toBe(fold('นำ'));
    expect(fold('café')).toBe('cafe');
  });
});

describe('transport and limits', () => {
  it('hides internal errors and sends CORS on a real 500', async () => {
    const broken = createApp(data, () => { throw new Error('internal detail'); });
    const r = await broken.request('/v1/use-by?food=1&place=fridge&from=' + day);
    expect(r.status).toBe(500);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toEqual({ error: { code: 'INTERNAL_ERROR', field: null, pointer: null, docs: 'https://shelfdays.nuttakul-sv.workers.dev/#errors', message: 'The request could not be completed. Please try again later.' } });
    for (const methods of Object.values(openapi.paths)) {
      expect(('get' in methods ? methods.get : methods.post).responses).toHaveProperty('500');
    }
  });
  it.each(['/v1/suggest?q=te', '/v1/foods?q=soup', '/?mode=storage&food=1', '/v1/categories/1/foods?q=egg'])('does not cache queries at %s', async path => {
    expect((await get(path)).headers.get('cache-control')).toBe('no-store');
  });
  it('limits URL size and rejects duplicate parameters', async () => {
    expect((await get('/v1/foods?q=' + 'a'.repeat(4096))).status).toBe(413);
    expect(await (await get('/v1/foods?limit=2&page=1&limit=3')).json()).toMatchObject({ error: { code: 'DUPLICATE_PARAMETER' } });
  });
  it.each(['pretty=1','format=ics'])('bounds expanded batch output for %s', async params => {
    const path = '/v1/pantry?' + params;
    expect((await post({ items: Array(32).fill(item) }, path)).status).toBe(200);
    const oversized = await post({ items: Array(33).fill(item) }, path);
    expect(oversized.status).toBe(422);
    expect(await oversized.json()).toMatchObject({ error: { code: 'WORK_LIMIT_EXCEEDED' } });
  });
  it('bounds partial scans while allowing 100 exact names', async () => {
    const partial = { ...item, food: 'spread' };
    expect((await post({ items: Array(100).fill({ ...item, food: 'Test Butter' }) })).status).toBe(200);
    expect((await post({ items: Array(4).fill(partial) })).status).toBe(200);
    expect(await (await post({ items: Array(5).fill(partial) })).json()).toMatchObject({
      error: { field: 'items.4.food', code: 'WORK_LIMIT_EXCEEDED' },
    });
  });
  it('hashes exactly the inline content served to readers', async () => {
    const r = await get('/');
    const policy = r.headers.get('content-security-policy')!;
    expect(policy).not.toContain('unsafe-inline');
    expect(policy).toContain("frame-ancestors 'none'");
    const html = await r.text();
    for (const tag of ['script','style']) {
      const body = html.split('<' + tag + '>')[1].split('</' + tag + '>')[0];
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
      expect(policy).toContain(tag + "-src 'sha256-" + btoa(String.fromCharCode(...new Uint8Array(bytes))) + "'");
    }
    expect(html).toContain('Copy settings link');
    expect(html).not.toMatch(/query\.(get|has)\('(items|food|from|today|label)'/);
    const sync = html.split('function settingsQuery()')[1].split('function activate')[0];
    expect(sync).toContain("['locale','style','unit','digits']");
    expect(html).toContain('location.pathname + settingsQuery()');
    expect(html.match(/name="start_time"/g)).toHaveLength(2);
    expect(sync).not.toMatch(/params\.set\('(items|food|from|today|label)'/);
  });
  it('protects errors, preflight and successful responses', async () => {
    for (const r of [await get('/'), await get('/v1/health'), await get('/missing'), await app.request('/', { method: 'OPTIONS' })]) {
      expect(r.headers.get('referrer-policy')).toBe('no-referrer');
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
      expect(r.headers.get('permissions-policy')).toContain('camera=()');
      expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    }
  });
});
