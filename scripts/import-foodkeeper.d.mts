import type { Dataset } from '../src/lib/types.ts';
export type Metadata = Omit<Dataset['dataset'], 'version'>;
export function normalize(input: unknown, metadata: Metadata): Dataset;
export function importFile(inputPath: string, outputPath: string, options?: { fixture?: boolean; retrieved?: string }): Promise<Dataset>;
