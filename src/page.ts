import type { Dataset } from './lib/types.ts';
import { conditionOptions, disclaimer, fixtureNotice, placeOptions } from './lib/foods.ts';
import { dateStyles } from './lib/dates.ts';
import { localeTags, numberingSystems } from './lib/catalog.ts';
import { rateLimitDescription, rateLimitPrivacy } from './lib/policy.ts';
import { openapi, origin, version } from './openapi.ts';
import { client } from './client.ts';
import { styles } from './styles.ts';

let policy: string | undefined;
export async function contentSecurityPolicy() {
  if (policy) return policy;
  const hash = async (text: string) => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return "'sha256-" + btoa(String.fromCharCode(...new Uint8Array(bytes))) + "'";
  };
  const [script, style] = await Promise.all([hash(client), hash(styles)]);
  policy = "default-src 'none'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; script-src " + script + "; style-src " + style;
  return policy;
}

const escape = (value: string) => value.replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const repo = 'https://github.com/nuttakulsv/shelfdays';
const tagline = 'Find out how long food keeps in the pantry, fridge or freezer and when to use it.';
const tabs = { storage: 'How long does it keep?', pantry: 'My fridge & pantry', cooking: 'Safe cooking temperatures', browse: 'Browse by category' };
const options = (values: readonly { value: string; label: string }[]) => values
  .map(({ value, label }) => `<option value="${escape(value)}">${escape(label)}</option>`).join('');
const simple = (values: readonly string[]) => options(values.map((value) => ({ value, label: value })));
const foodInput = (id: string, label: string) => `<div class="lookup"><label for="${id}">${label}</label>
<input id="${id}" name="food" type="search" dir="auto" required maxlength="160" placeholder="Type a food or ID" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-choices">
<div id="${id}-choices" role="listbox" aria-label="Matching foods" hidden></div></div>`;
const locationInputs = `<label>Place<select name="place">${options(placeOptions)}</select></label>
<label>Condition<select name="condition"><option value="">Best available</option>${options(conditionOptions)}</select></label>`;
const dateInput = (required: boolean) => `<label>Start date<input name="from" type="date" min="0001-01-01" max="9999-12-31" ${required ? 'required' : ''}></label>`;

const timeInputs = `<details><summary>Hourly storage</summary>
<p class="hint">Use your local time and today’s date for a live comparison. Enter the start time for the selected date. For prepared formula at room temperature, start at feeding and also enter the preparation date and time. For immediately refrigerated unused formula, start at preparation.</p>
<label>Start time (local)<input type="time" name="start_time"></label>
<label>Prepared formula only, before feeding<input type="datetime-local" name="prepared"></label></details>`;

type Parameter = { name: string; in: string; required?: boolean; description?: string; schema: { type: string; enum?: string[]; default?: unknown; minimum?: number; maximum?: number } };
function reference(spec: typeof openapi) {
  return Object.entries(spec.paths).map(([path, methods]) => {
    const post = 'post' in methods;
    const op = post ? methods.post : methods.get;
    const sample = op['x-example-path'] ?? path;
    const body = post ? methods.post.requestBody.content['application/json'].example : undefined;
    const command = `curl '${origin}${sample}'` + (body ? ` -H 'Content-Type: application/json' -d '${JSON.stringify(body)}'` : '');
    const content = op.responses['200'].content;
    const value = Object.values(content)[0].example;
    const example = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    const rows = (op.parameters as Parameter[]).map((param) => {
      const schema = param.schema;
      const type = schema.enum?.join(' / ') ?? schema.type;
      const limits = schema.minimum === undefined ? '' : ' · ' + schema.minimum + '–' + schema.maximum;
      return `<tr><th scope="row"><code>${param.name}</code></th><td>${param.in}${param.required ? ' · required' : ''}</td>
<td>${escape(type + limits)}${schema.default !== undefined ? ' · default ' + escape(String(schema.default)) : ''}<br>${escape(param.description ?? '')}</td></tr>`;
    }).join('');
    const extra = post ? `<p>${escape(methods.post.description)}</p><p>JSON body</p><pre tabindex="0" dir="ltr">${escape(JSON.stringify(spec.components.schemas.PantryRequest, null, 2))}</pre>` : '';
    const excerpt = path === '/' || path === '/openapi.json';
    return `<details class="endpoint" id="ref-${op.operationId}"><summary><span class="method">${post ? 'POST' : 'GET'}</span> <code>${path}</code> <span class="desc">${escape(op.summary)}</span></summary>
<div class="inside"><div class="scroll" tabindex="0" role="region" aria-label="Endpoint parameters"><table><thead><tr><th>Parameter</th><th>Location</th><th>Values and meaning</th></tr></thead><tbody>${rows}</tbody></table></div>${extra}
<h4>Example request</h4><pre tabindex="0" dir="ltr">${escape(command)}</pre>
<h4>Example response${excerpt ? ' (excerpt)' : ''}</h4><pre tabindex="0">${escape(example ?? 'Run the example request to view the response.')}</pre>
${post ? `<h4>Calendar download</h4><pre tabindex="0" dir="ltr">${escape(command.replace(sample, path + '?format=ics') + ' -o shelfdays.ics')}</pre><pre tabindex="0" dir="ltr">${escape(String(methods.post.responses['200'].content['text/calendar'].example ?? ''))}</pre>` : ''}
<p>Response codes · ${Object.keys(op.responses).join(' · ')}</p></div></details>`;
  }).join('');
}

export function page(data: Dataset, spec = openapi): string {
  const fixture = data.dataset.source === 'fixture';
  const categories = options(data.categories.map(({ id, name, subcategory }) => ({ value: String(id), label: name + (subcategory ? ' · ' + subcategory : '') })));
  const presets = fixture ? [
    ['Raw chicken in the fridge', 3, 'fridge', 'unopened'], ['Opened butter', 1, 'fridge', 'opened'],
    ['Test berries', 2, 'fridge', ''], ['Test soup', 5, 'freezer', ''], ['Test jam', 6, 'fridge', 'opened'],
  ] : [
    ['Raw chicken in the fridge', 113, 'fridge', 'purchase'], ['Butter from purchase', 1, 'fridge', 'purchase'],
    ['Leftover rice', 178, 'fridge', 'unopened'], ['Frozen ground beef', 43, 'freezer', 'purchase'], ['Opened ketchup', 348, 'fridge', 'opened'],
  ];
  const buttons = presets.map(([label, id, place, condition]) => {
    const food = data.foods.find((item) => item.id === id);
    if (!food) return '';
    const name = food.name + (food.subtitle ? ' (' + food.subtitle + ')' : '');
    return `<button class="chip" type="button" data-id="${id}" data-name="${escape(name)}" data-place="${place}" data-condition="${condition}">${label}</button>`;
  }).join('');
  const coverage = data.dataset.coverage;
  const source = escape(data.dataset.source);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ShelfDays · Food storage and use-by dates</title>
<meta name="description" content="${tagline}"><meta name="theme-color" content="#0e7490">
<meta property="og:title" content="ShelfDays · Food storage and use-by dates"><meta property="og:description" content="${tagline}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230e7490'/%3E%3Ctext x='7' y='25' font-family='system-ui' font-weight='700' font-size='24' fill='white'%3ES%3C/text%3E%3C/svg%3E">
<style>${styles}</style>
</head>
<body>
<a class="skip" href="#main">Skip to main content</a>
<header><div class="wrap bar"><a class="brand" href="/"><span class="mark">S</span>ShelfDays</a><span class="version">v${version}</span>
<nav aria-label="Page links"><a href="#try">Try it</a><a href="#endpoints">Endpoints</a><a href="#examples">Examples</a><a href="#limits">Limits</a><a href="#privacy">Privacy</a><a href="#sources">Sources</a><a href="${repo}">GitHub ↗</a></nav></div></header>
<main id="main" tabindex="-1" class="wrap">
<div class="intro"><h1>How long will it keep?</h1><p>${tagline}</p></div>
${fixture ? `<aside class="warning"><strong>Demo data · Fixture data only</strong><br>${fixtureNotice}</aside>` : ''}
<section id="try" class="tool" data-source="${source}" data-disclaimer="${escape(fixture ? fixtureNotice : disclaimer)}">
<noscript><p>The interactive tool needs JavaScript. Read the <a href="#endpoints">endpoint reference</a> or <a href="/v1/foods?pretty=1">browse foods as JSON</a>.</p></noscript>
<div class="tabs" role="tablist" aria-label="Tools">${Object.entries(tabs).map(([id, label]) => `<button id="tab-${id}" role="tab" aria-controls="${id}" aria-selected="${id === 'storage'}" tabindex="${id === 'storage' ? 0 : -1}">${label}</button>`).join('')}</div>
<div class="workspace">
<form id="tool" method="post" aria-label="Food guidance">
<div id="storage" role="tabpanel" aria-labelledby="tab-storage">
${foodInput('food', 'Food')}
<div class="pair">${locationInputs}</div>
<p class="hint" id="basis">Start from the date that matches your condition.</p>
<div class="pair">${dateInput(false)}<label>Today<input name="today" type="date" required min="0001-01-01" max="9999-12-31"></label></div>
${timeInputs}
</div>
<div id="pantry" role="tabpanel" aria-labelledby="tab-pantry" hidden>
<div id="rows"></div><button type="button" id="add">+ Add food</button>
<template id="row-template"><fieldset><legend>Food</legend>${foodInput('row-food', 'Food name or ID')}<div class="pair">${locationInputs}${dateInput(true)}<button type="button" class="remove">Remove</button></div>${timeInputs}</fieldset></template>
<div class="pair"><label>Today<input type="date" name="today" required min="0001-01-01" max="9999-12-31"></label>
<label>Expiring within days<input type="number" name="within" min="0" step="1" placeholder="All items"></label></div>
<p class="hint">Leave the filter blank to include overdue and undated items. Settings links exclude foods and dates.</p>
</div>
<div id="cooking" role="tabpanel" aria-labelledby="tab-cooking" hidden>${foodInput('cook-food', 'Food to cook')}<p class="hint">Select a cut or preparation to see the matching cooking instructions.</p></div>
<div id="browse" role="tabpanel" aria-labelledby="tab-browse" hidden><label>Category<select name="category">${categories}</select></label><p class="hint">Choose a food from the results to check its storage window.</p></div>
<details id="settings"><summary>Display settings <span id="current"></span></summary>
<label for="locale-filter">Filter locales</label><input id="locale-filter" type="search" placeholder="Search by language or tag">
<label for="locale">Locale</label><select id="locale" dir="auto">${simple(localeTags)}</select>
<div class="pair"><label>Date style<select id="style">${simple(dateStyles)}</select></label><label>Temperature unit<select id="unit"><option value="C">Celsius (°C)</option><option value="F">Fahrenheit (°F)</option></select></label></div>
<label for="digits-filter">Filter numbering systems</label><input id="digits-filter" type="search" placeholder="Search by code or digits">
<label for="digits">Numbering system</label><select id="digits"><option value="">Locale default</option>${simple(numberingSystems)}</select>
</details>
<p id="form-error" role="alert" aria-live="assertive" tabindex="-1" dir="auto"></p>
<div class="actions"><button class="primary" id="submit">Check storage</button><button type="button" id="share">Copy settings link</button></div>
</form>
<section class="result" id="result" dir="ltr" aria-label="Result">
<div class="credit" dir="ltr"><strong id="source">${source}</strong> · <a href="https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json">FoodKeeper source</a>
<p id="notice">${escape(fixture ? fixtureNotice : disclaimer)}</p></div>
<div id="answer" aria-live="polite"><h2>Choose a food to get started</h2><p>Pick a preset below or enter a name.</p></div>
</section>
</div>
<div id="examples"><strong>Try an example</strong>${buttons}</div>
<details id="raw" hidden><summary>Request &amp; response</summary>
<div class="inside"><div class="line"><h3>Request</h3><button data-copy="curl">Copy curl</button></div><pre dir="ltr" id="curl" tabindex="0"></pre>
<div class="line"><h3>Response</h3><button data-copy="json">Copy JSON</button></div><pre dir="ltr" id="json" tabindex="0"></pre></div></details>
<span id="feedback" role="status"></span>
</section>
<section id="endpoints"><div class="line"><h2>Endpoint reference</h2><a href="/openapi.json">OpenAPI 3.1 ↗</a></div>
<p>No key required. Use <code>${origin}</code> as the base URL. All routes support CORS and answer <code>OPTIONS</code> preflight with 204. Public references return a strong ETag. Send it in <code>If-None-Match</code> to receive 304 when unchanged. Well-formed unsupported locales fall back by removing subtags, then to English. Check <code>locale_requested</code> for changes.</p>
${reference(spec)}
<h3>Dates and storage conditions</h3>
<p>Use a food ID or an exact name with its subtitle, such as Chicken (whole). An explicit unopened storage warning takes priority during automatic selection. Otherwise we prefer a numeric maximum, then a minimum, then a note. Ties follow the order below. The response gives the chosen condition. An explicit choice is never replaced.</p>
<ul>${conditionOptions.map((item) => `<li><code>${item.value}</code> · ${item.label}</li>`).join('')}</ul>
<p>Dates use Gregorian YYYY-MM-DD. Start on or before today. A week is 7 days and the estimates use 30 days per month and 365 days per year. For hourly guidance use <code>from_datetime</code> with an offset and the live clock or <code>now_datetime</code>. Date-only input yields <code>insufficient_time_information</code>. Hourly items never get all-day reminders. Locale settings change numbers and dates. Source text stays in English.</p>
<p><code>fresh</code> means outside the caution window. <code>use_soon</code> starts within two days or the final quarter of the window, whichever is longer. <code>past_guidance</code> means the last date has passed. <code>unknown</code> has no numeric maximum. <code>not_recommended</code> reflects the source note. These labels cannot assess spoilage. All guidance is US-specific, regardless of locale. Freezer dates describe quality. Always show conditional cooking instructions with their temperatures.</p>
<h3 id="errors" tabindex="-1">Errors</h3>
<p>Each error includes <code>code</code>, <code>message</code>, <code>field</code>, <code>pointer</code> and <code>docs</code>. The pointer identifies a GET parameter or a path in the POST body such as <code>/items/0/food</code>. A missing location is null.</p>
<p>400 malformed input · 404 missing record or route · 405 unsupported method · 413 oversized URL or body · 415 unsupported content type or encoding · 422 invalid value, missing guidance or work limit · 429 rate limited · 500 internal failure. A 422 can include <code>error.candidates</code> or <code>error.available</code>. Invalid batches fail as a whole.</p>
</section>
<div class="notes"><section id="limits"><h2>Limits &amp; fair use</h2><p>${rateLimitDescription} GET /v1/health and OPTIONS are exempt. Wait 60 seconds before retrying. Bodies are limited to 100 KB (102400 bytes), URLs to 4096 characters and lists to 100 per page. Use up to 100 compact items or 32 pretty or calendar items per request. Use IDs or exact names for all but four batch rows.</p></section>
<section id="privacy"><h2>Privacy</h2><p>${rateLimitPrivacy} Only the tool tab and display settings appear in new page links. Searches, suggestions and individual lookups use API URLs. Pantry submissions use JSON bodies.</p></section></div>
<section id="sources"><h2>Sources &amp; licenses</h2>
${coverage ? `<h3>Storage coverage</h3><dl class="coverage">${placeOptions.map(({value,label}) => {
  const counts = coverage.by_place[value as keyof typeof coverage.by_place];
  return `<div><dt>${label}</dt><dd><strong>${counts.with_guidance}</strong> with guidance · ${counts.without_guidance} without</dd></div>`;
}).join('')}</dl>
<p>Written warnings count as guidance. For ${coverage.approximate_only} products, all numeric windows use months or years, so dates are approximate. See <a href="/v1/dataset">coverage by category and condition</a>.</p>` : ''}
<p><a href="https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json">USDA FSIS FoodKeeper</a> · <a href="https://catalog.data.gov/dataset/fsis-foodkeeper-data">data.gov</a> · public access, no explicit license confirmed. The bundled <a href="/v1/dataset">dataset</a> contains ${data.foods.length} foods in ${data.categories.length} categories. ${fixture ? 'Fictional demo records use MIT.' : 'Source modification field ' + escape(data.dataset.source_modified_at ?? 'unknown') + '. Imported ' + escape(data.dataset.retrieved) + '.'}</p>
<p><a href="https://ask.fsis.usda.gov/article/At-what-temperature-should-perishable-foods-be-stored">USDA storage guidance</a> recommends a fridge at or below 40 °F (about 4 °C) and a freezer at or below 0 °F (about −18 °C).</p>
<p>Check the <a href="https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts">US storage chart</a>, <a href="https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures">cooking chart</a> and <a href="https://www.cdc.gov/infant-toddler-nutrition/formula-feeding/preparation-and-storage.html">CDC formula instructions</a>. Preparation and feeding start separate clocks.</p></section>
</main>
<footer><div class="wrap"><div><a href="${repo}/blob/main/LICENSE">MIT license</a> · <a href="${repo}">Source code</a></div>
<div>More free APIs by nuttakulsv: ${['UnitPrice','FairBill','DateClear'].map((name) => `<a href="https://${name.toLowerCase()}.nuttakul-sv.workers.dev">${name}</a>`).join(' · ')}</div></div></footer>
<script>${client}</script></body></html>`;
}
