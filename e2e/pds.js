// A local stand-in for a member's or a studio's AT Protocol account (#428,
// #426): the directory of accounts, its server's OAuth, and its records. The
// server under test finds it through PLC_DIRECTORY (scripts/e2e-server.mjs).
import { createServer } from 'node:http';

export const HOST = 'http://127.0.0.1:3194';
export const DID = `did:plc:${'a'.repeat(24)}`;
export const OTHER = `did:plc:${'b'.repeat(24)}`;
export const RSVP = 'community.lexicon.calendar.rsvp';

/** What the stand-in holds, and how it behaves: a spec changes it as it goes. */
export const freshPds = () => ({
  records: new Map(),
  calls: [],
  pushed: [],
  revoked: 0,
  serial: 0,
  // The tokens that work; a refresh token works once.
  access: null,
  refresh: null,
  refreshes: 0,
  // How it behaves.
  signsInAs: DID,
  denies: false,
  scope: `atproto repo:${RSVP}`,
  withdrawn: false,
  down: false,
  expiresIn: 3600,
  // A studio's website.
  website: '',
});

const metadata = {
  issuer: HOST,
  authorization_endpoint: `${HOST}/authorize`,
  token_endpoint: `${HOST}/token`,
  pushed_authorization_request_endpoint: `${HOST}/par`,
  revocation_endpoint: `${HOST}/revoke`,
  require_pushed_authorization_requests: true,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  token_endpoint_auth_signing_alg_values_supported: ['ES256'],
  dpop_signing_alg_values_supported: ['ES256'],
  scopes_supported: ['atproto'],
  authorization_response_iss_parameter_supported: true,
  client_id_metadata_document_supported: true,
};

function answer(pds, req, res, text) {
  const url = new URL(req.url, HOST);
  const json = (status, data, headers = {}) => res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(data));
  const path = decodeURIComponent(url.pathname);
  if (path.startsWith('/did:plc:'))
    return json(200, {
      id: path.slice(1),
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: HOST }],
    });
  if (path === '/.well-known/oauth-protected-resource') return json(200, { resource: HOST, authorization_servers: [HOST] });
  if (path === '/.well-known/oauth-authorization-server') return json(200, metadata);
  if (path === '/par') {
    pds.pushed.push(Object.fromEntries(new URLSearchParams(text)));
    return json(201, { request_uri: 'urn:request', expires_in: 60 });
  }
  if (path === '/authorize') {
    const { redirect_uri, state } = pds.pushed.at(-1);
    // The loopback address is this server's too, but the session's cookie is localhost's.
    const back = new URL(redirect_uri.replace('127.0.0.1', 'localhost'));
    back.search = new URLSearchParams({ state, iss: HOST, ...(pds.denies ? { error: 'access_denied' } : { code: 'code' }) });
    return res.writeHead(302, { Location: back.href }).end();
  }
  if (path === '/token') {
    const form = new URLSearchParams(text);
    if (form.get('grant_type') === 'refresh_token') {
      if (pds.withdrawn || form.get('refresh_token') !== pds.refresh) return json(400, { error: 'invalid_grant' });
      pds.refreshes += 1;
    }
    pds.serial += 1;
    pds.access = `secret-access-${pds.serial}`;
    pds.refresh = `secret-refresh-${pds.serial}`;
    return json(200, {
      access_token: pds.access,
      refresh_token: pds.refresh,
      token_type: 'DPoP',
      scope: pds.scope,
      sub: pds.signsInAs,
      expires_in: pds.expiresIn,
    });
  }
  if (path === '/revoke') {
    pds.revoked += 1;
    return json(200, {});
  }
  if (path.startsWith('/xrpc/')) {
    const method = path.replace('/xrpc/com.atproto.repo.', '');
    const body = JSON.parse(text);
    pds.calls.push({ method, ...body });
    if (pds.down) return json(503, { error: 'Unavailable' });
    if (pds.withdrawn || req.headers.authorization !== `DPoP ${pds.access}`)
      return json(401, { error: 'invalid_token' }, { 'WWW-Authenticate': 'DPoP error="invalid_token"' });
    if (method === 'putRecord') pds.records.set(body.rkey, body.record);
    if (method === 'deleteRecord') pds.records.delete(body.rkey);
    return json(200, { uri: `at://${body.repo}/${body.collection}/${body.rkey}`, cid: 'cid' });
  }
  if (path === '/website') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(pds.website);
  return json(404, {});
}

/** Starts it, with what `current()` gives at each request; returns how to stop it. */
export async function startPds(current) {
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => answer(current(), req, res, text));
  });
  await new Promise((resolve) => server.listen(3194, '127.0.0.1', resolve));
  return () => new Promise((resolve) => server.close(resolve));
}
