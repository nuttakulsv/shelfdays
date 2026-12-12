# ShelfDays

Type a food and see how long it keeps in the pantry, fridge or freezer — and until which date.

[**Live demo & docs**](https://shelfdays.nuttakul-sv.workers.dev) · [OpenAPI](https://shelfdays.nuttakul-sv.workers.dev/openapi.json) · [Changelog](CHANGELOG.md) · [License](LICENSE)

[![CI](https://github.com/nuttakulsv/shelfdays/actions/workflows/ci.yml/badge.svg)](https://github.com/nuttakulsv/shelfdays/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-0e7490)](LICENSE)

![ShelfDays shows fridge and freezer temperatures and a GET request for butter. The fridge estimate is 1–2 months from purchase, through 30 janvier 2027 in this example.](docs/images/hero.svg)

[Why](#why) · [Quick start](#quick-start) · [Endpoints](#endpoint-reference) · [Parameters](#parameters) · [Pantry](#pantry-batch) · [Errors](#errors) · [Limits](#limits--fair-use) · [Privacy](#privacy) · [Data](#data) · [Run locally](#run-locally) · [Deploy](#deploy) · [Versioning policy](#versioning-and-deprecation)

Base URL

```sh
export BASE_URL='https://shelfdays.nuttakul-sv.workers.dev'
```

<!-- dataset:status:start -->
**Current data: imported USDA FSIS FoodKeeper.** See `/v1/dataset` for the source version, import date, record counts and input checksum. The examples below use the bundled import.
<!-- dataset:status:end -->

## Why

People often do not know when to use food in their fridge or freezer. Storage guidance is available in USDA FoodKeeper, but its spreadsheet-style data is difficult to use in everyday tools. ShelfDays makes those records searchable and calculates dates for shopping lists, spreadsheets and pantry apps.

## Quick start

No account or API key is needed. Use the base URL above, or set it to `http://localhost:8787` for local development.

```sh
curl "$BASE_URL/v1/storage?food=butter&place=fridge"
```

In a browser console on the demo page, run this request.

```js
const response = await fetch('/v1/storage?food=butter&place=fridge');
const result = await response.json();
if (!response.ok) throw new Error(result.error.message);
console.log(result.sentence, result.disclaimer);
```

**Status** · `GET /v1/health` returns the service status and release version without caching.

Import into Postman or Insomnia from [/openapi.json](https://shelfdays.nuttakul-sv.workers.dev/openapi.json).

**US guidance** · Follow your local food safety authority. When in doubt, throw it out. [USDA FoodKeeper](https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json) is the source of the storage records.

### Example responses

![Search for “chikcen”, choose whole chicken (ID 113), and count from purchase on 2026-12-10 in the fridge. The result shows 2026年12月12日 and use_soon.](docs/images/how-it-works.svg)

These responses come from the bundled dataset. Check `source` and `disclaimer` before using them. A fixture label means fictional test data.

Search with a transposed letter using British English.

<!-- example:search:start -->
```sh
curl "$BASE_URL/v1/foods?q=chikcen&limit=1&locale=en-GB"
```

```json
{"foods":[{"id":113,"name":"Chicken","subtitle":"whole","category":{"id":15,"name":"Poultry","subcategory":"Fresh"},"places":["fridge","freezer"]}],"total":13,"page":1,"limit":1,"did_you_mean":[],"jurisdiction":"US","guidance_region":"US","safety_guaranteed":false,"source":{"name":"USDA FSIS FoodKeeper","url":"https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json","license":"NOASSERTION"},"disclaimer":"US guidance from USDA FoodKeeper. Follow your local food safety authority. When in doubt, throw it out.","locale":"en-GB"}
```
<!-- example:search:end -->

Look up butter in Canadian French. The response identifies the purchase date as the starting point.

<!-- example:storage:start -->
```sh
curl "$BASE_URL/v1/storage?food=butter&place=fridge&locale=fr-CA"
```

```json
{"guidance_kind":"storage","date_precision":"approximate","guidance_precision":"day","requires_time":false,"time_basis":"purchase_date","not_recommended":false,"warnings":[],"food":{"id":1,"name":"Butter","subtitle":null,"category":{"id":7,"name":"Dairy Products & Eggs","subcategory":null},"places":["pantry","fridge","freezer"]},"place":"fridge","condition":"purchase","condition_auto":true,"window":{"min":1,"max":2,"unit":"Months","min_days":30,"max_days":60,"note":null,"tips":null,"basis":"purchase_date","min_weeks":4.2857,"max_weeks":8.5714,"min_months":1,"max_months":2,"guidance_kind":"storage","date_precision":"approximate","guidance_precision":"day","requires_time":false,"time_basis":"purchase_date","not_recommended":false,"warnings":[]},"sentence":"From purchase, Butter keeps 1–2 months in the fridge.","locale":"fr-CA","fridge_temp":{"c":4,"f":40,"formatted":"4 °C"},"freezer_temp":{"c":-18,"f":0,"formatted":"-18 °C"},"temperature_guidance":"USDA recommends storing perishables at or below these temperatures. Celsius values are rounded.","temp_unit":"C","jurisdiction":"US","guidance_region":"US","safety_guaranteed":false,"source":{"name":"USDA FSIS FoodKeeper","url":"https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json","license":"NOASSERTION"},"disclaimer":"US guidance from USDA FoodKeeper. Follow your local food safety authority. When in doubt, throw it out."}
```
<!-- example:storage:end -->

Calculate dates for whole chicken in Thailand using Thai numerals and long dates.

<!-- example:use-by:start -->
```sh
curl "$BASE_URL/v1/use-by?food=Chicken%20%28whole%29&place=fridge&from=2026-12-10&today=2026-12-11&locale=th-TH-u-nu-thai&date_style=long"
```

```json
{"guidance_kind":"storage","date_precision":"day","guidance_precision":"day","requires_time":false,"time_basis":"purchase_date","not_recommended":false,"warnings":[],"food":{"id":113,"name":"Chicken","subtitle":"whole","category":{"id":15,"name":"Poultry","subcategory":"Fresh"},"places":["fridge","freezer"]},"place":"fridge","condition":"purchase","condition_auto":true,"window":{"min":1,"max":2,"unit":"Days","min_days":1,"max_days":2,"note":null,"tips":null,"basis":"purchase_date","min_weeks":0.1429,"max_weeks":0.2857,"min_months":0.0333,"max_months":0.0667,"guidance_kind":"storage","date_precision":"day","guidance_precision":"day","requires_time":false,"time_basis":"purchase_date","not_recommended":false,"warnings":[]},"sentence":"From purchase, Chicken keeps ๑–๒ days in the fridge.","locale":"th-TH-u-nu-thai","fridge_temp":{"c":4,"f":40,"formatted":"๔ °C"},"freezer_temp":{"c":-18,"f":0,"formatted":"-๑๘ °C"},"temperature_guidance":"USDA recommends storing perishables at or below these temperatures. Celsius values are rounded.","temp_unit":"C","from":"2026-12-10","today":"2026-12-11","tz":"UTC","date_style":"long","from_datetime":null,"prepared_datetime":null,"now_datetime":null,"latest_datetime":null,"earliest":"2026-12-11","latest":"2026-12-12","earliest_formatted":"๑๑ ธันวาคม ค.ศ. ๒๐๒๖","latest_formatted":"๑๒ ธันวาคม ค.ศ. ๒๐๒๖","days_remaining":1,"status":"use_soon","jurisdiction":"US","guidance_region":"US","safety_guaranteed":false,"source":{"name":"USDA FSIS FoodKeeper","url":"https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json","license":"NOASSERTION"},"disclaimer":"US guidance from USDA FoodKeeper. Follow your local food safety authority. When in doubt, throw it out."}
```
<!-- example:use-by:end -->

After every data import, refresh the README and OpenAPI examples with `node scripts/capture-examples.mjs`. The script uses the bundled dataset, selects an available food and storage condition, and captures real responses. Tests exercise the capture script with independent fictional fixtures.

## Endpoint reference

All paths are relative to `BASE_URL`. JSON responses are objects, with UTF-8 content types. There is no success envelope.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Self-contained HTML docs and live demo |
| GET | `/openapi.json` | OpenAPI 3.1 document, schemas and examples |
| GET | `/llms.txt` | Short plain-text API reference |
| GET | `/v1/health` | Status and service version |
| GET | `/v1/foods` | Ranked search, category filter and pagination |
| GET | `/v1/suggest` | Autocomplete food names, subtitles and keywords |
| GET | `/v1/random` | Random full food card, optionally filtered by category |
| GET | `/v1/places` | Place labels and USDA fridge and freezer temperature references |
| GET | `/v1/conditions` | Date basis labels for dropdowns |
| GET | `/v1/locales` | Native, English and localized names, tags, numbering systems and samples |
| GET | `/v1/foods/{id}` | Full storage, source wording and cooking record |
| GET | `/v1/categories` | Categories with food counts |
| GET | `/v1/categories/{id}/foods` | Paginated category foods; optional search |
| GET | `/v1/storage` | One storage window and a human-readable answer |
| GET | `/v1/use-by` | Recommended dates, days remaining and status |
| GET | `/v1/cooking` | Safe minimum internal temperature, rest time and methods |
| POST | `/v1/pantry` | Dates, urgency order, status counts, groups by place and iCalendar export |
| GET | `/v1/dataset` | Source, license, source version, retrieval/import date, SHA-256 and counts |
| OPTIONS | Any path | Empty 204 CORS preflight |

The HTML page contains a copy-paste curl example for every endpoint. [Browser, Node, Python and Google Sheets examples](examples/) show other ways to call the service.

## Parameters

ShelfDays serves **US guidance only**. Locale changes display formatting. It never changes the underlying recommendations. Follow your local authority when its guidance differs. For example, the [UK Food Standards Agency](https://www.food.gov.uk/print/pdf/node/4286#page=2) gives a shorter refrigerated rice window than the US record.

API routes reject unknown query parameters, duplicate parameters and unknown JSON fields with 400. Query values must have their documented form. Numeric JSON batch food IDs are not accepted: use strings such as `"1"`.

| Parameter | Applies to | Rule / default |
| --- | --- | --- |
| `guidance_region` | Query | Only `US` is supported |
| `locale` | Every route | Well-formed BCP 47 tag, default `en`. Lookup drops unsupported subtags, then falls back to English |
| `numbering_system` | API routes | A supported Intl numbering system, overriding the locale’s `-u-nu-` extension |
| `date_style` | Storage, use-by and pantry | `short`, `medium` (default), `long` or `full` |
| `expiring_within_days` | Pantry query or JSON body | Nonnegative integer N. Include today through N days ahead |
| `format` | Pantry query | `json` (default) or `ics` |
| `pretty` | Every route | `1` indents JSON; otherwise omit |
| `q` | Food lists and suggestions | Name, subtitle and keywords, 1–120 characters. Required for suggestions |
| `category` | `/v1/foods`, `/v1/random` | Optional positive category ID |
| `limit` | Food lists and suggestions | Integer 1–100, default 10 for lists and 8 for suggestions |
| `page` | Food lists | Integer 1–1000000, default 1; out-of-range pages are empty |
| `id` | Food / category paths | Positive safe integer |
| `food` | Storage, use-by, cooking, batch items | ID string or unique name/search match, 1–160 characters |
| `place` | Storage, use-by, batch items | Required: `pantry`, `fridge`, `freezer` |
| `condition` | Storage, use-by, batch items | Omit to select an available date basis automatically |
| `from` | Storage, use-by, batch items | Optional for storage, otherwise supply this or `from_datetime`. Gregorian `YYYY-MM-DD`, years 0001–9999; on or before `today` |
| `from_datetime` | Storage, use-by, batch items | Offset timestamp for the start event. If supplied with `from`, their date parts must agree |
| `prepared_datetime` | Prepared formula in the pantry | Timestamp of preparation alongside the feeding start |
| `now_datetime` | Storage, use-by, batch body | Reference instant instead of `today`. Omit both to use the server clock |
| `today` | Storage, use-by, batch body | Optional reference date; defaults to the current date in `tz` |
| `tz` | Storage, use-by, batch body | Optional IANA zone, default `UTC`, at most 100 characters; selects default `today` only |
| `temp_unit` | Storage, use-by, pantry, cooking, places, food cards | `C` (default) or `F` for the preferred display unit. Both values are returned |

Search ignores case and accents and handles common English plurals such as `eggs` and `berries`. Matches rank by exact field, prefix, whole word, substring and then typo, with ties sorted by ID. Words of at least five letters allow one insertion, deletion, substitution or adjacent transposition. If no results match, `did_you_mean` contains up to three nearby names. For fast prefix completion use `/v1/suggest?q=chi&limit=8`.

Storage, use-by, cooking and pantry lookups accept IDs, unique names and names with subtitles such as `Chicken (whole)`. They do not apply spelling corrections. When a name is ambiguous, use one of the IDs in `error.candidates` (up to ten matches).

JSON results report the effective `locale` when requested. If it changes, `locale_requested` preserves the input. For example, `zz-ZZ` resolves to `en`. Supported numbering extensions survive language fallback. Only malformed language tags return `INVALID_LOCALE`.

Use `/v1/locales?locale=es-MX` for language labels in Mexican Spanish. Each entry contains `tag`, `english_name`, `native_name`, localized `name`, `numbering_system` and `sample_number`. The API also accepts supported BCP 47 tags outside the curated list. Display dates use the Gregorian calendar. The source text stays in English. ShelfDays uses durations, dates and temperatures and has no currency fields.

### Date bases and units

| Condition | Count from |
| --- | --- |
| `unopened` | The package date or after preparation, as described in the non-DOP source record |
| `purchase` | Purchase date (`DOP_` source fields) |
| `opened` | Opening date |
| `thawed` | Thawing date |
| `cooked` | Cooking date |

The `unopened` API label does not certify that a food is factory sealed. Read the source tips and choose the right date basis. If you omit the condition, an explicit unopened storage warning takes priority. Otherwise ShelfDays prefers a numeric maximum, then a minimum, then a note. Ties follow the table order. The response identifies the selected `condition` and sets `condition_auto` to true. If you request an unavailable condition, the API returns 422 with `error.available` listing the choices for each place. For example, v128 has fridge guidance for butter from purchase only. An opening date cannot substitute for the purchase date.

Every window includes `min`, `max`, original `unit`, `min_days`, `max_days`, `min_weeks`, `max_weeks`, `min_months`, `max_months`, `note`, `tips` and `basis`. Missing bounds remain null. A week is 7 days, a month is **approximately 30 days**, and a year is **approximately 365 days**. Hours divide by 24. Day counts have at most four decimal places. Phrases such as “When Ripe”, “Not Recommended” and “Package use-by date” remain notes, with no invented day count.

For day-level guidance, calculations add Gregorian days. Month and year windows have `date_precision: "approximate"`. [Freezer windows](https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts) describe **quality** under continuous storage at 0 °F or below. All food responses include `jurisdiction`, `guidance_region` and `safety_guaranteed: false`. `earliest` and `latest` are ISO dates; their `_formatted` counterparts use `locale`. `days_remaining` counts calendar days until `latest` and can be negative. A missing minimum or maximum produces a null date for that bound.

Hourly windows return `requires_time: true`, `guidance_precision: "hour"` and the start event in `time_basis`. Send ISO timestamps with Z or a numeric offset. Encode a positive sign as `%2B`. Use the original hours for elapsed time. The UTC `latest_datetime` replaces the calendar bounds and day count, which are null. Before the deadline the status is `use_soon`, and at or after it the status is `past_guidance`. A date alone cannot establish a start time or a comparison instant.

```sh
curl "$BASE_URL/v1/use-by?food=211&place=pantry&from_datetime=2026-12-10T23:30:00%2B07:00&now_datetime=2026-12-11T01:30:00%2B07:00"
```

For prepared formula (368), read [CDC preparation and storage instructions](https://www.cdc.gov/infant-toddler-nutrition/formula-feeding/preparation-and-storage.html). FoodKeeper labels the pantry window `opened`. To avoid confusing opening with feeding, the calculation requires the feeding start as `from_datetime` and preparation as `prepared_datetime`. It uses the earlier of the two-hour preparation limit and the one-hour feeding limit. Discard leftovers after feeding. The refrigerated calculation assumes unused formula refrigerated immediately and counts 24 hours from preparation. Neither calculation checks handling.

| Status | Meaning |
| --- | --- |
| `fresh` | Before the caution window in this calculation |
| `use_soon` | Days remaining are at most 25% of the maximum window or 2 days, whichever is larger |
| `past_guidance` | Today is after the latest recommended date |
| `not_recommended` | An explicit storage warning in notes or tips takes priority |
| `insufficient_time_information` | A required instant is missing |
| `unknown` | No numeric maximum is available |

For day-level windows the latest date itself is `use_soon`. These dates and labels describe guidance, not a guarantee of safety or a test of spoilage. Follow the original handling and storage conditions. Follow your local food safety authority. When in doubt, throw it out.

### Cooking

[USDA storage guidance](https://ask.fsis.usda.gov/article/At-what-temperature-should-perishable-foods-be-stored) gives the fridge and freezer limits. The `fridge_temp` reference is 40 °F (about 4 °C) and `freezer_temp` is 0 °F (about −18 °C). Store at or below those temperatures. Each includes `f`, `c` and the preferred `formatted` value.

Source temperatures are Fahrenheit. The API returns Fahrenheit and Celsius values, with Celsius rounded to one decimal. `temp_unit` chooses the formatted display value. `tips[].min_temperature_f` is a safe minimum internal temperature from CookingTips; `methods[].cooking_temperature_f` is a cooking setting from CookingMethods and may instead contain source instructions. These fields have different meanings. Rest times and method measurements retain their original units. Missing cooking data returns empty arrays.

Display the full instruction whenever `instruction_required` is true. For `conditional` tips, always show `applies_when` and `alternatives` alongside the temperatures. The [US reheating chart](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures) distinguishes cooked ham packaged in USDA-inspected plants from other cooked ham. A null `rest_required` means no rest time was supplied.

### Pantry batch

```sh
curl "$BASE_URL/v1/pantry?locale=hi-IN&numbering_system=deva&pretty=1" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"food":"113","place":"fridge","from":"2026-12-10"},{"food":"43","place":"freezer","from":"2026-12-01"}],"today":"2026-12-11"}'
```

Supply 1–100 `items`, each with `food`, `place`, `from` or `from_datetime` and optional `condition`. The body can also include `today`, `tz` and `expiring_within_days`. The filter can appear in the query or body once. A value of zero selects items due today. Filtering excludes overdue items and items without a latest date.

The response keeps original zero-based indices. `eat_first` sorts by latest recommended date, breaking ties by input order. Unknown dates appear last. `by_place` groups the original indices by pantry, fridge and freezer in that same order. `counts` covers all six statuses after filtering. Invalid items fail the whole request and identify the field, for example `items.0.food`.

Download an iCalendar file and import it into your calendar.

```sh
curl "$BASE_URL/v1/pantry?format=ics" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"food":"178","place":"fridge","from":"2026-12-10"}],"today":"2026-12-11"}' \
  -o shelfdays.ics
```

Each dated item gets one all-day event with a display reminder on its latest recommended date. Calendar apps control notification delivery. Hourly, undated and not-recommended items are omitted. The same filter applies to the calendar.

## Errors

<!-- error:start -->
Missing or invalid parameters produce a structured response. This example uses an unsupported storage place.

```json
{"error":{"code":"INVALID_PARAMETER","message":"Choose one of: pantry, fridge, freezer.","field":"place","pointer":"place","docs":"https://shelfdays.nuttakul-sv.workers.dev/#errors"}}
```
<!-- error:end -->

| HTTP | Meaning | Example codes |
| --- | --- | --- |
| 400 | Malformed request, missing parameter, invalid enum or malformed locale | `INVALID_PARAMETER`, `INVALID_JSON`, `INVALID_DATE`, `INVALID_LOCALE`, `UNKNOWN_FIELD` |
| 404 | Unknown path or missing resource at a path ID | `NOT_FOUND`, `FOOD_NOT_FOUND`, `CATEGORY_NOT_FOUND` |
| 405 | Wrong HTTP method. Check the Allow header | `METHOD_NOT_ALLOWED` |
| 413 | Request body or URL too large | `BODY_TOO_LARGE`, `URL_TOO_LONG` |
| 415 | Expected uncompressed JSON | `INVALID_CONTENT_TYPE`, `INVALID_BODY` |
| 422 | Unknown query or batch food, out-of-range number, impossible date, unsupported time zone or numbering system, unavailable guidance or excess work | `FOOD_NOT_FOUND`, `INVALID_INTEGER`, `INVALID_DATE`, `AMBIGUOUS_FOOD`, `STORAGE_UNAVAILABLE`, `WORK_LIMIT_EXCEEDED` |
| 429 | Wait for the number of seconds in `Retry-After` | `RATE_LIMITED` |
| 500 | Retry later with backoff | `INTERNAL_ERROR` |

Every error has `code`, `message`, `field`, `pointer` and `docs`. The field and pointer can be null. The pointer is the GET parameter name or a JSON Pointer into a POST body, such as `/items/0/food`. POST query errors use a null pointer. Some errors include `candidates` or `available`. Errors include CORS and `Cache-Control: no-store`.

## Limits & fair use

| Resource | Limit |
| --- | --- |
| Request body | 100 KB (102400 UTF-8 bytes), including streamed bodies |
| URL | 4096 characters including the origin |
| Page size | 1–100 records |
| Compact pantry JSON | 1–100 items |
| Pretty pantry JSON or iCalendar | 1–32 items |
| Partial lookups in a batch | Four. Use IDs or exact names for the rest |
| Request rate | 120 per minute per IP address per Cloudflare location |

Split a request that returns `WORK_LIMIT_EXCEEDED`. Autocomplete waits 300 ms after typing stops, cancels stale lookups and pauses after a 429.

- Run `node scripts/bench.mjs` for first and warm request CPU samples in Node. It measures every endpoint, large bodies, partial matches and export limits. Local results do not establish deployed Worker CPU or quota usage.
- String limits and allowed dates are listed above. Blank inputs are invalid.
- Public catalogs and records use `max-age=3600, stale-while-revalidate=86400`. Documentation uses `max-age=300, stale-while-revalidate=3600`. Send the strong `ETag` in `If-None-Match` for a bodyless 304 when unchanged. Searches, calculations, health, POST, preflight, errors, random cards and older page URLs with personal inputs use `no-store`.
- 120 requests per minute per IP address, counted separately in each Cloudflare location; over the limit you get 429 with Retry-After.
- This applies to every `/v1/*` request except `GET /v1/health` and `OPTIONS` preflight. The retry delay is 60 seconds; 429 responses have CORS and `Cache-Control: no-store`.
- Requests without `cf-connecting-ip` share the `anonymous` counter. Limiting is skipped when the binding is missing or fails, including in plain Node and unit tests without a binding.
- The limiter runs inside the Worker. Rejected requests still reach the Worker, so it does not provide a hard cap on the account's daily incoming requests. Cloudflare account and platform limits still apply. Cache and paginate; avoid unnecessary repeated requests.

## Privacy

The application processes requests in memory. It does not write submitted data or IP addresses to an application database or application logs. Your IP address is used for short-lived rate limiting. Cloudflare, our infrastructure provider, may process network and request metadata under its own privacy and security policies. Avoid including sensitive information in URLs.

The tool puts only the selected tab and display settings in the page URL. It ignores food and date values from older links. Autocomplete and individual lookups send GET requests, which can include food and date values. Pantry calculations send items in a POST body. Review copied commands, results and calendar files before sharing them. The page loads no external assets, sets no cookies and uses no analytics.

## Data

`/v1/dataset` counts distinct products with and without storage guidance by category, place and condition. A warning or written tip counts as guidance. A product can appear in several places and conditions. `coverage.approximate_only` counts products with at least one numeric window and only month or year units for those windows. The summary on the demo page uses the same counts.

Compare two raw FoodKeeper files or normalized bundles with `node scripts/diff-dataset.mjs old.json new.json`. The JSON report lists added, removed and changed IDs with field paths and before and after values. An absent field has no value on that side of the change.

To update the dataset, download the official file in a browser from [the FSIS FoodKeeper URL](https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json) and save it as `data/foodkeeper.json`. The FSIS server may block automated downloads.

Import the file and refresh the README and OpenAPI examples.

```sh
npm run import-data
node scripts/capture-examples.mjs
```

Commit `src/data/foods.json`, `src/data/examples.json`, `src/data/locales.json` and the refreshed `README.md` with the dataset update. The capture command uses the newly bundled data and updates the data notice above. Check `/v1/dataset` to confirm that `source` is `USDA FSIS FoodKeeper`, not `fixture`, before deployment.

The worker imports `src/data/foods.json` at build time and never fetches the dataset at runtime. The importer accepts rows as arrays of single-key objects or flat objects, case differences in field names, numeric strings, repeated keyword separators, and missing optional CookingTips or CookingMethods sheets. It preserves metric phrases, tips and separate date bases, rejects invalid numeric ranges and product-category links, and sorts records by ID. Cooking rows for missing products are skipped and reported in `dataset.skipped_orphan_rows`.

The SHA-256 is of the exact input bytes; `version` is the source `fileName` when present. `retrieved` records the UTC import date, not an independently verified download date. The Version sheet names v128 and gives `source_modified_at` as `09-06-2018`, preserved verbatim. `imported_at` is a separate UTC date. No independent review date is asserted. There is no automatic refresh. Coverage varies. Of the 661 products, 79 have a numeric minimum temperature and 571 have no cooking data. The source has no `cooked` storage windows in this version. Look for separate products such as cooked rice. Guidance assumes the source's storage and handling context; do not assume all foods, climates or packaging share the same window.

To restore the fictional test data and its README examples:

```sh
npm run import-data -- --fixture
node scripts/capture-examples.mjs
```

Tests always normalize their own fixtures and do not depend on the official file or on which dataset is currently bundled.

## Data sources & licenses

- Official source: [USDA FSIS FoodKeeper JSON](https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json), catalogued as [FSIS FoodKeeper Data on data.gov](https://catalog.data.gov/dataset/fsis-foodkeeper-data). The [catalog record](https://catalog.data.gov/harvest_record/e628ef4b-ebd8-4e79-b465-6291bdd73a49/raw) lists public access. We could not verify an explicit license URL, so metadata reports `NOASSERTION` and a null `license_url`.
- Fictional test records: `test/fixtures/foodkeeper.sample.json`, six products with arbitrary values, under MIT. They are not USDA guidance. Fixture responses use only the fictional-data disclaimer; imported USDA records use the USDA disclaimer.
- Application code and documentation: [MIT](LICENSE), Copyright (c) 2026 nuttakulsv.

## Run locally

Use Node 24 with full ICU locale data.

```sh
npm install
npm run dev
npm run typecheck
npm test
```

The repository lockfile supports `npm ci` in CI. Hono is the only runtime dependency. Wrangler 4 is invoked by the existing dev/deploy scripts; its first invocation needs network access if it is not cached. No additional runtime packages are needed. The worker uses built-in web APIs and needs no Node compatibility flag.

For the same bounded test run used in verification:

```sh
npx tsc --noEmit
npx vitest run --maxWorkers=4
```

## Deploy

Import and inspect the official dataset first. The npm predeploy check rejects fixture data, unreviewed input hashes, mismatched records and stale example versions. Review the source and coverage before updating the pinned SHA-256 in `scripts/check-release.mjs` for a new dataset. Direct Wrangler commands bypass the npm check. Inspect `/v1/dataset` after deployment to confirm the source is not `fixture`.

```sh
npm run deploy
```

Wrangler prompts for Cloudflare authentication when needed. The worker name is `shelfdays`; HTTPS is provided by Workers. A deployment under a different account may have a different origin. Update your clients' `BASE_URL` and verify health, search, CORS preflight and the live demo before sharing it.

Proposed [public-apis](https://github.com/public-apis/public-apis) listing · **Food storage times for pantry, fridge and freezer, with use-by date calculator**. Category: Food & Drink. Auth: none. HTTPS: yes. CORS: yes.

## Versioning and deprecation

The `/v1` contract can gain optional fields and compatible features. Breaking changes use `/v2`. The [changelog](CHANGELOG.md) includes migration notes for changes to field meanings or calculation rules. The service release in `/v1/health` and the source version in `/v1/dataset` are independent. Calculation changes are tracked by service release.

We will announce endpoint retirement at least 90 days in advance in the changelog and return `Deprecation`, `Sunset` and a migration link on affected responses.

## Contributing

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). See [CONTRIBUTING.md](CONTRIBUTING.md). Report source issues separately from calculation issues. Add fixture coverage for parser or behavior changes and run typechecking and tests. Keep personal information out of issue examples.

## License

[MIT](LICENSE). Official USDA data and fictional fixture data have the separate provenance described above.
