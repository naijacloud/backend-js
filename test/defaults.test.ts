import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as main from '../src/entries/index'
import * as authEntry from '../src/entries/auth'
import * as dbEntry from '../src/entries/db'
import { configure } from '../src/shared/defaults'
import { ANON_KEY, FakeBackend, URL_BASE } from './support/fake-backend'

const ENV_NAMES = [
  'NAIJACLOUD_BACKEND_URL',
  'NAIJACLOUD_BACKEND_KEY',
  'NEXT_PUBLIC_NAIJACLOUD_BACKEND_URL',
  'NEXT_PUBLIC_NAIJACLOUD_BACKEND_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
]
let saved: Record<string, string | undefined>

beforeEach(() => {
  saved = Object.fromEntries(ENV_NAMES.map((n) => [n, process.env[n]]))
  for (const n of ENV_NAMES) delete process.env[n]
  configure({})
})
afterEach(() => {
  for (const n of ENV_NAMES) {
    if (saved[n] === undefined) delete process.env[n]
    else process.env[n] = saved[n]
  }
  configure({})
})

describe('the ready-made parts', () => {
  it('`auth` from the package and from /auth are the same instance', () => {
    process.env.NAIJACLOUD_BACKEND_URL = URL_BASE
    process.env.NAIJACLOUD_BACKEND_KEY = ANON_KEY
    expect(main.getDefaultAuth()).toBe(authEntry.getDefaultAuth())
    expect(main.getDefaultDb()).toBe(dbEntry.getDefaultDb())
  })

  it('reads our variables first, then the supabase-js ones', () => {
    process.env.SUPABASE_URL = 'https://from-supabase.backend.naijacloud.app'
    process.env.SUPABASE_ANON_KEY = 'anon-from-supabase'
    expect(main.getDefaultDb().url).toBe('https://from-supabase.backend.naijacloud.app/rest/v1')

    configure({})
    process.env.NAIJACLOUD_BACKEND_URL = URL_BASE
    process.env.NAIJACLOUD_BACKEND_KEY = ANON_KEY
    expect(main.getDefaultDb().url).toBe(`${URL_BASE}/rest/v1`)
  })

  it('configure() wins over the environment and replaces made instances', () => {
    process.env.NAIJACLOUD_BACKEND_URL = 'https://env.backend.naijacloud.app'
    process.env.NAIJACLOUD_BACKEND_KEY = ANON_KEY
    const before = main.getDefaultDb()
    configure({ url: URL_BASE, key: ANON_KEY })
    const after = main.getDefaultDb()
    expect(after).not.toBe(before)
    expect(after.url).toBe(`${URL_BASE}/rest/v1`)
  })

  it('the lazy stand-ins behave like the instance, methods bound', async () => {
    const backend = new FakeBackend()
    configure({ url: URL_BASE, key: ANON_KEY })
    // Swap the ready-made auth for one on the fake server through the registry.
    const realAuth = main.createAuth(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
    ;(globalThis as any)[Symbol.for('@naijacloud/backend.defaults')].set('auth', realAuth)

    const { signInWithPassword } = main.auth
    const { error } = await signInWithPassword({ email: 'a@b.co', password: 'pw' })
    expect(error).toBeNull()
    expect(backend.last('/auth/v1/token').url.origin).toBe(URL_BASE)
    expect('signOut' in main.auth).toBe(true)
  })

  it('nothing is created until first use', () => {
    // No URL anywhere: importing and holding the stand-ins must not throw.
    expect(() => main.auth).not.toThrow()
    expect(() => main.db).not.toThrow()
    expect(() => main.db.from('todos')).toThrow(/no Backend URL/)
  })
})

describe('createClient', () => {
  it('has the supabase-js shape, under both names', async () => {
    const backend = new FakeBackend()
    const client = main.createClient(URL_BASE, ANON_KEY, {
      global: { fetch: backend.fetch },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    })
    expect(client).toBeInstanceOf(main.NaijacloudClient)
    expect(main.SupabaseClient).toBe(main.NaijacloudClient)

    await client.auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    await client.from('todos').select('*')
    await client.db.from('todos').select('*')
    await client.storage.from('avatars').upload('x.txt', new Blob(['x']))
    await client.functions.invoke('hello')

    const token = `Bearer ${backend.session.access_token}`
    expect(backend.last('/rest/v1/todos').headers.get('authorization')).toBe(token)
    expect(backend.last('/storage/v1/object/avatars/x.txt').headers.get('authorization')).toBe(token)
    expect(backend.last('/functions/v1/hello').headers.get('authorization')).toBe(token)
  })

  it('shares the session of an existing auth client', async () => {
    const backend = new FakeBackend()
    const auth = main.createAuth(URL_BASE, ANON_KEY, {
      fetch: backend.fetch,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
    const client = main.createClient(URL_BASE, ANON_KEY, {
      global: { fetch: backend.fetch },
      authClient: auth,
    })
    expect(client.auth).toBe(auth)
    await auth.signInWithPassword({ email: 'a@b.co', password: 'pw' })
    await client.from('todos').select('*')
    expect(backend.last('/rest/v1/todos').headers.get('authorization')).toBe(
      `Bearer ${backend.session.access_token}`
    )
  })

  it('reads the URL and key from the environment when not given', () => {
    process.env.NAIJACLOUD_BACKEND_URL = URL_BASE
    process.env.NAIJACLOUD_BACKEND_KEY = ANON_KEY
    const client = main.createClient(undefined, undefined, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    expect(client.db.url).toBe(`${URL_BASE}/rest/v1`)
  })
})
