import { describe, expect, it, vi } from 'vitest';
import { app } from './helpers.ts';
import { openapi } from '../src/openapi.ts';
import { rateLimitDescription, rateLimitPrivacy } from '../src/lib/policy.ts';

function fakeLimiter(success = true) {
  const limit = vi.fn(async (_options: RateLimitOptions): Promise<RateLimitOutcome> => ({ success }));
  const binding: RateLimit = { limit };
  return { limit, binding };
}

const blockedBody = { error: {
  code: 'RATE_LIMITED', message: 'Too many requests. Try again in a minute.',
  field: null, pointer: null, docs: 'https://shelfdays.nuttakul-sv.workers.dev/#errors',
} };

describe('request rate limiting', () => {
  it('serves allowed requests and counts the same IP across endpoints', async () => {
    const { binding, limit } = fakeLimiter();
    for (const path of ['/v1/foods', '/v1/categories']) {
      const response = await app.request(path, { headers: { 'cf-connecting-ip': '203.0.113.7' } }, { RATE_LIMITER: binding });
      expect(response.status).toBe(200);
      expect(response.headers.get('retry-after')).toBeNull();
    }
    expect(limit.mock.calls).toEqual([[{ key: '203.0.113.7' }], [{ key: '203.0.113.7' }]]);
  });
  it('returns an uncached JSON 429 with CORS and the retry delay', async () => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request('/v1/foods', { headers: { 'cf-connecting-ip': '2001:db8::7', Origin: 'https://example.org' } }, { RATE_LIMITER: binding });
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: '2001:db8::7' });
    expect(response.status).toBe(429);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-expose-headers')).toContain('Retry-After');
    expect(response.headers.get('retry-after')).toBe('60');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual(blockedBody);
  });
  it.each([undefined, ''])('uses the anonymous counter when the IP header is %s', async (ip) => {
    const { binding, limit } = fakeLimiter();
    const headers: Record<string, string> = ip === undefined ? {} : { 'cf-connecting-ip': ip };
    const response = await app.request('/v1/foods', { headers }, { RATE_LIMITER: binding });
    expect(response.status).toBe(200);
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: 'anonymous' });
  });
  it('exempts GET health checks even when the limiter would block', async () => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request('/v1/health', {}, { RATE_LIMITER: binding });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', version: '1.4.0' });
    expect(limit).not.toHaveBeenCalled();
  });
  it.each(['/v1/foods', '/v1/health', '/v1/pantry', '/v1/missing'])('exempts OPTIONS preflight on %s', async (path) => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request(path, { method: 'OPTIONS' }, { RATE_LIMITER: binding });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(limit).not.toHaveBeenCalled();
  });
  it.each([undefined, {}])('serves requests without a rate-limit binding: %j', async (env) => {
    const response = await app.request('/v1/foods', {}, env);
    expect(response.status).toBe(200);
  });
  it('serves the request if the limiter rejects', async () => {
    const { binding, limit } = fakeLimiter();
    limit.mockRejectedValue(new Error('Limiter unavailable.'));
    const response = await app.request('/v1/foods', {}, { RATE_LIMITER: binding });
    expect(limit).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(response.headers.get('retry-after')).toBeNull();
  });
  it('serves the request if the limiter throws synchronously', async () => {
    const { binding, limit } = fakeLimiter();
    limit.mockImplementation(() => { throw new Error('Limiter unavailable.'); });
    const response = await app.request('/v1/foods', {}, { RATE_LIMITER: binding });
    expect(limit).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
  });
  it.each([
    '/v1/foods/1', '/v1/categories', '/v1/categories/1/foods', '/v1/storage', '/v1/use-by', '/v1/cooking', '/v1/dataset', '/v1/missing',
  ])('limits every API path, including invalid requests, at %s', async (path) => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request(path, {}, { RATE_LIMITER: binding });
    expect(response.status).toBe(429);
    expect(limit).toHaveBeenCalledOnce();
  });
  it('limits batch requests before parsing their body', async () => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request('/v1/pantry', { method: 'POST', body: '{invalid' }, { RATE_LIMITER: binding });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(blockedBody);
    expect(limit).toHaveBeenCalledOnce();
  });
  it('limits non-GET requests to health', async () => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request('/v1/health', { method: 'POST' }, { RATE_LIMITER: binding });
    expect(response.status).toBe(429);
    expect(limit).toHaveBeenCalledOnce();
  });
  it.each(['/', '/openapi.json', '/llms.txt'])('leaves documentation outside the limit at %s', async (path) => {
    const { binding, limit } = fakeLimiter(false);
    const response = await app.request(path, {}, { RATE_LIMITER: binding });
    expect(response.status).toBe(200);
    expect(limit).not.toHaveBeenCalled();
  });
  it('supports pretty JSON on blocked requests', async () => {
    const { binding } = fakeLimiter(false);
    const response = await app.request('/v1/foods?pretty=1', {}, { RATE_LIMITER: binding });
    expect(await response.text()).toBe(JSON.stringify(blockedBody, null, 2));
  });
});

describe('rate-limit documentation', () => {
  it('documents 429 only on API operations subject to the limiter', () => {
    for (const [path, methods] of Object.entries(openapi.paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        const responses = operation.responses as Record<string, unknown>;
        expect('429' in responses, `${method} ${path}`).toBe(path.startsWith('/v1/') && method !== 'options' && !(path === '/v1/health' && method === 'get'));
      }
    }
    expect(openapi.paths['/v1/foods'].get.responses['429'].$ref).toBe('#/components/responses/Error429');
    const response = openapi.components.responses.Error429;
    expect(response.headers['Retry-After'].schema.const).toBe('60');
    expect(response.headers['Cache-Control'].schema.const).toBe('no-store');
    expect(response.content['application/json'].schema.$ref).toBe('#/components/schemas/Error');
  });
  it('describes the location scope and privacy policy in the published docs', async () => {
    for (const path of ['/', '/llms.txt']) {
      const text = await (await app.request(path)).text();
      expect(text).toContain(rateLimitDescription);
      expect(text).toContain(rateLimitPrivacy);
    }
    expect(openapi.info.description).toContain(rateLimitDescription);
    expect(openapi.info.description).toContain(rateLimitPrivacy);
    expect(openapi.info.version).toBe('1.4.0');
  });
});
