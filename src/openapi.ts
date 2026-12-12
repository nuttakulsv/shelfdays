import { disclaimer, fixtureNotice } from './lib/foods.ts';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const nullableString = { type: ['string', 'null'] };
const nullableNumber = { type: ['number', 'null'] };
const isoDate = { type: 'string', format: 'date', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', example: '2026-12-01', description: 'Gregorian calendar date, years 0001–9999.' };
const nullableDate = { ...isoDate, type: ['string', 'null'] };
const scalar = { type: ['number', 'string', 'null'] };
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const array = (items: unknown) => ({ type: 'array', items });
const place = { type: 'string', enum: ['pantry', 'fridge', 'freezer'] };
const condition = { type: 'string', enum: ['unopened', 'purchase', 'opened', 'thawed', 'cooked'], default: 'unopened', description: 'unopened: from package date or after preparation; purchase: from purchase; opened: after opening; thawed: after thawing; cooked: after cooking. No automatic fallback.' };
const common = {
  source: ref('Source'),
  disclaimer: { type: 'string', enum: [fixtureNotice, disclaimer], description: 'Fixture data uses the fictional-data warning. Only imported USDA data uses the USDA disclaimer.', example: fixtureNotice },
};
const categoryFields = { id: { type: 'integer', minimum: 1 }, name: { type: 'string' }, subcategory: nullableString };
const summaryFields = { id: { type: 'integer', minimum: 1 }, name: { type: 'string' }, subtitle: nullableString, category: ref('Category'), places: array(place) };
const windowFields = {
  min: nullableNumber, max: nullableNumber, unit: { ...nullableString, description: 'Original source wording, including nonnumeric phrases.' },
  min_days: { ...nullableNumber, description: 'Hours / 24, weeks × 7, months × 30, years × 365. At most four decimal places.' },
  max_days: nullableNumber, note: nullableString, tips: nullableString,
  basis: { type: 'string', enum: ['package_date_or_preparation', 'purchase_date', 'opening_date', 'thawing_date', 'cooking_date'] },
};
const storageFields = {
  food: ref('FoodSummary'), place, condition, window: ref('StorageWindow'), sentence: { type: 'string', description: 'English prose with numbers formatted in locale.' }, locale: { type: 'string' }, ...common,
};
const useByFields = {
  ...storageFields, from: isoDate, today: isoDate, tz: { type: 'string' }, earliest: nullableDate, latest: nullableDate,
  earliest_formatted: nullableString, latest_formatted: nullableString, days_remaining: { type: ['integer', 'null'] },
  status: { type: 'string', enum: ['fresh', 'use_soon', 'past_guidance', 'not_recommended', 'unknown'], description: 'Negative days remaining: past_guidance. Within max(2 days, 25% of maximum window): use_soon. A Not Recommended note takes priority. No maximum: unknown.' },
};
const cookingTipFields = { text: nullableString, min_temperature_f: nullableNumber, rest_time: nullableNumber, rest_time_unit: nullableString };
const cookingMethodFields = {
  id: { type: 'integer', minimum: 1 }, method: nullableString, measure_from: scalar, measure_to: scalar, size_unit: nullableString,
  cooking_temperature_f: { ...scalar, description: 'Source °F value or original instructions; not a safe minimum temperature.' },
  timing_from: scalar, timing_to: scalar, timing_unit: nullableString, timing_per: nullableString,
};
const query = (name: string, schema: unknown, description: string, required = false) => ({ name, in: 'query', required, schema, description });
const globals = [
  query('locale', { type: 'string', default: 'en', maxLength: 64, example: 'fr-FR' }, 'Supported BCP 47 locale for numbers and dates. Source text and sentences stay English.'),
  query('pretty', { type: 'string', enum: ['1'] }, 'Indent JSON with two spaces.'),
];
const foodParam = query('food', { type: 'string', minLength: 1, maxLength: 160, example: '1' }, 'Food ID as a string or unique name/search match. Multiple matches return 422.', true);
const placeParam = query('place', place, 'Storage location.', true);
const conditionParam = query('condition', condition, 'Select the source date basis; default unopened.');
const fromParam = query('from', isoDate, 'Starting date matching the selected condition; cannot be after today.', true);
const todayParam = query('today', isoDate, 'Reference date. Defaults to current date in tz (UTC by default). Omitting it disables caching.');
const tzParam = query('tz', { type: 'string', default: 'UTC', maxLength: 100, example: 'Asia/Bangkok' }, 'IANA time zone used only to select the default today. Date arithmetic uses calendar days, without daylight-saving shifts.');
const listParams = [
  query('q', { type: 'string', minLength: 1, maxLength: 120, example: 'butter' }, 'Case- and accent-insensitive search across name, subtitle, keywords. Simple English plural tolerance. Omit to list all.'),
  query('limit', { type: 'integer', minimum: 1, maximum: 100, default: 10 }, 'Page size.'),
  query('page', { type: 'integer', minimum: 1, maximum: 1000000, default: 1 }, 'One-based page. Pages beyond the results return an empty list.'),
];
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, example: 1 }, description: 'Positive integer identifier.' };
const headers = {
  'Access-Control-Allow-Origin': { schema: { type: 'string', const: '*' } },
  'Cache-Control': { schema: { type: 'string' }, description: 'public, max-age=86400 for deterministic successes; no-store for errors or a default current date.' },
};
const fixtureSourceExample = {
  source: { name: 'fixture', url: null, license: 'MIT', notice: 'Fictional test data. Do not use for food decisions.' },
  disclaimer: fixtureNotice,
};
const categoryExample = { id: 1, name: 'Test Dairy', subcategory: null };
const foodSummaryExample = { id: 1, name: 'Test Butter', subtitle: 'Fictional salted spread', category: categoryExample, places: ['fridge', 'freezer'] };
const openedWindowExample = { min: 1, max: 2, unit: 'Months', min_days: 30, max_days: 60, note: null, tips: null, basis: 'opening_date' };
const storageExample = {
  food: foodSummaryExample, place: 'fridge', condition: 'opened', window: openedWindowExample,
  sentence: 'After opening, Test Butter keeps 1–2 months in the fridge.', locale: 'en', ...fixtureSourceExample,
};
const useByExample = {
  ...storageExample, from: '2026-12-01', today: '2026-12-11', tz: 'UTC', earliest: '2026-12-31', latest: '2027-01-30',
  earliest_formatted: 'Dec 31, 2026', latest_formatted: 'Jan 30, 2027', days_remaining: 50, status: 'fresh',
};
const successExamples: Record<string, unknown> = {
  Health: { status: 'ok', version: '1.0.0' },
  FoodList: { foods: [foodSummaryExample], total: 1, page: 1, limit: 10, ...fixtureSourceExample },
  Food: {
    id: 1, name: 'Test Butter', subtitle: 'Fictional salted spread', keywords: ['butter', 'spread'], category: categoryExample,
    storage: {
      fridge: {
        unopened: { min: 3, max: 5, unit: 'Days', min_days: 3, max_days: 5, note: null, tips: 'Fictional tip for tests only.', basis: 'package_date_or_preparation' },
        purchase: { ...openedWindowExample, basis: 'purchase_date' }, opened: openedWindowExample,
      },
      freezer: { unopened: { min: 6, max: 9, unit: 'Months', min_days: 180, max_days: 270, note: null, tips: 'Fictional freezer tip.', basis: 'package_date_or_preparation' } },
    },
    cooking: { tips: [], methods: [] }, ...fixtureSourceExample,
  },
  CategoryList: {
    categories: [
      { ...categoryExample, food_count: 2 },
      { id: 2, name: 'Test Produce', subcategory: 'Fictional fruit', food_count: 2 },
      { id: 3, name: 'Test Prepared Foods', subcategory: null, food_count: 2 },
    ], ...fixtureSourceExample,
  },
  StorageAnswer: storageExample, UseBy: useByExample,
  CookingAnswer: {
    food: { id: 3, name: 'Test Chicken', subtitle: 'Fictional prepared item', category: { id: 3, name: 'Test Prepared Foods', subcategory: null }, places: ['fridge', 'freezer'] },
    temp_unit: 'C', locale: 'en',
    tips: [{ text: 'Fictional cooking text. Do not use as food guidance.', min_temperature_f: 145, min_temperature_c: 62.8, rest_time: 3, rest_time_unit: 'minutes', temperature_formatted: '62.8 °C' }],
    methods: [
      { id: 1, method: 'Fictional roast', measure_from: 1, measure_to: 2, size_unit: 'lb', cooking_temperature_f: 350, cooking_temperature_c: 176.7, temperature_formatted: '176.7 °C', timing_from: 20, timing_to: 30, timing_unit: 'minutes', timing_per: 'item' },
      { id: 2, method: 'Fictional variable heat', measure_from: null, measure_to: null, size_unit: null, cooking_temperature_f: 'See package instructions', cooking_temperature_c: null, temperature_formatted: null, timing_from: null, timing_to: null, timing_unit: null, timing_per: null },
    ], ...fixtureSourceExample,
  },
  PantryAnswer: {
    items: [{ index: 0, ...useByExample }],
    eat_first: [{ index: 0, food_id: 1, name: 'Test Butter', latest: '2027-01-30', days_remaining: 50, status: 'fresh' }],
    today: '2026-12-11', tz: 'UTC', locale: 'en', ...fixtureSourceExample,
  },
  Dataset: {
    source: 'fixture', url: null, license: 'MIT', retrieved: '2026-12-11',
    sha256: '3c4cf1ffaea6605cebda462504ca920869957dbfd713c26e0cc2e3daafce00f5', version: 'fictional-fixture-1.0.0',
    counts: { foods: 6, categories: 3, cooking_tips: 1, cooking_methods: 2 },
    disclaimer: fixtureSourceExample.disclaimer, notice: fixtureSourceExample.source.notice,
  },
};
const errors = Object.fromEntries([
  [400, 'Malformed input, unsupported or duplicate parameter, invalid locale/time zone, or invalid JSON.', 'INVALID_PARAMETER', 'Choose one of: pantry, fridge, freezer.', 'place'],
  [404, 'Unknown route, food, or category.', 'FOOD_NOT_FOUND', 'No food has this ID.', 'food'],
  [405, 'Unsupported method. Allow header lists supported methods.', 'METHOD_NOT_ALLOWED', 'This HTTP method is not supported at this path.'],
  [413, 'Request body exceeds 102400 bytes, including streamed bodies.', 'BODY_TOO_LARGE', 'The request body must not exceed 100 KB.'],
  [422, 'Ambiguous food, unavailable storage condition, future from date, or calculated date out of range.', 'AMBIGUOUS_FOOD', 'More than one food matches. Search /v1/foods and use an ID.', 'food'],
].map(([status, description, code, message, field]) => [String(status), {
  description,
  headers: { ...headers, ...(status === 405 ? { Allow: { schema: { type: 'string', example: 'GET, OPTIONS' } } } : {}) },
  content: { 'application/json': { schema: ref('Error'), example: { error: { code, message, ...(field ? { field } : {}) } } } },
}]));
const response = (schema: unknown, example?: unknown) => {
  const name = (schema as { $ref?: string }).$ref?.split('/').at(-1);
  const value = example ?? (name ? successExamples[name] : undefined);
  return { description: 'Successful response. Examples use fictional fixture records.', headers, content: { 'application/json': { schema, ...(value === undefined ? {} : { example: value }) } } };
};
const get = (operationId: string, summary: string, parameters: unknown[], schema: unknown, example?: unknown) => ({ operationId, summary, parameters: [...parameters, ...globals], responses: { '200': response(schema, example), ...errors } });
const preflight = {
  summary: 'CORS preflight', description: 'Available on every path, including unknown paths. No credentials.',
  parameters: [
    { name: 'Origin', in: 'header', schema: { type: 'string' } },
    { name: 'Access-Control-Request-Method', in: 'header', schema: { type: 'string' } },
    { name: 'Access-Control-Request-Headers', in: 'header', schema: { type: 'string' } },
  ],
  responses: { '204': { description: 'Empty preflight response.', headers: {
    ...headers, 'Access-Control-Allow-Methods': { schema: { type: 'string', const: 'GET, POST, OPTIONS' } },
    'Access-Control-Allow-Headers': { schema: { type: 'string', const: 'Content-Type' } },
    'Access-Control-Max-Age': { schema: { type: 'string', const: '86400' } },
  } }, '400': errors['400'], '413': errors['413'] },
};

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'ShelfDays', version: '1.0.0', license: { name: 'MIT', identifier: 'MIT' },
    description: 'Food storage windows and date calculations. No key, cookies, tracking, or request storage. The repository initially contains six fictional test foods, labeled source=fixture. Import the official USDA FoodKeeper file before public use. Storage is general guidance, not a guarantee of safety. Month=30 days, year=365 days. Dates round fractional days down. Dates do not assess spoilage. English source text; locale formats numbers and dates. JSON responses are UTF-8. Unknown query/body fields and duplicate query parameters are rejected.',
  },
  servers: [{ url: '/', description: 'The origin serving this document.' }],
  security: [],
  externalDocs: { url: 'https://github.com/nuttakulsv/shelfdays' },
  paths: {
    '/': { get: { ...get('documentation', 'Readable documentation and live demo', [], { type: 'string' }), responses: { '200': { description: 'Self-contained accessible HTML page.', headers, content: { 'text/html': { schema: { type: 'string' }, example: '<!doctype html><html lang="en"><title>ShelfDays</title><h1>ShelfDays</h1></html>' } } }, ...errors } }, options: preflight },
    '/openapi.json': { get: get('specification', 'This OpenAPI 3.1 document', [], { type: 'object', additionalProperties: true }, { openapi: '3.1.0', info: { title: 'ShelfDays', version: '1.0.0' }, paths: {} }), options: preflight },
    '/llms.txt': { get: { ...get('textSummary', 'Short text reference', [], { type: 'string' }), responses: { '200': { description: 'Plain UTF-8 text.', headers, content: { 'text/plain': { schema: { type: 'string' }, example: 'ShelfDays: food storage windows, date calculations, and cooking information.\nReference: /openapi.json\n' } } }, ...errors } }, options: preflight },
    '/v1/health': { get: get('health', 'Service health and version', [], ref('Health'), { status: 'ok', version: '1.0.0' }), options: preflight },
    '/v1/foods': { get: get('searchFoods', 'Search and list foods', [...listParams, query('category', { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }, 'Optional category ID.')], ref('FoodList')), options: preflight },
    '/v1/foods/{id}': { get: get('getFood', 'Full normalized food record', [idParam], ref('Food')), options: { ...preflight, parameters: [idParam, ...preflight.parameters] } },
    '/v1/categories': { get: get('categories', 'List categories and record counts', [], ref('CategoryList')), options: preflight },
    '/v1/categories/{id}/foods': { get: get('categoryFoods', 'Paginated foods in one category', [idParam, ...listParams], ref('FoodList')), options: { ...preflight, parameters: [idParam, ...preflight.parameters] } },
    '/v1/storage': { get: get('storage', 'A storage window and human-readable answer', [foodParam, placeParam, conditionParam], ref('StorageAnswer')), options: preflight },
    '/v1/use-by': { get: get('useBy', 'Recommended dates and guidance status', [foodParam, placeParam, conditionParam, fromParam, todayParam, tzParam], ref('UseBy')), options: preflight },
    '/v1/cooking': { get: get('cooking', 'Safe minimum internal temperatures, rest times, and cooking methods', [foodParam, query('temp_unit', { type: 'string', enum: ['C', 'F'], default: 'C' }, 'Preferred display temperature; numeric values include both units.')], ref('CookingAnswer')), options: preflight },
    '/v1/pantry': {
      post: {
        operationId: 'pantry', summary: 'Calculate 1–100 items and sort by latest recommended date',
        description: 'Atomic validation: any invalid item fails the request, with a field such as items.0.food. Food IDs must be strings. eat_first contains successful item summaries ordered by latest date, then input index. Unknown windows sort last. No request data is stored.',
        parameters: globals,
        requestBody: { required: true, description: 'Maximum 102400 UTF-8 bytes. Unknown fields are rejected.', content: { 'application/json': { schema: ref('PantryRequest'), example: { items: [{ food: '1', place: 'fridge', condition: 'opened', from: '2026-12-01' }], today: '2026-12-11' } } } },
        responses: { '200': response(ref('PantryAnswer')), ...errors },
      }, options: preflight,
    },
    '/v1/dataset': { get: get('dataset', 'Dataset provenance and counts', [], ref('Dataset')), options: preflight },
  },
  components: {
    schemas: {
      Error: object({ error: object({ code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]*$' }, message: { type: 'string' }, field: { type: 'string' } }, ['code', 'message']) }),
      Health: object({ status: { const: 'ok' }, version: { const: '1.0.0' } }),
      Source: object({ name: { type: 'string' }, url: nullableString, license: { type: 'string' }, notice: { type: 'string', description: 'Present for fictional fixture data.' } }, ['name', 'url', 'license']),
      Category: object(categoryFields),
      FoodSummary: object(summaryFields),
      StorageWindow: object(windowFields),
      ConditionWindows: object(Object.fromEntries(['unopened', 'purchase', 'opened', 'thawed', 'cooked'].map((key) => [key, ref('StorageWindow')])), []),
      Storage: object(Object.fromEntries(['pantry', 'fridge', 'freezer'].map((key) => [key, ref('ConditionWindows')])), []),
      CookingTip: object(cookingTipFields), CookingMethod: object(cookingMethodFields),
      Food: object({ id: summaryFields.id, name: summaryFields.name, subtitle: nullableString, keywords: array({ type: 'string' }), category: ref('Category'), storage: ref('Storage'), cooking: object({ tips: array(ref('CookingTip')), methods: array(ref('CookingMethod')) }), ...common }),
      FoodList: object({ foods: array(ref('FoodSummary')), total: { type: 'integer', minimum: 0 }, page: { type: 'integer' }, limit: { type: 'integer' }, ...common }),
      CategoryList: object({ categories: array(object({ ...categoryFields, food_count: { type: 'integer', minimum: 0 } })), ...common }),
      StorageAnswer: object(storageFields), UseBy: object(useByFields),
      CookingAnswer: object({ food: ref('FoodSummary'), temp_unit: { type: 'string', enum: ['C', 'F'] }, locale: { type: 'string' }, tips: array(object({ ...cookingTipFields, min_temperature_c: nullableNumber, temperature_formatted: nullableString })), methods: array(object({ ...cookingMethodFields, cooking_temperature_c: nullableNumber, temperature_formatted: nullableString })), ...common }),
      PantryRequest: object({
        items: { type: 'array', minItems: 1, maxItems: 100, items: object({ food: { type: 'string', minLength: 1, maxLength: 160 }, place, condition, from: isoDate }, ['food', 'place', 'from']) },
        today: isoDate, tz: { type: 'string', default: 'UTC', maxLength: 100 },
      }, ['items']),
      PantryAnswer: object({ items: array(object({ index: { type: 'integer', minimum: 0 }, ...useByFields })), eat_first: array(object({ index: { type: 'integer' }, food_id: { type: 'integer' }, name: { type: 'string' }, latest: nullableDate, days_remaining: { type: ['integer', 'null'] }, status: useByFields.status })), today: isoDate, tz: { type: 'string' }, locale: { type: 'string' }, ...common }),
      Dataset: object({ source: { type: 'string', example: 'fixture' }, url: nullableString, license: { type: 'string' }, retrieved: isoDate, sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' }, version: nullableString, counts: object({ foods: { type: 'integer' }, categories: { type: 'integer' }, cooking_tips: { type: 'integer' }, cooking_methods: { type: 'integer' } }), disclaimer: common.disclaimer, notice: { type: 'string' } }, ['source', 'url', 'license', 'retrieved', 'sha256', 'version', 'counts', 'disclaimer']),
    },
  },
};
