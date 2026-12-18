// Our events as AT Protocol records (#429), in the format the community
// shares (community.lexicon.calendar.event), which other event apps read.
import { summarize } from './meta';

export const EVENT_COLLECTION = 'community.lexicon.calendar.event';

const MODES = { in_person: 'inperson', online: 'virtual', hybrid: 'hybrid' };
const STATUSES = { ongoing: 'scheduled', canceled: 'cancelled' };
const MAX_ABOUT = 3000;

const iso = (date) => new Date(date).toISOString();
const isWebUrl = (url) => /^https?:\/\//i.test(url ?? '') && URL.canParse(url);
// Without what's missing.
const present = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value != null && value !== ''));

// Markdown as plain text, its paragraphs kept.
const plain = (about) => {
  const text = String(about ?? '')
    .split(/\n\s*\n/)
    .map((paragraph) => summarize(paragraph, MAX_ABOUT))
    .filter(Boolean)
    .join('\n\n');
  return text.length <= MAX_ABOUT ? text : `${text.slice(0, MAX_ABOUT - 1).trimEnd()}…`;
};

/**
 * The record for an event (an `events` row, with its `venue` and its `hosts`'
 * names), whose page is at `url`. Only what visitors see on that page; never
 * who's going.
 *
 * The record is on our account, so other apps may take us for the organiser:
 * the description says who hosts it, and that this is a listing.
 */
export function eventRecord(event, { url }) {
  const hosts = event.hosts ?? [];
  const listing = `${hosts.length > 0 ? `Hosted by ${hosts.join(', ')}. ` : ''}Listed by the Indie Collective community: ${url}`;
  const atPlace = event.attendance !== 'online';
  const venue = event.venue?.deletedAt ? null : event.venue?.name;

  const locations = [];
  // The format needs an address's country.
  if (atPlace && event.countryCode) {
    locations.push({
      $type: 'community.lexicon.location.address',
      ...present({
        name: venue,
        street: event.street,
        locality: event.city,
        region: event.region,
        country: event.countryCode.toUpperCase(),
      }),
    });
  }
  if (atPlace && event.latitude != null && event.longitude != null) {
    locations.push({
      $type: 'community.lexicon.location.geo',
      // Text in this format.
      ...present({ name: venue, latitude: String(event.latitude), longitude: String(event.longitude) }),
    });
  }

  const uris = [
    { uri: url, name: 'Indie Collective' },
    { uri: event.site, name: 'Website' },
    { uri: event.ticketUrl, name: 'Tickets' },
    { uri: atPlace && event.attendance !== 'hybrid' ? null : event.onlineUrl, name: 'Online' },
  ].filter(({ uri }, i, all) => isWebUrl(uri) && all.findIndex((other) => other.uri === uri) === i);

  return {
    $type: EVENT_COLLECTION,
    name: event.name,
    description: [plain(event.about), listing].filter(Boolean).join('\n\n'),
    createdAt: iso(event.createdAt),
    startsAt: iso(event.startsAt),
    endsAt: iso(event.endsAt),
    mode: `${EVENT_COLLECTION}#${MODES[event.attendance] ?? 'inperson'}`,
    status: `${EVENT_COLLECTION}#${STATUSES[event.status] ?? 'scheduled'}`,
    ...(locations.length > 0 ? { locations } : {}),
    uris,
  };
}

/** A record's fingerprint, to tell whether it changed since it was published. */
export async function recordHash(record) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(record)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const BASE32 = '234567abcdefghijklmnopqrstuvwxyz';

/** A new record key: a TID, a time in microseconds and a random clock ID, in sortable base32. */
export function newRecordKey(now = Date.now()) {
  const [a, b] = crypto.getRandomValues(new Uint16Array(2));
  let value = (BigInt(now) * 1000n + BigInt(a % 1000)) * 1024n + BigInt(b % 1024);
  let key = '';
  for (let i = 0; i < 13; i += 1) {
    key = BASE32[Number(value % 32n)] + key;
    value /= 32n;
  }
  return key;
}
