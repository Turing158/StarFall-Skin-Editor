import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSkinId } from './skinId';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => { vi.unstubAllGlobals(); });

describe('local skin IDs', () => {
  it('uses the native UUID generator when available', () => {
    const id = '12345678-1234-4567-89ab-123456789abc';
    const randomUUID = vi.fn(() => id);
    const getRandomValues = vi.fn();
    vi.stubGlobal('crypto', { randomUUID, getRandomValues });
    expect(createSkinId()).toBe(id);
    expect(randomUUID).toHaveBeenCalledOnce();
    expect(getRandomValues).not.toHaveBeenCalled();
  });

  it('generates a UUID with getRandomValues when randomUUID is unavailable', () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => bytes.fill(255));
    vi.stubGlobal('crypto', { getRandomValues });
    expect(createSkinId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(getRandomValues).toHaveBeenCalledOnce();
  });

  it('keeps independent skin IDs distinct without randomUUID', () => {
    const nativeCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: nativeCrypto.getRandomValues.bind(nativeCrypto) });
    const ids = Array.from({ length: 1000 }, createSkinId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => uuidPattern.test(id))).toBe(true);
  });

  it('still generates local IDs when the Crypto API is entirely absent', () => {
    vi.stubGlobal('crypto', undefined);
    const first = createSkinId();
    const second = createSkinId();
    expect(first).toMatch(uuidPattern);
    expect(second).toMatch(uuidPattern);
    expect(first).not.toBe(second);
  });
});
