// A notification's text in a language (#344). Notices are stored with a
// message key and its values (data/notifications.server's describe), and
// written when they're read; those stored before have only their English
// `message`.
import { countryName, formatList, translate } from '../i18n';
import { formatMilestoneDate } from './gameTimeline';

/** `notice` as stored (`{ key, values, message }`), in `language`. */
export function noticeText(language, notice) {
  if (!notice?.key) return notice?.message ?? '';
  const t = (key, values) => translate(language, key, values);
  const values = { ...notice.values };
  if (values.country) values.country = countryName(language, values.country) ?? values.country;
  if (values.milestone) values.milestone = t(`milestone.${values.milestone}`);
  if (values.date) values.date = formatMilestoneDate(new Date(values.date), values.precision, language);
  if (values.what) values.what = formatList(language, values.what.map((what) => t(`notice.what.${what}`)));
  return t(notice.key, values);
}
