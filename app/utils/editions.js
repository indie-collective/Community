// Editions of a recurring event (#394): telling them apart from their names,
// "Stunfest 2026" from "Stunfest 2025". Pure: data/editions.server reads and
// writes.

const DAY = 86400000;
// Closer than this, it's the same event added twice (or its second day).
const APART_MS = 6 * DAY;

// "#42", "n°42", "vol. 3", "edition 5".
const NUMBERED = /(#|\bn\s?[°º]|\bno\.|\bvol(?:ume)?\b\.?|\b[ée]dition\b)(\s*)(\d+)/giu;
const YEAR = /(?<!\d)(?:19|20)\d\d(?!\d)/g;
const ORDINAL = /^\d+(?:st|nd|rd|th|e|er|eme|ere)$/;
const ROMAN = /^(?=[ivx]{2,})x{0,3}(?:ix|iv|v?i{0,3})$/;

/**
 * What an event's editions share: its name without year, number or
 * punctuation ("IGN #42" and "IGN 41" → "ign"). Empty when little is left,
 * so such names never match.
 */
export function seriesKey(name) {
  const words = String(name ?? '')
    .replace(NUMBERED, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(YEAR, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && word !== 'edition' && !ORDINAL.test(word));
  // A number at the end is an edition's; elsewhere, part of the name.
  while (words.length > 0 && (/^\d{1,3}$/.test(words.at(-1)) || (words.length > 1 && ROMAN.test(words.at(-1))))) words.pop();
  return words.join('').length >= 3 ? words.join(' ') : '';
}

/** The next edition's name: its year and number, one more. The same when it has neither. */
export function nextEditionName(name) {
  const next = name
    .replace(NUMBERED, (_, mark, space, number) => `${mark}${space}${Number(number) + 1}`)
    .replace(YEAR, (year) => Number(year) + 1);
  return next === name ? name.replace(/(\s)(\d{1,3})$/, (_, space, number) => `${space}${Number(number) + 1}`) : next;
}

const sameCity = (a, b) => Boolean(a.city && b.city) && a.city.toLowerCase() === b.city.toLowerCase();
const sharesHost = (a, b) => (a.hosts ?? []).some((id) => b.hosts?.includes(id));

/**
 * The edition before `event`, among `events`: the latest earlier one with the
 * same series key, in the same city or by the same organiser if there's one.
 * Without a date yet, the latest. Events are `{ id, name, starts_at, city,
 * hosts }`, `hosts` being organisations' IDs.
 *
 * @returns {{ previous: object, near: boolean } | null} `near`: same city or organiser
 */
export function findPreviousEdition(event, events) {
  const key = seriesKey(event.name);
  if (!key) return null;
  const start = event.starts_at ? new Date(event.starts_at).getTime() : NaN;
  const found = events
    .filter(
      (other) =>
        other.id !== event.id &&
        (Number.isNaN(start) || start - new Date(other.starts_at) > APART_MS) &&
        seriesKey(other.name) === key
    )
    .map((previous) => ({ previous, near: sameCity(event, previous) || sharesHost(event, previous) }))
    .sort((a, b) => b.near - a.near || new Date(b.previous.starts_at) - new Date(a.previous.starts_at));
  return found[0] ?? null;
}

/**
 * Editions not linked to the one before them, `{ event, previous, near }`,
 * the likeliest then the latest first. Events also have `previous_edition_id`.
 */
export function unlinkedEditions(events) {
  const byId = new Map(events.map((event) => [event.id, event]));
  const groups = Map.groupBy(events, (event) => seriesKey(event.name));
  // Already after it, the wrong way round: linking would make a loop.
  const leadsTo = (from, id) => {
    const seen = new Set();
    for (let event = from; event && !seen.has(event.id); event = byId.get(event.previous_edition_id)) {
      if (event.id === id) return true;
      seen.add(event.id);
    }
    return false;
  };
  return events
    // A deleted one doesn't count.
    .filter((event) => !byId.has(event.previous_edition_id))
    .flatMap((event) => {
      const found = findPreviousEdition(event, groups.get(seriesKey(event.name)));
      return found && !leadsTo(found.previous, event.id) ? [{ event, ...found }] : [];
    })
    .sort((a, b) => b.near - a.near || new Date(b.event.starts_at) - new Date(a.event.starts_at));
}
