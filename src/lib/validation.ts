export class ApiError extends Error {
  status: 400 | 404 | 405 | 413 | 415 | 422 | 429 | 500;
  code: string;
  field?: string;
  path?: string[];
  details?: { candidates?: { id: number; name: string; subtitle: string | null }[]; available?: Record<string, string[]> };
  constructor(status: ApiError['status'], code: string, message: string, field?: string, details?: ApiError['details']) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

function jsonPointer(parts: string[]) {
  return parts.map(key => '/' + key.replaceAll('~', '~0').replaceAll('/', '~1')).join('');
}

export function errorBody(error: ApiError, method: string, params: URLSearchParams) {
  const { code, message, details } = error;
  const field = error.field || null;
  let pointer: string | null = method === 'POST' && error.field === '' ? '' : null;
  if (method === 'POST' && error.path) {
    pointer = jsonPointer(error.path);
  } else if (field !== null) {
    if (method === 'GET' && (field !== 'id' || params.has(field))) pointer = field;
    if (method === 'POST' && !params.has(field)) pointer = jsonPointer(field.split('.'));
  }
  return { error: { code, message, field, pointer, docs: 'https://shelfdays.nuttakul-sv.workers.dev/#errors', ...details } };
}

export function text(value: unknown, field: string, max = 160): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new ApiError(400, 'INVALID_PARAMETER', `Provide a nonempty string of at most ${max} characters.`, field);
  }
  return value.trim();
}

export function integer(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'string' || !/^\d+$/u.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) {
    const numeric = typeof value === 'string' && /^-?\d+$/.test(value);
    throw new ApiError(numeric ? 422 : 400, 'INVALID_INTEGER', `Provide an integer from ${min} to ${max}.`, field);
  }
  return Number(value);
}

export function choice<T extends string>(value: unknown, values: readonly T[], field: string): T {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    throw new ApiError(400, 'INVALID_PARAMETER', `Choose one of: ${values.join(', ')}.`, field);
  }
  return value as T;
}

// Intl's Unicode locale identifiers exclude some valid BCP 47 forms.
function lookupTag(tag: string) {
  if (/^x(?:-[a-z0-9]{1,8})+$/i.test(tag)) return 'en';
  if (/^en-gb-oed$/i.test(tag)) return 'en-GB';
  if (/^(sgn-(be-fr|be-nl|ch-de)|i-(ami|bnn|default|enochian|hak|klingon|lux|mingo|navajo|pwn|tao|tay|tsu))$/i.test(tag)) return 'en';
  const prefix = /^(?:([a-z]{2,3})(?:-[a-z]{3}){1,3}|[a-z]{4})(?=-|$)/i.exec(tag);
  if (!prefix) return tag;
  Intl.getCanonicalLocales('und' + tag.slice(prefix[0].length));
  return prefix[1] ?? 'en';
}

export function locale(value: unknown = 'en'): string {
  if (value === 'en') return 'en';
  try {
    if (typeof value !== 'string') throw new RangeError();
    const tag = new Intl.Locale(lookupTag(value));
    const lookup = { localeMatcher: 'lookup' } as const;
    const base = Intl.NumberFormat.supportedLocalesOf(tag.baseName, lookup).length
      ? new Intl.NumberFormat(tag.baseName, lookup).resolvedOptions().locale : 'en';
    const system = tag.numberingSystem;
    return system && systems.has(system) ? new Intl.Locale(base, { numberingSystem: system }).toString() : base;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new ApiError(400, 'INVALID_LOCALE', 'Provide a well-formed BCP 47 locale such as en or fr-FR.', 'locale');
  }
}
const systems = new Set(Intl.supportedValuesOf('numberingSystem'));

export function zone(value: unknown = 'UTC'): string {
  const input = text(value, 'tz', 100);
  try {
    if (!/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/u.test(input)) throw new Error();
    return new Intl.DateTimeFormat('en', { timeZone: input }).resolvedOptions().timeZone;
  } catch {
    throw new ApiError(422, 'INVALID_TIME_ZONE', 'Provide an IANA time zone such as Asia/Bangkok.', 'tz');
  }
}

export function date(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value) || value.startsWith('0000')) {
    throw new ApiError(400, 'INVALID_DATE', 'Provide a real calendar date in YYYY-MM-DD format (years 0001–9999).', field);
  }
  const stamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) {
    throw new ApiError(422, 'INVALID_DATE', 'Provide a real calendar date in YYYY-MM-DD format (years 0001–9999).', field);
  }
  return value;
}

export function object(value: unknown, field: string, allowed: string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'INVALID_BODY', 'Provide a JSON object.', field);
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      const error = new ApiError(400, 'UNKNOWN_FIELD', 'This field is not supported.', field ? field + '.' + key : key);
      error.path = field ? [...field.split('.'), key] : [key];
      throw error;
    }
  }
  return record;
}
