# @naijacloud/backend

The official JavaScript and TypeScript SDK for [Naijacloud Backend](https://www.naijacloud.com/backend): auth, database, storage, realtime and functions. Each part works on its own.

```sh
npm install @naijacloud/backend
```

Set your Backend's URL and key. They're on the Backend's **Overview** page in the dashboard.

```sh
NAIJACLOUD_BACKEND_URL=https://<ref>.backend.naijacloud.app
NAIJACLOUD_BACKEND_KEY=sb_publishable_…
```

In a Next.js browser bundle, prefix both with `NEXT_PUBLIC_`. The SDK also reads `SUPABASE_URL` and `SUPABASE_ANON_KEY`, which "Connect to an app" sets.

## Use only what you need

```ts
import { auth } from '@naijacloud/backend/auth'

const { data, error } = await auth.signInWithPassword({ email, password })
```

Each part has its own entry, and that entry bundles only that part:

| Import | What it is |
|---|---|
| `@naijacloud/backend/auth` | Sign-up and sign-in (password, magic link, OTP, OAuth, SSO, passkeys, anonymous), sessions, MFA, admin |
| `@naijacloud/backend/db` | Query tables, views and Postgres functions |
| `@naijacloud/backend/storage` | Buckets, uploads, downloads, signed URLs, image transforms |
| `@naijacloud/backend/realtime` | Database changes, broadcast, presence |
| `@naijacloud/backend/functions` | Call your Functions; `corsHeaders` inside a Function |

All of them are also exported from `@naijacloud/backend`:

```ts
import { auth, db, storage, realtime, functions } from '@naijacloud/backend'

await auth.signInWithPassword({ email, password })

// Row level security sees the signed-in user: the parts share auth's session.
const { data: todos } = await db.from('todos').select('id, title').eq('done', false)

await storage.from('avatars').upload(`${user.id}/me.png`, file)

realtime
  .channel('todos')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'todos' }, console.log)
  .subscribe()

const { data } = await functions.invoke('send-receipt', { body: { orderId } })
```

`auth` from `@naijacloud/backend` and `auth` from `@naijacloud/backend/auth` are the same object.

## Your own instances

Every part has a `create…` function. Pass `auth` to share a session:

```ts
import { createAuth } from '@naijacloud/backend/auth'
import { createDb } from '@naijacloud/backend/db'

const auth = createAuth(url, publishableKey)
const db = createDb<Database>(url, publishableKey, { auth })
```

On a server, use a secret key. It bypasses row level security, so never send it to a browser:

```ts
const admin = createAuth(url, process.env.NAIJACLOUD_BACKEND_SECRET_KEY, {
  persistSession: false,
  autoRefreshToken: false,
})
await admin.admin.deleteUser(userId)
```

No environment variables, as in a Vite or plain browser app? Call `configure` once:

```ts
import { configure } from '@naijacloud/backend'

configure({
  url: import.meta.env.VITE_NAIJACLOUD_BACKEND_URL,
  key: import.meta.env.VITE_NAIJACLOUD_BACKEND_KEY,
})
```

## Moving from supabase-js

`createClient` returns a client with the same shape as supabase-js's, so moving is a change of import:

```diff
- import { createClient } from '@supabase/supabase-js'
+ import { createClient } from '@naijacloud/backend'

  const client = createClient(url, key)
  const { data } = await client.from('todos').select('*')
```

* **Generated types:** your `Database` type from `supabase gen types` works unchanged.
* **Sessions:** a session supabase-js saved in the browser is picked up the first time, so your users stay signed in.
* **Not included:** analytics and vector buckets.

## Why our own SDK

supabase-js works with a Naijacloud Backend, and it always will. This SDK exists so that your app doesn't depend on another company's release schedule.

* It speaks a wire protocol we publish and version ([spec/PROTOCOL.md](spec/PROTOCOL.md)). A change on Supabase's side can't break it.
* It carries what's specific to Naijacloud.

It began as the MIT-licensed supabase-js client libraries; see [NOTICE](NOTICE).

## Requirements

* **Node.js:** 20 or newer.
* **Also runs in:** Deno, Bun, Cloudflare Workers, the browser and React Native.
* **No runtime dependencies.**
* **Realtime on Node.js 20:** Node.js 20 has no built-in WebSocket. Pass one from the `ws` package: `createRealtime(url, key, { transport: WebSocket })`. Building a client never needs it; only opening the socket does.

## Licence

MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
