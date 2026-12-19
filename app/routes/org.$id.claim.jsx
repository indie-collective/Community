import { redirect } from 'react-router';

import { claimAccount, claimOrganization, showOnProfile, stepDown } from '../data/claims.server';
import { claimState, createBlueskyClient } from '../utils/bluesky/oauth.server';
import isAuthenticated from '../utils/isAuthenticated.server';
import getOrigin from '../utils/origin.server';
import { routeRecordId } from '../utils/pageRecord.server';

// Claiming an organisation (#426), by signing in with its Bluesky account
// while staying signed in here; then stepping down, or showing it on one's
// profile. Back from Bluesky: routes/auth/bluesky.callback.
// Sent back here after signing in: the page has the button.
export const loader = ({ params }) => redirect(`/org/${params.id}`);

export async function action({ params, request }) {
  const id = await routeRecordId('organization', params.id);
  const currentUser = await isAuthenticated(request, true);
  const form = await request.formData();
  const back = (result) => redirect(`/org/${id}${result ? `?claim=${result}` : ''}`);

  switch (form.get('intent')) {
    case 'claim': {
      if (!currentUser.canEdit) throw new Response('Forbidden', { status: 403 });
      try {
        const account = await claimAccount(id, currentUser.id);
        if (!account) return back('none');
        // They sign in here with it already.
        if (account.own) return back(await claimOrganization(id, currentUser, account.did));
        const url = await createBlueskyClient(getOrigin(request)).authorize(account.did, {
          // Only who they are: less than signing in asks for.
          scope: 'atproto',
          state: claimState(id, currentUser.id),
        });
        return redirect(url.href);
      } catch (error) {
        console.error('Claiming failed to start:', error);
        return back('failed');
      }
    }
    case 'leave':
      await stepDown(id, currentUser.id);
      return back('left');
    case 'show':
      await showOnProfile(id, currentUser.id, form.get('shown') === 'on');
      return back();
    default:
      throw new Response('Bad Request', { status: 400 });
  }
}
