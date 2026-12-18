import { redirect } from "react-router";

import { joinEvent } from '../data/events.server';
import { syncRsvps } from '../data/rsvps.server';
import { inBackground } from '../utils/background.server';
import isAuthenticated from '../utils/isAuthenticated.server'
import { routeRecordId } from '../utils/pageRecord.server';

export async function action({ params, request }) {
  const id = await routeRecordId('event', params.id);

  const user = await isAuthenticated(request, true);

  await joinEvent(id, user.id);
  // #428: and on their own account, if they chose to.
  inBackground(() => syncRsvps(user.id));

  return redirect(`/event/${id}`);
}
