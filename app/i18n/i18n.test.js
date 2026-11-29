import { describe, expect, it } from 'vitest';

import { MESSAGES, countryName, formatList, languageOf, translate } from './index';

const request = (headers) => new Request('https://community.indieco.xyz/', { headers });

describe('messages', () => {
  // A key missing in a language would show English (or the key) there.
  it.each(Object.keys(MESSAGES))('has every key in %s, with the same placeholders', (language) => {
    for (const [key, text] of Object.entries(MESSAGES.en)) {
      expect(MESSAGES[language], `${language}: ${key}`).toHaveProperty([key]);
      const names = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(names(MESSAGES[language][key]), `${language}: ${key}`).toEqual(names(text));
    }
    expect(Object.keys(MESSAGES[language]).sort()).toEqual(Object.keys(MESSAGES.en).sort());
  });
});

describe('languageOf', () => {
  it('takes the cookie first, then the browser’s languages by preference', () => {
    expect(languageOf(request({ cookie: 'theme=dark; lang=fr', 'accept-language': 'en-GB' }))).toBe('fr');
    expect(languageOf(request({ 'accept-language': 'de-DE, fr;q=0.8, en;q=0.5' }))).toBe('fr');
    expect(languageOf(request({ 'accept-language': 'de-DE' }))).toBe('en');
    expect(languageOf(request({ cookie: 'lang=xx' }))).toBe('en');
    // #373: Breton too (the root loader keeps it behind its flag).
    expect(languageOf(request({ cookie: 'lang=br' }))).toBe('br');
    expect(languageOf(request({ 'accept-language': 'br-FR, fr;q=0.8' }))).toBe('br');
  });
});

it('fills in values, numbers in the language’s way', () => {
  expect(translate('fr', 'nav.notificationsUnread', { count: 3 })).toBe('Notifications, 3 non lues');
  expect(translate('fr', 'lists.games.description', { count: 1234 })).toContain('1 234');
  expect(translate('en', 'lists.games.description', { count: 1234 })).toContain('1,234');
});

it('takes the plural form the count needs, by each language’s rules', () => {
  expect(translate('en', 'count.games', { count: 1 })).toBe('game');
  expect(translate('en', 'count.games', { count: 0 })).toBe('games');
  // In French, 0 and 1 are both singular.
  expect(translate('fr', 'count.games', { count: 0 })).toBe('jeu');
  expect(translate('fr', 'event.attending', { count: 2 })).toBe('2 participants');
});

it('names countries and lists in the language', () => {
  expect(countryName('en', 'de')).toBe('Germany');
  expect(countryName('fr', 'DE')).toBe('Allemagne');
  expect(countryName('fr', undefined)).toBeUndefined();
  expect(formatList('fr', ['Motion Twin', 'Evil Empire'])).toBe('Motion Twin et Evil Empire');
});

it('writes notifications in the reader’s language, and old ones as they were stored', async () => {
  const { noticeText } = await import('../utils/noticeText');
  const milestone = {
    key: 'notice.game_milestone',
    values: { game: 'Tunic', milestone: 'released', date: '2022-03-16T00:00:00.000Z', precision: 'day' },
  };
  expect(noticeText('en', milestone)).toBe('Tunic: Released (16 March 2022)');
  expect(noticeText('fr', milestone)).toBe('Tunic : Sorti (16 mars 2022)');
  const changed = { key: 'notice.event_changed', values: { event: 'Stunfest', what: ['dates', 'place'] } };
  expect(noticeText('en', changed)).toBe('Stunfest changed: new dates and place');
  expect(noticeText('fr', changed)).toBe('Stunfest a changé : nouvelles dates et nouveau lieu');
  expect(noticeText('fr', { key: 'notice.new_org.studio', values: { country: 'JP', org: 'Pixel' } })).toBe(
    'Nouveau studio (Japon) : Pixel'
  );
  expect(noticeText('fr', { message: 'Pixel made Tunic' })).toBe('Pixel made Tunic');
});
