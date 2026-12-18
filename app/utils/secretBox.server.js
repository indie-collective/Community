// Text encrypted with the site's secret (#428), for what the database mustn't
// hold in clear: neither it nor its backups have the key. AES-GCM, with a key
// derived from SESSION_SECRET. As for session cookies, SESSION_SECRET=new,old
// still opens what the old one sealed.

const encoder = new TextEncoder();

const secrets = () => {
  const all = process.env.SESSION_SECRET?.split(',').filter(Boolean) ?? [];
  if (all.length === 0) throw new Error('SESSION_SECRET is needed to encrypt.');
  return all;
};

async function keyFrom(secret) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode('secret-box') },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

const toBase64 = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** `text` encrypted. It only opens with the same `context`, e.g. whose it is. */
export async function seal(text, context) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    await keyFrom(secrets()[0]),
    encoder.encode(text)
  );
  return `${toBase64(iv)}.${toBase64(new Uint8Array(sealed))}`;
}

/** What was sealed, or null when it can't be opened. */
export async function unseal(box, context) {
  const [iv, sealed] = String(box ?? '').split('.');
  if (!iv || !sealed) return null;
  for (const secret of secrets()) {
    try {
      const text = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(iv), additionalData: encoder.encode(context) },
        await keyFrom(secret),
        fromBase64(sealed)
      );
      return new TextDecoder().decode(text);
    } catch {
      // Sealed with another secret.
    }
  }
  return null;
}
