/**
 * Backend Realtime: database changes, broadcast and presence over one WebSocket.
 *
 * ```ts
 * import { realtime } from '@naijacloud/backend/realtime'
 *
 * realtime
 *   .channel('todos')
 *   .on('postgres_changes', { event: '*', schema: 'public', table: 'todos' }, (change) => {
 *     console.log(change)
 *   })
 *   .subscribe()
 * ```
 *
 * @module realtime
 */

import { RealtimeClient } from '../realtime'
import type { RealtimeClientOptions } from '../realtime'
import type { GoTrueClient } from '../auth'
import { checkApiKeyFormat, fetchWithAuth } from '../client/lib/fetch'
import { DEFAULT_HEADERS } from '../client/lib/constants'
import { validateBackendUrl } from '../client/lib/helpers'
import { resolveConfig } from '../shared/config'
import { getDefault, lazy } from '../shared/defaults'
import { sessionTokenGetter, type SessionSource } from '../shared/session'
import { getDefaultAuth } from './auth'

export * from '../realtime'
export { configure } from '../shared/defaults'

export interface CreateRealtimeOptions
  extends SessionSource,
    Omit<RealtimeClientOptions, 'accessToken'> {}

/**
 * Keep the socket's token in step with the user's session: a sign-in or refresh sends the
 * new token to every channel, a sign-out drops back to the API key.
 */
export function followAuth(realtime: RealtimeClient, auth: GoTrueClient): () => void {
  let current: string | undefined
  const { data } = auth.onAuthStateChange((event, session) => {
    const token = session?.access_token
    if (
      (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION') &&
      current !== token
    ) {
      current = token
      void realtime.setAuth(token)
    } else if (event === 'SIGNED_OUT') {
      current = undefined
      void realtime.setAuth()
    }
  })
  return () => data.subscription.unsubscribe()
}

/**
 * Create a Realtime client for a Backend.
 *
 * @param url The Backend's URL. Defaults to configure() or NAIJACLOUD_BACKEND_URL.
 * @param key A publishable key (browsers) or secret key (servers). Defaults to configure()
 *   or NAIJACLOUD_BACKEND_KEY.
 * @param options `auth` (or `accessToken`) so channels join as the signed-in user; and the
 *   socket options (heartbeat, reconnect, transport, …).
 */
export function createRealtime(
  url?: string,
  key?: string,
  options: CreateRealtimeOptions = {}
): RealtimeClient {
  const config = resolveConfig(url, key)
  const base = validateBackendUrl(config.url)
  checkApiKeyFormat(config.key)
  const { auth, accessToken, ...socketOptions } = options
  const getToken = sessionTokenGetter({ auth, accessToken })

  const wsUrl = new URL('realtime/v1', base)
  wsUrl.protocol = wsUrl.protocol.replace('http', 'ws')

  const realtime = new RealtimeClient(wsUrl.href, {
    headers: { ...DEFAULT_HEADERS, ...socketOptions.headers },
    ...socketOptions,
    params: { apikey: config.key, ...socketOptions.params },
    // Used for broadcast over HTTP (channel.send before or without subscribing).
    fetch: fetchWithAuth(config.key, config.url, getToken, socketOptions.fetch),
    accessToken: async () => (await getToken()) ?? config.key,
  })

  if (auth && !accessToken) followAuth(realtime, auth)
  else if (accessToken) {
    Promise.resolve(accessToken())
      .then((token) => realtime.setAuth(token))
      .catch((e) => console.warn('@naijacloud/backend: failed to set the Realtime token:', e))
  }
  return realtime
}

/** The ready-made Realtime client's instance, created on first use. */
export function getDefaultRealtime(): RealtimeClient {
  return getDefault('realtime', () =>
    createRealtime(undefined, undefined, { auth: getDefaultAuth() })
  )
}

/** The ready-made Realtime client, authorised by the ready-made `auth`'s session. */
export const realtime: RealtimeClient = lazy(getDefaultRealtime)
