import { afterEach, describe, expect, it, vi } from 'vitest';
import { app, data } from './helpers.ts';
import { client } from '../src/client.ts';
import { createApp } from '../src/app.ts';

describe('accessible public documentation', () => {
  it('provides keyboard landmarks, a live error destination and small-screen styles', async () => {
    const html = await (await app.request('/')).text();
    const markup = html.split('<script>')[0];
    expect(markup).toContain('class="skip" href="#main"');
    expect(markup).toContain('<main id="main" tabindex="-1"');
    expect(markup).toContain('<nav aria-label=');
    expect(markup).toContain('<footer>');
    expect(markup).toContain('id="errors"');
    expect(markup).toContain('id="answer" aria-live="polite"');
    expect(markup).toContain('id="form-error" role="alert" aria-live="assertive"');
    expect(markup).toContain('id="result" dir="ltr"');
    expect(markup).toContain('name="food" type="search" dir="auto"');
    expect(markup).toContain(':focus-visible');
    expect(markup).toContain('min-height:24px');
    expect(markup).toContain('prefers-reduced-motion:reduce');
    expect(markup).toContain('@media(max-width:440px)');
    expect(markup).toContain('table-layout:fixed');
    expect(markup).toContain('overflow-wrap:anywhere');
    expect(markup).toContain('Storage coverage');
    expect(markup).toContain('Fictional test data.');
    expect(client).toContain("document.createElement('bdi')");
    expect(client).toContain("isolated.dir = 'auto'");
    expect(client).toContain("input.setAttribute('aria-describedby','form-error')");
    expect(client).toContain("input.setAttribute('aria-invalid','true')");
    expect(client).toContain('ArrowLeft');
    expect(client).toContain('ArrowRight');
    expect(client).toContain('Home:0,End:3');
    for (const match of markup.matchAll(/<(?:select|input)\b[^>]*>/g)) {
      const id = match[0].match(/\bid="([^"]+)"/)?.[1];
      const before = markup.slice(0, match.index);
      const wrapped = before.lastIndexOf('<label') > before.lastIndexOf('</label>');
      expect(wrapped || (!!id && markup.includes('for="' + id + '"')), match[0]).toBe(true);
    }
  });
  it('maintains AA contrast on the page, cards and result background in both themes', async () => {
    const html = await (await app.request('/')).text();
    const palette = {};
    const luminance = value => {
      const hex = value.length === 3 ? [...value].map(ch => ch + ch).join('') : value;
      const rgb = hex.match(/../g).map(channel => parseInt(channel,16) / 255);
      return rgb.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        .reduce((total, v, index) => total + v * [.2126,.7152,.0722][index], .05);
    };
    const themes = [...html.matchAll(/:root\{([^}]+)\}/g)];
    expect(themes).toHaveLength(2);
    for (const theme of themes) {
      for (const [, name, hex] of theme[1].matchAll(/--(\w+):#(\w+)/g)) palette[name] = luminance(hex);
      expect(luminance('fff') / palette.brand).toBeGreaterThanOrEqual(4.5);
      for (const bg of ['paper','wash','bg']) {
        for (const fg of ['ink','muted','link','warn','bad','good','edge']) {
          const ratio = palette[fg] / palette[bg];
          expect(Math.max(ratio, 1/ratio), fg + ' on ' + bg).toBeGreaterThanOrEqual(fg === 'edge' ? 3 : 4.5);
        }
      }
    }
  });
  it.each(['ar-EG','fa-IR','ur-PK','he-IL','en-GB','th-TH'])('sets the result direction for %s', tag => {
    const result = {};
    const code = client.slice(client.indexOf('  const script = new Intl.Locale'), client.indexOf('  const search = settingsQuery()'));
    new Function('$',code)(id => id === 'locale' ? { value: tag } : result);
    expect(result.dir).toBe(/^(ar|fa|ur|he)-/.test(tag) ? 'rtl' : 'ltr');
  });
  it('advises readers on all food answers and distinguishes urgent windows without color', async () => {
    const url = 'https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json';
    const testApp = createApp({ ...data, dataset: { ...data.dataset, source: 'USDA FSIS FoodKeeper', url } });
    const html = await (await testApp.request('/')).text();
    expect(html).toContain('href="' + url + '"');
    expect(html).toContain('Follow your local food safety authority.');
    expect(html).toContain('Hourly limit');
    expect(html).toContain('signal not_recommended');
    for (const path of ['/v1/storage?food=1&place=fridge','/v1/cooking?food=3','/v1/foods/1','/v1/dataset']) {
      const body = await (await testApp.request(path)).json();
      expect(body.disclaimer).toContain('US guidance');
      expect(body.disclaimer).toContain('Follow your local food safety authority.');
      expect(body.disclaimer).toContain('When in doubt, throw it out.');
      expect(body.source.url ?? body.url).toBe(url);
    }
  });
});

describe('autocomplete timing', () => {
  afterEach(() => vi.useRealTimers());
  it('debounces, drops stale responses and shares the Retry-After pause across fields', async () => {
    vi.useFakeTimers();
    const doc = { activeElement: null };
    const list = { hidden: true, replaceChildren: vi.fn(), children: [] };
    const feedback = {};
    const lookupCode = client.slice(client.indexOf('let retryAt'),client.indexOf("lookup($('food'))"));
    const init = new Function('document','location','fetch','$','number', lookupCode + '\nreturn lookup;');
    let finish;
    const first = new Promise(resolve => { finish = resolve; });
    const fetch = vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce(
      new Response('{}', { status: 429, headers: { 'Retry-After': '3' } }),
    ).mockResolvedValue(new Response('{"suggestions":[]}'));
    const lookup = init(doc, {origin:'https://example.org'}, fetch, id => id === 'feedback' ? feedback : list, String);
    function field() {
      const events = {};
      const input = { dataset: {}, getAttribute: () => 'choices', setAttribute() {}, removeAttribute() {},
        addEventListener: (event, handler) => { events[event] = handler; } };
      lookup(input);
      return value => { doc.activeElement = input; input.value = value; events.input(); };
    }
    const food = field();
    const pantry = field();
    food('c');
    await vi.advanceTimersByTimeAsync(150);
    food('ch');
    await vi.advanceTimersByTimeAsync(299);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledOnce();
    food('chi');
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    finish(new Response('{"suggestions":[]}'));
    await vi.advanceTimersByTimeAsync(300);
    expect(list.replaceChildren).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(feedback.textContent).toContain('3 seconds');
    pantry('b');
    await vi.advanceTimersByTimeAsync(2700);
    expect(fetch).toHaveBeenCalledTimes(2);
    pantry('bu');
    await vi.advanceTimersByTimeAsync(300);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(list.replaceChildren).toHaveBeenCalledOnce();
  });
});
