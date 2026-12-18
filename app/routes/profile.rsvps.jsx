import { redirect } from 'react-router';

import { requireFeature } from '../data/featureFlags.server';
import { declineRsvps, disconnectRsvps, startConnecting } from '../data/rsvps.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import getOrigin from '../utils/origin.server';
import { safeRedirectPath } from '../utils/safeRedirect';

// A member's choice to save their RSVPs to their own account (#428).
export async function action({ request }) {
  const currentUser = await isAuthenticated(request, true);
  const form = await request.formData();
  const back = (result) => redirect(`/profile?rsvps=${result}#rsvps`);

  switch (form.get('intent')) {
    case 'connect':
      await requireFeature('rsvps', currentUser);
      try {
        return redirect(await startConnecting(currentUser, getOrigin(request), { all: form.has('all') }));
      } catch (error) {
        console.error(`Connecting RSVPs failed to start: ${error.message}`);
        return back('failed');
      }
    case 'decline':
      await declineRsvps(currentUser.id);
      return redirect(safeRedirectPath(form.get('back')));
    case 'disconnect':
      return back((await disconnectRsvps(currentUser.id, { deleteRecords: form.has('delete') })) ? 'off' : 'kept');
    default:
      throw new Response('Bad Request', { status: 400 });
  }
}
