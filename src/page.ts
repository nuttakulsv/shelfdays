import type { Dataset } from './lib/types.ts';
import { fixtureNotice } from './lib/foods.ts';

const escape = (value: string) => value.replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const endpoints = [
  ['GET', '/', 'Readable docs and this live demo.', '/'],
  ['GET', '/openapi.json', 'Complete OpenAPI 3.1 schemas and errors.', '/openapi.json'],
  ['GET', '/llms.txt', 'Short text reference.', '/llms.txt'],
  ['GET', '/v1/health', 'Service status and version.', '/v1/health'],
  ['GET', '/v1/foods', 'Search q; optional category ID, limit (1–100), page (1–1000000). Defaults: 10, 1.', '/v1/foods?q=butter&limit=10&page=1'],
  ['GET', '/v1/foods/{id}', 'Full record with every available storage condition and cooking information.', '/v1/foods/1'],
  ['GET', '/v1/categories', 'Categories with food counts.', '/v1/categories'],
  ['GET', '/v1/categories/{id}/foods', 'Category foods; q, limit and page work as above.', '/v1/categories/1/foods'],
  ['GET', '/v1/storage', 'Required food (ID or unique name), place; optional condition (default unopened).', '/v1/storage?food=1&place=fridge&condition=opened'],
  ['GET', '/v1/use-by', 'Required food, place, from; optional condition, today (current UTC date), tz (IANA zone).', '/v1/use-by?food=1&place=fridge&condition=opened&from=2026-12-01&today=2026-12-11'],
  ['GET', '/v1/cooking', 'Required food; temp_unit=C (default) or F. Both numeric units are returned.', '/v1/cooking?food=3&temp_unit=C'],
  ['POST', '/v1/pantry', 'JSON items (1–100): food (string), place, from, optional condition. Optional top-level today, tz. Returns items and eat_first summaries sorted by latest date.', '/v1/pantry'],
  ['GET', '/v1/dataset', 'Source, license, input SHA-256, retrieval/import date, source version and counts.', '/v1/dataset'],
];
export function page(data: Dataset): string {
  const fixture = data.dataset.source === 'fixture';
  const options = data.foods.slice(0, 100).map((f) => `<option value="${f.id}">${escape(f.name)}</option>`).join('');
  const reference = endpoints.map(([method, path, description, example]) => {
    const curl = method === 'POST'
      ? `curl -X POST "$BASE_URL${example}" -H 'Content-Type: application/json' -d '{"items":[{"food":"1","place":"fridge","condition":"opened","from":"2026-12-01"}],"today":"2026-12-11"}'`
      : `curl "$BASE_URL${example}"`;
    return `<tr><th scope="row"><code>${method} ${path}</code></th><td>${description}<pre><code>${escape(curl)}</code></pre></td></tr>`;
  }).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Food storage windows and date calculations, with clear source attribution.">
<title>ShelfDays — food storage guidance</title>
<style>
:root{color-scheme:light dark;--bg:#f6f7f8;--surface:#fff;--text:#17202a;--muted:#4e5d69;--line:#c7cfd6;--accent:#145c45;--notice:#fff2cc}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.65 system-ui,sans-serif}main{max-width:1040px;margin:auto;padding:36px 20px 64px}header{padding:16px 0 26px}h1{font-size:clamp(2.4rem,7vw,4rem);line-height:1.1;letter-spacing:-.045em;margin:0 0 20px}h2{font-size:1.45rem;margin-top:0}h3{font-size:1.1rem}.intro{font-size:1.2rem;max-width:720px}a{color:var(--accent);text-underline-offset:3px}nav{display:flex;gap:20px;flex-wrap:wrap}section{margin:24px 0;padding:24px;background:var(--surface);border:1px solid var(--line);border-radius:12px}.notice{background:var(--notice);border-left:5px solid var(--accent);padding:16px;margin:24px 0}form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}label{display:block;font-weight:600}input,select,button{font:inherit;width:100%;padding:10px;border-radius:6px;border:1px solid var(--line);color:var(--text);background:var(--surface)}label small{font-weight:400;color:var(--muted)}button{background:var(--accent);color:white;font-weight:600;cursor:pointer;align-self:end}button:disabled{opacity:.65;cursor:wait}:focus-visible{outline:3px solid var(--accent);outline-offset:3px}pre{background:var(--bg);padding:14px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:6px;font-size:.85rem}code{font-family:ui-monospace,monospace;font-size:.9em}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;border-bottom:1px solid var(--line);padding:14px 10px}th{width:28%}.answer{font-size:1.1rem;font-weight:600}footer,small{color:var(--muted)}dl{display:grid;grid-template-columns:130px 1fr;gap:10px}dt{font-weight:600}dd{margin:0}@media(max-width:600px){form{grid-template-columns:1fr}section{padding:18px}main{padding:24px 12px}th,td{min-width:160px}dl{grid-template-columns:1fr;gap:4px}dd{margin-bottom:12px}}@media(prefers-color-scheme:dark){:root{--bg:#101820;--surface:#19242d;--text:#eef3f6;--muted:#bac7d0;--line:#4e616f;--accent:#80d6b4;--notice:#3c3217}button{background:#246d54;color:#fff}}
</style>
</head>
<body><main>
<header><h1>ShelfDays</h1><p class="intro">Type a food and see how long it keeps in the pantry, fridge or freezer — and until which date.</p>
<nav aria-label="Page links"><a href="#demo">Try it</a><a href="#reference">API reference</a><a href="/openapi.json">OpenAPI</a><a href="https://github.com/nuttakulsv/shelfdays">GitHub</a></nav></header>
${fixture ? `<aside class="notice"><strong>Fixture data only.</strong> ${fixtureNotice} The six test products and all their values are fictional. Before public use, place the official file at <code>data/foodkeeper.json</code> and run <code>npm run import-data</code>.</aside>` : '<p>General guidance from USDA FoodKeeper. When in doubt, throw it out.</p>'}
<section id="demo"><h2>Try a storage question</h2><p>Choose a food, place and date basis. An optional starting date calculates a recommended date range. This sample selector shows up to 100 records; search the API for the full list.</p>
<noscript><p>The reference below works without JavaScript. The interactive form requires JavaScript; you can also <a href="/v1/foods?pretty=1">open a food list directly</a>.</p></noscript>
<form id="demo-form">
<div><label for="food">Food</label><select id="food" name="food">${options}</select></div>
<div><label for="place">Storage place</label><select id="place" name="place"><option value="fridge">Fridge</option><option value="pantry">Pantry</option><option value="freezer">Freezer</option></select></div>
<div><label for="condition">Start counting from</label><select id="condition" name="condition"><option value="unopened">Package date / preparation</option><option value="purchase">Purchase</option><option value="opened" selected>Opening</option><option value="thawed">Thawing</option><option value="cooked">Cooking</option></select></div>
<div><label for="from">Starting date <small>(optional)</small></label><input type="date" id="from" name="from" min="0001-01-01" max="9999-12-31"></div>
<div><label for="locale">Number and date locale</label><input id="locale" name="locale" value="en" maxlength="64" required autocomplete="off"></div>
<button type="submit" id="submit">Show storage guidance</button>
</form>
<p id="answer" class="answer" role="status" aria-live="polite">Submit the form to see a human answer and the API response.</p>
<details open><summary>Raw JSON response</summary><pre id="result" tabindex="0">No request yet.</pre></details>
</section>
<section id="reference"><h2>Endpoint reference</h2><p>No account or API key. Every response supports CORS with <code>Access-Control-Allow-Origin: *</code>. Set the base once in your terminal:</p>
<pre><code>export BASE_URL='${escape('https://shelfdays.nuttakulsv.workers.dev')}'</code></pre>
<p>Use your own deployment origin for local or unpublished installations. All JSON endpoints accept <code>pretty=1</code> and <code>locale=en</code>. Locales format dates and numbers; English text is not translated.</p>
<div class="table-wrap"><table><caption>Routes and copy-paste requests</caption><thead><tr><th scope="col">Endpoint</th><th scope="col">Parameters and example</th></tr></thead><tbody>${reference}</tbody></table></div>
<p><code>OPTIONS</code> on any path returns an empty 204 preflight response. Other methods on known paths return 405 with an <code>Allow</code> header. Unknown routes return JSON 404.</p>
<h3>Storage semantics</h3><dl><dt>unopened</dt><dd>Non-DOP source fields: count from the package date or after preparation, according to the food record. This label does not certify that a product is factory sealed.</dd><dt>purchase</dt><dd>DOP fields: count from the date of purchase.</dd><dt>opened</dt><dd>Count from opening.</dd><dt>thawed</dt><dd>Count from thawing.</dd><dt>cooked</dt><dd>Count from cooking.</dd></dl>
<p>Choose a condition actually listed in the food record. No fallback chooses a different date basis. Original units, tips and phrases such as “When Ripe” remain in the record. Missing endpoints of a range stay null. Weeks use 7 days, months 30 and years 365. Hour windows convert to days. Date-only calculations round fractional days down to the earlier calendar date; use the original hour guidance for timing.</p>
<h3>Date results</h3><p><code>earliest</code> and <code>latest</code> are recommended dates, not guarantees of food safety. <code>days_remaining</code> counts calendar days to the latest date. <code>fresh</code> means outside the caution window; <code>use_soon</code> means within 25% of the maximum window or 2 days; <code>past_guidance</code> means after the latest date; <code>not_recommended</code> preserves that source note; <code>unknown</code> means there is no numeric maximum. The exact latest day is use_soon. “Fresh” describes the calculation only.</p>
<p>Dates use Gregorian YYYY-MM-DD, years 0001–9999. <code>from</code> must be on or before <code>today</code>. <code>tz</code> is used only to choose the current date when <code>today</code> is omitted. Explicit dates have no daylight-saving adjustments. Formatted dates use the chosen locale and Gregorian calendar.</p>
<h3>Errors</h3><p>400: invalid input; 404: route, food or category missing; 405: unsupported method; 413: body too large; 422: ambiguous food, unavailable condition, future start or out-of-range date. Unknown fields and duplicate query parameters are rejected. Batch requests are atomic: any invalid item fails the whole request.</p>
<pre><code>{"error":{"code":"INVALID_DATE","message":"Provide a real calendar date in YYYY-MM-DD format (years 0001–9999).","field":"from"}}</code></pre>
</section>
<section><h2>Limits and fair use</h2><p>Bodies: 100 KB (102400 bytes). Batch: 1–100 items. Search: up to 100 per page; q up to 120 characters; food up to 160; locale up to 64; tz up to 100. Query values and JSON strings must have the expected types. JSON batch food IDs are strings. Use pagination and cache deterministic responses for 24 hours. Requests using the current date return <code>Cache-Control: no-store</code>. There is no application rate limit; the hosting provider's free-tier limits apply.</p></section>
<section><h2>Privacy</h2><p>The application is stateless. It sets no cookies, tracks no visitors, writes no request logs and stores no request data. Requests pass through Cloudflare, whose infrastructure may process request metadata under its own policies. No external assets or analytics load on this page.</p></section>
<section><h2>Data sources and licenses</h2><p>${fixture ? 'Current data: fictional fixture, released under the repository MIT license. It is not USDA food guidance.' : 'Current data: USDA FSIS FoodKeeper, public domain / CC0-1.0.'}</p><p>Official source: <a href="https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json">USDA FSIS FoodKeeper JSON</a>, catalogued as <a href="https://catalog.data.gov/dataset/fsis-foodkeeper-data">FSIS FoodKeeper Data on data.gov</a>. Source cooking temperatures are Fahrenheit. The API includes Celsius conversions rounded to one decimal. Storage guidance assumes the source's handling and storage conditions; it is not a universal safety test.</p><p><a href="/v1/dataset?pretty=1">Inspect provenance, dates, counts and SHA-256</a>. Source text is preserved, and missing data is not invented. The retrieval field records the import date; there is no automatic refresh. Application code: MIT.</p></section>
<footer><p>ShelfDays 1.0.0 · <a href="https://github.com/nuttakulsv/shelfdays">Source and contributions</a> · <a href="/llms.txt">Text reference</a></p></footer>
</main><script>
const form = document.getElementById('demo-form');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.getElementById('submit');
  const answer = document.getElementById('answer');
  const result = document.getElementById('result');
  const fields = new FormData(form);
  const params = new URLSearchParams({food:fields.get('food'),place:fields.get('place'),condition:fields.get('condition'),locale:fields.get('locale')});
  const from = fields.get('from');
  if (from) params.set('from', from);
  button.disabled = true;
  answer.textContent = 'Loading guidance…';
  try {
    const response = await fetch(location.origin + (from ? '/v1/use-by?' : '/v1/storage?') + params);
    const data = await response.json();
    result.textContent = JSON.stringify(data, null, 2);
    answer.textContent = response.ok ? data.sentence + (from ? ' Latest recommended date: ' + (data.latest_formatted || 'unknown') + '. Status: ' + data.status + '.' : '') : data.error.message;
  } catch {
    answer.textContent = 'The request could not be completed. Try again.';
    result.textContent = 'No response received.';
  } finally { button.disabled = false; }
});
</script></body></html>`;
}
