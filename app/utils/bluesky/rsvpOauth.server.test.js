import { JoseKey } from '@atproto/jwk-jose';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../data/kv.server', () => ({}));

const { allowsRsvps, createRsvpClient, rsvpClientMetadata, rsvpRecord } = await import('./rsvpOauth.server');
const { clientMetadata } = await import('./oauth.server');

const ORIGIN = 'https://community.indieco.xyz';
afterEach(() => vi.unstubAllEnvs());

describe('rsvpClientMetadata', () => {
  it('is a client of its own, that may only write RSVPs', async () => {
    const metadata = await rsvpClientMetadata(ORIGIN);
    expect(metadata).toMatchObject({
      client_id: `${ORIGIN}/oauth/rsvp-client-metadata.json`,
      redirect_uris: [`${ORIGIN}/auth/bluesky/rsvps`],
      scope: 'atproto repo:community.lexicon.calendar.rsvp',
      token_endpoint_auth_method: 'none',
    });
    expect(clientMetadata(ORIGIN).scope).toBe('atproto transition:email');
  });

  it('is confidential with a key, publishing only its public half', async () => {
    const key = await JoseKey.generate(['ES256'], 'rsvp-1');
    vi.stubEnv('RSVP_OAUTH_KEY', JSON.stringify(key.privateJwk));
    // As published: in JSON.
    const metadata = JSON.parse(JSON.stringify(await rsvpClientMetadata(ORIGIN)));
    expect(metadata).toMatchObject({ token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_signing_alg: 'ES256' });
    expect(metadata.jwks.keys).toHaveLength(1);
    expect(metadata.jwks.keys[0]).toMatchObject({ kid: 'rsvp-1', kty: 'EC' });
    expect(metadata.jwks.keys[0]).not.toHaveProperty('d');
    expect(JSON.stringify(metadata)).not.toContain(key.privateJwk.d);
    // The library accepts it.
    await expect(createRsvpClient(ORIGIN, { sessionStore: {} })).resolves.toBeTruthy();
  });

  it('is a loopback client locally, even with a key', async () => {
    vi.stubEnv('RSVP_OAUTH_KEY', 'unused');
    const { client_id, token_endpoint_auth_method } = await rsvpClientMetadata('http://localhost:5173');
    expect(new URL(client_id).searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/auth/bluesky/rsvps');
    expect(token_endpoint_auth_method).toBe('none');
  });
});

it('knows whether RSVPs were allowed', () => {
  expect(allowsRsvps('atproto repo:community.lexicon.calendar.rsvp')).toBe(true);
  expect(allowsRsvps('atproto repo?collection=community.lexicon.calendar.rsvp')).toBe(true);
  expect(allowsRsvps('atproto')).toBe(false);
  expect(allowsRsvps(undefined)).toBe(false);
});

it('says who is going to what, and nothing else', () => {
  expect(rsvpRecord({ uri: 'at://did:plc:x/community.lexicon.calendar.event/1', cid: 'c1' })).toEqual({
    $type: 'community.lexicon.calendar.rsvp',
    subject: { uri: 'at://did:plc:x/community.lexicon.calendar.event/1', cid: 'c1' },
    status: 'community.lexicon.calendar.rsvp#going',
  });
});
