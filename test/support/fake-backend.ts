// A fake Backend behind a fetch function: it records every request and answers the
// endpoints the tests use. Nothing leaves the process.

export const URL_BASE = 'https://abcd1234.backend.naijacloud.app'
export const ANON_KEY = 'sb_publishable_test_0123456789'
export const SECRET_KEY = 'sb_secret_test_0123456789'

export interface Recorded {
  method: string
  url: URL
  headers: Headers
  body: string | null
}

function b64url(value: string): string {
  return Buffer.from(value).toString('base64url')
}

/** An unsigned JWT with the claims auth reads. The fake server never checks signatures. */
export function fakeJwt(sub: string, expiresInSeconds = 3600): string {
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = b64url(
    JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + expiresInSeconds })
  )
  return `${header}.${payload}.signature`
}

export function fakeSession(userId = 'user-1') {
  const access_token = fakeJwt(userId)
  return {
    access_token,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'refresh-' + userId,
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: `${userId}@example.com`,
      app_metadata: { provider: 'email' },
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  }
}

export class FakeBackend {
  requests: Recorded[] = []
  session = fakeSession()

  fetch: typeof fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init)
    const body = request.body ? await request.text() : null
    const url = new URL(request.url)
    this.requests.push({ method: request.method, url, headers: request.headers, body })
    return this.answer(request.method, url)
  }

  last(pathPrefix: string): Recorded {
    const found = [...this.requests].reverse().find((r) => r.url.pathname.startsWith(pathPrefix))
    if (!found) {
      throw new Error(
        `no request to ${pathPrefix}; saw ${this.requests.map((r) => r.url.pathname).join(', ')}`
      )
    }
    return found
  }

  private json(status: number, value: unknown, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(value), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    })
  }

  private answer(method: string, url: URL): Response {
    const path = url.pathname
    if (path === '/auth/v1/token') return this.json(200, this.session)
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 })
    if (path === '/auth/v1/user') return this.json(200, this.session.user)
    if (path === '/auth/v1/signup') return this.json(200, this.session)
    if (path === '/auth/v1/admin/users') return this.json(200, { users: [this.session.user], aud: 'authenticated' })
    if (path.startsWith('/rest/v1/')) {
      if (method === 'GET' || method === 'HEAD') {
        return this.json(200, [{ id: 1, title: 'first' }], { 'content-range': '0-0/1' })
      }
      return this.json(201, [{ id: 2, title: 'created' }])
    }
    if (path.startsWith('/storage/v1/object/')) {
      if (method === 'POST' || method === 'PUT') {
        return this.json(200, { Id: 'obj-1', Key: path.replace('/storage/v1/object/', '') })
      }
    }
    if (path === '/storage/v1/bucket') return this.json(200, [{ id: 'avatars', name: 'avatars', public: false }])
    if (path.startsWith('/functions/v1/')) return this.json(200, { hello: 'world' })
    if (path.startsWith('/realtime/v1/api/broadcast/')) return new Response(null, { status: 202 })
    return this.json(404, { message: `fake backend: nothing at ${path}` })
  }
}

/** A Storage-shaped Map the tests can look inside. */
export class MemoryStorage {
  data = new Map<string, string>()
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
}
