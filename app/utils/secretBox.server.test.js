import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { seal, unseal } from './secretBox.server';

beforeEach(() => vi.stubEnv('SESSION_SECRET', 'one'));
afterEach(() => vi.unstubAllEnvs());

describe('seal', () => {
  it('opens again, and never shows the text', async () => {
    const box = await seal('a token', 'did:plc:a');
    expect(box).not.toContain('a token');
    expect(await unseal(box, 'did:plc:a')).toBe('a token');
    expect(await seal('a token', 'did:plc:a')).not.toBe(box);
  });

  it('only opens for the same context, unchanged', async () => {
    const box = await seal('a token', 'did:plc:a');
    expect(await unseal(box, 'did:plc:b')).toBeNull();
    expect(await unseal(`${box.slice(0, -6)}AAAA==`, 'did:plc:a')).toBeNull();
    expect(await unseal(null, 'did:plc:a')).toBeNull();
  });

  it('survives a rotated secret, until the old one goes', async () => {
    const box = await seal('a token', 'x');
    vi.stubEnv('SESSION_SECRET', 'two,one');
    expect(await unseal(box, 'x')).toBe('a token');
    vi.stubEnv('SESSION_SECRET', 'two');
    expect(await unseal(box, 'x')).toBeNull();
  });
});
