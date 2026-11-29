// The site's languages (#344): English, French and Breton (#373), chosen from a cookie, or
// the browser's Accept-Language, on the same URLs.
import { useRouteLoaderData } from 'react-router';

import countryNames from '../assets/countries.json';

import en from './en';
import fr from './fr';
import br from './br';

export const MESSAGES = { en, fr, br };
export const LANGUAGES = [
  ['en', 'English'],
  ['fr', 'Français'],
  // A draft until a Breton speaker reviews it: offered only while the
  // "breton" flag is on for the viewer (root loader, LanguageSwitcher).
  ['br', 'Brezhoneg'],
];
export { DEFAULT_LANGUAGE, LANGUAGE_COOKIE, languageOf } from './language';
import { DEFAULT_LANGUAGE } from './language';

const message = (language, key) => MESSAGES[language]?.[key] ?? MESSAGES.en[key];

/**
 * A message in `language`, with `{name}` replaced from `values`; English when missing.
 * With a number `count`, the key's `.one` or `.other` form, by the language's rules.
 */
export function translate(language, key, values = {}) {
  let text;
  if (typeof values.count === 'number') {
    const form = new Intl.PluralRules(language).select(values.count);
    text = message(language, `${key}.${form}`) ?? message(language, `${key}.other`);
  }
  text = text ?? message(language, key) ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) =>
    typeof values[name] === 'number' ? formatNumber(language, values[name]) : String(values[name] ?? '')
  );
}

/** A number in the language's way: 1,234 or 1 234. */
export const formatNumber = (language, n) =>
  // Plain spaces: ICU's no-break ones differ between server and browser.
  typeof n === 'number' ? n.toLocaleString(language).replace(/[\u00a0\u202f]/g, ' ') : String(n ?? '');

/** Names as a list in the language's way: "A, B and C", "A, B et C". */
export const formatList = (language, items, type = 'conjunction') =>
  new Intl.ListFormat(language, { type }).format(items);

const UNITS = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

/** How long ago (or from now) `date` is, in `language`: "3 days ago", "il y a 3 jours". */
export function timeAgo(language, date, now = new Date()) {
  const seconds = Math.round((new Date(date) - now) / 1000);
  const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? ['second', 1];
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(Math.round(seconds / size), unit);
}

const regionNames = {};

/** A country's name from its code ("FR") in `language`: the site's own names in English. */
export function countryName(language, code) {
  const upper = code?.toUpperCase();
  if (!upper) return undefined;
  if (language === DEFAULT_LANGUAGE) return countryNames[upper];
  try {
    regionNames[language] ??= new Intl.DisplayNames(language, { type: 'region' });
    return regionNames[language].of(upper) ?? countryNames[upper];
  } catch {
    return countryNames[upper];
  }
}

/** `countryName(code)` in the page's language. */
export function useCountryName() {
  const language = useLanguage();
  return (code) => countryName(language, code);
}

/** The page's language in a meta function, from the root match. */
export const metaLanguage = (matches) => {
  const root = matches?.find((match) => match?.id === 'root');
  return (root?.data ?? root?.loaderData)?.language ?? DEFAULT_LANGUAGE;
};

/** `t(key, values)` in a meta function. */
export const metaT = (matches) => {
  const language = metaLanguage(matches);
  return (key, values) => translate(language, key, values);
};

/** The page's language, from the root loader. */
export const useLanguage = () => useRouteLoaderData('root')?.language ?? DEFAULT_LANGUAGE;

/** `t(key, values)` in the page's language. */
export function useT() {
  const language = useLanguage();
  return (key, values) => translate(language, key, values);
}
