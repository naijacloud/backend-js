import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClient } from '../src/entries/index'
import { createRealtime } from '../src/entries/realtime'
import { ANON_KEY, URL_BASE } from './support/fake-backend'

// Node.js 20 (and edge runtimes) have no WebSocket. supabase-js throws as soon as a client is
// built there, which breaks servers that only use auth and the database. Ours waits until
// something actually opens the socket.
describe('a runtime without WebSocket', () => {
  let saved: unknown
  beforeEach(() => {
    saved = (globalThis as any).WebSocket
    delete (globalThis as any).WebSocket
  })
  afterEach(() => {
    ;(globalThis as any).WebSocket = saved
  })

  it('builds clients without throwing', () => {
    expect(() =>
      createClient(URL_BASE, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
    ).not.toThrow()
    expect(() => createRealtime(URL_BASE, ANON_KEY)).not.toThrow()
  })

  it('says what to do when the socket is opened', () => {
    const realtime = createRealtime(URL_BASE, ANON_KEY)
    let message = ''
    try {
      realtime.connect()
    } catch (e) {
      message = (e as Error).message
    }
    expect(message).toMatch(/Node\.js 22 or newer, or pass a WebSocket implementation/)
  })
})
