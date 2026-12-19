import { describe, expect, it } from 'vitest';

import { findPreviousEdition, nextEditionName, seriesKey, unlinkedEditions } from './editions';

it('finds what editions share in their names', () => {
  for (const name of ['Stunfest 2026', 'STUNFEST', 'Stunfest - 12e édition', 'Stunfest (2025)', "Stunfest '26", 'Stunfest XII']) {
    expect(seriesKey(name)).toBe('stunfest');
  }
  expect(seriesKey('IGN #42')).toBe(seriesKey('IGN n°41'));
  expect(seriesKey('Ludum Dare 57')).toBe('ludum dare');
  expect(seriesKey('Jam vol. 3 Rennes')).toBe('jam rennes');
  // Numbers that are part of the name stay.
  expect(seriesKey('48 Hours Jam 2026')).toBe('48 hours jam');
  expect(seriesKey('Rennes Jam')).not.toBe(seriesKey('Nantes Jam'));
  for (const name of ['2026', '#4', '', null]) expect(seriesKey(name)).toBe('');
});

it('names the next edition', () => {
  expect(nextEditionName('Stunfest 2025')).toBe('Stunfest 2026');
  expect(nextEditionName('IGN #41')).toBe('IGN #42');
  expect(nextEditionName('IGN #9 (2025)')).toBe('IGN #10 (2026)');
  expect(nextEditionName('Ludum Dare 57')).toBe('Ludum Dare 58');
  expect(nextEditionName('48 Hours Jam')).toBe('48 Hours Jam');
  expect(nextEditionName('Stunfest')).toBe('Stunfest');
});

const event = (id, name, starts_at, more) => ({ id, name, starts_at, city: null, hosts: [], previous_edition_id: null, ...more });

describe('findPreviousEdition', () => {
  const e2023 = event('a', 'Stunfest 2023', '2023-05-01');
  const e2025 = event('b', 'Stunfest 2025', '2025-05-01');
  const e2027 = event('c', 'Stunfest 2027', '2027-05-01');
  const all = [e2023, e2025, e2027, event('d', 'Other 2025', '2025-06-01')];

  it('is the latest one before its date, or the latest of all without one', () => {
    expect(findPreviousEdition({ name: 'Stunfest 2026', starts_at: '2026-05-01' }, all).previous).toBe(e2025);
    expect(findPreviousEdition({ name: 'Stunfest' }, all).previous).toBe(e2027);
    expect(findPreviousEdition(e2023, all)).toBeNull();
    expect(findPreviousEdition({ name: '2026' }, all)).toBeNull();
  });

  it('isn’t the same event added twice, but may be last week’s', () => {
    expect(findPreviousEdition(event('x', 'Meetup', '2026-01-08'), [event('y', 'Meetup', '2026-01-07')])).toBeNull();
    expect(findPreviousEdition(event('x', 'Meetup', '2026-01-08'), [event('y', 'Meetup', '2026-01-01')]).previous.id).toBe('y');
  });

  it('prefers the same city or organiser', () => {
    const nantes = event('n', 'Global Jam 2024', '2024-01-01', { city: 'Nantes' });
    const lyon = event('l', 'Global Jam 2025', '2025-01-01', { city: 'Lyon', hosts: ['o1'] });
    const next = { name: 'Global Jam 2026', starts_at: '2026-01-01' };
    expect(findPreviousEdition({ ...next, city: 'nantes' }, [nantes, lyon])).toEqual({ previous: nantes, near: true });
    expect(findPreviousEdition({ ...next, hosts: ['o1'] }, [nantes, lyon])).toEqual({ previous: lyon, near: true });
    expect(findPreviousEdition({ ...next, city: 'Paris' }, [nantes, lyon])).toEqual({ previous: lyon, near: false });
  });
});

describe('unlinkedEditions', () => {
  const pairs = (events) => unlinkedEditions(events).map(({ event: e, previous }) => [e.id, previous.id]);
  const a = event('a', 'Fest 2024', '2024-01-01');
  const b = event('b', 'Fest 2025', '2025-01-01');
  const c = event('c', 'Fest 2026', '2026-01-01');

  it('lists each edition with the one before it, unless it’s linked', () => {
    expect(pairs([a, b, c])).toEqual([['c', 'b'], ['b', 'a']]);
    expect(pairs([a, { ...b, previous_edition_id: 'a' }, c])).toEqual([['c', 'b']]);
    // Linked to one that's been deleted.
    expect(pairs([a, { ...b, previous_edition_id: 'gone' }])).toEqual([['b', 'a']]);
  });

  it('never makes a loop', () => {
    expect(pairs([{ ...a, previous_edition_id: 'b' }, b])).toEqual([]);
  });
});
