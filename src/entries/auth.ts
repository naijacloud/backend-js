/**
 * Naijacloud Backend Auth, usable on its own.
 *
 * ```ts
 * import { auth } from '@naijacloud/backend/auth'          // configured from the environment
 * import { createAuth } from '@naijacloud/backend/auth'    // or your own instance
 *
 * const { data, error } = await auth.signInWithPassword({ email, password })
 * ```
 *
 * Importing this entry bundles only Auth: no database, storage or realtime code.
 *
 * @module auth
 */

import { GoTrueClient } from '../auth'
import type { GoTrueClientOptions } from '../auth'
import { defaultAuthStorageKey, resolveAuthStorage } from '../auth/naijacloud-storage'
import { checkApiKeyFormat } from '../client/lib/fetch'
import { DEFAULT_AUTH_OPTIONS, DEFAULT_HEADERS } from '../client/lib/constants'
import { validateBackendUrl } from '../client/lib/helpers'
import { resolveConfig } from '../shared/config'
import { getDefault, lazy } from '../shared/defaults'

export * from '../auth'
export type { User as AuthUser, Session as AuthSession } from '../auth'
export { configure } from '../shared/defaults'
export type { BackendConfig } from '../shared/config'

export interface CreateAuthOptions
  extends Omit<GoTrueClientOptions, 'url' | 'headers' | 'hasCustomAuthorizationHeader'> {
  /** Extra headers sent with every Auth request. */
  headers?: Record<string, string>
}

/**
 * Create an Auth client for a Backend.
 *
 * @param url The Backend's URL. Defaults to configure() or NAIJACLOUD_BACKEND_URL.
 * @param key A publishable key (browsers) or secret key (servers, for `auth.admin`).
 *   Defaults to configure() or NAIJACLOUD_BACKEND_KEY.
 * @param options Session options: `persistSession`, `autoRefreshToken`, `storage`,
 *   `flowType` ('implicit' or 'pkce'), and the rest of the Auth client options.
 *
 * @example A server-side admin client
 * ```ts
 * const admin = createAuth(process.env.NAIJACLOUD_BACKEND_URL, process.env.NAIJACLOUD_BACKEND_SECRET_KEY, {
 *   persistSession: false,
 *   autoRefreshToken: false,
 * })
 * const { data } = await admin.admin.listUsers()
 * ```
 */
export function createAuth(url?: string, key?: string, options: CreateAuthOptions = {}): GoTrueClient {
  const config = resolveConfig(url, key)
  const base = validateBackendUrl(config.url)
  checkApiKeyFormat(config.key)

  const { headers = {}, storage, userStorage, storageKey: givenKey, ...rest } = options
  const storageKey = givenKey ?? defaultAuthStorageKey(base)

  return new GoTrueClient({
    ...DEFAULT_AUTH_OPTIONS,
    ...rest,
    ...resolveAuthStorage({ storage, userStorage, storageKey }),
    storageKey,
    url: new URL('auth/v1', base).href,
    headers: {
      ...DEFAULT_HEADERS,
      Authorization: `Bearer ${config.key}`,
      apikey: config.key,
      ...headers,
    },
    hasCustomAuthorizationHeader: Object.keys(headers).some(
      (name) => name.toLowerCase() === 'authorization'
    ),
  })
}

/** The ready-made Auth client's instance, created on first use. */
export function getDefaultAuth(): GoTrueClient {
  return getDefault('auth', () => createAuth())
}

/**
 * The ready-made Auth client, configured from configure() or the environment.
 * It is the same object as `auth` from '@naijacloud/backend', and its session authorises the
 * ready-made `db`, `storage`, `realtime` and `functions`.
 */
export const auth: GoTrueClient = lazy(getDefaultAuth)
