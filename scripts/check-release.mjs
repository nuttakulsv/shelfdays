import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './import-foodkeeper.mjs';

const approvedHash = '037df0d301126acd8a48824506f04d49d8be1a1144b81fa69e4170228dc2e91a';

export function checkRelease(raw, bundle, samples, version) {
  const sha256 = createHash('sha256').update(raw).digest('hex');
  if (bundle.dataset.source !== 'USDA FSIS FoodKeeper' || sha256 !== approvedHash) {
    throw new Error('Deployment blocked. Review the official source and its SHA-256 before releasing a new dataset.');
  }
  const expected = normalize(JSON.parse(raw), {
    source: 'USDA FSIS FoodKeeper', url: 'https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json',
    license: 'NOASSERTION', retrieved: bundle.dataset.retrieved, sha256,
  });
  if (!isDeepStrictEqual(expected, bundle) || samples.dataset.output.sha256 !== sha256 ||
      samples.health.output.version !== version || samples.storage.output.source.name !== expected.dataset.source) {
    throw new Error('Stale data or examples. Run npm run import-data and node scripts/capture-examples.mjs.');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
  const bundle = await json('src/data/foods.json');
  const samples = await json('src/data/examples.json');
  checkRelease(await readFile('data/foodkeeper.json'), bundle, samples, (await json('package.json')).version);

  const { captureExamples, captureReference, renderExamples } = await import('./capture-examples.mjs');
  const examples = await captureExamples(bundle);
  const readme = await readFile('README.md', 'utf8');
  if (renderExamples(readme, examples, bundle, samples[400]) !== readme) throw new Error('Run node scripts/capture-examples.mjs to refresh README.md.');
  const reference = await captureReference(bundle, examples);
  // A fresh random request can return a different product from the same category.
  const { createApp } = await import('../src/app.ts');
  const record = await createApp(bundle).request('/v1/foods/' + samples.random.output.id);
  if (reference.random.output.category.id !== samples.random.output.category.id) throw new Error('Random example has the wrong category.');
  reference.random.output = await record.json();
  for (const [key, example] of Object.entries(reference)) {
    if (!isDeepStrictEqual(JSON.parse(JSON.stringify(example)), samples[key])) {
      throw new Error('Stale OpenAPI example for ' + key + '. Run node scripts/capture-examples.mjs.');
    }
  }
}
