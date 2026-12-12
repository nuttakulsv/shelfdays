# Source data

Download the official USDA FSIS file in a browser and save it here as `foodkeeper.json`. Run `npm run import-data`, then `node scripts/capture-examples.mjs`. Commit `src/data/foods.json`, `src/data/examples.json`, `src/data/locales.json` and the refreshed `README.md` with the dataset update.

Source: https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json

Catalog: https://catalog.data.gov/dataset/fsis-foodkeeper-data

The [catalog metadata](https://catalog.data.gov/harvest_record/e628ef4b-ebd8-4e79-b465-6291bdd73a49/raw) lists public access without an explicit license URL. ShelfDays uses `NOASSERTION`. The current Version row records `09-06-2018` verbatim. Review the input checksum in `scripts/check-release.mjs` before releasing a new version. The importer reads local files only. The current import is v128. The importer skips two cooking tips and one method linked to missing product IDs 122 and 124. Check `skipped_orphan_rows` in the dataset metadata after each import.
