import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import examples from './fixtures/illustrations.json' with { type: 'json' };

const readme = readFileSync('README.md', 'utf8');
const paths = [...readme.matchAll(/!\[([^\]]+)\]\((docs\/images\/[^)]+\.svg)\)/g)].map(match => match[2]);

// Parse actual XML, including namespace-qualified href attributes and text split across tspans.
function parseSvg(path) {
  const xml = readFileSync(path);
  expect(xml.length).toBeLessThan(60_000);
  return JSON.parse(execFileSync('python3', ['-c', `
import json, sys, xml.etree.ElementTree as ET
root = ET.parse(sys.stdin.buffer).getroot()
svg = '{http://www.w3.org/2000/svg}'
assert root.tag == svg + 'svg' and root.get('role') == 'img'
for tag in ('title', 'desc'):
    node = root.find(svg + tag)
    assert node.text.strip() and node.get('id') in root.get('aria-labelledby').split()
for node in root.iter():
    assert node.tag.split('}')[-1].lower() not in ('script', 'foreignobject', 'metadata')
    for key, value in node.items():
        if key.split('}')[-1].lower() == 'href':
            assert value.startswith('#')
print(json.dumps({g.get('id'): [''.join(t.itertext()) for t in g.iter(svg + 'text')]
                  for g in root.iter(svg + 'g') if g.get('id')}))
`], { input: xml, encoding: 'utf8' }));
}

it('embeds accessible static SVGs with the captured US guidance', () => {
  expect(paths).toEqual(['docs/images/hero.svg', 'docs/images/how-it-works.svg']);
  for (const path of paths) expect(parseSvg(path).guidance).toContain(examples.disclaimer);
});

it('matches the butter request, selected response fields and temperature pairs', () => {
  const { butter, places } = examples;
  const hero = parseSvg(paths[0]);
  expect(hero['request-url'].join('')).toBe(butter.url);
  expect(JSON.parse(hero['response-json'].join(''))).toEqual(butter.fields);
  expect(hero.answer.join(' ')).toBe(butter.sentence);
  butter.celsius.forEach((value, i) => {
    expect(hero['temperature-labels']).toContain(value + ' / ' + places.fahrenheit[i]);
  });
});

it('follows the selected chicken record through the Japanese date estimate', () => {
  const { search, chicken } = examples;
  const steps = parseSvg(paths[1]);
  expect(steps.search).toContain(new URL(search.url).searchParams.get('q'));
  expect(steps.search).toContain(search.total + ' results');
  expect(steps.pick).toContain(search.food.name + ' (' + search.food.subtitle + ')');
  expect(steps.pick).toContain('ID ' + search.food.id);
  expect(steps.storage).toContain(chicken.from);
  expect(steps.estimate).toEqual(expect.arrayContaining([chicken.latest_formatted, chicken.status]));
  expect(steps.answer).toEqual([chicken.sentence, 'As of ' + chicken.today]);
});
