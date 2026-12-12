export const client = String.raw`
const $ = id => document.getElementById(id);
const all = (query, root = document) => [...root.querySelectorAll(query)];
const field = (root, name) => root.querySelector('[name="' + name + '"]');
const form = $('tool');
const answer = $('answer');
const panels = all('[role=tabpanel]');
const tabs = all('[role=tab]');
const query = new URLSearchParams(location.search);
const presets = all('[data-place]');
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,10);
const title = food => food.name + (food.subtitle ? ' (' + food.subtitle + ')' : '');
const el = (name, text, cls) => {
  const node = document.createElement(name);
  if (text !== undefined) {
    const isolated = document.createElement('bdi');
    isolated.dir = 'auto';
    isolated.textContent = text;
    node.append(isolated);
  }
  if (cls) node.className = cls;
  return node;
};
const button = (label, action) => {
  const node = el('button', label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
};
let mode = 'storage';
let serial = 0;
let request;
let browsePage = 1;
const panel = () => $(mode);
const number = n => new Intl.NumberFormat($('locale').value, {numberingSystem: $('digits').value || undefined, maximumFractionDigits: 4}).format(n);
const status = {insufficient_time_information:'Exact time required. A date alone cannot establish this window.', fresh:'Within guidance', use_soon:'Use soon', past_guidance:'Past guidance', unknown:'No date available', not_recommended:'Not recommended'};
const conditionNames = Object.fromEntries(all('#storage [name=condition] option').map(o => [o.value, o.text]));
const visibleFood = root => field(root, 'food');
function setFood(root, value, label) {
  const input = visibleFood(root);
  input.value = label || value || '';
  input.dataset.id = label ? value : '';
  input.dispatchEvent(new Event('close-lookup'));
  input.setAttribute('aria-expanded', 'false');
  $(input.getAttribute('aria-controls')).hidden = true;
}
function foodValue(root) {
  const input = visibleFood(root);
  return input.dataset.id || input.value.trim();
}
function choose(select, value) {
  if ([...select.options].some(o => o.value === value)) select.value = value;
}
function filterOptions(select, filter, list) {
  filter.addEventListener('input', () => {
    const current = select.value;
    const subset = list.filter(o => o.text.toLocaleLowerCase().includes(filter.value.trim().toLocaleLowerCase()));
    select.replaceChildren(...(subset.length ? subset : list));
    choose(select, current);
    sync();
    $('feedback').textContent = subset.length ? '' : 'No matching options. Showing the full list.';
  });
}
const languages = [...$('locale').options];
for (const option of languages) {
  try {
    const tag = option.value;
    const native = new Intl.DisplayNames(tag, {type:'language'}).of(new Intl.Locale(tag).baseName);
    option.text = native + ' · ' + tag;
  } catch {}
}
const preferred = navigator.languages || [navigator.language];
const match = preferred.find(tag => languages.some(o => o.value === tag)) ||
  languages.find(o => o.value.split('-')[0] === navigator.language.split('-')[0])?.value;
choose($('locale'), match || 'en');
filterOptions($('locale'), $('locale-filter'), languages);
const supported = Intl.supportedValuesOf?.('numberingSystem');
for (const option of [...$('digits').options]) {
  if (option.value && supported && !supported.includes(option.value)) option.remove();
}
const systems = [...$('digits').options];
for (const option of systems.slice(1)) {
  option.text = option.value + ' · ' + new Intl.NumberFormat('en', {numberingSystem: option.value, useGrouping:false}).format(1234567890);
}
filterOptions($('digits'), $('digits-filter'), systems);
$('style').value = 'medium';
for (const id of ['locale','style','unit','digits']) choose($(id), query.get(id));
let retryAt = 0;
function rateLimited(response) {
  if (response.status !== 429) return false;
  const header = response.headers.get('Retry-After');
  const delay = header && /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  retryAt = Math.max(retryAt, Date.now() + (Number.isFinite(delay) ? Math.max(0, delay) : 60000));
  return true;
}
function paused() {
  const seconds = Math.ceil((retryAt - Date.now()) / 1000);
  if (seconds <= 0) return false;
  $('feedback').textContent = 'Too many requests. Try again in ' + number(seconds) + ' seconds.';
  return true;
}
function lookup(input) {
  const list = $(input.getAttribute('aria-controls'));
  let timer, controller, selected = -1;
  function close() {
    clearTimeout(timer);
    controller?.abort();
    list.hidden = true;
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded','false');
    selected = -1;
  }
  input.addEventListener('close-lookup', close);
  input.addEventListener('input', () => {
    close();
    input.dataset.id = '';
    if (!input.value.trim()) return;
    timer = setTimeout(async () => {
      if (paused() || document.activeElement !== input) return;
      controller = new AbortController();
      const signal = controller.signal;
      try {
        const res = await fetch(location.origin + '/v1/suggest?' + new URLSearchParams({q:input.value.trim().slice(0,120), limit:'8'}), {signal});
        if (rateLimited(res)) { paused(); return; }
        const data = await res.json();
        if (!res.ok || signal.aborted || document.activeElement !== input) return;
        list.replaceChildren();
        for (const food of data.suggestions) {
          const option = el('div', title(food));
          option.setAttribute('role','option');
          option.id = list.id + '-' + food.id;
          option.addEventListener('mousedown', e => e.preventDefault());
          option.onclick = () => {
            input.value = title(food);
            input.dataset.id = String(food.id);
            close();
            sync();
          };
          list.append(option);
        }
        list.hidden = !list.children.length;
        input.setAttribute('aria-expanded', String(!list.hidden));
      } catch { /* A direct lookup still works without suggestions. */ }
    }, 300);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (list.hidden) return;
    if (e.key === 'Enter' && selected >= 0) {
      e.preventDefault();
      list.children[selected].click();
    }
    if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const count = list.children.length;
    selected = (selected + (e.key === 'ArrowDown' ? 1 : selected < 0 ? 0 : -1) + count) % count;
    [...list.children].forEach((node, i) => node.setAttribute('aria-selected', String(i === selected)));
    input.setAttribute('aria-activedescendant', list.children[selected].id);
    list.children[selected].scrollIntoView({ block: 'nearest' });
  });
  input.addEventListener('blur', close);
}
lookup($('food'));
lookup($('cook-food'));
function setRow(root, row) {
  setFood(root, String(row.food || ''), typeof row.label === 'string' ? row.label : '');
  choose(field(root,'place'), row.place || 'fridge');
  choose(field(root,'condition'), row.condition || '');
  field(root,'start_time').value = '';
  field(root,'prepared').value = '';
  field(root,'from').value = row.from === undefined ? today : row.from;
}
function addRow(row = {}) {
  const node = $('row-template').content.firstElementChild.cloneNode(true);
  const input = visibleFood(node);
  input.id = 'row-food-' + (++serial);
  node.querySelector('label').htmlFor = input.id;
  node.querySelector('[role=listbox]').id = input.id + '-choices';
  input.setAttribute('aria-controls', input.id + '-choices');
  $('rows').append(node);
  lookup(input);
  setRow(node, row);
  node.querySelector('.remove').onclick = () => {
    node.remove();
    rowLabels();
    sync();
    $('add').focus();
  };
  rowLabels();
  return input;
}
const rows = () => all('fieldset', $('rows'));
function rowLabels() {
  const entries = rows();
  entries.forEach((row, i) => {
    row.querySelector('legend').textContent = 'Food ' + (i + 1);
    row.querySelector('.remove').setAttribute('aria-label', 'Remove food ' + (i + 1));
    row.querySelector('.remove').disabled = entries.length === 1;
  });
  $('add').disabled = entries.length >= 100;
}
$('add').onclick = () => { addRow().focus(); sync(); };
function localTimestamp(value) {
  const date = new Date(value);
  const offset = -date.getTimezoneOffset();
  const local = new Date(date.getTime() + offset * 60000);
  if (!Number.isFinite(offset) || local.toISOString().slice(0,16) !== value) {
    throw new Error('Choose a valid date and time in your local time zone.');
  }
  const two = n => String(n).padStart(2,'0');
  return value + ':00' + (offset < 0 ? '-' : '+') + two(Math.floor(Math.abs(offset) / 60)) + ':' + two(Math.abs(offset) % 60);
}
const rowData = root => {
  const result = {food:foodValue(root), place:field(root,'place').value, from:field(root,'from').value};
  if (field(root,'condition').value) result.condition = field(root,'condition').value;
  const start = field(root,'start_time').value;
  const prepared = field(root,'prepared').value;
  if (start) result.from_datetime = localTimestamp(result.from + 'T' + start);
  if (prepared) result.prepared_datetime = localTimestamp(prepared);
  return result;
};
function settingsQuery() {
  const params = new URLSearchParams({mode});
  for (const id of ['locale','style','unit','digits']) if ($(id).value) params.set(id, $(id).value);
  return '?' + params;
}
function clearError() {
  $('form-error').textContent = '';
  for (const input of all('[aria-invalid=true]', form)) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
}
function reportError(message, input) {
  clearError();
  const error = $('form-error');
  error.textContent = message;
  if (input) {
    const details = input.closest('details');
    if (details) details.open = true;
    input.setAttribute('aria-invalid','true');
    input.setAttribute('aria-describedby','form-error');
  }
  (input || error).focus();
}
function sync() {
  clearError();
  const script = new Intl.Locale($('locale').value).maximize().script;
  $('result').dir = ['Arab','Hebr','Thaa','Nkoo','Adlm','Syrc'].includes(script) ? 'rtl' : 'ltr';
  const search = settingsQuery();
  $('current').textContent = $('locale').value + ' · °' + $('unit').value;
  if (mode === 'storage') {
    const basis = field(panel(),'condition').value;
    $('basis').textContent = basis ? conditionNames[basis] + '. Leave the start date blank for duration only.' :
      'We’ll show which date to count from. Leave the start date blank for duration only.';
  }
  const anchor = /^#(?:main|try|examples|endpoints|errors|limits|privacy|sources|ref-[A-Za-z]+)$/.test(location.hash) ? location.hash : '';
  if (location.search !== search || location.hash !== anchor) history.replaceState(null, '', search + anchor);
  request?.abort();
  $('raw').hidden = true;
  answer.replaceChildren(el('h2','Ready to check'), el('p','Submit the form to update your result.'));
  $('feedback').textContent = '';
}
function activate(id) {
  request?.abort();
  mode = id;
  tabs.forEach(tab => {
    const active = tab.getAttribute('aria-controls') === id;
    tab.setAttribute('aria-selected',String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  panels.forEach(node => node.hidden = node.id !== id);
  $('submit').textContent = {storage:'Check storage',pantry:'Sort by use-by date',cooking:'Check temperatures',browse:'Show foods'}[mode];
  $('raw').hidden = true;
  $('answer').replaceChildren(el('h2', $('submit').textContent),el('p','Use the form to see the result here.'));
  sync();
}
tabs.forEach((tab, i) => {
  tab.onclick = () => {
    activate(tab.getAttribute('aria-controls'));
    if (mode === 'browse' || mode === 'cooking' || (mode === 'storage' && foodValue(panel()))) submit();
  };
  tab.onkeydown = e => {
    const index = {ArrowRight:(i+1)%4,ArrowLeft:(i+3)%4,Home:0,End:3}[e.key];
    if (index === undefined) return;
    e.preventDefault();
    tabs[index].focus();
    tabs[index].click();
  };
});
const presetRow = preset => preset ? {food:preset.dataset.id, label:preset.dataset.name, place:preset.dataset.place, condition:preset.dataset.condition, from:today} : {};
presets.forEach(preset => preset.onclick = () => {
  setRow($('storage'),presetRow(preset));
  field($('storage'),'today').value = today;
  activate('storage');
  submit();
});
const start = presetRow(presets[0]);
setRow($('storage'),start);
setFood($('cooking'),start.food,start.label);
for (const id of ['storage','pantry']) field($(id),'today').value = today;
const initial = panels.find(node => node.id === query.get('mode'))?.id || 'storage';
addRow(start);
if (presets[2]) addRow(presetRow(presets[2]));
form.addEventListener('input', sync);
form.addEventListener('change', e => {
  if (e.target.name === 'category') { browsePage = 1; submit(); }
  else sync();
});
form.noValidate = true;
form.onsubmit = e => { e.preventDefault(); submit(); };
function build() {
  const params = new URLSearchParams({ locale:$('locale').value });
  if ($('digits').value) params.set('numbering_system', $('digits').value);
  if (mode === 'browse') {
    params.set('limit','12');
    params.set('page',String(browsePage));
    return {path:'/v1/categories/' + field(panel(),'category').value + '/foods?' + params};
  }
  params.set('temp_unit',$('unit').value);
  if (mode === 'cooking') {
    params.set('food', foodValue(panel()));
    return {path:'/v1/cooking?' + params};
  }
  params.set('date_style',$('style').value);
  const reference = field(panel(),'today').value;
  const clock = timed => timed && reference === today
    ? {tz:Intl.DateTimeFormat().resolvedOptions().timeZone} : {today:reference};
  if (mode === 'pantry') {
    const items = rows().map(rowData);
    const body = {items,...clock(items.some(item => item.from_datetime))};
    const within = field(panel(),'within').value;
    if (within !== '') body.expiring_within_days = Number(within);
    return {path:'/v1/pantry?' + params,body};
  }
  const row = rowData(panel());
  for (const [key,value] of Object.entries(row)) if (value) params.set(key,value);
  if (row.from) for (const [key,value] of Object.entries(clock(row.from_datetime))) params.set(key,value);
  return {path:(row.from ? '/v1/use-by?' : '/v1/storage?') + params};
}

function metric(label,value) {
  const node = el('div', undefined, 'metric');
  node.append(el('small',label),el('strong',value));
  return node;
}
function pair(a,b) {
  const node = el('div',undefined,'pair');
  node.append(a,b);
  return node;
}
function credit(data) {
  $('source').textContent = data.source?.name || $('try').dataset.source;
  $('notice').textContent = data.disclaimer || $('try').dataset.disclaimer;
}
function showError(error) {
  const parts = error.field?.split('.') || [];
  const index = parts[0] === 'items' && parts.length > 1 ? Number(parts[1]) : null;
  const root = index === null ? panel() : rows()[index];
  const key = parts.at(-1);
  const alias = {from_datetime:'start_time',prepared_datetime:'prepared',expiring_within_days:'within'};
  const control = root && key && (field(root,alias[key] || key) || $(key));
  reportError((index === null ? '' : 'Food ' + number(index + 1) + '. ') + error.message, control);
  answer.replaceChildren(el('h2',error.available || error.candidates ? 'Choose an alternative' : 'Check the form'));
  if (!root) return;
  for (const food of error.candidates || []) {
    answer.append(button(title(food), () => { setFood(root,String(food.id),title(food)); submit(); }));
  }
  if (error.available) {
    const hint = el('p','Available guidance for ');
    hint.append(el('strong',visibleFood(root).value), '. Use the date that matches your choice.');
    answer.append(hint);
    for (const [place, conditions] of Object.entries(error.available)) {
      for (const condition of conditions) {
        answer.append(button(place + ' · ' + conditionNames[condition], () => {
          field(root,'place').value = place;
          field(root,'condition').value = condition;
          field(root,'from').value = '';
          field(root,'start_time').value = '';
          field(root,'prepared').value = '';
          sync();
          if (mode === 'storage') submit();
          else { field(root,'from').focus(); $('feedback').textContent = 'Enter the date for the new condition.'; }
        }));
      }
    }
  }
}
const degrees = (c, f, unit) => {
  const format = value => typeof value === 'number' ? number(value) : String(value).split(/[-–]/).map(n => number(Number(n))).join('–');
  if (c === null) return f || 'No setting listed';
  const values = [format(c) + ' °C', format(f) + ' °F'];
  return (unit === 'F' ? values.reverse() : values).join(' / ');
};
function localDeadline(instant) {
  return new Intl.DateTimeFormat($('locale').value, {numberingSystem: $('digits').value || undefined,
    dateStyle: $('style').value, timeStyle: 'short', calendar: 'gregory'}).format(new Date(instant));
}
function guidanceLabel(data) {
  if (data.not_recommended) return el('strong','Not recommended','signal not_recommended');
  if (data.requires_time) return el('strong','Hourly limit · exact time required','signal hourly');
  if (data.date_precision === 'approximate') return el('strong','Estimated dates','signal');
  return el('strong',data.date_precision === 'day' ? 'Calendar days' : 'Written guidance','signal');
}
function renderStorage(data) {
  answer.append(guidanceLabel(data));
  answer.append(el('div',title(data.food) + ' · ' + data.place,'eyebrow'),el('h2',data.sentence));
  const w = data.window;
  if (data.requires_time) {
    answer.append(el('strong',status[data.status] || status.insufficient_time_information,data.status));
    if (data.latest_datetime) answer.append(metric('Local deadline',localDeadline(data.latest_datetime)));
    answer.append(el('p','Use Hourly storage for a live comparison. Hourly windows have no all-day reminder.'));
  } else if (data.from && !data.not_recommended) {
    if (data.date_precision === 'approximate') answer.append(el('p','Estimated dates use 30 days per month and 365 per year.'));
    answer.append(pair(metric('Earliest',data.earliest_formatted || 'Unknown'),metric('Latest',data.latest_formatted || 'Unknown')));
    const days = data.days_remaining;
    const suffix = days === null ? '' : days === 0 ? ' · Today' : ' · ' + number(Math.abs(days)) + (Math.abs(days) === 1 ? ' day' : ' days') + (days < 0 ? ' past' : ' left');
    answer.append(el('strong',status[data.status] + suffix,data.status));
  }
  const ranges = ['days','weeks','months'].map(unit => {
    const lo = w['min_' + unit], hi = w['max_' + unit];
    if (lo === null && hi === null) return '';
    return (lo === hi ? number(lo) : lo === null ? '≤ ' + number(hi) : hi === null ? '≥ ' + number(lo) : number(lo) + '–' + number(hi)) + ' ' + unit;
  }).filter(Boolean);
  if (!data.requires_time && ranges.length) answer.append(el('small','Approx. ' + ranges.join(' · ')));
  if (data.condition_auto) answer.append(el('p','Selected automatically · ' + conditionNames[data.condition]));
  if (w.tips && !data.sentence.includes(w.tips)) answer.append(el('p',w.tips));
  const ref = data[data.place + '_temp'];
  if (ref) answer.append(el('small','USDA · ' + degrees(ref.c,ref.f,data.temp_unit) + ' or below'));
}
function renderCooking(data) {
  answer.append(el('div',title(data.food),'eyebrow'));
  const tip = data.tips.find(t => t.min_temperature_f !== null);
  answer.append(el('h2',tip?.conditional ? 'Reheating temperature depends on packaging' : tip ? degrees(tip.min_temperature_c,tip.min_temperature_f,data.temp_unit) + ' minimum internal temperature' : 'No minimum temperature listed'));
  for (const t of data.tips) {
    if (t.conditional) answer.append(el('strong',t.temperature_formatted));
    else if (t !== tip && t.min_temperature_f !== null) answer.append(el('strong',degrees(t.min_temperature_c,t.min_temperature_f,data.temp_unit)));
    if (t.rest_time !== null) answer.append(el('strong','Rest for ' + number(t.rest_time) + ' ' + (t.rest_time_unit || '')));
    if (t.text) answer.append(el('p',t.text));
  }
  if (data.methods.length) answer.append(el('h3','Cooking methods'));
  for (const method of data.methods) {
    const node = el('div',undefined,'record');
    node.append(el('strong',method.method || 'Cooking method'));
    const size = [method.measure_from,method.measure_to].filter(v => v !== null).map(v => typeof v === 'number' ? number(v) : v);
    if (size.length) node.append(el('p',size.join('–') + ' ' + (method.size_unit || '')));
    const timing = [method.timing_from,method.timing_to].filter(v => v !== null).map(v => typeof v === 'number' ? number(v) : v);
    if (method.cooking_temperature_f !== null) node.append(el('p','Setting · ' + degrees(method.cooking_temperature_c,method.cooking_temperature_f,data.temp_unit)));
    if (timing.length) node.append(el('p', timing.join('–') + ' ' + (method.timing_unit || '') + (method.timing_per ? ' per ' + method.timing_per : '')));
    answer.append(node);
  }
}
function renderBrowse(data) {
  answer.append(el('h2',number(data.total) + ' foods'));
  for (const food of data.foods) {
    answer.append(button(title(food), () => {
      setRow($('storage'), {food:String(food.id),label:title(food),place:food.places.includes('fridge') ? 'fridge' : food.places[0]});
      field($('storage'),'today').value = today;
      activate('storage');
      submit();
      $('food').focus();
    }));
  }
  const prev = button('Previous', () => { browsePage--; submit(); });
  const next = button('Next', () => { browsePage++; submit(); });
  prev.disabled = browsePage === 1;
  next.disabled = browsePage * data.limit >= data.total;
  if (!prev.disabled || !next.disabled) answer.append(pair(prev,next));
}
const post = body => ({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
function renderPantry(data, path, body) {
  answer.append(el('h2',data.items.length ? 'Eat first' : 'No items in this window'));
  answer.append(el('p',Object.entries(data.counts).filter(([,n]) => n).map(([s,n]) => status[s] + ' ' + number(n)).join(' · ')));
  for (const entry of data.eat_first) {
    const item = data.items.find(row => row.index === entry.index);
    const node = el('div',undefined,'record');
    node.append(guidanceLabel(item),el('strong',title(item.food)),el('small',item.place + ' · ' + conditionNames[item.condition]),
      el('strong',status[item.status] + (item.latest_formatted ? (item.date_precision === 'approximate' ? ' · Estimated ' : ' · ') + item.latest_formatted : ''),item.status));
    if (item.latest_datetime) node.append(metric('Local deadline',localDeadline(item.latest_datetime)));
    node.append(el('p',item.sentence));
    answer.append(node);
  }
  const dated = data.items.filter(item => item.latest && item.status !== 'not_recommended');
  if (dated.length !== data.items.length) answer.append(el('small','Only items with recommended dates appear in the calendar.'));
  if (body.items.length > 32) {
    answer.append(el('p','Download calendar reminders in batches of up to 32 items.'));
    return;
  }
  if (dated.length) answer.append(button('Download .ics', async () => {
    try {
      if (paused()) return;
      const response = await fetch(location.origin + path + '&format=ics',post(body));
      if (rateLimited(response)) { paused(); return; }
      if (!response.ok) throw new Error((await response.json()).error.message);
      const link = el('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = 'shelfdays.ics';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (error) { $('feedback').textContent = error.message; }
  }));
}
function quote(value) { return "'" + value.replace(/'/g, "'\\''") + "'"; }
async function submit() {
  sync();
  if (paused()) return;
  for (const control of all('input,select',panel())) {
    if (!control.checkValidity()) { reportError(control.validationMessage, control); return; }
  }
  request?.abort();
  const controller = new AbortController();
  request = controller;
  let submission;
  try { submission = build(); }
  catch (error) { reportError(error.message); return; }
  const {path,body} = submission;
  $('curl').textContent = 'curl ' + quote(location.origin + path) + (body ? " -H 'Content-Type: application/json' -d " + quote(JSON.stringify(body)) : '');
  $('raw').hidden = true;
  answer.replaceChildren(el('p','Checking FoodKeeper…'));
  try {
    const response = await fetch(location.origin + path, {...(body ? post(body) : {}), signal:controller.signal});
    rateLimited(response);
    const data = await response.json();
    if (controller.signal.aborted) return;
    $('json').textContent = JSON.stringify(data,null,2);
    $('raw').hidden = false;
    credit(data);
    answer.replaceChildren();
    if (!response.ok) showError(data.error);
    else if (mode === 'storage') renderStorage(data);
    else if (mode === 'pantry') renderPantry(data,path,body);
    else if (mode === 'cooking') renderCooking(data);
    else renderBrowse(data);
  } catch (error) {
    if (!controller.signal.aborted) { answer.replaceChildren(); reportError('Unable to load the answer. Please try again.'); }
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    $('feedback').textContent = 'Copied to clipboard.';
  } catch { $('feedback').textContent = 'Clipboard access unavailable. Select the text and copy it manually.'; }
}
$('share').onclick = () => { copy(location.origin + location.pathname + settingsQuery()); };
all('[data-copy]').forEach(node => node.onclick = () => copy($(node.dataset.copy).textContent));
activate(initial);
if (initial === 'browse' || initial === 'pantry' || foodValue(panel())) submit();
`;
