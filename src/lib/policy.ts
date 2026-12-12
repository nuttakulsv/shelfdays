export const rateLimitDescription = '120 requests per minute per IP address, counted separately in each Cloudflare location; over the limit you get 429 with Retry-After.';
export const rateLimitPrivacy = 'The application processes requests in memory. It does not write submitted data or IP addresses to an application database or application logs. Your IP address is used for short-lived rate limiting. Cloudflare, our infrastructure provider, may process network and request metadata under its own privacy and security policies. Avoid including sensitive information in URLs.';

export const MAX_ITEMS = 100;
export const MAX_EXPANDED_ITEMS = 32;
export const MAX_SCANS = 4;

export const referenceCache = 'public, max-age=3600, stale-while-revalidate=86400';
export const docsCache = 'public, max-age=300, stale-while-revalidate=3600';

export async function entityTag(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return '"' + btoa(String.fromCharCode(...new Uint8Array(hash))) + '"';
}

export function matchesTag(header: string | undefined, tag: string) {
  return header?.split(',').some(value => {
    const token = value.trim().replace(/^W\//, '');
    return token === '*' || token === tag;
  }) ?? false;
}
