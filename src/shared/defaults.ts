// The ready-made instances behind `import { auth, db, storage, realtime, functions }`.
//
// They live in one registry on globalThis, so `auth` from '@naijacloud/backend' and `auth`
// from '@naijacloud/backend/auth' are the same object, even when a bundler loads both the
// ESM and the CJS build. Each is created on first use, from resolveConfig().

import { setConfigured, type BackendConfig } from './config'

const REGISTRY_SLOT = Symbol.for('@naijacloud/backend.defaults')
type Registry = Map<string, unknown>
type RegistrySlot = { [REGISTRY_SLOT]?: Registry }

function registry(): Registry {
  const g = globalThis as RegistrySlot
  if (!g[REGISTRY_SLOT]) g[REGISTRY_SLOT] = new Map()
  return g[REGISTRY_SLOT]
}

/** The default instance of `kind`, created with `create` on first use. */
export function getDefault<T>(kind: string, create: () => T): T {
  const r = registry()
  if (!r.has(kind)) r.set(kind, create())
  return r.get(kind) as T
}

/**
 * Point the ready-made `auth`, `db`, `storage`, `realtime` and `functions` at a Backend.
 *
 * Call it once, before first use, where environment variables aren't available (a Vite or
 * plain browser app). Calling it again replaces the instances made so far; realtime
 * connections they hold are closed.
 *
 * @example
 * ```ts
 * import { configure, auth } from '@naijacloud/backend'
 *
 * configure({
 *   url: import.meta.env.VITE_NAIJACLOUD_BACKEND_URL,
 *   key: import.meta.env.VITE_NAIJACLOUD_BACKEND_KEY,
 * })
 * await auth.signInWithPassword({ email, password })
 * ```
 */
export function configure(config: Partial<BackendConfig>): void {
  setConfigured(config)
  const r = registry()
  for (const value of r.values()) {
    const v = value as { disconnect?: () => unknown; stopAutoRefresh?: () => unknown }
    try {
      if (typeof v.disconnect === 'function') void v.disconnect()
      if (typeof v.stopAutoRefresh === 'function') void v.stopAutoRefresh()
    } catch {
      // best effort: the old instance is being dropped anyway
    }
  }
  r.clear()
}

/**
 * An object that stands in for the instance `get()` returns, created on first property
 * access. Methods are bound to the real instance, so `const { signIn } = auth` works too.
 */
export function lazy<T extends object>(get: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const real = get() as Record<PropertyKey, unknown>
      const value = Reflect.get(real, prop, real)
      return typeof value === 'function' ? (value as Function).bind(real) : value
    },
    set(_target, prop, value) {
      return Reflect.set(get() as object, prop, value)
    },
    has(_target, prop) {
      return Reflect.has(get() as object, prop)
    },
    ownKeys() {
      return Reflect.ownKeys(get() as object)
    },
    getOwnPropertyDescriptor(_target, prop) {
      const d = Reflect.getOwnPropertyDescriptor(get() as object, prop)
      if (d) d.configurable = true
      return d
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(get() as object)
    },
  })
}
