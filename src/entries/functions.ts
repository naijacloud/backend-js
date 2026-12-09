/**
 * Call the Backend's Functions.
 *
 * ```ts
 * import { functions } from '@naijacloud/backend/functions'
 *
 * const { data, error } = await functions.invoke('hello', { body: { name: 'Ada' } })
 * ```
 *
 * Inside a Function, `corsHeaders` answers browser preflight requests.
 *
 * @module functions
 */

import { FunctionsClient, FunctionRegion } from '../functions'
import { checkApiKeyFormat, fetchWithAuth } from '../client/lib/fetch'
import { DEFAULT_HEADERS } from '../client/lib/constants'
import { validateBackendUrl } from '../client/lib/helpers'
import { resolveConfig } from '../shared/config'
import { getDefault, lazy } from '../shared/defaults'
import { sessionTokenGetter, type SessionSource } from '../shared/session'
import { getDefaultAuth } from './auth'

export * from '../functions'
export { corsHeaders, type CorsHeaders } from '../functions/cors'
export { configure } from '../shared/defaults'

export interface CreateFunctionsOptions extends SessionSource {
  /** Extra headers sent with every invocation. */
  headers?: Record<string, string>
  /** A custom fetch implementation. */
  fetch?: typeof fetch
  /** Kept for supabase-js compatibility; a Backend's Functions run in its own region. */
  region?: FunctionRegion
}

/**
 * Create a Functions client for a Backend.
 *
 * @param url The Backend's URL. Defaults to configure() or NAIJACLOUD_BACKEND_URL.
 * @param key A publishable key (browsers) or secret key (servers). Defaults to configure()
 *   or NAIJACLOUD_BACKEND_KEY.
 * @param options `auth` (or `accessToken`) so a Function receives the user's token.
 */
export function createFunctions(
  url?: string,
  key?: string,
  options: CreateFunctionsOptions = {}
): FunctionsClient {
  const config = resolveConfig(url, key)
  const base = validateBackendUrl(config.url)
  checkApiKeyFormat(config.key)
  return new FunctionsClient(new URL('functions/v1', base).href, {
    headers: { ...DEFAULT_HEADERS, ...options.headers },
    // A new-format key never stands in for a user's token here: Functions with
    // verify_jwt would refuse it as a JWT (spec/PROTOCOL.md, Functions).
    customFetch: fetchWithAuth(config.key, config.url, sessionTokenGetter(options), options.fetch, {
      omitApiKeyAsBearer: true,
    }),
    region: options.region,
  })
}

/** The ready-made Functions client's instance, created on first use. */
export function getDefaultFunctions(): FunctionsClient {
  return getDefault('functions', () =>
    createFunctions(undefined, undefined, { auth: getDefaultAuth() })
  )
}

/** The ready-made Functions client, authorised by the ready-made `auth`'s session. */
export const functions: FunctionsClient = lazy(getDefaultFunctions)
