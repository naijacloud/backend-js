#!/usr/bin/env node
/**
 * Loads the BUILT package the way a customer's app does, in ESM and in CommonJS, on the
 * Node version CI runs it under. Catches what the unit tests (which run src/) cannot: an
 * `exports` entry pointing at nothing, a chunk the CJS build forgot, a top-level side
 * effect that throws on import, or the parts not sharing one ready-made `auth`.
 *
 * Run after `npm run build`. Needs no network.
 */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const URL_BASE = 'https://abcd1234.backend.naijacloud.app'
const KEY = 'sb_publishable_smoke'
process.env.NAIJACLOUD_BACKEND_URL = URL_BASE
process.env.NAIJACLOUD_BACKEND_KEY = KEY

const ENTRIES = ['', '/auth', '/db', '/storage', '/realtime', '/functions']
const self = '@naijacloud/backend'

// ESM
const esm = {}
for (const e of ENTRIES) esm[e] = await import(self + e)
assert.equal(typeof esm[''].createClient, 'function')
assert.equal(typeof esm['/auth'].createAuth, 'function')
assert.equal(typeof esm['/db'].createDb, 'function')
assert.equal(typeof esm['/storage'].createStorage, 'function')
assert.equal(typeof esm['/realtime'].createRealtime, 'function')
assert.equal(typeof esm['/functions'].createFunctions, 'function')
assert.equal(esm[''].getDefaultAuth(), esm['/auth'].getDefaultAuth(), 'one ready-made auth (ESM)')
assert.equal(esm[''].getDefaultDb().url, `${URL_BASE}/rest/v1`)
assert.equal(typeof esm[''].auth.signInWithPassword, 'function')
const client = esm[''].createClient(undefined, undefined, { auth: { persistSession: false } })
assert.equal(client.db.url, `${URL_BASE}/rest/v1`)
assert.equal(esm[''].SupabaseClient, esm[''].NaijacloudClient)

// CommonJS
const require = createRequire(import.meta.url)
const cjs = {}
for (const e of ENTRIES) cjs[e] = require(self + e)
assert.equal(typeof cjs[''].createClient, 'function')
assert.equal(typeof cjs['/auth'].auth.signUp, 'function')
assert.equal(cjs[''].getDefaultAuth(), cjs['/auth'].getDefaultAuth(), 'one ready-made auth (CJS)')
// ESM and CJS copies share the registry on globalThis.
assert.equal(cjs[''].getDefaultAuth(), esm[''].getDefaultAuth(), 'ESM and CJS share auth')

// Stop the timers the ready-made auth started, so the process can exit.
await esm[''].getDefaultAuth().stopAutoRefresh()
console.log(`✓ smoke: ${self} loads in ESM and CJS on Node ${process.versions.node}`)
