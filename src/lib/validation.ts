export class ApiError extends Error {
  status: 400 | 404 | 405 | 413 | 422;
  code: string;
  field?: string;
  constructor(status: ApiError['status'], code: string, message: string, field?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export function text(value: unknown, field: string, max = 160): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new ApiError(400, 'INVALID_PARAMETER', `Provide a nonempty string of at most ${max} characters.`, field);
  }
  return value.trim();
}

export function integer(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'string' || !/^\d+$/u.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) {
    throw new ApiError(400, 'INVALID_INTEGER', `Provide an integer from ${min} to ${max}.`, field);
  }
  return Number(value);
}

export function choice<T extends string>(value: unknown, values: readonly T[], field: string): T {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    throw new ApiError(400, 'INVALID_PARAMETER', `Choose one of: ${values.join(', ')}.`, field);
  }
  return value as T;
}

export function locale(value: unknown = 'en'): string {
  const input = text(value, 'locale', 64);
  try {
    const canonical = Intl.getCanonicalLocales(input)[0];
    if (!canonical || !Intl.NumberFormat.supportedLocalesOf([canonical]).length) throw new Error();
    return canonical;
  } catch {
    throw new ApiError(400, 'INVALID_LOCALE', 'Provide a supported BCP 47 locale such as en or fr-FR.', 'locale');
  }
}

export function zone(value: unknown = 'UTC'): string {
  const input = text(value, 'tz', 100);
  try {
    if (!/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/u.test(input)) throw new Error();
    return new Intl.DateTimeFormat('en', { timeZone: input }).resolvedOptions().timeZone;
  } catch {
    throw new ApiError(400, 'INVALID_TIME_ZONE', 'Provide an IANA time zone such as Asia/Bangkok.', 'tz');
  }
}

export function date(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value) || value.startsWith('0000')) {
    throw new ApiError(400, 'INVALID_DATE', 'Provide a real calendar date in YYYY-MM-DD format (years 0001–9999).', field);
  }
  const stamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, 'INVALID_DATE', 'Provide a real calendar date in YYYY-MM-DD format (years 0001–9999).', field);
  }
  return value;
}

export function object(value: unknown, field: string, allowed: string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'INVALID_BODY', 'Provide a JSON object.', field);
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) throw new ApiError(400, 'UNKNOWN_FIELD', 'This field is not supported.', `${field ? `${field}.` : ''}${key}`);
  }
  return record;
}
