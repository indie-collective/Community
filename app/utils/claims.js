// Claiming an organisation (#426): what backs up the Bluesky account on its
// page, which any member can edit. Pure: the reading and writing is in
// data/claims.server.

/** The Bluesky accounts an HTML page links to (handles or DIDs), each once. */
export function linkedAccounts(html) {
  const found = String(html ?? '').matchAll(/https?:\/\/(?:www\.)?bsky\.app\/profile\/([a-z0-9.:_-]+)/gi);
  return [...new Set(Array.from(found, ([, account]) => account.toLowerCase().replace(/[.:]+$/, '')))];
}

/** Whether a handle is a website's own domain: studio.com for https://www.studio.com. */
export function isSiteDomain(handle, site) {
  if (!handle || !URL.canParse(site ?? '')) return false;
  return new URL(site).hostname.toLowerCase().replace(/^www\./, '') === handle.toLowerCase();
}

/**
 * What proves that a website and a Bluesky account go together: 'domain',
 * 'link' when it's the only account the site's page (`html`) links to (a page
 * linking to several may link to its staff), or null.
 */
export function siteProof({ handle, did, site, html = null }) {
  if (isSiteDomain(handle, site)) return 'domain';
  const accounts = linkedAccounts(html);
  return accounts.length === 1 && [handle?.toLowerCase(), did].includes(accounts[0]) ? 'link' : null;
}

/** Whether a change (`{ operation, data }`) set the website or the Bluesky account. */
export function changesProof({ operation, data }) {
  if (operation === 'delete') return false;
  // Old rows (#151) hold the whole record, whatever changed: take no chances.
  if (data?.v !== 2) return true;
  return ['site', 'bsky_handle'].some((field) => field in (data.after ?? {}) && (operation !== 'create' || data.after[field]));
}
