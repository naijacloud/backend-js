/**
 * The Backend's instant REST API: query your Postgres tables, views and functions.
 *
 * ```ts
 * import { db } from '@naijacloud/backend/db'
 *
 * const { data, error } = await db.from('todos').select('id, title').eq('done', false)
 * ```
 *
 * The ready-made `db` sends the signed-in user's token from the ready-made `auth`, so row
 * level security sees who is asking.
 *
 * @module db
 */

import { PostgrestClient } from '../db'
import type { GenericSchema, ClientServerOptions } from '../db/types/common/common'
import { checkApiKeyFormat, fetchWithAuth, resolveFetch } from '../client/lib/fetch'
import { DEFAULT_HEADERS } from '../client/lib/constants'
import { validateBackendUrl } from '../client/lib/helpers'
import { resolveConfig } from '../shared/config'
import { getDefault, lazy } from '../shared/defaults'
import { sessionTokenGetter, type SessionSource } from '../shared/session'
import { getDefaultAuth } from './auth'

export {
  PostgrestClient as DbClient,
  PostgrestClient,
  PostgrestQueryBuilder,
  PostgrestFilterBuilder,
  PostgrestTransformBuilder,
  PostgrestBuilder,
  PostgrestError,
} from '../db'
export type {
  PostgrestResponse,
  PostgrestResponseFailure,
  PostgrestResponseSuccess,
  PostgrestSingleResponse,
  PostgrestMaybeSingleResponse,
  PostgrestOpenApiSpec,
  PostgrestQueryBuilderOptions,
  PostgrestClientOptions,
} from '../db'
export type { QueryResult, QueryData, QueryError } from '../client/lib/types'
export { configure } from '../shared/defaults'

export interface CreateDbOptions<SchemaName = string> extends SessionSource {
  /** The Postgres schema to query. It must be one of the Backend's exposed schemas. Default `public`. */
  schema?: SchemaName
  /** Extra headers sent with every request. */
  headers?: Record<string, string>
  /** A custom fetch implementation. */
  fetch?: typeof fetch
  /** Abort a request after this many milliseconds. */
  timeout?: number
  /** Longest URL before a GET is refused, in characters. */
  urlLengthLimit?: number
  /** Retry idempotent requests that fail with a network error or 503/520. Default true. */
  retry?: boolean
}

/**
 * Create a database client for a Backend.
 *
 * @param url The Backend's URL. Defaults to configure() or NAIJACLOUD_BACKEND_URL.
 * @param key A publishable key (browsers) or secret key (servers). Defaults to configure()
 *   or NAIJACLOUD_BACKEND_KEY.
 * @param options `auth` (or `accessToken`) to send a user's token; `schema`; `timeout`.
 *
 * @example Typed with generated types
 * ```ts
 * import type { Database } from './database.types'
 * const db = createDb<Database>(url, key, { auth })
 * ```
 */
export function createDb<
  Database = any,
  SchemaName extends string & keyof Omit<Database, '__InternalSupabase'> =
    'public' extends keyof Omit<Database, '__InternalSupabase'>
      ? 'public'
      : string & keyof Omit<Database, '__InternalSupabase'>,
>(
  url?: string,
  key?: string,
  options: CreateDbOptions<SchemaName> = {}
): PostgrestClient<
  Database,
  Database extends { __InternalSupabase: infer I extends ClientServerOptions } ? I : {},
  SchemaName,
  Omit<Database, '__InternalSupabase'>[SchemaName] extends GenericSchema
    ? Omit<Database, '__InternalSupabase'>[SchemaName]
    : any
> {
  const config = resolveConfig(url, key)
  const base = validateBackendUrl(config.url)
  checkApiKeyFormat(config.key)
  const getToken = sessionTokenGetter(options)

  return new PostgrestClient(new URL('rest/v1', base).href, {
    headers: { ...DEFAULT_HEADERS, ...options.headers },
    schema: (options.schema ?? 'public') as SchemaName,
    fetch: resolveFetch(options.fetch),
    wrapFetch: (f) => fetchWithAuth(config.key, config.url, getToken, f),
    timeout: options.timeout,
    urlLengthLimit: options.urlLengthLimit,
    retry: options.retry,
  })
}

/** The ready-made database client's instance, created on first use. */
export function getDefaultDb(): PostgrestClient {
  return getDefault('db', () => createDb(undefined, undefined, { auth: getDefaultAuth() }))
}

/**
 * The ready-made database client, configured from configure() or the environment, and
 * authorised by the ready-made `auth`'s session.
 */
export const db: PostgrestClient = lazy(getDefaultDb)
