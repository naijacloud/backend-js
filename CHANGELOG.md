# Changelog

All notable changes to `@naijacloud/backend` are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses
[Semantic Versioning](https://semver.org/). The wire protocol the SDK speaks is
versioned separately in [spec/PROTOCOL.md](spec/PROTOCOL.md).

## [Unreleased]

## [0.1.0] - not yet released

First release, speaking protocol version 1: the Naijacloud Backend SDK for JavaScript and TypeScript (TGL-3378).

- Every part of a Backend, each usable on its own, each with its own entry that bundles
  only that part:
  - `@naijacloud/backend/auth`: sign-up and sign-in (password, magic link, OTP, OAuth, SSO,
    passkeys, anonymous, web3), sessions, MFA, identity linking, and the admin API.
  - `@naijacloud/backend/db`: the query builder for tables, views and functions.
  - `@naijacloud/backend/storage`: buckets, uploads, downloads, signed URLs, image transforms.
  - `@naijacloud/backend/realtime`: database changes, broadcast and presence.
  - `@naijacloud/backend/functions`: invoke Functions; `corsHeaders` for Functions themselves.
- Ready-made `auth`, `db`, `storage`, `realtime` and `functions`, configured from
  `NAIJACLOUD_BACKEND_URL` / `NAIJACLOUD_BACKEND_KEY` (or the `SUPABASE_*` names, or
  `configure()`), sharing one session.
- `createClient(url, key)` with the same shape as a supabase-js client, so code moves with a
  change of import. `SupabaseClient` is an alias of `NaijacloudClient`.
- `authClient` option: a full client can share the session of a standalone auth client.
- Sessions are kept under `nc-<ref>-auth-token`; a session supabase-js saved is picked up on
  first use, so users stay signed in when an app switches SDK.
- No runtime dependencies. Built from the MIT-licensed supabase-js 2.120.0 client libraries
  and the Phoenix channels client (see NOTICE), so the code changes only when we change it.
- Building a client never needs a WebSocket. On Node.js 20 and edge runtimes, which have none,
  only opening a Realtime socket fails, with a message saying what to pass. supabase-js throws
  as soon as the client is built.
- Not included: analytics (Iceberg) and vector buckets, and OpenTelemetry trace propagation.
