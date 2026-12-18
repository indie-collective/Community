import { redirect } from 'react-router';

import { requireFeature } from '../../data/featureFlags.server';
import { finishConnecting, syncRsvps } from '../../data/rsvps.server';
import { inBackground } from '../../utils/background.server';
import isAuthenticated from '../../utils/isAuthenticated.server';
import getOrigin from '../../utils/origin.server';

// Back from letting us save RSVPs to their account (#428), or not.
export async function loader({ request }) {
  const currentUser = await isAuthenticated(request, true);
  await requireFeature('rsvps', currentUser);
  let result = 'failed';
  try {
    result = await finishConnecting(currentUser, getOrigin(request), new URL(request.url).searchParams);
    if (result === 'connected') inBackground(() => syncRsvps(currentUser.id));
  } catch (error) {
    console.error(`Connecting RSVPs failed: ${error.message}`);
  }
  return redirect(`/profile?rsvps=${result}#rsvps`);
}
