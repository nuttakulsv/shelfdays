# Changelog

## Unreleased

### Docs

- Illustrate the butter use-by request and the whole chicken search in the README, with French and Japanese dates from ShelfDays.

## 1.4.0 — 2026-12-12

### Added

- Return error locations and documentation links. Publish shared OpenAPI error responses, stable operation IDs and tags, including preflight operations.
- Support strong ETags, conditional GET and stale-while-revalidate on public catalogs and documentation.
- Count distinct products with and without guidance by category, place and condition. Show coverage and approximate-only counts in the docs. Compare source releases with `scripts/diff-dataset.mjs`.
- Add keyboard navigation aids, linked error announcements, bidirectional text isolation, smaller-screen layouts and reduced motion. Highlight hourly limits and discouraged storage.
- Add curl and fetch quick starts, status and import notes, limits and error tables, and a link to the versioning policy.
- Index up to three prefix characters per word, preserve plural keyword completions and pause requests during Retry-After.

### Changed

- Read nullable `field` and `pointer` instead of testing whether a field exists. POST body pointers use JSON Pointer escaping. Keep using the existing error codes. Interpret 415 as an unsupported body type or encoding. Handle 422 for out-of-range numbers, invalid calendar dates, unknown time zones and numbering systems, batch sizes and unresolved food or category inputs. Missing path resources still return 404.
- Well-formed unsupported locales now fall back by lookup, then to English. Read `locale` and optional `locale_requested` instead of relying on a 400 for an unknown language.
- The FoodKeeper disclaimer now identifies US guidance and recommends following local authorities. Display the returned text and source link. The fictional-data warning is unchanged.

## 1.3.0 — 2026-12-12

### Fixed

- Stop converting hour windows to same-day reminders. Send offset timestamps to compare instants. Handle `insufficient_time_information` and nullable calendar bounds. Use both preparation and feeding starts for prepared formula.
- Identify US guidance, estimates and freezer quality limits. Show storage warnings, including Taro and deli chicken, and keep conditional ham reheating temperatures with their instructions.
- Separate source modification and import dates. Report coverage and use `NOASSERTION` for the unconfirmed dataset license. Block fixture releases in the npm deployment script.
- Keep private requests, POST, health and errors out of shared caches. Answer preflight before reading bodies and return generic 500 errors for unexpected failures.
- Share display settings only. Old links no longer load food entries or dates. Clarify provider processing.
- Index lookups and bound work. Keep 100 compact items, split pretty or calendar batches above 32, and use IDs or exact names beyond four partial matches. Limit URLs to 4096 characters.
- Refresh examples, document migration and deprecation, and restrict inline content to matching hashes.

## 1.2.0 — 2026-12-12

- Add autocomplete, spelling corrections, qualified food names and actionable lookup errors.
- Select an available date basis when omitted and return durations in days, weeks and months.
- Add locale, place and condition catalogs, numbering systems, date styles and random food cards.
- Include USDA storage references and cooking temperatures in both units.
- Group and filter pantry results, count statuses and export iCalendar reminders.
- Add four interactive tools with shareable links and an endpoint reference based on OpenAPI.
- Bundle FoodKeeper v128 with 661 products and 25 categories. Report two unmatched cooking tips and one unmatched cooking method.

## 1.1.0 — 2026-12-12

- Rate limiting: 120 requests per minute per IP address in each Cloudflare location.
- Return 429 with Retry-After: 60 for limited requests; exempt health checks and preflight.
- Keep requests available when the rate-limit binding is missing or fails.
- Document the short-lived IP counter and updated limits.

## 1.0.0 — 2026-12-11

- Search foods with accent, case and simple English plural matching.
- Browse categories and complete storage records with separate date bases.
- Read storage answers and calculate recommended dates and guidance statuses.
- Read cooking temperatures in Celsius and Fahrenheit, rest times and methods.
- Calculate up to 100 pantry items and sort by recommended date.
- Import FoodKeeper files with provenance, source version and SHA-256.
- Provide CORS, strict validation, localized formatting, HTML docs and OpenAPI 3.1.
- Include six explicitly fictional fixture products; official data must be imported before public use.
