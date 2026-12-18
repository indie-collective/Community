import { rsvpClientMetadata } from '../utils/bluesky/rsvpOauth.server';
import getOrigin from '../utils/origin.server';

// The metadata of the OAuth client that saves RSVPs (#428): its URL is the
// client ID.
export const loader = async ({ request }) =>
  Response.json(await rsvpClientMetadata(getOrigin(request)), {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  });
