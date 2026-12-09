/**
 * The Naijacloud Backend SDK.
 *
 * Use the ready-made parts, configured from the environment:
 *
 * ```ts
 * import { auth, db, storage, realtime, functions } from '@naijacloud/backend'
 *
 * await auth.signInWithPassword({ email, password })
 * const { data } = await db.from('todos').select('*')
 * ```
 *
 * or one client with everything, for code moving from supabase-js:
 *
 * ```ts
 * import { createClient } from '@naijacloud/backend'
 *
 * const backend = createClient(url, key)
 * const { data } = await backend.from('todos').select('*')
 * ```
 *
 * Each part also has its own entry ('@naijacloud/backend/auth', '/db', '/storage',
 * '/realtime', '/functions') that bundles only that part.
 *
 * @module @naijacloud/backend
 */

import NaijacloudClient from '../client/NaijacloudClient'
import type { NaijacloudClientOptions } from '../client/lib/types'
import { resolveConfig } from '../shared/config'

// ---- Auth: everything auth exports, as supabase-js does
export * from '../auth'
export type { User as AuthUser, Session as AuthSession } from '../auth'

// ---- Database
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
  PostgrestSingleResponse,
  PostgrestMaybeSingleResponse,
  PostgrestOpenApiSpec,
  PostgrestQueryBuilderOptions,
} from '../db'

// ---- Storage
export {
  StorageClient,
  StorageError,
  StorageApiError,
  StorageUnknownError,
  isStorageError,
} from '../storage'
export type { FileObject, FileOptions, Bucket, SearchOptions, TransformOptions } from '../storage'

// ---- Functions
export {
  FunctionsClient,
  FunctionsHttpError,
  FunctionsFetchError,
  FunctionsRelayError,
  FunctionsError,
  FunctionRegion,
} from '../functions'
export type { FunctionInvokeOptions, FunctionsResponse } from '../functions'

// ---- Realtime: everything realtime exports, as supabase-js does
export * from '../realtime'

// ---- The full client
export { NaijacloudClient }
/** The same class as NaijacloudClient, under the name code moving from supabase-js uses. */
export { NaijacloudClient as SupabaseClient }
export type {
  NaijacloudClientOptions,
  /** The same type as NaijacloudClientOptions, under the supabase-js name. */
  NaijacloudClientOptions as SupabaseClientOptions,
  QueryResult,
  QueryData,
  QueryError,
  DatabaseWithoutInternals,
} from '../client/lib/types'

// ---- The parts on their own, and their ready-made instances
export { createAuth, auth, getDefaultAuth, type CreateAuthOptions } from './auth'
export { createDb, db, getDefaultDb, type CreateDbOptions } from './db'
export { createStorage, storage, getDefaultStorage, type CreateStorageOptions } from './storage'
export {
  createRealtime,
  realtime,
  getDefaultRealtime,
  followAuth,
  type CreateRealtimeOptions,
} from './realtime'
export {
  createFunctions,
  functions,
  getDefaultFunctions,
  type CreateFunctionsOptions,
} from './functions'
export { configure } from '../shared/defaults'
export type { BackendConfig } from '../shared/config'
export type { SessionSource } from '../shared/session'
export type { Fetch } from '../client/lib/types'
export { version } from '../version'

/**
 * Create one client with every part of a Backend: `auth`, `from`/`rpc`/`db`, `storage`,
 * `channel`/`realtime` and `functions`. It has the same shape as a supabase-js client, so
 * moving is a change of import.
 *
 * @param url The Backend's URL, e.g. `https://<ref>.backend.naijacloud.app`. Defaults to
 *   configure() or NAIJACLOUD_BACKEND_URL (then SUPABASE_URL).
 * @param key A publishable key in browsers; a secret key on servers only. Defaults to
 *   configure() or NAIJACLOUD_BACKEND_KEY (then SUPABASE_ANON_KEY).
 * @param options Client options; pass `authClient` to share the session of an existing
 *   auth client.
 */
export const createClient = <
  Database = any,
  SchemaNameOrClientOptions extends
    | (string & keyof Omit<Database, '__InternalSupabase'>)
    | { PostgrestVersion: string } = 'public' extends keyof Omit<Database, '__InternalSupabase'>
    ? 'public'
    : string & keyof Omit<Database, '__InternalSupabase'>,
  SchemaName extends string & keyof Omit<Database, '__InternalSupabase'> =
    SchemaNameOrClientOptions extends string & keyof Omit<Database, '__InternalSupabase'>
      ? SchemaNameOrClientOptions
      : 'public' extends keyof Omit<Database, '__InternalSupabase'>
        ? 'public'
        : string & keyof Omit<Omit<Database, '__InternalSupabase'>, '__InternalSupabase'>,
>(
  url?: string,
  key?: string,
  options?: NaijacloudClientOptions<SchemaName>
): NaijacloudClient<Database, SchemaNameOrClientOptions, SchemaName> => {
  const config = resolveConfig(url, key)
  return new NaijacloudClient<Database, SchemaNameOrClientOptions, SchemaName>(
    config.url,
    config.key,
    options
  )
}
