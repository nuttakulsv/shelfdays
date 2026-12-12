import { Hono } from 'hono';
import type { Context } from 'hono';
import rawData from './data/foods.json' with { type: 'json' };
import type { Dataset } from './lib/types.ts';
import { conditions, places } from './lib/types.ts';
import { ApiError, choice, date, integer, locale, object, text, zone } from './lib/validation.ts';
import { attribution, cookingAnswer, resolveFood, search, storageAnswer, summary } from './lib/foods.ts';
import { currentDate, eatFirst, useBy } from './lib/dates.ts';
import { openapi } from './openapi.ts';
import { page } from './page.ts';

type Environment = { Variables: { bodyText: string; locale: string } };
const MAX_BODY = 100 * 1024;
const paths = [
  /^\/$/u, /^\/openapi\.json$/u, /^\/llms\.txt$/u, /^\/v1\/(health|dataset|foods|categories|storage|use-by|cooking)$/u,
  /^\/v1\/foods\/[^/]+$/u, /^\/v1\/categories\/[^/]+\/foods$/u,
];
function parameters(c: Context<Environment>, allowed: string[] = []): URLSearchParams {
  const params = new URL(c.req.url).searchParams;
  for (const key of params.keys()) {
    if (!['locale', 'pretty', ...allowed].includes(key)) throw new ApiError(400, 'UNKNOWN_PARAMETER', 'This query parameter is not supported.', key);
  }
  return params;
}
function json(c: Context<Environment>, value: unknown, status = 200, deterministic = true): Response {
  return new Response(JSON.stringify(value, null, new URL(c.req.url).searchParams.get('pretty') === '1' ? 2 : undefined), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 && deterministic ? 'public, max-age=86400' : 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      ...(status === 405 ? { Allow: c.req.path === '/v1/pantry' ? 'POST, OPTIONS' : 'GET, OPTIONS' } : {}),
    },
  });
}
async function readBody(request: Request): Promise<string> {
  const length = request.headers.get('content-length');
  if (length !== null && !/^\d+$/u.test(length)) throw new ApiError(400, 'INVALID_BODY', 'Content-Length must be a nonnegative integer.');
  if (length !== null && Number(length) > MAX_BODY) throw new ApiError(413, 'BODY_TOO_LARGE', 'The request body must not exceed 100 KB.');
  if (!request.body) return '';
  if (request.headers.has('content-encoding') && request.headers.get('content-encoding') !== 'identity') {
    throw new ApiError(400, 'INVALID_BODY', 'Compressed request bodies are not supported.');
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        void reader.cancel().catch(() => undefined);
        throw new ApiError(413, 'BODY_TOO_LARGE', 'The request body must not exceed 100 KB.');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'INVALID_BODY', 'The body must contain valid UTF-8 JSON.');
  } finally {
    reader.releaseLock();
  }
}

export function createApp(data: Dataset, now: () => Date = () => new Date()) {
  const app = new Hono<Environment>();
  const source = attribution(data);
  app.use('*', async (c, next) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('X-Content-Type-Options', 'nosniff');
    c.set('bodyText', await readBody(c.req.raw));
    if (c.req.method === 'OPTIONS') {
      c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      c.header('Access-Control-Allow-Headers', 'Content-Type');
      c.header('Access-Control-Max-Age', '86400');
      c.header('Cache-Control', 'public, max-age=86400');
      return c.body(null, 204);
    }
    const isPantry = c.req.path === '/v1/pantry';
    const knownPath = isPantry || paths.some((pattern) => pattern.test(c.req.path));
    if (!knownPath) return json(c, { error: { code: 'NOT_FOUND', message: 'This route does not exist.' } }, 404);
    if (knownPath && c.req.method !== (isPantry ? 'POST' : 'GET')) {
      c.header('Allow', isPantry ? 'POST, OPTIONS' : 'GET, OPTIONS');
      throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'This HTTP method is not supported at this path.');
    }
    const params = new URL(c.req.url).searchParams;
    for (const key of params.keys()) {
      if (params.getAll(key).length !== 1) throw new ApiError(400, 'DUPLICATE_PARAMETER', 'Provide each parameter once.', key);
    }
    if (params.has('pretty') && params.get('pretty') !== '1') throw new ApiError(400, 'INVALID_PARAMETER', 'Use pretty=1 or omit the parameter.', 'pretty');
    c.set('locale', locale(params.get('locale') ?? 'en'));
    await next();
  });
  app.onError((error, c) => {
    const known = error instanceof ApiError ? error : new ApiError(400, 'INVALID_REQUEST', 'The request could not be processed.');
    return json(c, { error: { code: known.code, message: known.message, ...(known.field ? { field: known.field } : {}) } }, known.status);
  });
  app.notFound((c) => json(c, { error: { code: 'NOT_FOUND', message: 'This route does not exist.' } }, 404));
  app.get('/', (c) => {
    parameters(c);
    c.header('Cache-Control', 'public, max-age=86400');
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    return c.html(page(data));
  });
  app.get('/openapi.json', (c) => { parameters(c); return json(c, openapi); });
  app.get('/llms.txt', (c) => {
    parameters(c);
    c.header('Cache-Control', 'public, max-age=86400');
    return c.text(`ShelfDays: food storage windows, date calculations, and cooking information.\nBase URL: ${new URL(c.req.url).origin}\nDataset: ${data.dataset.source}${data.dataset.source === 'fixture' ? ' (fictional test records; do not use for food decisions)' : ''}\nGET /: documentation and live demo\nGET /openapi.json: OpenAPI 3.1 reference\nGET /llms.txt: this summary\nGET /v1/health: service version\nGET /v1/foods: search by q; filter category; limit and page\nGET /v1/foods/{id}: complete food record\nGET /v1/categories: categories\nGET /v1/categories/{id}/foods: paginated category foods\nGET /v1/storage: food, place, condition (default unopened)\nGET /v1/use-by: food, place, condition, from, today, tz\nGET /v1/cooking: food, temp_unit (C or F)\nPOST /v1/pantry: items (1–100), today, tz; atomic validation\nGET /v1/dataset: source, license, retrieval date, version, counts, SHA-256\nLimits: 100 KB body, 100 batch items, 100 results per page. No key. CORS *. No request storage.\nlocale formats numbers and dates; prose remains English. pretty=1 indents JSON.\nMonths = 30 days; years = 365 days; fractional days round down for dates.\n${source.disclaimer}\nReference: /openapi.json\n`);
  });
  app.get('/v1/health', (c) => { parameters(c); return json(c, { status: 'ok', version: '1.0.0' }); });
  app.get('/v1/dataset', (c) => {
    parameters(c);
    return json(c, { ...data.dataset, counts: { foods: data.foods.length, categories: data.categories.length, cooking_tips: data.foods.reduce((n, f) => n + f.cooking.tips.length, 0), cooking_methods: data.foods.reduce((n, f) => n + f.cooking.methods.length, 0) }, disclaimer: source.disclaimer, ...(source.source.notice ? { notice: source.source.notice } : {}) });
  });
  const listFoods = (c: Context<Environment>, categoryId?: number) => {
    const p = parameters(c, categoryId === undefined ? ['q', 'category', 'limit', 'page'] : ['q', 'limit', 'page']);
    let category = categoryId;
    if (p.has('category')) category = integer(p.get('category'), 'category', 1, Number.MAX_SAFE_INTEGER);
    if (category !== undefined && !data.categories.some((item) => item.id === category)) throw new ApiError(404, 'CATEGORY_NOT_FOUND', 'No category has this ID.', 'category');
    const q = p.has('q') ? text(p.get('q'), 'q', 120) : '';
    const limit = integer(p.get('limit') ?? '10', 'limit', 1, 100);
    const page = integer(p.get('page') ?? '1', 'page', 1, 1_000_000);
    const matches = search(data.foods.filter((food) => category === undefined || food.category.id === category), q);
    return json(c, { foods: matches.slice((page - 1) * limit, page * limit).map(summary), total: matches.length, page, limit, ...source });
  };
  app.get('/v1/foods', (c) => listFoods(c));
  app.get('/v1/foods/:id', (c) => {
    parameters(c);
    const id = integer(c.req.param('id'), 'id', 1, Number.MAX_SAFE_INTEGER);
    const food = data.foods.find((item) => item.id === id);
    if (!food) throw new ApiError(404, 'FOOD_NOT_FOUND', 'No food has this ID.', 'id');
    return json(c, { ...food, ...source });
  });
  app.get('/v1/categories', (c) => {
    parameters(c);
    return json(c, { categories: data.categories.map((category) => ({ ...category, food_count: data.foods.filter((food) => food.category.id === category.id).length })), ...source });
  });
  app.get('/v1/categories/:id/foods', (c) => listFoods(c, integer(c.req.param('id'), 'id', 1, Number.MAX_SAFE_INTEGER)));
  app.get('/v1/storage', (c) => {
    const p = parameters(c, ['food', 'place', 'condition']);
    const food = resolveFood(data, text(p.get('food'), 'food'));
    return json(c, { ...storageAnswer(food, choice(p.get('place'), places, 'place'), choice(p.get('condition') ?? 'unopened', conditions, 'condition'), c.get('locale')), ...source });
  });
  app.get('/v1/use-by', (c) => {
    const p = parameters(c, ['food', 'place', 'condition', 'from', 'today', 'tz']);
    const tz = zone(p.get('tz') ?? 'UTC');
    const today = p.has('today') ? date(p.get('today'), 'today') : currentDate(now(), tz);
    const result = useBy(resolveFood(data, text(p.get('food'), 'food')), choice(p.get('place'), places, 'place'), choice(p.get('condition') ?? 'unopened', conditions, 'condition'), date(p.get('from'), 'from'), today, c.get('locale'), tz);
    return json(c, { ...result, ...source }, 200, p.has('today'));
  });
  app.get('/v1/cooking', (c) => {
    const p = parameters(c, ['food', 'temp_unit']);
    return json(c, { ...cookingAnswer(resolveFood(data, text(p.get('food'), 'food')), choice(p.get('temp_unit') ?? 'C', ['C', 'F'], 'temp_unit'), c.get('locale')), ...source });
  });
  app.post('/v1/pantry', (c) => {
    parameters(c);
    if (!/^application\/json(?:\s*;.*)?$/iu.test(c.req.header('Content-Type') ?? '')) throw new ApiError(400, 'INVALID_CONTENT_TYPE', 'Use Content-Type: application/json.');
    let parsed: unknown;
    try { parsed = JSON.parse(c.get('bodyText')); } catch { throw new ApiError(400, 'INVALID_JSON', 'Provide valid JSON.'); }
    const body = object(parsed, '', ['items', 'today', 'tz']);
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) throw new ApiError(400, 'INVALID_ITEMS', 'Provide an items array containing 1–100 items.', 'items');
    const tz = zone(body.tz === undefined ? 'UTC' : body.tz);
    const today = body.today === undefined ? currentDate(now(), tz) : date(body.today, 'today');
    const items = body.items.map((value, index) => {
      const prefix = `items.${index}`;
      const item = object(value, prefix, ['food', 'place', 'condition', 'from']);
      try {
        const food = resolveFood(data, text(item.food, 'food'));
        return { index, ...useBy(food, choice(item.place, places, 'place'), choice(item.condition === undefined ? 'unopened' : item.condition, conditions, 'condition'), date(item.from, 'from'), today, c.get('locale'), tz), ...source };
      } catch (error) {
        if (error instanceof ApiError && error.field) error.field = `${prefix}.${error.field}`;
        throw error;
      }
    });
    return json(c, { items, eat_first: eatFirst(items), today, tz, locale: c.get('locale'), ...source }, 200, body.today !== undefined);
  });
  return app;
}

export const app = createApp(rawData as Dataset);
export default app;
