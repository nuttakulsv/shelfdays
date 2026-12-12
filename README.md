# ShelfDays

Type a food and see how long it keeps in the pantry, fridge or freezer — and until which date.

Base URL (planned deployment; not verified as live):

```sh
export BASE_URL='https://shelfdays.nuttakulsv.workers.dev'
```

[Source repository](https://github.com/nuttakulsv/shelfdays) · [OpenAPI reference](src/openapi.ts) · Public APIs category: Food & Drink

<!-- dataset:status:start -->
**Current data: fictional fixture.** The test products and all their values are arbitrary. Responses identify them as `fixture` and use the disclaimer "Fictional test data. Do not use for food decisions." Import the official dataset before public deployment or submission to a directory.
<!-- dataset:status:end -->

## Why

People often do not know when to use food in their fridge or freezer. Storage guidance is available in USDA FoodKeeper, but its spreadsheet-style data is difficult to use in everyday tools. ShelfDays makes those records searchable and calculates dates for shopping lists, spreadsheets and pantry apps.

## Quick start

No key or account. HTTPS and CORS are supported by a Workers deployment. Set `BASE_URL` above to your deployment origin; for local use, set it to `http://localhost:8787`.

The three outputs below are captured by calling the app with the currently bundled dataset. Check their `source` and `disclaimer` fields: fixture results are fictional and must not be used for food decisions. IDs and values can change after a dataset update.

Search for a food:

<!-- example:search:start -->
```sh
curl "$BASE_URL/v1/foods?q=Test+Butter&limit=1"
```

```json
{"foods":[{"id":1,"name":"Test Butter","subtitle":"Fictional salted spread","category":{"id":1,"name":"Test Dairy","subcategory":null},"places":["fridge","freezer"]}],"total":1,"page":1,"limit":1,"source":{"name":"fixture","url":null,"license":"MIT","notice":"Fictional test data. Do not use for food decisions."},"disclaimer":"Fictional test data. Do not use for food decisions."}
```
<!-- example:search:end -->

Ask about a storage window:

<!-- example:storage:start -->
```sh
curl "$BASE_URL/v1/storage?food=1&place=fridge&condition=opened"
```

```json
{"food":{"id":1,"name":"Test Butter","subtitle":"Fictional salted spread","category":{"id":1,"name":"Test Dairy","subcategory":null},"places":["fridge","freezer"]},"place":"fridge","condition":"opened","window":{"min":1,"max":2,"unit":"Months","min_days":30,"max_days":60,"note":null,"tips":null,"basis":"opening_date"},"sentence":"After opening, Test Butter keeps 1–2 months in the fridge.","locale":"en","source":{"name":"fixture","url":null,"license":"MIT","notice":"Fictional test data. Do not use for food decisions."},"disclaimer":"Fictional test data. Do not use for food decisions."}
```
<!-- example:storage:end -->

Calculate a recommended date range from a known date:

<!-- example:use-by:start -->
```sh
curl "$BASE_URL/v1/use-by?food=1&place=fridge&condition=opened&from=2026-12-01&today=2026-12-11"
```

```json
{"food":{"id":1,"name":"Test Butter","subtitle":"Fictional salted spread","category":{"id":1,"name":"Test Dairy","subcategory":null},"places":["fridge","freezer"]},"place":"fridge","condition":"opened","window":{"min":1,"max":2,"unit":"Months","min_days":30,"max_days":60,"note":null,"tips":null,"basis":"opening_date"},"sentence":"After opening, Test Butter keeps 1–2 months in the fridge.","locale":"en","from":"2026-12-01","today":"2026-12-11","tz":"UTC","earliest":"2026-12-31","latest":"2027-01-30","earliest_formatted":"Dec 31, 2026","latest_formatted":"Jan 30, 2027","days_remaining":50,"status":"fresh","source":{"name":"fixture","url":null,"license":"MIT","notice":"Fictional test data. Do not use for food decisions."},"disclaimer":"Fictional test data. Do not use for food decisions."}
```
<!-- example:use-by:end -->

After every data import, regenerate these examples with `node scripts/capture-examples.mjs`. The script uses the bundled dataset, selects an available food and storage condition, and captures real responses. Tests exercise the capture script with independent fictional fixtures.

## Endpoint reference

All paths are relative to `BASE_URL`. JSON responses are objects, with UTF-8 content types. There is no success envelope.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Self-contained HTML docs and live demo |
| GET | `/openapi.json` | OpenAPI 3.1 document, schemas and examples |
| GET | `/llms.txt` | Short plain-text API reference |
| GET | `/v1/health` | Status and service version |
| GET | `/v1/foods` | Ranked search, category filter and pagination |
| GET | `/v1/foods/{id}` | Full storage, source wording and cooking record |
| GET | `/v1/categories` | Categories with food counts |
| GET | `/v1/categories/{id}/foods` | Paginated category foods; optional search |
| GET | `/v1/storage` | One storage window and a human-readable answer |
| GET | `/v1/use-by` | Recommended dates, days remaining and status |
| GET | `/v1/cooking` | Safe minimum internal temperature, rest time and methods |
| POST | `/v1/pantry` | Batch date calculations, sorted by what to eat first |
| GET | `/v1/dataset` | Source, license, source version, retrieval/import date, SHA-256 and counts |
| OPTIONS | Any path | Empty 204 CORS preflight |

The HTML page contains a copy-paste curl example for every endpoint. [Browser, Node, Python and Google Sheets examples](examples/) show other ways to call the service.

## Parameters

Unknown query parameters, duplicate parameters and unknown JSON fields return 400. Query values must have their documented form. Numeric JSON batch food IDs are not accepted: use strings such as `"1"`.

| Parameter | Applies to | Rule / default |
| --- | --- | --- |
| `locale` | Every route | Supported BCP 47 tag, default `en`, at most 64 characters |
| `pretty` | Every route | `1` indents JSON; otherwise omit |
| `q` | Food lists | Name, subtitle and keywords; 1–120 characters when supplied |
| `category` | `/v1/foods` | Optional positive category ID |
| `limit` | Food lists | Integer 1–100, default 10 |
| `page` | Food lists | Integer 1–1000000, default 1; out-of-range pages are empty |
| `id` | Food / category paths | Positive safe integer |
| `food` | Storage, use-by, cooking, batch items | ID string or unique name/search match, 1–160 characters |
| `place` | Storage, use-by, batch items | Required: `pantry`, `fridge`, `freezer` |
| `condition` | Storage, use-by, batch items | Default `unopened`; see date bases below |
| `from` | Use-by, batch items | Required Gregorian `YYYY-MM-DD`, years 0001–9999; on or before `today` |
| `today` | Use-by, batch body | Optional reference date; defaults to the current date in `tz` |
| `tz` | Use-by, batch body | Optional IANA zone, default `UTC`, at most 100 characters; selects default `today` only |
| `temp_unit` | Cooking | `C` (default) or `F`; both numeric units are returned |

Search ignores case and accents. Simple English singular/plural matching includes `egg` / `eggs` and `berry` / `berries`; it is not a full language stemmer. Ranking is exact match, prefix, whole word, substring, with stable ID ordering for ties. Search all records by omitting `q`. Use an ID if a name matches more than one food.

`locale` changes number and date formatting. Source text and sentences remain English. Display dates use the Gregorian calendar even for locales with a different default calendar. Formatting uses the platform's `Intl` implementation.

### Date bases and units

| Condition | Count from |
| --- | --- |
| `unopened` | The package date or after preparation, as described in the non-DOP source record |
| `purchase` | Purchase date (`DOP_` source fields) |
| `opened` | Opening date |
| `thawed` | Thawing date |
| `cooked` | Cooking date |

The `unopened` API label does not certify that a food is factory sealed. Read the source tips and choose the right date basis. Missing conditions return 422; the API does not switch to a different condition.

Every window includes `min`, `max`, original `unit`, `min_days`, `max_days`, `note`, `tips` and `basis`. Missing bounds remain null. A week is 7 days, a month is **approximately 30 days**, and a year is **approximately 365 days**. Hours divide by 24. Day counts have at most four decimal places. Phrases such as “When Ripe”, “Not Recommended” and “Package use-by date” remain notes, with no invented day count.

Date calculations add calendar days and ignore daylight-saving shifts. Fractional days round down to the earlier date because a date-only input cannot locate an hour window within a day. For hour-level decisions, use the original hour guidance. `earliest` and `latest` are ISO dates; their `_formatted` counterparts use `locale`. `days_remaining` counts calendar days until `latest` and can be negative. A missing minimum or maximum produces a null date for that bound.

| Status | Meaning |
| --- | --- |
| `fresh` | Before the caution window in this calculation |
| `use_soon` | Days remaining are at most 25% of the maximum window or 2 days, whichever is larger |
| `past_guidance` | Today is after the latest recommended date |
| `not_recommended` | The source note says “Not Recommended”; this takes priority |
| `unknown` | No numeric maximum is available |

The latest date itself is `use_soon`. These dates and labels describe guidance, not a guarantee of safety or a test of spoilage. Follow the original handling and storage conditions. General guidance from USDA FoodKeeper. When in doubt, throw it out.

### Cooking

Source temperatures are Fahrenheit. The API returns Fahrenheit and Celsius values, with Celsius rounded to one decimal. `temp_unit` chooses the formatted display value. `tips[].min_temperature_f` is a safe minimum internal temperature from CookingTips; `methods[].cooking_temperature_f` is a cooking setting from CookingMethods and may instead contain source instructions. These fields have different meanings. Rest times and method measurements retain their original units. Missing cooking data returns empty arrays.

### Pantry batch

```sh
curl -X POST "$BASE_URL/v1/pantry?pretty=1" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"food":"1","place":"fridge","condition":"opened","from":"2026-12-01"}],"today":"2026-12-11"}'
```

The top-level JSON body accepts `items`, optional `today`, and optional `tz`. Each item accepts `food`, `place`, optional `condition`, and `from`. Locale and pretty remain query parameters. The response has per-item date results and `eat_first`, a compact list sorted by latest recommended date, then original item index. Unknown dates sort last. All food results include source attribution and the short disclaimer.

Validation is atomic. Any invalid item fails the whole request; `field` identifies it, for example `items.0.food`. No partial updates occur and nothing is stored.

## Errors

```json
{"error":{"code":"INVALID_DATE","message":"Provide a real calendar date in YYYY-MM-DD format (years 0001–9999).","field":"from"}}
```

| HTTP | Cases / example codes |
| --- | --- |
| 400 | Invalid input, unsupported fields, malformed JSON, locale or time zone: `INVALID_PARAMETER`, `INVALID_INTEGER`, `INVALID_DATE`, `INVALID_LOCALE`, `INVALID_TIME_ZONE`, `UNKNOWN_PARAMETER`, `DUPLICATE_PARAMETER`, `UNKNOWN_FIELD`, `INVALID_BODY`, `INVALID_CONTENT_TYPE`, `INVALID_JSON`, `INVALID_ITEMS`, `INVALID_REQUEST` |
| 404 | `NOT_FOUND`, `FOOD_NOT_FOUND`, `CATEGORY_NOT_FOUND` |
| 405 | `METHOD_NOT_ALLOWED`; `Allow` identifies accepted methods |
| 413 | `BODY_TOO_LARGE` |
| 422 | `AMBIGUOUS_FOOD`, `STORAGE_UNAVAILABLE`, `FUTURE_FROM_DATE`, `DATE_OUT_OF_RANGE` |

Errors include CORS and `Cache-Control: no-store`. The `field` property appears only when relevant. Raw exceptions are never returned.

## Limits & fair use

- Request bodies: at most 100 KB (102400 UTF-8 bytes), including streamed bodies.
- Batch: 1–100 items. Page size: 1–100 records.
- String limits and allowed dates are listed above. Blank inputs are invalid.
- Deterministic successful responses: `Cache-Control: public, max-age=86400`.
- Use-by and batch responses without explicit `today`: `Cache-Control: no-store`.
- No application rate limit is imposed. Cloudflare account and platform limits still apply. Cache and paginate; avoid unnecessary repeated requests.

## Privacy

No authentication, cookies, visitor tracking, request logging or request-data storage in the application. The worker is stateless and makes no runtime data fetches. Cloudflare handles network requests and may process infrastructure metadata under its own policies. The documentation page loads no external assets or analytics.

## Data

One manual step is needed: download the official file in a browser from [the FSIS FoodKeeper URL](https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json) and save it as `data/foodkeeper.json`. The FSIS server may block automated downloads.

Then import it and regenerate the README examples:

```sh
npm run import-data
node scripts/capture-examples.mjs
```

Commit `src/data/foods.json` and the refreshed `README.md` with the dataset update. The capture command uses the newly bundled data and updates the data notice above. Check `/v1/dataset` to confirm that `source` is `USDA FSIS FoodKeeper`, not `fixture`, before deployment.

The worker imports `src/data/foods.json` at build time and never fetches the dataset at runtime. The importer accepts rows as arrays of single-key objects or flat objects, case differences in field names, numeric strings, repeated keyword separators, and missing optional CookingTips or CookingMethods sheets. It preserves metric phrases, tips and separate date bases, rejects invalid numeric ranges and dangling relationships, and sorts records by ID.

The SHA-256 is of the exact input bytes; `version` is the source `fileName` when present. `retrieved` records the UTC import date, not an independently verified download date. There is no automatic refresh. Guidance assumes the source's storage and handling context; do not assume all foods, climates or packaging share the same window.

To restore the fictional test data and its README examples:

```sh
npm run import-data -- --fixture
node scripts/capture-examples.mjs
```

Tests always normalize their own fixtures and do not depend on the official file or on which dataset is currently bundled.

## Data sources & licenses

- Official source: [USDA FSIS FoodKeeper JSON](https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json), catalogued as [FSIS FoodKeeper Data on data.gov](https://catalog.data.gov/dataset/fsis-foodkeeper-data). U.S. government data, public domain / CC0-1.0.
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

The repository lockfile supports `npm ci` in CI. Hono is the only runtime dependency. Wrangler 4 is invoked by the existing dev/deploy scripts; its first invocation needs network access if it is not cached. No additional runtime packages are needed. The worker uses built-in web APIs and needs no Node compatibility flag. The build and test toolchain is already installed for this workspace; no package installation was performed during implementation.

For the same bounded test run used in verification:

```sh
npx tsc --noEmit
npx vitest run --maxWorkers=4
```

## Deploy

Import and inspect the official dataset first. Inspect `/v1/dataset` after deployment to confirm the source is not `fixture`.

```sh
npm run deploy
```

Wrangler prompts for Cloudflare authentication when needed. The worker name is `shelfdays`; HTTPS is provided by Workers. A deployment under a different account may have a different origin. Update your clients' `BASE_URL` and verify health, search, CORS preflight and the live demo before sharing it. This repository has not been deployed by these setup steps.

Proposed [public-apis](https://github.com/public-apis/public-apis) listing, once official data and a working HTTPS deployment are available: **Food storage times for pantry, fridge and freezer, with use-by date calculator**. Category: Food & Drink. Auth: none. HTTPS: yes. CORS: yes.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report source issues separately from calculation issues. Add fixture coverage for parser or behavior changes and run typechecking and tests. Keep personal information out of issue examples.

## License

[MIT](LICENSE). Official USDA data and fictional fixture data have the separate provenance described above.
