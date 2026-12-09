/**
 * Backend Storage: buckets, uploads, downloads, signed URLs and image transforms.
 *
 * ```ts
 * import { storage } from '@naijacloud/backend/storage'
 *
 * const { data, error } = await storage.from('avatars').upload(`${userId}/me.png`, file)
 * ```
 *
 * @module storage
 */

import { StorageClient } from '../storage'
import type { StorageClientOptions } from '../storage'
import { checkApiKeyFormat, fetchWithAuth } from '../client/lib/fetch'
import { DEFAULT_HEADERS } from '../client/lib/constants'
import { validateBackendUrl } from '../client/lib/helpers'
import { resolveConfig } from '../shared/config'
import { getDefault, lazy } from '../shared/defaults'
import { sessionTokenGetter, type SessionSource } from '../shared/session'
import { getDefaultAuth } from './auth'

export * from '../storage'
export { configure } from '../shared/defaults'

export interface CreateStorageOptions extends SessionSource, StorageClientOptions {
  /** Extra headers sent with every request. */
  headers?: Record<string, string>
  /** A custom fetch implementation. */
  fetch?: typeof fetch
}

/**
 * Create a Storage client for a Backend.
 *
 * @param url The Backend's URL. Defaults to configure() or NAIJACLOUD_BACKEND_URL.
 * @param key A publishable key (browsers) or secret key (servers). Defaults to configure()
 *   or NAIJACLOUD_BACKEND_KEY.
 * @param options `auth` (or `accessToken`) so storage policies see the signed-in user.
 */
export function createStorage(
  url?: string,
  key?: string,
  options: CreateStorageOptions = {}
): StorageClient {
  const config = resolveConfig(url, key)
  const base = validateBackendUrl(config.url)
  checkApiKeyFormat(config.key)
  const { headers, fetch: customFetch, auth, accessToken, ...storageOptions } = options
  return new StorageClient(
    new URL('storage/v1', base).href,
    { ...DEFAULT_HEADERS, ...headers },
    fetchWithAuth(config.key, config.url, sessionTokenGetter({ auth, accessToken }), customFetch),
    storageOptions
  )
}

/** The ready-made Storage client's instance, created on first use. */
export function getDefaultStorage(): StorageClient {
  return getDefault('storage', () =>
    createStorage(undefined, undefined, { auth: getDefaultAuth() })
  )
}

/** The ready-made Storage client, authorised by the ready-made `auth`'s session. */
export const storage: StorageClient = lazy(getDefaultStorage)
