// A member's notifications as a private Atom feed (#343), for feed readers:
// the same signed address as their calendar (utils/calendarToken).
import { listNotifications } from '../../data/notifications.server';
import { personFromCalendarToken } from '../../utils/calendarToken.server';
import { atomFeed } from '../../utils/feed';
import getOrigin from '../../utils/origin.server';
import { translate } from '../../i18n';
import { languageOf } from '../../i18n/language';
import { noticeText } from '../../utils/noticeText';

export async function loader({ request, params }) {
  const personId = await personFromCalendarToken(params.token);
  if (!personId) throw new Response('Not Found', { status: 404 });
  const origin = getOrigin(request);
  const notifications = await listNotifications(personId, { limit: 50 });
  // In the language of the reader that fetches it, or English.
  const language = languageOf(request);
  const xml = atomFeed({
    title: translate(language, 'notifications.feedTitle'),
    self: `${origin}/my-feed/${params.token}`,
    site: `${origin}/notifications`,
    entries: notifications.map((notification) => ({
      title: noticeText(language, notification),
      // One entry per notification, though several lead to the same page.
      url: `${origin}${notification.path}`,
      id: `${origin}/notifications#${notification.id}`,
      summary: noticeText(language, notification),
      published: notification.created_at,
    })),
  });
  return new Response(xml, {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8', 'Cache-Control': 'private, max-age=900' },
  });
}
