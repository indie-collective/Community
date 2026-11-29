/**
 * A game's timeline (#332): the steps of its life (milestones), the events
 * it went to and its release date from IGDB, in order, with how long each
 * came after the first. Shared by the page and its tests.
 */

/** How each milestone kind (`game_milestones.kind`) is labelled. */
export const MILESTONE_KINDS = [
  ['announced', 'Announced'],
  ['prototype', 'Prototype'],
  ['alpha', 'Alpha'],
  ['beta', 'Beta'],
  ['demo', 'Demo'],
  ['early_access', 'Early access'],
  ['funded', 'Funded'],
  ['signed', 'Signed with a publisher'],
  ['released', 'Released'],
  ['ported', 'Ported'],
  ['update', 'Update'],
  ['other', 'Other'],
];

/** The kind's label. */
export const milestoneLabel = (kind) =>
  MILESTONE_KINDS.find(([value]) => value === kind)?.[1] ?? kind;

export const MAX_NOTE_LENGTH = 140;

/**
 * A milestone's date from a form's year, and optional month (1–12) and day:
 * `{ date, precision }`, `date` the start of that period in UTC, or null
 * when they don't make a real date.
 */
export function milestoneDate(year, month, day) {
  const y = Number(year);
  const m = month === '' || month == null ? null : Number(month);
  const d = day === '' || day == null ? null : Number(day);
  if (!Number.isInteger(y) || y < 1970 || y > 2100) return null;
  if (m == null) return d == null ? { date: new Date(Date.UTC(y, 0, 1)), precision: 'year' } : null;
  if (!Number.isInteger(m) || m < 1 || m > 12) return null;
  if (d == null) return { date: new Date(Date.UTC(y, m - 1, 1)), precision: 'month' };
  const date = new Date(Date.UTC(y, m - 1, d));
  if (!Number.isInteger(d) || date.getUTCMonth() !== m - 1) return null;
  return { date, precision: 'day' };
}

// English days come before their month, as in "14 March 2021".
const dateLocale = (locale) => (locale === 'en' ? 'en-GB' : locale);

/**
 * A date as precisely as it's known, in `locale`: "2021", "March 2021",
 * "14 March 2021" ("mars 2021", "14 mars 2021").
 */
export function formatMilestoneDate(date, precision, locale = 'en') {
  const value = new Date(date);
  if (precision === 'year') return String(value.getUTCFullYear());
  return new Intl.DateTimeFormat(dateLocale(locale), {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    ...(precision === 'month' ? {} : { day: 'numeric' }),
  }).format(value);
}

// Whole months from one date to another (UTC), never negative.
const monthsBetween = (from, to) => {
  const a = new Date(from);
  const b = new Date(to);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return Math.max(0, b.getUTCDate() < a.getUTCDate() ? months - 1 : months);
};

const unit = (locale, name, n) =>
  new Intl.NumberFormat(locale, { style: 'unit', unit: name, unitDisplay: 'long' })
    .format(n)
    .replace(/[\u00a0\u202f]/g, ' ');

/** A number of months as "1 year 3 months", "8 months" ("1 an 3 mois"), or "" for none. */
export function formatDuration(months, locale = 'en') {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years > 0 && unit(locale, 'year', years), rest > 0 && unit(locale, 'month', rest)]
    .filter(Boolean)
    .join(' ');
}

/**
 * The timeline's entries, oldest first: `{ type: 'milestone' | 'event' |
 * 'release', date, precision, since, … }`, `since` the months since the
 * first entry. IGDB's release date (Unix seconds) is only used when no
 * milestone says when the game was released. On the same date, milestones
 * come before events.
 *
 * @param {{ milestones?: object[], events?: object[], igdbReleaseDate?: number }} game
 *   milestones as `{ id, kind, date, date_precision, note }`, events as
 *   the page has them (`starts_at`, `ends_at`, `time_zone`, `name`…)
 */
export function buildTimeline({ milestones = [], events = [], igdbReleaseDate } = {}) {
  const order = { milestone: 0, release: 1, event: 2 };
  const entries = [
    ...milestones.map((milestone) => ({
      type: 'milestone',
      id: milestone.id,
      kind: milestone.kind,
      note: milestone.note,
      date: new Date(milestone.date),
      precision: milestone.date_precision,
    })),
    ...events.map((event) => ({
      type: 'event',
      id: event.id,
      event,
      date: new Date(event.starts_at),
      precision: 'day',
    })),
  ];
  if (igdbReleaseDate && !milestones.some(({ kind }) => kind === 'released')) {
    entries.push({ type: 'release', id: 'igdb-release', date: new Date(igdbReleaseDate * 1000), precision: 'day' });
  }
  entries.sort((a, b) => a.date - b.date || order[a.type] - order[b.type]);
  const start = entries[0]?.date;
  return entries.map((entry) => ({ ...entry, since: monthsBetween(start, entry.date) }));
}

/**
 * How long the game took from its first step to its release, as "2 years
 * 4 months", or null without both (or when it was released first).
 */
export function timeToRelease(entries, locale = 'en') {
  const release = entries.find(
    (entry) => entry.type === 'release' || (entry.type === 'milestone' && entry.kind === 'released')
  );
  if (!release || release === entries[0]) return null;
  return formatDuration(release.since, locale) || null;
}

/** A timeline as lines of text, for the history's before and after. */
export const milestonesText = (milestones = []) =>
  [...milestones]
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map(
      (m) =>
        `${formatMilestoneDate(m.date, m.date_precision)}: ${milestoneLabel(m.kind)}${m.note ? ` (${m.note})` : ''}\n`
    )
    .join('');
