// Writing to the Indie Collective account's repository (AT Protocol): its
// posts (#160) and event records (#429). It signs in with an app password
// (BLUESKY_IDENTIFIER, BLUESKY_APP_PASSWORD), on the account's own server,
// found from its handle.
import { didResolver, handleResolver } from './resolvers.server';

// The account's server (PDS), from its DID document; BLUESKY_SERVICE
// overrides it (the end-to-end tests' stand-in).
async function serviceFor(identifier) {
  if (process.env.BLUESKY_SERVICE) return process.env.BLUESKY_SERVICE;
  const did = identifier.startsWith('did:')
    ? identifier
    : await handleResolver.resolve(identifier);
  if (!did) throw new Error(`Can't resolve ${identifier}`);
  const document = await didResolver.resolve(did);
  const pds = document.service?.find((service) => service.id.endsWith('#atproto_pds'));
  if (!pds) throw new Error(`No PDS for ${did}`);
  return pds.serviceEndpoint.replace(/\/+$/, '');
}

async function xrpc(service, method, body, token) {
  const response = await fetch(`${service}/xrpc/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = new Error(`${method} failed: ${response.status} ${await response.text()}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

/** Whether the account is configured: not locally, unless you set it. */
export const hasAccount = () => Boolean(process.env.BLUESKY_IDENTIFIER && process.env.BLUESKY_APP_PASSWORD);

/**
 * Signs in to the account: `{ did, call(method, body) }`, where `call` runs a
 * `com.atproto.repo.*` procedure on its repository. Null, with a warning,
 * when it isn't configured; throws when it can't sign in. A failed call
 * throws an Error with the answer's `status`.
 */
export async function openRepo() {
  if (!hasAccount()) {
    console.warn('BLUESKY_IDENTIFIER and BLUESKY_APP_PASSWORD are not configured');
    return null;
  }
  const identifier = process.env.BLUESKY_IDENTIFIER;
  const service = await serviceFor(identifier);
  const session = await xrpc(service, 'com.atproto.server.createSession', {
    identifier,
    password: process.env.BLUESKY_APP_PASSWORD,
  });
  return {
    did: session.did,
    call: (method, body) => xrpc(service, method, { repo: session.did, ...body }, session.accessJwt),
  };
}
