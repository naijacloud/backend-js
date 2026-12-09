// Where a Backend's URL and key come from when the caller doesn't pass them.
//
// Order: the arguments, then configure(), then the environment. In the environment we read
// our own names first and the supabase-js names second, because "Connect to an app" in the
// Naijacloud dashboard writes SUPABASE_URL and SUPABASE_ANON_KEY today.

declare const process: { env: Record<string, string | undefined> } | undefined

export interface BackendConfig {
  /** The Backend's URL, e.g. `https://<ref>.backend.naijacloud.app`. */
  url: string
  /** A publishable key in browsers; a secret key on servers only. */
  key: string
}

const CONFIG_SLOT = Symbol.for('@naijacloud/backend.config')
type ConfigSlot = { [CONFIG_SLOT]?: Partial<BackendConfig> }

/** The value configure() set, shared by every copy of this package in the process. */
export function configured(): Partial<BackendConfig> {
  return (globalThis as ConfigSlot)[CONFIG_SLOT] ?? {}
}

export function setConfigured(config: Partial<BackendConfig>): void {
  ;(globalThis as ConfigSlot)[CONFIG_SLOT] = { ...config }
}

function denoEnv(name: string): string | undefined {
  try {
    const deno = (globalThis as { Deno?: { env?: { get(n: string): string | undefined } } })
      .Deno
    return deno?.env?.get(name) || undefined
  } catch {
    // Deno without --allow-env throws: treat as unset.
    return undefined
  }
}

// Each name is read with a literal `process.env.NAME` so bundlers that inline public
// variables at build time (Next.js for NEXT_PUBLIC_*) can find and replace it. Where
// `process` doesn't exist the access throws, which we treat as unset.
function envUrl(): string | undefined {
  const read = [
    () => process!.env.NAIJACLOUD_BACKEND_URL,
    () => process!.env.NEXT_PUBLIC_NAIJACLOUD_BACKEND_URL,
    () => process!.env.SUPABASE_URL,
    () => process!.env.NEXT_PUBLIC_SUPABASE_URL,
  ]
  for (const r of read) {
    try {
      const v = r()
      if (v) return v
    } catch {
      // no process here
    }
  }
  return (
    denoEnv('NAIJACLOUD_BACKEND_URL') ?? denoEnv('SUPABASE_URL') ?? undefined
  )
}

function envKey(): string | undefined {
  const read = [
    () => process!.env.NAIJACLOUD_BACKEND_KEY,
    () => process!.env.NEXT_PUBLIC_NAIJACLOUD_BACKEND_KEY,
    () => process!.env.SUPABASE_ANON_KEY,
    () => process!.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    () => process!.env.SUPABASE_PUBLISHABLE_KEY,
    () => process!.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ]
  for (const r of read) {
    try {
      const v = r()
      if (v) return v
    } catch {
      // no process here
    }
  }
  return (
    denoEnv('NAIJACLOUD_BACKEND_KEY') ?? denoEnv('SUPABASE_ANON_KEY') ?? undefined
  )
}

/**
 * The URL and key to use: the arguments when given, then configure(), then the environment.
 * Throws a clear error when either is still missing.
 */
export function resolveConfig(url?: string, key?: string): BackendConfig {
  const set = configured()
  const resolvedUrl = url ?? set.url ?? envUrl()
  const resolvedKey = key ?? set.key ?? envKey()
  if (!resolvedUrl) {
    throw new Error(
      '@naijacloud/backend: no Backend URL. Pass it, call configure({ url, key }), ' +
        'or set NAIJACLOUD_BACKEND_URL (NEXT_PUBLIC_NAIJACLOUD_BACKEND_URL in the browser).'
    )
  }
  if (!resolvedKey) {
    throw new Error(
      '@naijacloud/backend: no API key. Pass it, call configure({ url, key }), ' +
        'or set NAIJACLOUD_BACKEND_KEY (NEXT_PUBLIC_NAIJACLOUD_BACKEND_KEY in the browser).'
    )
  }
  return { url: resolvedUrl, key: resolvedKey }
}
