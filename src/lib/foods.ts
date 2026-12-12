import { conditions } from './types.ts';
import type { Condition, Dataset, Food, Place, StorageWindow } from './types.ts';
import { ApiError } from './validation.ts';

export const disclaimer = 'US guidance from USDA FoodKeeper. Follow your local food safety authority. When in doubt, throw it out.';
export const fixtureNotice = 'Fictional test data. Do not use for food decisions.';
export function attribution(data: Dataset) {
  return {
    jurisdiction: 'US', guidance_region: 'US', safety_guaranteed: false,
    source: {
      name: data.dataset.source, url: data.dataset.url, license: data.dataset.license,
      ...(data.dataset.source === 'fixture' ? { notice: fixtureNotice } : {}),
    },
    disclaimer: data.dataset.source === 'fixture' ? fixtureNotice : disclaimer,
  };
}

export { fold, search, resolveFood } from './search.ts';

export const placeOptions = [
  { value: 'pantry', label: 'Pantry' }, { value: 'fridge', label: 'Fridge' }, { value: 'freezer', label: 'Freezer' },
];

export function available(food: Food) {
  return {
    pantry: Object.keys(food.storage.pantry ?? {}),
    fridge: Object.keys(food.storage.fridge ?? {}),
    freezer: Object.keys(food.storage.freezer ?? {}),
  };
}

export function chooseCondition(food: Food, place: Place, requested?: Condition): Condition {
  if (requested) return requested;
  const windows = food.storage[place];
  const valid = conditions.filter((key) => windows?.[key]);
  // A numeric purchase window must not hide a warning for the same storage place.
  const caution = valid.find((key) => key === 'unopened' && discouraged(place, windows![key]!));
  return caution ?? valid.find((key) => windows?.[key]?.max_days != null)
    ?? valid.find((key) => windows?.[key]?.min_days != null)
    ?? valid[0] ?? 'unopened';
}

export type TempUnit = 'C' | 'F';
export function references(locale: string, unit: TempUnit, number = new Intl.NumberFormat(locale)) {
  const reference = (c: number, f: number) => ({
    c, f, formatted: number.format(unit === 'C' ? c : f) + ' °' + unit,
  });
  return {
    fridge_temp: reference(4, 40), freezer_temp: reference(-18, 0),
    temperature_guidance: 'USDA recommends storing perishables at or below these temperatures. Celsius values are rounded.',
    temp_unit: unit,
  };
}

function discouraged(place: Place, window: StorageWindow) {
  // Only explicit storage instructions count. A warning about thawing is a different rule.
  const tip = window.tips ?? '';
  return /not\s+recommended/i.test(window.note ?? '')
    || (place === 'fridge' && /^Refrigeration not recommended(?:\.| - |$)/i.test(tip))
    || (place === 'freezer' && /^Freezing not recommended(?:\.| - |$)/i.test(tip));
}

function guidance(food: Food, place: Place, condition: Condition, window: StorageWindow) {
  const formula = food.name.toLowerCase() === 'formula' && food.subtitle?.toLowerCase() === 'prepared' && condition === 'opened';
  const timed = /^hours?$/i.test(window.unit ?? '') || formula;
  const approximate = /^(months?|years?)$/i.test(window.unit ?? '');
  const warnings: string[] = [];
  if (place === 'freezer') warnings.push('Freezer windows describe quality during continuous storage at 0 °F (−18 °C) or below.');
  if (formula) warnings.push('CDC guidance for prepared formula uses separate clocks. At room temperature use within two hours of preparation and one hour of starting a feed, whichever comes first. Discard leftovers after feeding. Only unused formula refrigerated immediately has a 24-hour window from preparation.');
  if (food.name.toLowerCase() === 'cooked rice') warnings.push('This is US guidance for cooked rice. Local recommendations may be shorter.');
  if (window.tips) warnings.push(window.tips);
  for (const [other, rule] of Object.entries(food.storage[place] ?? {})) {
    if (other !== condition && discouraged(place, rule)) warnings.push(labels[other as Condition] + ' — ' + (rule.note ?? rule.tips));
  }
  return {
    guidance_kind: place === 'freezer' ? 'quality' : 'storage',
    date_precision: timed ? 'hour' : window.max_days === null && window.min_days === null ? 'unknown' : approximate ? 'approximate' : 'day',
    guidance_precision: timed ? 'hour' : 'day', requires_time: timed,
    time_basis: formula ? (place === 'fridge' ? 'immediate_refrigeration_at_preparation' : 'feeding_started') : window.basis,
    not_recommended: discouraged(place, window), warnings,
  };
}

function durations(window: StorageWindow) {
  const convert = (value: number | null, divisor: number) =>
    value === null ? null : Number((value / divisor).toFixed(4));
  return {
    ...window, min_weeks: convert(window.min_days, 7), max_weeks: convert(window.max_days, 7),
    min_months: convert(window.min_days, 30), max_months: convert(window.max_days, 30),
  };
}

export function summary(food: Food) {
  return { id: food.id, name: food.name, subtitle: food.subtitle, category: food.category, places: Object.keys(food.storage) };
}

export function selectWindow(food: Food, place: Place, condition: Condition): StorageWindow {
  const window = food.storage[place]?.[condition];
  if (!window) throw new ApiError(422, 'STORAGE_UNAVAILABLE', 'No guidance exists for this place and condition. Choose one of the available options.', 'condition', { available: available(food) });
  return window;
}

const labels: Record<Condition, string> = {
  unopened: 'From the package date or after preparation', purchase: 'From purchase', opened: 'After opening',
  thawed: 'After thawing', cooked: 'After cooking',
};
export const conditionOptions = conditions.map((value) => ({ value, label: labels[value] }));

export function storageAnswer(food: Food, place: Place, requested: Condition | undefined, locale: string, tempUnit: TempUnit = 'C', number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 })) {
  const condition = chooseCondition(food, place, requested);
  const source = selectWindow(food, place, condition);
  const context = guidance(food, place, condition, source);
  const window = { ...durations(source), ...context };
  let duration: string | null = null;
  const { min, max, unit } = window;
  if (unit && (min !== null || max !== null) && (window.min_days !== null || window.max_days !== null)) {
    const range = min !== null && max !== null
      ? min === max ? number.format(min) : `${number.format(min)}–${number.format(max)}`
      : min !== null ? `at least ${number.format(min)}` : `up to ${number.format(max!)}`;
    const singular = (max ?? min) === 1 && (min === null || min === 1);
    duration = `${range} ${singular ? unit.toLowerCase().replace(/s$/, '') : unit.toLowerCase()}`;
  }
  const location = place === 'pantry' ? 'the pantry' : `the ${place}`;
  const start = context.time_basis === 'feeding_started' ? 'From the start of feeding'
    : context.time_basis === 'immediate_refrigeration_at_preparation' ? 'From preparation if refrigerated immediately and unused'
    : labels[condition];
  const statement = duration
    ? start + ', ' + food.name + (place === 'freezer' ? ' has a quality window of ' : ' keeps ') + duration + ' in ' + location + '.'
    : start + ', ' + food.name + ' in ' + location + ' — ' + (window.note ?? window.tips ?? 'No numeric storage window is available.');
  const sentence = [statement, ...context.warnings.filter((text) => !statement.includes(text))].join(' ');
  return { ...context, food: summary(food), place, condition, condition_auto: requested === undefined, window, sentence, locale, ...references(locale, tempUnit, number) };
}

export function fahrenheitToCelsius(value: number): number {
  return Number(((value - 32) * 5 / 9).toFixed(1));
}
export function cookingAnswer(food: Food, tempUnit: 'C' | 'F', locale: string) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const temperature = (f: number | string | null) => {
    const range = typeof f === 'string' ? /^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/.exec(f) : null;
    if (range) {
      const fahrenheit = range.slice(1).map(Number);
      const celsius = fahrenheit.map(fahrenheitToCelsius);
      const values = tempUnit === 'C' ? celsius : fahrenheit;
      return { c: celsius.join('–'), formatted: values.map((v) => number.format(v)).join('–') + ' °' + tempUnit };
    }
    const c = typeof f === 'number' ? fahrenheitToCelsius(f) : null;
    const selected = tempUnit === 'C' ? c : typeof f === 'number' ? f : null;
    return { c, formatted: selected === null ? null : `${number.format(selected)} °${tempUnit}` };
  };
  return {
    food: summary(food), ...references(locale, tempUnit), locale,
    tips: food.cooking.tips.map((tip) => {
      const t = temperature(tip.min_temperature_f);
      const ham = tip.min_temperature_f === 140 && /USDA-inspected plants.*165/i.test(tip.text ?? '');
      const applies = ham ? 'Reheating cooked ham packaged in a USDA-inspected plant' : null;
      const alternatives = ham ? [{
        applies_when: 'Reheating all other cooked ham', min_temperature_f: 165,
        min_temperature_c: fahrenheitToCelsius(165), temperature_formatted: temperature(165).formatted,
      }] : [];
      return {
        ...tip, min_temperature_c: t.c,
        temperature_formatted: ham ? applies + ' — ' + t.formatted + '. Other cooked ham — ' + alternatives[0].temperature_formatted : t.formatted,
        conditional: ham, applies_when: applies, alternatives,
        rest_required: tip.rest_time === null ? null : tip.rest_time > 0,
        measurement_location: tip.text?.match(/internal temperature in the ([^.]+)/i)?.[1] ?? null,
        instruction_required: Boolean(tip.text || tip.rest_time),
      };
    }),
    methods: food.cooking.methods.map((method) => {
      const t = temperature(method.cooking_temperature_f);
      return { ...method, cooking_temperature_c: t.c, temperature_formatted: t.formatted };
    }),
  };
}

export function card(food: Food, locale: string, unit: TempUnit) {
  const { tips, methods, food: _summary, locale: _locale, ...temps } = cookingAnswer(food, unit, locale);
  const storage = Object.fromEntries(Object.entries(food.storage).map(([place, windows]) => [
    place, Object.fromEntries(Object.entries(windows).map(([condition, window]) => [condition, { ...durations(window), ...guidance(food, place as Place, condition as Condition, window) }])),
  ]));
  return { ...food, storage, cooking: { tips, methods }, ...temps };
}
