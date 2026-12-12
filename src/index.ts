import rawData from './data/foods.json' with { type: 'json' };
import examples from './data/examples.json' with { type: 'json' };
import { localeCatalog } from './lib/catalog.ts';
import { createApp } from './app.ts';
import { createOpenApi } from './openapi.ts';
import type { Dataset } from './lib/types.ts';

export { createApp };
// Workers and Node can support different subsets of the curated languages.
const spec = createOpenApi({
  ...examples, locales: { ...examples.locales, output: localeCatalog(examples.locales.output.locale) },
});
export const app = createApp(rawData as Dataset, undefined, spec);
export default app;
