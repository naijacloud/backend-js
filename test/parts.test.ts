import { afterEach, describe, expect, it } from 'vitest'
import { createAuth } from '../src/entries/auth'
import { createDb } from '../src/entries/db'
import { createStorage } from '../src/entries/storage'
import { createFunctions, corsHeaders } from '../src/entries/functions'
import { createRealtime } from '../src/entries/realtime'
import { configure } from '../src/shared/defaults'
import { ANON_KEY, FakeBackend, MemoryStorage, SECRET_KEY, URL_BASE } from './support/fake-backend'

afterEach(() => configure({}))

function signedInAuth(backend: FakeBackend) {
  return createAuth(URL_BASE, ANON_KEY, {
    fetch: backend.fetch,
    storage: new MemoryStorage(),
    autoRefreshToken: false,
    detectSessionInUrl: false,
  })
}

describe('auth on its own', () => {
  it('signs in against /auth/v1 with the API key and our client header', async () => {
    const backend = new FakeBackend()
    const auth = signedInAuth(backend)

    const { data, error } = await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })

    expect(error).toBeNull()
    expect(data.session?.access_token).toBe(backend.session.access_token)
    const req = backend.last('/auth/v1/token')
    expect(req.url.origin).toBe(URL_BASE)
    expect(req.url.searchParams.get('grant_type')).toBe('password')
    expect(req.headers.get('apikey')).toBe(ANON_KEY)
    expect(req.headers.get('x-client-info')).toMatch(/^naijacloud-backend-js\/\d+\.\d+\.\d+/)
    // The server's API version contract: auth error codes depend on it.
    expect(req.headers.get('x-supabase-api-version')).toBeTruthy()
  })

  it('keeps the session under nc-<ref>-auth-token', async () => {
    const backend = new FakeBackend()
    const storage = new MemoryStorage()
    const auth = createAuth(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      storage,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    expect([...storage.data.keys()]).toContain('nc-abcd1234-auth-token')
    expect([...storage.data.keys()].some((k) => k.startsWith('sb-'))).toBe(false)
  })

  it('picks up a session supabase-js saved, then forgets the old entry', async () => {
    const backend = new FakeBackend()
    const storage = new MemoryStorage()
    storage.setItem('sb-abcd1234-auth-token', JSON.stringify(backend.session))

    const auth = createAuth(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      storage,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
    const { data } = await auth.getSession()

    expect(data.session?.user.id).toBe('user-1')
    expect(storage.data.has('nc-abcd1234-auth-token')).toBe(true)
    expect(storage.data.has('sb-abcd1234-auth-token')).toBe(false)
  })

  it('signing out cannot bring a supabase-js session back', async () => {
    const backend = new FakeBackend()
    const storage = new MemoryStorage()
    const auth = createAuth(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      storage,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    // An old supabase-js entry appears (e.g. a tab still on the old SDK).
    storage.setItem('sb-abcd1234-auth-token', JSON.stringify(backend.session))

    await auth.signOut()

    expect(storage.data.has('nc-abcd1234-auth-token')).toBe(false)
    expect(storage.data.has('sb-abcd1234-auth-token')).toBe(false)
    const { data } = await auth.getSession()
    expect(data.session).toBeNull()
  })

  it('a chosen storage key is used as given, with no supabase-js pickup', async () => {
    const backend = new FakeBackend()
    const storage = new MemoryStorage()
    storage.setItem('sb-abcd1234-auth-token', JSON.stringify(backend.session))
    const auth = createAuth(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      storage,
      storageKey: 'my-app-session',
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
    const { data } = await auth.getSession()
    expect(data.session).toBeNull()
  })

  it('admin calls go out with the secret key', async () => {
    const backend = new FakeBackend()
    const admin = createAuth(URL_BASE, SECRET_KEY, {
      fetch: backend.fetch,
      persistSession: false,
      autoRefreshToken: false,
    })
    const { data, error } = await admin.admin.listUsers()
    expect(error).toBeNull()
    expect(data.users).toHaveLength(1)
    const req = backend.last('/auth/v1/admin/users')
    expect(req.headers.get('apikey')).toBe(SECRET_KEY)
    expect(req.headers.get('authorization')).toBe(`Bearer ${SECRET_KEY}`)
  })
})

describe('db on its own', () => {
  it('queries /rest/v1 as anon when nobody is signed in', async () => {
    const backend = new FakeBackend()
    const db = createDb(URL_BASE, ANON_KEY, { fetch: backend.fetch })

    const { data, error } = await db.from('todos').select('id,title').eq('done', false)

    expect(error).toBeNull()
    expect(data).toEqual([{ id: 1, title: 'first' }])
    const req = backend.last('/rest/v1/todos')
    expect(req.url.searchParams.get('select')).toBe('id,title')
    expect(req.url.searchParams.get('done')).toBe('eq.false')
    expect(req.headers.get('apikey')).toBe(ANON_KEY)
    expect(req.headers.get('authorization')).toBe(`Bearer ${ANON_KEY}`)
  })

  it('sends the signed-in user token from a standalone auth', async () => {
    const backend = new FakeBackend()
    const auth = signedInAuth(backend)
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    const db = createDb(URL_BASE, ANON_KEY, { fetch: backend.fetch, auth })

    await db.from('todos').insert({ title: 'x' }).select()

    const req = backend.last('/rest/v1/todos')
    expect(req.method).toBe('POST')
    expect(req.headers.get('authorization')).toBe(`Bearer ${backend.session.access_token}`)
  })

  it('accessToken wins over auth', async () => {
    const backend = new FakeBackend()
    const db = createDb(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      accessToken: async () => 'third-party-jwt',
    })
    await db.rpc('hello', { name: 'Ada' })
    const req = backend.last('/rest/v1/rpc/hello')
    expect(req.headers.get('authorization')).toBe('Bearer third-party-jwt')
  })

  it('queries another exposed schema', async () => {
    const backend = new FakeBackend()
    const db = createDb(URL_BASE, ANON_KEY, { fetch: backend.fetch, schema: 'shop' })
    await db.from('orders').select('*')
    expect(backend.last('/rest/v1/orders').headers.get('accept-profile')).toBe('shop')
  })
})

describe('storage on its own', () => {
  it('uploads to /storage/v1 as the signed-in user', async () => {
    const backend = new FakeBackend()
    const auth = signedInAuth(backend)
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    const storage = createStorage(URL_BASE, ANON_KEY, { fetch: backend.fetch, auth })

    const { error } = await storage
      .from('avatars')
      .upload('user-1/me.txt', new Blob(['hi'], { type: 'text/plain' }))

    expect(error).toBeNull()
    const req = backend.last('/storage/v1/object/avatars/user-1/me.txt')
    expect(req.method).toBe('POST')
    expect(req.headers.get('authorization')).toBe(`Bearer ${backend.session.access_token}`)
    expect(req.headers.get('apikey')).toBe(ANON_KEY)
  })

  it('builds public URLs on the Backend host', () => {
    const storage = createStorage(URL_BASE, ANON_KEY)
    const { data } = storage.from('public-assets').getPublicUrl('logo.png')
    expect(data.publicUrl).toBe(`${URL_BASE}/storage/v1/object/public/public-assets/logo.png`)
  })
})

describe('functions on their own', () => {
  it('invokes /functions/v1/<name>', async () => {
    const backend = new FakeBackend()
    const functions = createFunctions(URL_BASE, ANON_KEY, { fetch: backend.fetch })
    const { data, error } = await functions.invoke('hello', { body: { name: 'Ada' } })
    expect(error).toBeNull()
    expect(data).toEqual({ hello: 'world' })
    const req = backend.last('/functions/v1/hello')
    expect(JSON.parse(req.body ?? '{}')).toEqual({ name: 'Ada' })
    expect(req.headers.get('apikey')).toBe(ANON_KEY)
  })

  it('never sends a new-format key as a JWT', async () => {
    const backend = new FakeBackend()
    const functions = createFunctions(URL_BASE, ANON_KEY, { fetch: backend.fetch })
    await functions.invoke('hello')
    expect(backend.last('/functions/v1/hello').headers.get('authorization')).toBeNull()
  })

  it('sends the user token when signed in', async () => {
    const backend = new FakeBackend()
    const auth = signedInAuth(backend)
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    const functions = createFunctions(URL_BASE, ANON_KEY, { fetch: backend.fetch, auth })
    await functions.invoke('hello')
    expect(backend.last('/functions/v1/hello').headers.get('authorization')).toBe(
      `Bearer ${backend.session.access_token}`
    )
  })

  it('exports CORS headers for Functions', () => {
    expect(corsHeaders['Access-Control-Allow-Headers']).toContain('apikey')
    expect(corsHeaders['Access-Control-Allow-Headers']).toContain('x-client-info')
  })
})

describe('realtime on its own', () => {
  it('connects to wss://<host>/realtime/v1/websocket with the API key', () => {
    const realtime = createRealtime(URL_BASE, ANON_KEY)
    const endpoint = new URL(realtime.endpointURL())
    expect(endpoint.protocol).toBe('wss:')
    expect(endpoint.host).toBe('abcd1234.backend.naijacloud.app')
    expect(endpoint.pathname).toBe('/realtime/v1/websocket')
    expect(endpoint.searchParams.get('apikey')).toBe(ANON_KEY)
  })

  it('takes the user token when the user signs in', async () => {
    const backend = new FakeBackend()
    const auth = signedInAuth(backend)
    const realtime = createRealtime(URL_BASE, ANON_KEY, { auth })
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    // setAuth runs on the auth event; give it a turn of the event loop.
    await new Promise((r) => setTimeout(r, 10))
    expect(realtime.accessTokenValue).toBe(backend.session.access_token)
  })

  it('broadcasts over HTTP with the user token', async () => {
    const backend = new FakeBackend()
    const realtime = createRealtime(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      accessToken: async () => 'user-jwt',
    })
    // The token from accessToken is set on the socket asynchronously.
    await new Promise((r) => setTimeout(r, 10))
    const channel = realtime.channel('room-1')
    const result = await channel.httpSend('hello', { text: 'hi' })
    expect(result).toEqual({ success: true })
    const req = backend.last('/realtime/v1/api/broadcast/room-1/events/hello')
    expect(req.headers.get('apikey')).toBe(ANON_KEY)
    expect(req.headers.get('authorization')).toBe('Bearer user-jwt')
  })
})

describe('configuration', () => {
  it('refuses a missing URL with a message that says what to set', () => {
    configure({})
    const saved = { ...process.env }
    delete process.env.NAIJACLOUD_BACKEND_URL
    delete process.env.SUPABASE_URL
    delete process.env.NEXT_PUBLIC_NAIJACLOUD_BACKEND_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    try {
      expect(() => createDb(undefined, ANON_KEY)).toThrow(/NAIJACLOUD_BACKEND_URL/)
    } finally {
      process.env = saved
    }
  })

  it('refuses a URL that is not http(s)', () => {
    expect(() => createDb('ftp://example.com', ANON_KEY)).toThrow(/http or https/)
  })
})
