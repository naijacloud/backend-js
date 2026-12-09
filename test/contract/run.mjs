#!/usr/bin/env node
/**
 * The contract suite: one end-to-end flow against a REAL Backend, run twice — with this
 * package's build and with supabase-js pinned at the version protocol v1 is based on.
 * If ours fails, we broke the contract. If supabase-js fails, the server moved under
 * customers who still use supabase-js. Either way we hear before they do.
 *
 *   NC_CONTRACT_URL               https://<ref>.backend.naijacloud-staging.com (or prod)
 *   NC_CONTRACT_PUBLISHABLE_KEY   sb_publishable_…
 *   NC_CONTRACT_SECRET_KEY        sb_secret_…   (creates and deletes the test user)
 *   NC_CONTRACT_FUNCTION          optional: a Function name to invoke (expects 2xx)
 *   NC_CONTRACT_SDKS              optional: "naijacloud,supabase" (default both)
 *
 * The Backend needs test/contract/setup.sql run once. The bucket is made through the
 * Storage API by the suite itself (a Backend's buckets can't be made with SQL). Run after `npm run build`.
 * It creates one user per SDK and deletes it at the end, pass or fail.
 */
import { randomUUID } from 'node:crypto'

const URL_BASE = process.env.NC_CONTRACT_URL
const PUB = process.env.NC_CONTRACT_PUBLISHABLE_KEY
const SECRET = process.env.NC_CONTRACT_SECRET_KEY
const FUNCTION = process.env.NC_CONTRACT_FUNCTION
const SDKS = (process.env.NC_CONTRACT_SDKS ?? 'naijacloud,supabase').split(',')

if (!URL_BASE || !PUB || !SECRET) {
  console.error('Set NC_CONTRACT_URL, NC_CONTRACT_PUBLISHABLE_KEY and NC_CONTRACT_SECRET_KEY.')
  process.exit(2)
}

const sdks = {
  async naijacloud() {
    const m = await import('@naijacloud/backend')
    return (url, key, opts) => m.createClient(url, key, opts)
  },
  async supabase() {
    const m = await import('@supabase/supabase-js')
    return (url, key, opts) => m.createClient(url, key, opts)
  },
}

const NO_PERSIST = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const withTimeout = (p, ms, what) =>
  Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error(`${what}: no answer in ${ms} ms`)), ms))])
const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message ?? JSON.stringify(error)}`)
  return data
}

async function flow(name, createClient) {
  const steps = []
  const step = async (what, fn) => {
    const t = Date.now()
    try {
      await fn()
      steps.push(`  ✓ ${what} (${Date.now() - t} ms)`)
    } catch (e) {
      steps.push(`  ✗ ${what}: ${e.message}`)
      throw e
    }
  }

  const admin = createClient(URL_BASE, SECRET, NO_PERSIST)
  const email = `contract-${name}-${randomUUID().slice(0, 8)}@example.com`
  const password = randomUUID()
  let userId
  const client = createClient(URL_BASE, PUB, NO_PERSIST)

  try {
    await step('admin creates a confirmed user', async () => {
      const d = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'createUser')
      userId = d.user.id
    })
    await step('admin has the contract bucket (createBucket)', async () => {
      const { data } = await admin.storage.getBucket('contract')
      if (data) return
      const { error } = await admin.storage.createBucket('contract', { public: false })
      if (error && !/exist/i.test(error.message)) throw new Error(`createBucket: ${error.message}`)
    })
    await step('user signs in with a password', async () => {
      const d = must(await client.auth.signInWithPassword({ email, password }), 'signIn')
      if (d.user.id !== userId) throw new Error('signed in as someone else')
    })
    await step('getUser checks the token with the server', async () => {
      const d = must(await client.auth.getUser(), 'getUser')
      if (d.user.id !== userId) throw new Error('wrong user')
    })
    await step('rpc runs as the user', async () => {
      const d = must(await client.rpc('contract_whoami'), 'rpc')
      if (d !== userId) throw new Error(`auth.uid() was ${d}`)
    })

    // Realtime first, so the insert below is the change it sees.
    const channel = client.channel(`contract-${randomUUID().slice(0, 8)}`)
    const changes = []
    let streamReady
    const ready = new Promise((r) => (streamReady = r))
    await step('realtime subscribes to database changes', async () => {
      channel
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contract_todos' }, (p) =>
          changes.push(p)
        )
        .on('system', {}, (p) => {
          if (String(p?.message ?? '').includes('Subscribed to PostgreSQL')) streamReady()
        })
      await withTimeout(
        new Promise((res, rej) =>
          channel.subscribe((status, err) => {
            if (status === 'SUBSCRIBED') res()
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') rej(err ?? new Error(status))
          })
        ),
        15_000,
        'subscribe'
      )
      await withTimeout(ready, 15_000, 'stream start ("Subscribed to PostgreSQL")')
    })

    const title = `from ${name} ${randomUUID().slice(0, 8)}`
    await step('db inserts under row level security', async () => {
      const d = must(await client.from('contract_todos').insert({ title }).select(), 'insert')
      if (d[0]?.owner !== userId) throw new Error('row not owned by the user')
    })
    await step('db reads back only own rows', async () => {
      const d = must(await client.from('contract_todos').select('owner,title').eq('title', title), 'select')
      if (d.length !== 1 || d.some((r) => r.owner !== userId)) throw new Error(`got ${JSON.stringify(d)}`)
    })
    await step('anon sees none of them', async () => {
      const anon = createClient(URL_BASE, PUB, NO_PERSIST)
      const d = must(await anon.from('contract_todos').select('id').eq('title', title), 'anon select')
      if (d.length !== 0) throw new Error('row level security let anon read')
    })
    await step('realtime delivers the insert', async () => {
      const deadline = Date.now() + 15_000
      while (!changes.some((c) => c.new?.title === title)) {
        if (Date.now() > deadline) throw new Error('no INSERT event in 15 s')
        await new Promise((r) => setTimeout(r, 100))
      }
    })
    await step('realtime broadcasts over HTTP', async () => {
      const r = await channel.httpSend('ping', { at: Date.now() })
      if (!r.success) throw new Error(`httpSend: ${r.status} ${r.error}`)
    })
    await client.removeChannel(channel)

    const path = `${userId}/hello-${randomUUID().slice(0, 8)}.txt`
    await step('storage uploads into the user folder', async () => {
      must(await client.storage.from('contract').upload(path, new Blob(['hello'], { type: 'text/plain' })), 'upload')
    })
    await step('storage refuses another user folder', async () => {
      const { error } = await client.storage.from('contract').upload(`${randomUUID()}/x.txt`, new Blob(['x']))
      if (!error) throw new Error('upload outside the user folder was allowed')
    })
    await step('a signed URL downloads the file', async () => {
      const d = must(await client.storage.from('contract').createSignedUrl(path, 60), 'createSignedUrl')
      const res = await fetch(d.signedUrl)
      if (!res.ok || (await res.text()) !== 'hello') throw new Error(`download: ${res.status}`)
    })
    await step('storage removes it', async () => {
      must(await client.storage.from('contract').remove([path]), 'remove')
    })

    if (FUNCTION) {
      await step(`function ${FUNCTION} answers`, async () => {
        must(await client.functions.invoke(FUNCTION, { body: { from: name } }), 'invoke')
      })
    }

    await step('user signs out', async () => {
      const { error } = await client.auth.signOut()
      if (error) throw error
      const { data } = await client.auth.getSession()
      if (data.session) throw new Error('still signed in')
    })
    return { name, ok: true, steps }
  } catch (e) {
    return { name, ok: false, steps, error: e }
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId).catch(() => {})
    await client.realtime.disconnect?.()
  }
}

let failed = 0
for (const name of SDKS) {
  const createClient = await sdks[name]()
  const result = await flow(name, createClient)
  console.log(`${result.ok ? '✓' : '✗'} ${name}`)
  for (const s of result.steps) console.log(s)
  if (!result.ok) failed++
}
process.exit(failed ? 1 : 0)
