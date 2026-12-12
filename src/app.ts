import { Hono } from 'hono';
import type { Context } from 'hono';
import { corrections, suggest, foodIndex, fold } from './lib/search.ts';
import { localeCatalog, withNumbering } from './lib/catalog.ts';
import { calendar, organize } from './lib/pantry.ts';
import type { Dataset } from './lib/types.ts';
import { conditions, places } from './lib/types.ts';
import { ApiError, errorBody, choice, integer, locale, object, text, zone } from './lib/validation.ts';
import { attribution, card, conditionOptions, cookingAnswer, placeOptions, references, resolveFood, search, storageAnswer, summary } from './lib/foods.ts';
import { referenceClock, startClock, dateFormats, dateStyles, useBy } from './lib/dates.ts';
import { referenceCache, docsCache, entityTag, matchesTag, MAX_ITEMS, MAX_EXPANDED_ITEMS, MAX_SCANS, rateLimitDescription, rateLimitPrivacy } from './lib/policy.ts';
import { openapi, version } from './openapi.ts';
import { contentSecurityPolicy, page } from './page.ts';

type Environment = {
  Bindings: { RATE_LIMITER?: RateLimit };
  Variables: { bodyText: string; locale: string; requested?: string };
};
const MAX_BODY = 100 * 1024;
const paths = [
  /^\/$/u, /^\/openapi\.json$/u, /^\/llms\.txt$/u, /^\/v1\/(health|dataset|foods|categories|storage|use-by|cooking|locales|places|conditions|suggest|random)$/u,
  /^\/v1\/foods\/[^/]+$/u, /^\/v1\/categories\/[^/]+\/foods$/u,
];
function parameters(c: Context<Environment>, allowed: string[] = []): URLSearchParams {
  const params = new URL(c.req.url).searchParams;
  for (const key of params.keys()) {
    if (!['locale', 'numbering_system', 'pretty', 'guidance_region', ...allowed].includes(key)) throw new ApiError(400, 'UNKNOWN_PARAMETER', 'This query parameter is not supported.', key);
  }
  return params;
}
function privateRequest(c: Context<Environment>) {
  return ['/v1/health', '/v1/storage', '/v1/use-by', '/v1/cooking', '/v1/suggest'].includes(c.req.path)
    || new URL(c.req.url).searchParams.has('q');
}

async function publicContent(c: Context<Environment>, body: string, type: string, policy = docsCache) {
  const bytes = new TextEncoder().encode(body);
  const etag = await entityTag(bytes);
  const headers = { ETag: etag, 'Cache-Control': policy,
    ...(type === 'text/html' ? { 'Content-Security-Policy': await contentSecurityPolicy() } : {}),
  };
  if (matchesTag(c.req.header('if-none-match'), etag)) return new Response(null, { status: 304, headers });
  return new Response(bytes, { headers: { ...headers, 'Content-Type': type + '; charset=utf-8' } });
}

function json(c: Context<Environment>, value: object, status = 200, deterministic = true) {
  const requested = c.get('requested');
  const used = c.get('locale');
  const result = status === 200 && requested !== undefined
    ? { ...value, locale: used, ...(used === requested ? {} : { locale_requested: requested }) } : value;
  const body = JSON.stringify(result, null, c.req.url.length <= 4096 && new URL(c.req.url).searchParams.get('pretty') === '1' ? 2 : undefined);
  if (status === 200 && deterministic && c.req.method === 'GET' && !privateRequest(c)) {
    return publicContent(c, body, 'application/json', referenceCache);
  }
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(status === 405 ? { Allow: c.req.path === '/v1/pantry' ? 'POST, OPTIONS' : 'GET, OPTIONS' } : {}),
      ...(status === 429 ? { 'Retry-After': '60' } : {}),
    },
  });
}
async function readBody(request: Request): Promise<string> {
  const length = request.headers.get('content-length');
  if (length !== null && !/^\d+$/u.test(length)) throw new ApiError(400, 'INVALID_BODY', 'Content-Length must be a nonnegative integer.');
  if (length !== null && Number(length) > MAX_BODY) throw new ApiError(413, 'BODY_TOO_LARGE', 'The request body must not exceed 100 KB.');
  if (!request.body) return '';
  if (request.headers.has('content-encoding') && request.headers.get('content-encoding') !== 'identity') {
    throw new ApiError(415, 'INVALID_BODY', 'Compressed request bodies are not supported.');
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

export function createApp(data: Dataset, now: () => Date = () => new Date(), spec = openapi) {
  const app = new Hono<Environment>();
  const source = attribution(data);
  const index = foodIndex(data);
  app.use('*', async (c, next) => {
    await next();
    const headers = c.res.headers;
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Expose-Headers', 'Retry-After, ETag');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'no-referrer');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  });
  app.use('*', async (c, next) => {
    if (c.req.path.startsWith('/v1/') && c.req.method !== 'OPTIONS' && !(c.req.method === 'GET' && c.req.path === '/v1/health')) {
      let limited = false;
      try {
        const limiter = c.env?.RATE_LIMITER;
        if (limiter) {
          const outcome = await limiter.limit({ key: c.req.header('cf-connecting-ip') || 'anonymous' });
          limited = outcome.success === false;
        }
      } catch {
        limited = false;
      }
      if (limited) throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again in a minute.');
    }
    if (c.req.method === 'OPTIONS') {
      c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      c.header('Access-Control-Allow-Headers', 'Content-Type, If-None-Match');
      c.header('Access-Control-Max-Age', '86400');
      c.header('Cache-Control', 'no-store');
      return c.body(null, 204);
    }
    if (c.req.url.length > 4096) throw new ApiError(413, 'URL_TOO_LONG', 'Use a URL of at most 4096 characters.');
    c.set('bodyText', await readBody(c.req.raw));
    const isPantry = c.req.path === '/v1/pantry';
    const knownPath = isPantry || paths.some((pattern) => pattern.test(c.req.path));
    if (!knownPath) throw new ApiError(404, 'NOT_FOUND', 'This route does not exist.');
    if (c.req.method !== (isPantry ? 'POST' : 'GET')) {
      c.header('Allow', isPantry ? 'POST, OPTIONS' : 'GET, OPTIONS');
      throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'This HTTP method is not supported at this path.');
    }
    const params = new URL(c.req.url).searchParams;
    const seen = new Set<string>();
    for (const key of params.keys()) {
      if (seen.has(key)) throw new ApiError(400, 'DUPLICATE_PARAMETER', 'Provide each parameter once.', key);
      seen.add(key);
    }
    if (params.has('guidance_region')) choice(params.get('guidance_region'), ['US'], 'guidance_region');
    if (params.has('pretty') && params.get('pretty') !== '1') throw new ApiError(400, 'INVALID_PARAMETER', 'Use pretty=1 or omit the parameter.', 'pretty');
    if (params.has('locale') || params.has('numbering_system')) c.set('requested', params.get('locale') ?? 'en');
    c.set('locale', withNumbering(locale(params.get('locale') ?? 'en'), params.get('numbering_system') ?? undefined));
    await next();
  });
  app.onError((error, c) => {
    const known = error instanceof ApiError ? error : new ApiError(500, 'INTERNAL_ERROR', 'The request could not be completed. Please try again later.');
    return json(c, errorBody(known, c.req.method, new URL(c.req.url).searchParams), known.status);
  });
  app.notFound(() => { throw new ApiError(404, 'NOT_FOUND', 'This route does not exist.'); });
  const documentation = page(data, spec);
  app.get('/', async (c) => {
    const params = parameters(c, ['mode','food','label','place','condition','from','today','unit','style','digits','category','page','items','within']);
    if (['food','label','from','today','items','within','category','condition','place'].some(key => params.has(key))) {
      c.header('Cache-Control', 'no-store');
      c.header('Content-Security-Policy', await contentSecurityPolicy());
      return c.html(documentation);
    }
    return publicContent(c, documentation, 'text/html');
  });
  const reference = [JSON.stringify(spec), JSON.stringify(spec, null, 2)];
  app.get('/openapi.json', (c) => {
    const p = parameters(c);
    return publicContent(c, reference[p.has('pretty') ? 1 : 0], 'application/json');
  });
  app.get('/llms.txt', (c) => {
    parameters(c);
    return publicContent(c, `ShelfDays: food storage windows, date calculations, and cooking information.
Base URL: ${new URL(c.req.url).origin}
Dataset: ${data.dataset.source}${data.dataset.source === 'fixture' ? ' (fictional test records; do not use for food decisions)' : ''}
GET /: documentation and live demo
GET /openapi.json: OpenAPI 3.1 reference
GET /llms.txt: this summary
GET /v1/health: service version
GET /v1/foods: search by q with typo tolerance and did_you_mean, filter category, limit and page
GET /v1/suggest: prefix and word suggestions for q, optional limit (default 8)
GET /v1/random: random food card, optional category ID
GET /v1/places: storage places and USDA temperature references in C and F
GET /v1/conditions: storage date bases
GET /v1/locales: locale names, numbering systems and samples
GET /v1/foods/{id}: complete food record
GET /v1/categories: categories
GET /v1/categories/{id}/foods: paginated category foods
GET /v1/storage: food (ID or name with subtitle), place, optional condition (automatic if omitted), optional from or from_datetime, prepared_datetime, today or now_datetime, tz
GET /v1/use-by: food, place, from or from_datetime, optional prepared_datetime, condition, today or now_datetime, tz
GET /v1/cooking: food, temp_unit (C or F)
POST /v1/pantry: items (1–100), today or now_datetime, tz, expiring_within_days, format=ics for calendar reminders
GET /v1/dataset: source, license, source_modified_at, imported_at, version, coverage, counts, skipped_orphan_rows, SHA-256
422 errors may offer error.candidates for ambiguous foods or error.available for missing storage conditions.
Limits: 100 KB body, 4096 URL characters, ${MAX_ITEMS} compact batch items (${MAX_EXPANDED_ITEMS} pretty or calendar), ${MAX_SCANS} partial food lookups per batch, 100 results per page. No key. CORS *.
${rateLimitDescription}
Applies to /v1/* except GET /v1/health and OPTIONS. Retry-After: 60 seconds. Missing or failing bindings skip limiting.
Privacy: ${rateLimitPrivacy}
Errors contain code, message, field, pointer and docs. POST requires application/json. GET pointers name a parameter. Body pointers follow JSON Pointer. Use If-None-Match with public ETags to revalidate catalogs and docs.
Valid locales fall back by lookup, then to en. Check locale_requested for changes. locale and numbering_system format numbers and dates. date_style selects short, medium, long or full dates. temp_unit selects C or F. prose remains English. pretty=1 indents JSON.
Months = 30 days; years = 365 days; freezer dates describe quality. guidance_region=US only. No status guarantees safety. Hourly windows require from_datetime with offset and now_datetime or the live clock. Date-only entries get insufficient_time_information and no calendar reminder. For prepared formula see /openapi.json. Always display conditional temperatures with instructions.
${source.disclaimer}
Reference: /openapi.json
`, 'text/plain');
  });
  app.get('/v1/health', (c) => { parameters(c); return json(c, { status: 'ok', version }); });
  app.get('/v1/dataset', (c) => {
    parameters(c);
    return json(c, { ...data.dataset, counts: { foods: data.foods.length, categories: data.categories.length, cooking_tips: data.foods.reduce((n, f) => n + f.cooking.tips.length, 0), cooking_methods: data.foods.reduce((n, f) => n + f.cooking.methods.length, 0) }, disclaimer: source.disclaimer, ...(source.source.notice ? { notice: source.source.notice } : {}) });
  });
  const listFoods = (c: Context<Environment>, categoryId?: number) => {
    const p = parameters(c, categoryId === undefined ? ['q', 'category', 'limit', 'page'] : ['q', 'limit', 'page']);
    let category = categoryId;
    if (p.has('category')) category = integer(p.get('category'), 'category', 1, Number.MAX_SAFE_INTEGER);
    if (category !== undefined && !data.categories.some((item) => item.id === category)) throw new ApiError(categoryId === undefined ? 422 : 404, 'CATEGORY_NOT_FOUND', 'No category has this ID.', categoryId === undefined ? 'category' : 'id');
    const q = p.has('q') ? text(p.get('q'), 'q', 120) : '';
    const limit = integer(p.get('limit') ?? '10', 'limit', 1, 100);
    const page = integer(p.get('page') ?? '1', 'page', 1, 1_000_000);
    const pool = category === undefined ? data.foods : index.categories.get(category) ?? [];
    const matches = search(pool, q);
    const did_you_mean = matches.length || !q ? [] : corrections(pool, q);
    return json(c, { foods: matches.slice((page - 1) * limit, page * limit).map(summary), total: matches.length, page, limit, did_you_mean, ...source });
  };
  app.get('/v1/foods', (c) => listFoods(c));
  app.get('/v1/foods/:id', (c) => {
    const p = parameters(c, ['temp_unit']);
    const id = integer(c.req.param('id'), 'id', 1, Number.MAX_SAFE_INTEGER);
    const food = index.ids.get(id);
    if (!food) throw new ApiError(404, 'FOOD_NOT_FOUND', 'No food has this ID.', 'id');
    return json(c, { ...card(food, c.get('locale'), temperature(p)), ...source });
  });
  app.get('/v1/categories', (c) => {
    parameters(c);
    return json(c, { categories: data.categories.map((category) => ({ ...category, food_count: index.categories.get(category.id)?.length ?? 0 })), ...source });
  });
  app.get('/v1/categories/:id/foods', (c) => listFoods(c, integer(c.req.param('id'), 'id', 1, Number.MAX_SAFE_INTEGER)));
  const temperature = (p: URLSearchParams) => choice(p.get('temp_unit') ?? 'C', ['C', 'F'] as const, 'temp_unit');
  const style = (p: URLSearchParams) => choice(p.get('date_style') ?? 'medium', dateStyles, 'date_style');
  const condition = (value: unknown) => value === undefined ? undefined : choice(value, conditions, 'condition');
  app.get('/v1/locales', (c) => {
    parameters(c);
    return json(c, localeCatalog(c.get('locale')));
  });
  app.get('/v1/places', (c) => {
    const p = parameters(c, ['temp_unit']);
    return json(c, { places: placeOptions, ...references(c.get('locale'), temperature(p)), ...source });
  });
  app.get('/v1/conditions', (c) => {
    parameters(c);
    return json(c, { conditions: conditionOptions });
  });
  app.get('/v1/suggest', (c) => {
    const p = parameters(c, ['q', 'limit']);
    const q = text(p.get('q'), 'q', 120);
    const limit = integer(p.get('limit') ?? '8', 'limit', 1, 100);
    return json(c, { suggestions: suggest(index.prefixes.get(fold(q).split(' ', 1)[0].slice(0, 3)) ?? [], q, limit), ...source });
  });
  app.get('/v1/random', (c) => {
    const p = parameters(c, ['category', 'temp_unit']);
    const category = p.has('category') ? integer(p.get('category'), 'category', 1, Number.MAX_SAFE_INTEGER) : undefined;
    const pool = category === undefined ? data.foods : index.categories.get(category) ?? [];
    if (!pool.length) throw new ApiError(422, 'CATEGORY_NOT_FOUND', 'No food exists in this category.', 'category');
    const food = pool[Math.floor(Math.random() * pool.length)];
    return json(c, { ...card(food, c.get('locale'), temperature(p)), ...source }, 200, false);
  });
  app.on('GET', ['/v1/storage', '/v1/use-by'], (c) => {
    const p = parameters(c, ['food', 'place', 'condition', 'from', 'from_datetime', 'prepared_datetime', 'today', 'now_datetime', 'tz', 'date_style', 'temp_unit']);
    const food = resolveFood(data, text(p.get('food'), 'food'));
    const place = choice(p.get('place'), places, 'place');
    const requested = condition(p.get('condition') ?? undefined);
    const unit = temperature(p);
    const dateStyle = style(p);
    const tz = zone(p.get('tz') ?? 'UTC');
    const todayInput = p.get('today') ?? undefined;
    const instant = p.get('now_datetime') ?? undefined;
    if (c.req.path === '/v1/storage' && !p.has('from') && !p.has('from_datetime') && !p.has('prepared_datetime')) {
      if (todayInput !== undefined || instant !== undefined) referenceClock(todayInput, instant, tz, now);
      return json(c, { ...storageAnswer(food, place, requested, c.get('locale'), unit), ...source });
    }
    const start = startClock(p.get('from') ?? undefined, p.get('from_datetime') ?? undefined, p.get('prepared_datetime') ?? undefined);
    const clock = referenceClock(todayInput, instant, tz, now);
    const result = useBy(food, place, requested, start.from, clock.today, c.get('locale'), tz, dateStyle, unit, { ...start, ...clock });
    return json(c, { ...result, ...source }, 200, false);
  });
  app.get('/v1/cooking', (c) => {
    const p = parameters(c, ['food', 'temp_unit']);
    return json(c, { ...cookingAnswer(resolveFood(data, text(p.get('food'), 'food')), choice(p.get('temp_unit') ?? 'C', ['C', 'F'], 'temp_unit'), c.get('locale')), ...source });
  });
  app.post('/v1/pantry', (c) => {
    const p = parameters(c, ['date_style', 'temp_unit', 'format', 'expiring_within_days']);
    const format = choice(p.get('format') ?? 'json', ['json', 'ics'], 'format');
    const dateStyle = style(p);
    const unit = temperature(p);
    if (!/^application\/json(?:\s*;.*)?$/iu.test(c.req.header('Content-Type') ?? '')) throw new ApiError(415, 'INVALID_CONTENT_TYPE', 'Use Content-Type: application/json.');
    let parsed: unknown;
    try { parsed = JSON.parse(c.get('bodyText')); } catch { throw new ApiError(400, 'INVALID_JSON', 'Provide valid JSON.'); }
    const body = object(parsed, '', ['items', 'today', 'now_datetime', 'tz', 'expiring_within_days']);
    const field = 'expiring_within_days';
    if (body[field] !== undefined && p.has(field)) throw new ApiError(400, 'DUPLICATE_PARAMETER', 'Provide the filter only once.', field);
    if (body[field] !== undefined && !Number.isSafeInteger(body[field])) throw new ApiError(400, 'INVALID_INTEGER', 'Provide a whole number of days.', field);
    const filter = p.get(field) ?? body[field];
    const within = filter === undefined ? undefined : integer(String(filter), field, 0, Number.MAX_SAFE_INTEGER);
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > MAX_ITEMS) throw new ApiError(Array.isArray(body.items) ? 422 : 400, 'INVALID_ITEMS', 'Provide an items array containing 1–100 items.', 'items');
    if ((format === 'ics' || p.get('pretty') === '1') && body.items.length > MAX_EXPANDED_ITEMS) {
      throw new ApiError(422, 'WORK_LIMIT_EXCEEDED', 'Split calendar and pretty requests into groups of 32 or use compact JSON.', 'items');
    }
    let scans = 0;
    const onScan = () => {
      if (++scans > MAX_SCANS) throw new ApiError(422, 'WORK_LIMIT_EXCEEDED', 'Use IDs or exact names, or split partial matches into groups of four.', 'food');
    };
    const tz = zone(body.tz === undefined ? 'UTC' : body.tz);
    const clock = referenceClock(body.today, body.now_datetime, tz, now);
    const { today } = clock;
    const formats = dateFormats(c.get('locale'), dateStyle);
    const items = body.items.map((value, index) => {
      const prefix = `items.${index}`;
      const item = object(value, prefix, ['food', 'place', 'condition', 'from', 'from_datetime', 'prepared_datetime']);
      try {
        const food = resolveFood(data, text(item.food, 'food'), onScan);
        const start = startClock(item.from, item.from_datetime, item.prepared_datetime);
        return { index, ...useBy(food, choice(item.place, places, 'place'), condition(item.condition), start.from, today, c.get('locale'), tz, dateStyle, unit, { ...start, ...clock }, formats), ...source };
      } catch (error) {
        if (error instanceof ApiError && error.field) error.field = `${prefix}.${error.field}`;
        throw error;
      }
    });
    const result = organize(items, within);
    if (format === 'ics') {
      return new Response(calendar(result.items, now()), { headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'attachment; filename="shelfdays.ics"',
        'Cache-Control': 'no-store',
      } });
    }
    return json(c, { ...result, today, tz, locale: c.get('locale'), ...source }, 200, false);
  });
  return app;
}
