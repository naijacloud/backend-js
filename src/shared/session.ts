// How a standalone part (db, storage, realtime, functions) finds the signed-in user's token.

import type { GoTrueClient } from '../auth'

export interface SessionSource {
  /**
   * An auth client (from `createAuth`, or the ready-made `auth`) whose session authorises
   * this part's requests. Without it (and without `accessToken`) requests carry only the
   * API key, i.e. they run as `anon`, or as `service_role` with a secret key.
   */
  auth?: GoTrueClient
  /**
   * Your own token source instead of `auth`, e.g. a third-party auth provider's JWT.
   * Return null when nobody is signed in.
   */
  accessToken?: () => Promise<string | null>
}

/** The token getter for a part: `accessToken` first, then `auth`'s session, else none. */
export function sessionTokenGetter(source: SessionSource): () => Promise<string | null> {
  if (source.accessToken) return source.accessToken
  const auth = source.auth
  if (auth) {
    return async () => {
      const { data } = await auth.getSession()
      return data.session?.access_token ?? null
    }
  }
  return async () => null
}
