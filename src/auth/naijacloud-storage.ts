// Naijacloud: where a session is kept, and how a session saved by supabase-js is picked up.
//
// supabase-js keeps the session under `sb-<ref>-auth-token` (plus `-code-verifier` and
// `-user` companions). We keep ours under `nc-<ref>-auth-token`. So that moving an app
// from supabase-js to @naijacloud/backend doesn't sign every user out, a read that finds
// nothing under our key looks once under the supabase-js key and moves what it finds.
// The supabase-js entry is removed once moved, and again on every removal of ours, so a
// signed-out session can never be brought back from it.

import { supportsLocalStorage } from './lib/helpers'
import type { SupportedStorage } from './lib/types'

const PREFIX = 'nc-'
const LEGACY_PREFIX = 'sb-'

/**
 * The default storage key for a Backend: `nc-<ref>-auth-token`, where `<ref>` is the first
 * label of the Backend's host.
 */
export function defaultAuthStorageKey(baseUrl: URL): string {
  return `${PREFIX}${baseUrl.hostname.split('.')[0]}-auth-token`
}

/** The supabase-js key a Naijacloud key replaces, or null when there isn't one. */
export function legacyKeyFor(key: string, storageKey: string): string | null {
  if (!storageKey.startsWith(PREFIX) || !key.startsWith(storageKey)) return null
  return LEGACY_PREFIX + key.slice(PREFIX.length)
}

/**
 * Wrap the session storage so reads fall back to the supabase-js key once.
 *
 * Returns `storage` unchanged when the caller chose their own storage key (it isn't ours to
 * translate), and `undefined` when there is no storage and no localStorage, so auth keeps
 * its in-memory default.
 */
export function wrapAuthStorage(
  storage: SupportedStorage | undefined,
  storageKey: string | undefined
): SupportedStorage | undefined {
  if (!storageKey || !storageKey.startsWith(PREFIX)) return storage

  let base: SupportedStorage | undefined = storage
  if (!base && supportsLocalStorage()) base = globalThis.localStorage
  if (!base) return undefined
  const inner = base

  const wrapped: SupportedStorage = {
    isServer: inner.isServer,
    async getItem(key: string) {
      const value = await inner.getItem(key)
      if (value !== null && value !== undefined) return value
      const legacy = legacyKeyFor(key, storageKey)
      if (!legacy) return value
      const old = await inner.getItem(legacy)
      if (old === null || old === undefined) return value
      await inner.setItem(key, old)
      await inner.removeItem(legacy)
      return old
    },
    setItem: (key: string, value: string) => inner.setItem(key, value),
    async removeItem(key: string) {
      await inner.removeItem(key)
      const legacy = legacyKeyFor(key, storageKey)
      if (legacy) await inner.removeItem(legacy)
    },
  }
  return wrapped
}

/**
 * The `storage` and `userStorage` auth options with the session storage wrapped. When the
 * caller passed the same object for both, both get the same wrapper, because auth compares
 * them by identity.
 */
export function resolveAuthStorage(opts: {
  storage?: SupportedStorage
  userStorage?: SupportedStorage
  storageKey?: string
}): { storage?: SupportedStorage; userStorage?: SupportedStorage } {
  const storage = wrapAuthStorage(opts.storage, opts.storageKey)
  const userStorage =
    opts.userStorage && Object.is(opts.userStorage, opts.storage) ? storage : opts.userStorage
  return { storage, userStorage }
}
