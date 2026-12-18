import { describe, expect, it } from 'vitest';

import { eventRecord, newRecordKey, recordHash } from './eventRecord';

const url = 'https://community.indieco.xyz/event/nantes-game-jam-2026';
const event = {
  name: 'Nantes Game Jam',
  about: 'A **weekend** of games.\n\nBring a [laptop](https://x.example).',
  site: 'https://jam.example',
  ticketUrl: 'https://jam.example/tickets',
  onlineUrl: null,
  startsAt: new Date('2026-11-13T17:00:00Z'),
  endsAt: new Date('2026-11-15T17:00:00Z'),
  createdAt: new Date('2026-09-01T08:00:00Z'),
  status: 'ongoing',
  attendance: 'in_person',
  venue: { name: 'La Fabrique', deletedAt: null },
  street: '1 rue du Port',
  city: 'Nantes',
  region: null,
  countryCode: 'fr',
  latitude: 47.2,
  longitude: -1.55,
  hosts: ['Pixel Moss', 'Iron Works'],
};
const NS = 'community.lexicon.calendar.event';

describe('eventRecord', () => {
  it('says what, when and where, who hosts it, and that it is a listing', () => {
    expect(eventRecord(event, { url })).toEqual({
      $type: NS,
      name: 'Nantes Game Jam',
      description: `A weekend of games.\n\nBring a laptop.\n\nHosted by Pixel Moss, Iron Works. Listed by the Indie Collective community: ${url}`,
      createdAt: '2026-09-01T08:00:00.000Z',
      startsAt: '2026-11-13T17:00:00.000Z',
      endsAt: '2026-11-15T17:00:00.000Z',
      mode: `${NS}#inperson`,
      status: `${NS}#scheduled`,
      locations: [
        { $type: 'community.lexicon.location.address', name: 'La Fabrique', street: '1 rue du Port', locality: 'Nantes', country: 'FR' },
        { $type: 'community.lexicon.location.geo', name: 'La Fabrique', latitude: '47.2', longitude: '-1.55' },
      ],
      uris: [
        { uri: url, name: 'Indie Collective' },
        { uri: 'https://jam.example', name: 'Website' },
        { uri: 'https://jam.example/tickets', name: 'Tickets' },
      ],
    });
  });

  it('is virtual or hybrid, with where to join; only a place has an address', () => {
    const online = { ...event, attendance: 'online', onlineUrl: 'https://stream.example' };
    const virtual = eventRecord(online, { url });
    expect(virtual.mode).toBe(`${NS}#virtual`);
    expect(virtual).not.toHaveProperty('locations');
    expect(virtual.uris.at(-1)).toEqual({ uri: 'https://stream.example', name: 'Online' });
    const hybrid = eventRecord({ ...online, attendance: 'hybrid' }, { url });
    expect(hybrid.mode).toBe(`${NS}#hybrid`);
    expect(hybrid.locations).toHaveLength(2);
    expect(hybrid.uris.at(-1).name).toBe('Online');
  });

  it('is cancelled when it is', () => {
    expect(eventRecord({ ...event, status: 'canceled' }, { url }).status).toBe(`${NS}#cancelled`);
  });

  it('leaves out what is missing: the address without a country, links that are not, the same link twice', () => {
    const bare = eventRecord(
      { ...event, about: null, hosts: [], countryCode: null, latitude: null, longitude: null, site: 'jam.example', ticketUrl: url },
      { url }
    );
    expect(bare).not.toHaveProperty('locations');
    expect(bare.uris).toEqual([{ uri: url, name: 'Indie Collective' }]);
    expect(bare.description).toBe(`Listed by the Indie Collective community: ${url}`);
  });

  it('never says who is going', () => {
    expect(JSON.stringify(eventRecord({ ...event, participants: [{ personId: 'secret' }] }, { url }))).not.toContain('secret');
  });
});

it('tells records apart by their hash', async () => {
  const record = eventRecord(event, { url });
  expect(await recordHash(record)).toBe(await recordHash(eventRecord({ ...event, updatedAt: new Date() }, { url })));
  expect(await recordHash(record)).not.toBe(await recordHash({ ...record, name: 'Other' }));
});

it('makes keys that are valid TIDs, sorted by time', () => {
  const keys = [1_700_000_000_000, 1_700_000_000_001, 1_800_000_000_000].map(newRecordKey);
  for (const key of keys) expect(key).toMatch(/^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/);
  expect([...keys].sort()).toEqual(keys);
});
