# Source data

Download the official USDA FSIS file in a browser and save it here as `foodkeeper.json`. Run `npm run import-data`, then `node scripts/capture-examples.mjs`. Commit `src/data/foods.json` and the refreshed `README.md` with the dataset update.

Source: https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json

Catalog: https://catalog.data.gov/dataset/fsis-foodkeeper-data

U.S. government data, public domain / CC0-1.0. The importer reads local files only. The file is not included yet. `src/data/foods.json` currently comes from the fictional test fixture and is labeled `fixture`.
