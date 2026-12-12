import sample from './fixtures/foodkeeper.sample.json' with { type: 'json' };
import { normalize } from '../scripts/import-foodkeeper.mjs';
import { createApp } from '../src/index.ts';
export const metadata = { source: 'fixture', url: null, license: 'MIT', retrieved: '2026-12-11', sha256: '0'.repeat(64) };
export const data = normalize(sample, metadata);
export const app = createApp(data, () => new Date('2026-12-11T23:30:00.000Z'));
export const get = (path: string) => app.request(path);
export const post = (body: unknown, path = '/v1/pantry') => app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
