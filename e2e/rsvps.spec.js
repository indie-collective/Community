import AxeBuilder from '@axe-core/playwright';
import { and, eq, inArray } from 'drizzle-orm';

import { db, eventParticipants, eventRecords, events, people, retryBusy, rsvpAccounts, rsvpRecords, searchText, setFlag } from './db.js';
import { expect, test, MEMBER, signIn } from './helpers';

// #428: members' RSVPs saved to their own account. A local stand-in plays the
// directory of accounts, and the member's server: its OAuth and its records.

const HOST = 'http://127.0.0.1:3194';
const DID = `did:plc:${'a'.repeat(24)}`;
const OTHER = `did:plc:${'b'.repeat(24)}`;
const RSVP = 'community.lexicon.calendar.rsvp';
const DAY = 86400000;

let server;
let member;
let pds;
const freshPds = () => ({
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

function answer(req, res, text) {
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
  return json(404, {});
}

const made = [];
async function makeEvent(name) {
  const [event] = await retryBusy(() =>
    db
      .insert(events)
      .values({ name, startsAt: new Date(Date.now() + DAY), endsAt: new Date(Date.now() + 2 * DAY), searchText: searchText(name) })
      .returning()
  );
  made.push(event.id);
  const uri = `at://did:plc:indieco/community.lexicon.calendar.event/${event.id}`;
  await retryBusy(() => db.insert(eventRecords).values({ eventId: event.id, rkey: event.id, uri, cid: `cid-${event.id}`, hash: 'x' }));
  return { ...event, uri };
}

const account = async () => (await retryBusy(() => db.select().from(rsvpAccounts).where(eq(rsvpAccounts.personId, member.id))))[0];
const subjects = () => [...pds.records.values()].map((record) => record.subject.uri).sort();
const isGoing = async (event) =>
  (
    await retryBusy(() =>
      db.select().from(eventParticipants).where(and(eq(eventParticipants.eventId, event.id), eq(eventParticipants.personId, member.id)))
    )
  ).length === 1;

const join = (page, event) => page.request.post(`/event/${event.id}/join`);
const leave = (page, event) => page.request.post(`/event/${event.id}/leave`);

async function connect(page, { all = false } = {}) {
  await page.goto('/profile');
  if (all) await page.getByText("Also save the upcoming events I've already joined").click();
  await page.getByRole('button', { name: /Save my RSVPs|Connect again/ }).click();
  await page.waitForURL(/rsvps=/);
}

test.beforeAll(async () => {
  const { createServer } = await import('node:http');
  server = createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => answer(req, res, text));
  });
  await new Promise((resolve) => server.listen(3194, '127.0.0.1', resolve));
  [member] = await retryBusy(() => db.select().from(people).where(eq(people.email, MEMBER)));
  await retryBusy(() => db.update(people).set({ did: DID }).where(eq(people.id, member.id)));
});

const clean = async () => {
  pds = freshPds();
  await retryBusy(() => db.delete(rsvpRecords));
  await retryBusy(() => db.delete(rsvpAccounts));
  if (made.length > 0) {
    await retryBusy(() => db.delete(eventRecords).where(inArray(eventRecords.eventId, made)));
    await retryBusy(() => db.delete(events).where(inArray(events.id, made)));
    made.length = 0;
  }
};
test.beforeEach(async ({ page }) => {
  await clean();
  await setFlag('rsvps', 'on');
  await signIn(page, MEMBER);
});
test.afterAll(async () => {
  await clean();
  await setFlag('rsvps', null);
  await retryBusy(() => db.update(people).set({ did: member.did, profileHidden: member.profileHidden }).where(eq(people.id, member.id)));
  await new Promise((resolve) => server.close(resolve));
});

test('after choosing to, joining saves an RSVP and leaving deletes it', async ({ page }) => {
  const before = await makeEvent('Joined Before');
  const event = await makeEvent('Joined After');
  await join(page, before);

  // Asked on the page of an event they're going to.
  await page.goto(`/event/${before.id}`);
  await page.getByTestId('rsvp-notice').getByRole('link', { name: 'Find out more' }).click();
  await expect(page.getByText('These RSVPs are public')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('section[aria-labelledby="rsvps"]').analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => v.id)).toEqual([]);
  // Nothing was written, nor access asked for, until then.
  expect(pds.pushed).toHaveLength(0);

  await connect(page);
  await expect(page.getByText('Your RSVPs are now saved on your account.')).toBeVisible();
  expect(pds.pushed).toHaveLength(1);
  expect(pds.pushed[0].scope).toBe(`atproto repo:${RSVP}`);

  await join(page, event);
  await expect.poll(subjects).toEqual([event.uri]);
  expect([...pds.records.values()][0]).toEqual({
    $type: RSVP,
    subject: { uri: event.uri, cid: `cid-${event.id}` },
    status: `${RSVP}#going`,
  });
  // Encrypted, with no trace of the tokens or of the key.
  const { session } = await account();
  expect(session).toBeTruthy();
  for (const secret of ['secret-', 'dpopJwk', DID]) expect(session + atob(session.split('.')[1])).not.toContain(secret);
  // And never sent to the page.
  const html = await (await page.request.get('/profile')).text();
  expect(html).not.toContain('secret-');
  expect(html).not.toContain(session);
  await page.goto(`/event/${event.id}`);
  await expect(page.getByTestId('rsvp-notice')).toHaveCount(0);

  await leave(page, event);
  await expect.poll(subjects).toEqual([]);
  expect(await isGoing(event)).toBe(false);
});

test('events already joined are saved only when asked', async ({ page }) => {
  const event = await makeEvent('Joined Already');
  await join(page, event);
  await connect(page, { all: true });
  await expect.poll(subjects).toEqual([event.uri]);
});

test('tokens that ran out are renewed, once each, even with two events joined at once', async ({ page }) => {
  const [a, b] = [await makeEvent('At Once A'), await makeEvent('At Once B')];
  // Already due for renewal at every use.
  pds.expiresIn = 1;
  await connect(page);
  await Promise.all([join(page, a), join(page, b)]);
  await expect.poll(subjects, { timeout: 20_000 }).toEqual([a.uri, b.uri].sort());
  expect(pds.refreshes).toBeGreaterThan(0);
  expect((await account()).status).toBe('connected');
});

test('joining and leaving work while the account is unreachable, and it catches up as the same record', async ({ page }) => {
  const event = await makeEvent('Unreachable');
  const other = await makeEvent('Back Again');
  await connect(page);
  pds.down = true;
  expect((await join(page, event)).ok()).toBe(true);
  expect(await isGoing(event)).toBe(true);
  await expect.poll(async () => (await account()).error).toContain('503');
  await page.goto('/profile');
  await expect(page.getByText("Your account couldn't be reached last time.")).toBeVisible();
  expect((await account()).status).toBe('connected');

  pds.down = false;
  await join(page, other);
  await expect.poll(subjects).toEqual([event.uri, other.uri].sort());
  const keys = pds.calls.filter((call) => call.record?.subject.uri === event.uri).map((call) => call.rkey);
  expect(keys.length).toBeGreaterThan(1);
  expect(new Set(keys).size).toBe(1);
  await expect.poll(async () => (await account()).error).toBeNull();
});

test('when access is withdrawn, it stops, says so, and can be connected again', async ({ page }) => {
  const event = await makeEvent('Withdrawn');
  await connect(page);
  pds.withdrawn = true;
  await join(page, event);
  await expect.poll(async () => (await account()).status).toBe('lost');
  expect((await account()).session).toBeNull();
  expect(await isGoing(event)).toBe(true);
  // Nothing more is tried.
  const tried = pds.calls.length;
  await leave(page, event);
  await join(page, event);
  await page.goto(`/event/${event.id}`);
  await expect(page.getByTestId('rsvp-notice')).toContainText("We can't save RSVPs on your account any more");
  expect(pds.calls).toHaveLength(tried);

  // It carries on from when they first chose to: this event is saved.
  pds.withdrawn = false;
  await connect(page);
  await expect.poll(subjects).toEqual([event.uri]);
});

test('turning it off deletes the tokens, and the RSVPs if asked', async ({ page }) => {
  const event = await makeEvent('Turned Off');
  await connect(page);
  await join(page, event);
  await expect.poll(subjects).toEqual([event.uri]);

  // They can't be deleted: it stays on, and says so.
  await page.goto('/profile');
  pds.down = true;
  await page.getByText('Also delete the RSVPs saved on my account (1)').click();
  await page.getByRole('button', { name: 'Turn it off' }).click();
  await expect(page.getByText("Your RSVPs couldn't all be deleted")).toBeVisible();
  expect((await account()).status).toBe('connected');

  // Still ticked.
  pds.down = false;
  await expect(page.getByRole('checkbox', { name: /Also delete the RSVPs/ })).toBeChecked();
  await page.getByRole('button', { name: 'Turn it off' }).click();
  await expect(page.getByText('We no longer have access to your account.')).toBeVisible();
  expect(subjects()).toEqual([]);
  expect(pds.revoked).toBeGreaterThan(0);
  expect(await account()).toMatchObject({ status: 'off', session: null });
  expect(await isGoing(event)).toBe(true);
});

test('turned off without deleting, the RSVPs stay, and connecting again adds no second one', async ({ page }) => {
  const event = await makeEvent('Kept');
  await connect(page);
  await join(page, event);
  await expect.poll(subjects).toEqual([event.uri]);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Turn it off' }).click();
  await expect(page.getByText('We no longer have access to your account.')).toBeVisible();
  expect(subjects()).toEqual([event.uri]);
  // Leaving now can't reach it; connecting again does.
  await connect(page, { all: true });
  await leave(page, event);
  await expect.poll(subjects).toEqual([]);
});

test('another account, a refusal or less access than needed saves nothing', async ({ page }) => {
  pds.signsInAs = OTHER;
  await connect(page);
  await expect(page.getByText("That isn't the account you sign in with here.")).toBeVisible();
  expect(pds.revoked).toBe(1);
  Object.assign(pds, { signsInAs: DID, denies: true });
  await connect(page);
  await expect(page.getByText("We couldn't connect to your account.")).toBeVisible();
  Object.assign(pds, { denies: false, scope: 'atproto' });
  await connect(page);
  await expect(page.getByText("Saving RSVPs wasn't allowed.")).toBeVisible();
  expect(await account()).toBeUndefined();
});

test('members are asked once, and warned when their profile is hidden', async ({ page }) => {
  const event = await makeEvent('Asked Once');
  await page.goto(`/event/${event.id}`);
  await expect(page.getByTestId('rsvp-notice')).toHaveCount(0);
  await join(page, event);
  await page.goto(`/event/${event.id}`);
  await page.getByRole('button', { name: 'No thanks' }).click();
  await expect(page.getByTestId('rsvp-notice')).toHaveCount(0);
  await page.goto('/profile');
  await expect(page.getByText('Your profile here is hidden')).toHaveCount(0);
  await retryBusy(() => db.update(people).set({ profileHidden: true }).where(eq(people.id, member.id)));
  await page.reload();
  await expect(page.getByText('Your profile here is hidden, but these RSVPs aren')).toBeVisible();
  await retryBusy(() => db.update(people).set({ profileHidden: false }).where(eq(people.id, member.id)));
});

test('with the flag off, nothing is offered or written, but it can be turned off; signing in asks for nothing new', async ({ page }) => {
  const event = await makeEvent('Flag Off');
  await connect(page);
  await setFlag('rsvps', 'off');
  await join(page, event);
  await page.goto(`/event/${event.id}`);
  expect(await isGoing(event)).toBe(true);
  expect(pds.calls).toHaveLength(0);
  expect((await page.request.post('/profile/rsvps', { form: { intent: 'connect' } })).status()).toBe(404);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Turn it off' }).click();
  await expect.poll(async () => (await account()).status).toBe('off');
  await page.goto('/profile');
  await expect(page.locator('#rsvps')).toHaveCount(0);

  const signInMetadata = await (await page.request.get('/oauth/client-metadata.json')).json();
  expect(signInMetadata.scope).toBe('atproto transition:email');
});
