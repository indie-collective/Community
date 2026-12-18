// The connection that saves members' RSVPs to their own account (#428). It's
// an OAuth client of its own, so signing in stays as it was: it asks for
// nothing new and keeps no tokens. This one may only write RSVPs.
import { JoseKey } from '@atproto/jwk-jose';

import { clientMetadata, createClient } from './oauth.server';

export const RSVP_COLLECTION = 'community.lexicon.calendar.rsvp';
export const RSVP_SCOPE = `atproto repo:${RSVP_COLLECTION}`;

// With a signing key (RSVP_OAUTH_KEY, a private JWK), we're a confidential
// client, whose connections last. Without, a public one: they end after two
// weeks, and members have to connect again.
const signingKey = async () => (process.env.RSVP_OAUTH_KEY ? JoseKey.fromJWK(process.env.RSVP_OAUTH_KEY) : null);

/** The client's metadata, published at /oauth/rsvp-client-metadata.json. */
export async function rsvpClientMetadata(origin) {
  const metadata = clientMetadata(origin, {
    scope: RSVP_SCOPE,
    callbackPath: '/auth/bluesky/rsvps',
    metadataPath: '/oauth/rsvp-client-metadata.json',
    name: 'Indie Collective Community RSVPs',
  });
  const key = metadata.client_id.startsWith('http:') ? null : await signingKey();
  if (!key) return metadata;
  return {
    ...metadata,
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'ES256',
    jwks: { keys: [key.publicJwk] },
  };
}

/** The OAuth client, keeping its sessions in `sessionStore`. */
export async function createRsvpClient(origin, { sessionStore, onSessionDeleted } = {}) {
  const metadata = await rsvpClientMetadata(origin);
  return createClient(metadata, {
    sessionStore,
    onSessionDeleted,
    keyset: metadata.jwks ? [await signingKey()] : undefined,
    // Whoever uses a session holds its account's lock (data/rsvps.server).
    requestLock: (name, run) => run(),
  });
}

/** Whether a granted scope lets us write RSVPs. */
export const allowsRsvps = (scope) => String(scope ?? '').split(' ').some((part) => part.startsWith('repo') && part.includes(RSVP_COLLECTION));

/** The record saying that someone's going to the event whose record is at `uri`. */
export const rsvpRecord = ({ uri, cid }) => ({
  $type: RSVP_COLLECTION,
  subject: { uri, cid },
  status: `${RSVP_COLLECTION}#going`,
});
