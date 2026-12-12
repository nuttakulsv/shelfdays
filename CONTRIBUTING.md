# Contributing

Use Node 24. Run `npm ci`, `npm run typecheck`, and `npx vitest run --maxWorkers=4` before proposing a change.

Keep Hono as the only runtime dependency. Keep pure logic in `src/lib/` and use `.ts` import specifiers. Add tests using fictional fixtures for behavior changes. Never change fixture values to imitate official guidance.

For a dataset update, place the official FoodKeeper file at `data/foodkeeper.json`, run `npm run import-data`, then `node scripts/capture-examples.mjs`. Inspect `/v1/dataset` and include `src/data/foods.json`, `src/data/examples.json`, `src/data/locales.json` and the refreshed `README.md`. Describe the source date and any record changes. Do not remove source tips or change the meaning of a storage date basis.

For bugs, include the request, response, expected behavior and dataset SHA-256. Remove personal details. For features, explain the everyday problem and a small example request.

Contributions use the MIT license. Keep source provenance separate from the software license.
