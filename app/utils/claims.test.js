import { describe, expect, it } from 'vitest';

import { changesProof, isSiteDomain, linkedAccounts, siteProof } from './claims';

const link = (account) => `<a href="https://bsky.app/profile/${account}">Bluesky</a>`;

describe('siteProof', () => {
  const org = { handle: 'studio.bsky.social', did: 'did:plc:studio', site: 'https://studio.example/' };

  it('takes the website’s own domain, and no other', () => {
    expect(siteProof({ ...org, handle: 'studio.example' })).toBe('domain');
    expect(isSiteDomain('Studio.example', 'https://www.studio.example/about')).toBe(true);
    expect(isSiteDomain('example', 'https://studio.example')).toBe(false);
    expect(isSiteDomain('me.studio.example', 'https://studio.example')).toBe(false);
    expect(isSiteDomain('studio.example', 'studio.example')).toBe(false);
    expect(isSiteDomain(null, null)).toBe(false);
  });

  it('takes a website that links to that account, by handle or DID', () => {
    expect(siteProof({ ...org, html: link('Studio.bsky.social') + link('studio.bsky.social') })).toBe('link');
    expect(siteProof({ ...org, html: link('did:plc:studio') })).toBe('link');
  });

  it('refuses another account, several, or none', () => {
    expect(siteProof({ ...org, html: link('other.bsky.social') })).toBeNull();
    expect(siteProof({ ...org, html: link('studio.bsky.social') + link('artist.bsky.social') })).toBeNull();
    expect(siteProof({ ...org, html: link('studio.bsky.social.evil.example') })).toBeNull();
    expect(siteProof({ ...org, html: '<p>Hello</p>' })).toBeNull();
    expect(siteProof(org)).toBeNull();
  });
});

it('lists the accounts a page links to, posts included', () => {
  expect(linkedAccounts('https://bsky.app/profile/a.example/post/3k "https://www.bsky.app/profile/a.example"')).toEqual(['a.example']);
});

it('knows which changes touch the proof', () => {
  const update = (after) => ({ operation: 'update', data: { v: 2, after } });
  expect(changesProof(update({ site: 'https://x.example' }))).toBe(true);
  expect(changesProof(update({ bsky_handle: null }))).toBe(true);
  expect(changesProof(update({ about: 'x' }))).toBe(false);
  expect(changesProof({ operation: 'create', data: { v: 2, after: { site: null, bsky_handle: null } } })).toBe(false);
  expect(changesProof({ operation: 'create', data: { v: 2, after: { site: 'https://x.example' } } })).toBe(true);
  expect(changesProof({ operation: 'update', data: { name: 'x' } })).toBe(true);
});
