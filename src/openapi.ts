import { disclaimer, fixtureNotice } from './lib/foods.ts';
import { rateLimitDescription, rateLimitPrivacy } from './lib/policy.ts';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const nullableString = { type: ['string', 'null'] };
const nullableNumber = { type: ['number', 'null'] };
const isoDate = { type: 'string', format: 'date', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', example: '2026-12-01', description: 'Gregorian calendar date, years 0001–9999.' };
const nullableDate = { ...isoDate, type: ['string', 'null'] };
const scalar = { type: ['number', 'string', 'null'] };
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const reply = (fields: Record<string, unknown>, required = Object.keys(fields)) =>
  object({ ...fields, locale: { type: 'string' }, locale_requested: { type: 'string', description: 'Original locale when different from locale.' } }, required);
const array = (items: unknown) => ({ type: 'array', items });
const place = { type: 'string', enum: ['pantry', 'fridge', 'freezer'] };
const condition = { type: 'string', enum: ['unopened', 'purchase', 'opened', 'thawed', 'cooked'], description: 'unopened: from package date or after preparation; purchase: from purchase; opened: after opening; thawed: after thawing; cooked: after cooking. When omitted, prioritize an explicit unopened storage warning, then prefer a numeric maximum, then a minimum, then a note in the listed order. Explicit choices never fall back.' };
const region = { type: 'string', const: 'US' };
const boolean = { type: 'boolean' };
const dateTime = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d{1,3})?)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$' };
const optionalTime = { ...dateTime, type: ['string', 'null'] };
const guidance = {
  requires_time: boolean, guidance_precision: { enum: ['hour', 'day'] },
  date_precision: { enum: ['hour', 'day', 'approximate', 'unknown'] },
  guidance_kind: { enum: ['storage', 'quality'], description: 'Frozen storage windows concern quality at a continuous 0 °F or below.' },
  time_basis: { type: 'string', description: 'Start event. For prepared formula count from feeding_started or immediate_refrigeration_at_preparation. Discard leftovers after feeding.' },
  not_recommended: boolean, warnings: array({ type: 'string' }),
};
const common = {
  jurisdiction: region, guidance_region: region, safety_guaranteed: { const: false },
  source: ref('Source'),
  disclaimer: { type: 'string', enum: [fixtureNotice, disclaimer], description: 'Fixture data uses the fictional-data warning. Only imported USDA data uses the USDA disclaimer.', example: disclaimer },
};
const categoryFields = { id: { type: 'integer', minimum: 1 }, name: { type: 'string' }, subcategory: nullableString };
const summaryFields = { id: { type: 'integer', minimum: 1 }, name: { type: 'string' }, subtitle: nullableString, category: ref('Category'), places: array(place) };
const windowFields = {
  min: nullableNumber, max: nullableNumber, min_weeks: nullableNumber, max_weeks: nullableNumber, min_months: nullableNumber, max_months: nullableNumber, unit: { ...nullableString, description: 'Original source wording, including nonnumeric phrases.' },
  min_days: { ...nullableNumber, description: 'Hours / 24, weeks × 7, months × 30, years × 365. At most four decimal places.' },
  max_days: nullableNumber, note: nullableString, tips: nullableString,
  basis: { type: 'string', enum: ['package_date_or_preparation', 'purchase_date', 'opening_date', 'thawing_date', 'cooking_date'] },
};
const string = { type: 'string' };
const temperature = object({ c: { type: 'number' }, f: { type: 'number' }, formatted: string });
const tempUnit = { type: 'string', enum: ['C', 'F'], default: 'C' };
const references = { fridge_temp: temperature, freezer_temp: temperature, temp_unit: tempUnit, temperature_guidance: string };
const dateStyle = { type: 'string', enum: ['short', 'medium', 'long', 'full'], default: 'medium' };
const within = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const coverageCounts = { with_guidance: within, without_guidance: within };
const candidate = object({ id: summaryFields.id, name: string, subtitle: nullableString });
const options = array(object({ value: string, label: string }));
const storageFields = {
  ...references, ...guidance, condition_auto: { type: 'boolean' },
  food: ref('FoodSummary'), place, condition, window: ref('StorageWindow'), sentence: { type: 'string', description: 'English prose with numbers formatted in locale.' }, locale: { type: 'string' }, ...common,
};
const useByFields = {
  from_datetime: optionalTime, prepared_datetime: optionalTime, now_datetime: optionalTime,
  latest_datetime: { ...optionalTime, description: 'UTC hourly deadline. Calendar bounds and days_remaining are null for hourly answers.' },
  ...storageFields, date_style: dateStyle, from: isoDate, today: isoDate, tz: { type: 'string' }, earliest: nullableDate, latest: nullableDate,
  earliest_formatted: nullableString, latest_formatted: nullableString, days_remaining: { type: ['integer', 'null'] },
  status: { type: 'string', enum: ['fresh', 'use_soon', 'past_guidance', 'not_recommended', 'unknown', 'insufficient_time_information'], description: 'Negative days remaining: past_guidance. Within max(2 days, 25% of maximum window): use_soon. A Not Recommended note takes priority. No maximum: unknown. Hourly windows need exact times. At or after the hourly deadline is past_guidance. No status proves safety.' },
};
const cookingTipFields = {
  conditional: boolean, applies_when: nullableString, instruction_required: boolean,
  measurement_location: nullableString, rest_required: { type: ['boolean', 'null'] },
  alternatives: array(object({ applies_when: string, min_temperature_f: { type: 'number' }, min_temperature_c: { type: 'number' }, temperature_formatted: nullableString })),
  text: nullableString, min_temperature_f: nullableNumber, rest_time: nullableNumber, rest_time_unit: nullableString };
const cookingMethodFields = {
  id: { type: 'integer', minimum: 1 }, method: nullableString, measure_from: scalar, measure_to: scalar, size_unit: nullableString,
  cooking_temperature_f: { ...scalar, description: 'Source °F value or original instructions; not a safe minimum temperature.' },
  timing_from: scalar, timing_to: scalar, timing_unit: nullableString, timing_per: nullableString,
};
const query = (name: string, schema: unknown, description: string, required = false) => ({ name, in: 'query', required, schema, description });
const globals = [
  query('guidance_region', region, 'Only US guidance is available, independent of locale.'),
  query('locale', { type: 'string', default: 'en', example: 'fr-FR' }, 'BCP 47 locale. Lookup removes unsupported subtags, then uses en. Check locale_requested for changes. Source text and sentences stay English.'),
  query('numbering_system', { type: 'string', example: 'deva' }, 'Intl numbering system. Overrides the locale nu extension.'),
  query('pretty', { type: 'string', enum: ['1'] }, 'Indent JSON with two spaces.'),
];
const foodParam = query('food', { type: 'string', minLength: 1, maxLength: 160, example: '1' }, 'Food ID as a string or unique name/search match. Multiple matches return 422.', true);
const placeParam = query('place', place, 'Storage location.', true);
const conditionParam = query('condition', condition, 'Select the source date basis; omit for automatic selection.');
const fromParam = query('from', isoDate, 'Start date on or before today. Use-by requires from or from_datetime. Dates alone cannot resolve hour windows.');
const clockParams = [
  query('from_datetime', dateTime, 'Start event with Z or offset, e.g. 2026-12-10T15:30:00Z. Encode + as %2B. Must agree with from if both are set. For prepared formula in the pantry supply the feeding start and prepared_datetime.'),
  query('prepared_datetime', dateTime, 'Only for prepared formula in the pantry. The earlier of preparation plus two hours and feeding plus one hour applies.'),
  query('now_datetime', dateTime, 'Reference instant with offset. Omit for live time. A date-only today suppresses time comparisons. Do not combine with today.'),
];
const todayParam = query('today', isoDate, 'Reference date. Defaults to current date in tz (UTC by default). Omitting it disables caching.');
const tzParam = query('tz', { type: 'string', default: 'UTC', maxLength: 100, example: 'Asia/Bangkok' }, 'IANA time zone used only to select the default today. Date arithmetic uses calendar days, without daylight-saving shifts.');
const tempParam = query('temp_unit', tempUnit, 'Preferred display unit. Both numeric units are returned.');
const dateParam = query('date_style', dateStyle, 'Gregorian date format. Defaults to medium.');
const categoryParam = query('category', { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }, 'Optional category ID.');
const listParams = [
  query('q', { type: 'string', minLength: 1, maxLength: 120, example: 'butter' }, 'Case- and accent-insensitive search across name, subtitle, keywords. Simple English plurals and one edit or adjacent transposition for words of five or more letters. Empty results may include did_you_mean names. Omit to list all.'),
  query('limit', { type: 'integer', minimum: 1, maximum: 100, default: 10 }, 'Page size.'),
  query('page', { type: 'integer', minimum: 1, maximum: 1000000, default: 1 }, 'One-based page. Pages beyond the results return an empty list.'),
];
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, example: 1 }, description: 'Positive integer identifier.' };
const headers = {
  'Access-Control-Expose-Headers': { schema: { type: 'string', const: 'Retry-After, ETag' } },
  'Access-Control-Allow-Origin': { schema: { type: 'string', const: '*' } },
  'Cache-Control': { schema: { type: 'string' }, description: 'Public records use max-age=3600, stale-while-revalidate=86400. Documentation uses max-age=300, stale-while-revalidate=3600. Health, searches, individual lookups, calculations, POST, errors and random cards use no-store.' },
};
export const origin = 'https://shelfdays.nuttakul-sv.workers.dev';
export const version = '1.4.0';
export type Samples = Record<string, { path: string; body?: unknown; output: unknown }>;

export function createOpenApi(samples: Samples = {}) {
  const errorRef = (status: number) => ({ $ref: '#/components/responses/Error' + status });
  const errors = Object.fromEntries([400,404,405,413,422,500].map(status => [status, errorRef(status)]));
  const errorResponses = Object.fromEntries(Object.entries({
    400: 'Missing fields, malformed input or invalid JSON.', 404: 'Unknown route, food or category.',
    405: 'Unsupported method.', 413: 'Body exceeds 102400 bytes or URL exceeds 4096 characters.',
    415: 'Use application/json without compression for pantry requests.',
    500: 'Unexpected internal failure. Try again later.',
    422: 'Out-of-range value, unknown food or category in a query or body, ambiguous food, unavailable storage, future start, date out of range or work limit exceeded. Check error.candidates or error.available.',
  }).map(([status, description]) => ['Error' + status, {
    description,
    headers: { ...headers, 'Cache-Control': { schema: { const: 'no-store' } }, ...(status === '405' ? { Allow: { schema: string } } : {}) },
    content: { 'application/json': {
      schema: ref('Error'),
      ...(status === '422' && samples.ambiguous ? { examples: {
        unavailable: { value: samples[status]?.output }, ambiguous: { value: samples.ambiguous.output },
        invalidItem: { value: samples.invalidItem?.output },
      } } : { example: samples[status]?.output }),
    } },
  }]));
  const etag = { description: 'Strong validator of the selected representation.', schema: string };
  const validator = { name: 'If-None-Match', in: 'header', required: false, schema: string, description: 'Send a previous ETag to check for a change.' };
  const get = (operationId: string, summary: string, parameters: unknown[], schema: unknown, type = 'application/json') => {
    const docs = ['documentation', 'specification', 'textSummary'].includes(operationId);
    const guidance = ['storage', 'useBy', 'cooking'].includes(operationId);
    const cacheable = !guidance && !['random', 'suggest', 'health'].includes(operationId);
    return {
      operationId, summary, tags: [docs || operationId === 'health' ? 'Service' : guidance ? 'Guidance' : 'Catalog'],
      parameters: [...parameters, ...globals, ...(cacheable ? [validator] : [])],
      'x-example-path': samples[operationId]?.path,
      responses: {
        '200': {
          description: ['documentation','specification'].includes(operationId) ? 'Successful response. The example is an excerpt.' : 'Successful response.',
          headers: cacheable ? { ...headers, ETag: etag } : headers,
          content: { [type]: { schema, example: samples[operationId]?.output } },
        },
        ...(cacheable ? { '304': { description: 'Unchanged public representation, no body.', headers: { ...headers, ETag: etag } } } : {}),
        ...errors,
      },
    };
  };
  const rateLimitedResponse = {
    description: rateLimitDescription,
    headers: {
      ...headers,
      'Retry-After': { description: 'Seconds to wait before retrying.', schema: { type: 'string', const: '60' } },
      'Cache-Control': { schema: { type: 'string', const: 'no-store' } },
    },
    content: { 'application/json': {
      schema: ref('Error'),
      example: samples['429']?.output,
    } },
  };
  const limitedGet = (...args: Parameters<typeof get>) => {
    const operation = get(...args);
    return { ...operation, responses: { ...operation.responses, '429': errorRef(429) } };
  };
  const preflight = (operationId: string, withId = false) => ({
    operationId: 'options' + operationId[0].toUpperCase() + operationId.slice(1), tags: ['CORS'],
    summary: 'CORS preflight', description: 'Available on every path, including unknown paths. No credentials.',
    parameters: [
      ...(withId ? [idParam] : []),
      { name: 'Origin', in: 'header', schema: { type: 'string' } },
      { name: 'Access-Control-Request-Method', in: 'header', schema: { type: 'string' } },
      { name: 'Access-Control-Request-Headers', in: 'header', schema: { type: 'string' } },
    ],
    responses: { '204': { description: 'Empty preflight response.', headers: {
      ...headers, 'Access-Control-Allow-Methods': { schema: { type: 'string', const: 'GET, POST, OPTIONS' } },
      'Access-Control-Allow-Headers': { schema: { type: 'string', const: 'Content-Type, If-None-Match' } },
      'Access-Control-Max-Age': { schema: { type: 'string', const: '86400' } },
    } } },
  });

  return {
    openapi: '3.1.0',
    info: {
      title: 'ShelfDays', version, contact: { name: 'nuttakulsv', url: 'https://github.com/nuttakulsv/shelfdays' }, license: { name: 'MIT', identifier: 'MIT' },
      description: `Food storage windows and date calculations. No key, cookies or tracking. US guidance only. ${rateLimitDescription} Applies to /v1/* except GET /v1/health and OPTIONS. Retry-After: 60 seconds. Limiting is skipped when the binding is missing or fails. ${rateLimitPrivacy} Check /v1/dataset for provenance. A fixture label indicates fictional data. Storage is general guidance, not a guarantee of safety. Month=30 days, year=365 days. Hourly durations require timestamps. Never infer safety from a status. Display conditional temperatures with instructions and alternatives. Dates do not assess spoilage. English source text; locale formats numbers and dates. JSON responses are UTF-8. Unknown query/body fields and duplicate query parameters are rejected. Error fields and pointers are nullable. POST uses JSON Pointer for body errors and null for query errors.`,
    },
    servers: [{ url: origin }, { url: '/', description: 'The origin serving this document.' }],
    security: [],
    externalDocs: { url: 'https://github.com/nuttakulsv/shelfdays' },
    paths: {
      '/': { get: get('documentation', 'Interactive tool and documentation', [], string, 'text/html'), options: preflight('documentation') },
      '/openapi.json': { get: get('specification', 'OpenAPI 3.1 document', [], { type: 'object' }), options: preflight('specification') },
      '/llms.txt': { get: get('textSummary', 'Plain text reference', [], string, 'text/plain'), options: preflight('textSummary') },
      '/v1/health': { get: get('health', 'Service health and version', [], ref('Health')), options: preflight('health') },
      '/v1/foods': { get: limitedGet('searchFoods', 'Search by name, subtitle or keyword', [...listParams, categoryParam], ref('FoodList')), options: preflight('searchFoods') },
      '/v1/suggest': { get: limitedGet('suggest', 'Complete a word or food prefix', [
        query('q', { ...string, minLength: 1, maxLength: 120 }, 'Start of a word or name.', true),
        query('limit', { type: 'integer', minimum: 1, maximum: 100, default: 8 }, 'Maximum suggestions.'),
      ], ref('Suggestions')), options: preflight('suggest') },
      '/v1/foods/{id}': { get: limitedGet('getFood', 'Full storage and cooking record', [idParam, tempParam], ref('Food')), options: preflight('getFood', true) },
      '/v1/categories': { get: limitedGet('categories', 'Categories and food counts', [], ref('CategoryList')), options: preflight('categories') },
      '/v1/categories/{id}/foods': { get: limitedGet('categoryFoods', 'Browse a category', [idParam, ...listParams], ref('FoodList')), options: preflight('categoryFoods', true) },
      '/v1/storage': { get: limitedGet('storage', 'Storage window with optional calendar dates', [foodParam, placeParam, conditionParam, { ...fromParam, required: false }, ...clockParams, todayParam, tzParam, dateParam, tempParam], ref('StorageAnswer')), options: preflight('storage') },
      '/v1/use-by': { get: limitedGet('useBy', 'Calculate recommended dates and days remaining', [foodParam, placeParam, conditionParam, fromParam, ...clockParams, todayParam, tzParam, dateParam, tempParam], ref('UseBy')), options: preflight('useBy') },
      '/v1/cooking': { get: limitedGet('cooking', 'Internal temperatures, rest times and cooking methods', [foodParam, tempParam], ref('CookingAnswer')), options: preflight('cooking') },
      '/v1/places': { get: limitedGet('places', 'Storage locations and USDA temperature references', [tempParam], ref('Places')), options: preflight('places') },
      '/v1/conditions': { get: limitedGet('conditions', 'Date bases and labels', [], reply({ conditions: options })), options: preflight('conditions') },
      '/v1/locales': { get: limitedGet('locales', 'Locale names, numbering systems and sample numbers', [], ref('Locales')), options: preflight('locales') },
      '/v1/random': { get: limitedGet('random', 'Random food card, optionally within a category', [categoryParam, tempParam], ref('Food')), options: preflight('random') },
      '/v1/pantry': {
        post: {
          operationId: 'pantry', tags: ['Guidance'], summary: 'Sort up to 100 foods by date or download calendar reminders',
          description: 'Use a string food ID or name, place, from or from_datetime, and optional condition. Up to 100 compact items or 32 pretty or calendar items. At most four partial name searches. Optional today or now_datetime, tz and expiring_within_days apply to the batch. Invalid items fail the request with a field such as items.0.food. by_place contains original indices in eat-first order. Counts reflect filtered items.',
          parameters: [...globals, dateParam, tempParam, query('expiring_within_days', within, 'Include today through N days ahead. Supply in query or JSON once.'),
            query('format', { ...string, enum: ['json', 'ics'], default: 'json' }, 'ics downloads all-day reminders for items with a latest date.')],
          'x-example-path': samples.pantry?.path,
          requestBody: { required: true, description: 'Maximum 102400 bytes.', content: { 'application/json': { schema: ref('PantryRequest'), example: samples.pantry?.body } } },
          responses: {
            '200': { description: 'JSON pantry or calendar attachment. Calendars omit hourly, undated and discouraged items.', headers, content: {
              'application/json': { schema: ref('PantryAnswer'), example: samples.pantry?.output },
              'text/calendar': { schema: string, example: samples.calendar?.output },
            } },
            ...errors, '415': errorRef(415), '429': errorRef(429),
          },
        }, options: preflight('pantry'),
      },
      '/v1/dataset': { get: limitedGet('dataset', 'Dataset provenance and counts', [], ref('Dataset')), options: preflight('dataset') },
    },
    components: {
      responses: { ...errorResponses, Error429: rateLimitedResponse },
      schemas: {
        Error: object({ error: object({ code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]*$' }, message: { type: 'string' }, field: nullableString,
          pointer: { ...nullableString, description: 'JSON Pointer for a POST body, GET parameter name or null.' },
          docs: { type: 'string', format: 'uri', const: origin + '/#errors' }, candidates: { ...array(candidate), maxItems: 10 }, available: object({ pantry: array(condition), fridge: array(condition), freezer: array(condition) }) }, ['code', 'message', 'field', 'pointer', 'docs']) }),
        Health: reply({ status: { const: 'ok' }, version: { const: version } }),
        Source: object({ name: { type: 'string' }, url: nullableString, license: { type: 'string' }, notice: { type: 'string', description: 'Present for fictional fixture data.' } }, ['name', 'url', 'license']),
        Suggestions: reply({ suggestions: array(candidate), ...common }),
        Places: reply({ places: options, ...references, ...common }),
        Locales: reply({ locale: string, locales: array(object({ tag: string, name: string, english_name: string, native_name: string, sample_number: string, numbering_system: string })) }),
        Category: object(categoryFields),
        FoodSummary: object(summaryFields),
        StorageWindow: object({ ...windowFields, ...guidance }),
        ConditionWindows: object(Object.fromEntries(['unopened', 'purchase', 'opened', 'thawed', 'cooked'].map((key) => [key, ref('StorageWindow')])), []),
        Storage: object(Object.fromEntries(['pantry', 'fridge', 'freezer'].map((key) => [key, ref('ConditionWindows')])), []),
        CookingTip: object({ ...cookingTipFields, min_temperature_c: nullableNumber, temperature_formatted: nullableString }), CookingMethod: object({ ...cookingMethodFields, cooking_temperature_c: scalar, temperature_formatted: nullableString }),
        Food: reply({ ...references, id: summaryFields.id, name: summaryFields.name, subtitle: nullableString, keywords: array({ type: 'string' }), category: ref('Category'), storage: ref('Storage'), cooking: object({ tips: array(ref('CookingTip')), methods: array(ref('CookingMethod')) }), ...common }),
        FoodList: reply({ did_you_mean: array(string), foods: array(ref('FoodSummary')), total: { type: 'integer', minimum: 0 }, page: { type: 'integer' }, limit: { type: 'integer' }, ...common }),
        CategoryList: reply({ categories: array(object({ ...categoryFields, food_count: { type: 'integer', minimum: 0 } })), ...common }),
        StorageAnswer: reply(useByFields, Object.keys(storageFields)), UseBy: reply(useByFields),
        CookingAnswer: reply({ food: ref('FoodSummary'), ...references, locale: string, tips: array(ref('CookingTip')), methods: array(ref('CookingMethod')), ...common }),
        PantryRequest: { not: { required: ['today', 'now_datetime'] }, ...object({
          items: { type: 'array', minItems: 1, maxItems: 100, items: {
            ...object({ food: { type: 'string', minLength: 1, maxLength: 160 }, place, condition, from: isoDate, from_datetime: dateTime, prepared_datetime: dateTime }, ['food', 'place']),
            anyOf: [{ required: ['from'] }, { required: ['from_datetime'] }],
          } },
          expiring_within_days: within, now_datetime: dateTime, today: isoDate, tz: { type: 'string', default: 'UTC', maxLength: 100 },
        }, ['items']) },
        PantryAnswer: reply({
          expiring_within_days: { type: ['integer', 'null'] },
          counts: object(Object.fromEntries(useByFields.status.enum.map((key) => [key, { type: 'integer', minimum: 0 }]))),
          by_place: object({ pantry: array(within), fridge: array(within), freezer: array(within) }),
          items: array(object({ index: { type: 'integer', minimum: 0 }, ...useByFields })), eat_first: array(object({ index: { type: 'integer' }, food_id: { type: 'integer' }, name: { type: 'string' }, latest_datetime: optionalTime, latest: nullableDate, days_remaining: { type: ['integer', 'null'] }, status: useByFields.status })), today: isoDate, tz: { type: 'string' }, locale: { type: 'string' }, ...common }),
        Dataset: reply({
          source_version: nullableString, source_modified_at: { ...nullableString, description: 'Literal Modified_Date from the current source row.' },
          imported_at: isoDate, jurisdiction: region, license_url: nullableString, last_reviewed_at: nullableDate,
          coverage: object({
            by_category: array(object({ ...categoryFields, ...coverageCounts })),
            by_place: object(Object.fromEntries(place.enum.map(key => [key, object(coverageCounts)]))),
            by_condition: object(Object.fromEntries(condition.enum.map(key => [key, object(coverageCounts)]))),
            approximate_only: { ...within, description: 'Products with numeric windows only in months or years. Text-only entries do not count as numeric.' },
            foods_with_min_temperature: within, foods_without_cooking_data: within, hourly_windows: within, windows_without_metric: within,
            windows_by_condition: object(Object.fromEntries(condition.enum.map((key) => [key, within]))),
          }),
          source: { type: 'string', example: 'USDA FSIS FoodKeeper' }, url: nullableString, license: { type: 'string' }, retrieved: isoDate, sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' }, version: nullableString, skipped_orphan_rows: object({ cooking_tips: { type: 'integer', minimum: 0 }, cooking_methods: { type: 'integer', minimum: 0 } }), counts: object({ foods: { type: 'integer' }, categories: { type: 'integer' }, cooking_tips: { type: 'integer' }, cooking_methods: { type: 'integer' } }), disclaimer: common.disclaimer, notice: { type: 'string' } }, ['source', 'url', 'license', 'retrieved', 'sha256', 'version', 'coverage', 'counts', 'disclaimer']),
      },
    },
  };
}

export const openapi = createOpenApi();
