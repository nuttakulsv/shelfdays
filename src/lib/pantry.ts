import { eatFirst, type useBy } from './dates.ts';

export type PantryItem = ReturnType<typeof useBy> & { index: number; disclaimer: string; source: { name: string; url?: string | null } };

export function organize<T extends PantryItem>(input: T[], within?: number) {
  const items = within === undefined ? input : input.filter(({ days_remaining: days }) =>
    days !== null && days >= 0 && days <= within);
  const counts = { fresh: 0, use_soon: 0, past_guidance: 0, not_recommended: 0, unknown: 0, insufficient_time_information: 0 };
  for (const item of items) counts[item.status]++;
  const sorted = eatFirst(items);
  const by_place = { pantry: [] as number[], fridge: [] as number[], freezer: [] as number[] };
  const byIndex = new Map(items.map((item) => [item.index, item]));
  for (const { index } of sorted) by_place[byIndex.get(index)!.place].push(index);
  return { items, eat_first: sorted, by_place, counts, expiring_within_days: within ?? null };
}

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[;,]/g, '\\$&');
}

// iCalendar folds at 75 octets, including the continuation space.
function foldLine(line: string) {
  let size = 0;
  let result = '';
  for (const char of line) {
    const code = char.codePointAt(0)!;
    const length = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (size + length > 75) {
      result += '\r\n ';
      size = 1;
    }
    size += length;
    result += char;
  }
  return result;
}

export function calendar(items: PantryItem[], now: Date) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ShelfDays//Food reminders//EN', 'CALSCALE:GREGORIAN'];
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (const item of items) {
    if (item.requires_time || !item.latest || item.status === 'not_recommended') continue;
    const title = escapeText(item.food.name + (item.food.subtitle ? ' (' + item.food.subtitle + ')' : ''));
    const context = item.date_precision === 'approximate'
      ? 'US guidance. Estimated date using 30 days per month and 365 per year.'
      : 'US storage guidance.';
    lines.push('BEGIN:VEVENT',
      'UID:' + [item.food.id, item.place, item.condition, item.from, item.index].join('-') + '@shelfdays.nuttakul-sv.workers.dev',
      'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + item.latest.replace(/-/g, ''), 'DURATION:P1D',
      'SUMMARY:Storage guidance — ' + title, 'TRANSP:TRANSPARENT',
      'DESCRIPTION:' + escapeText([item.sentence, context, item.source.name, item.source.url, item.disclaimer].filter(Boolean).join('\n')),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', 'DESCRIPTION:Storage guidance — ' + title,
      'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
}
