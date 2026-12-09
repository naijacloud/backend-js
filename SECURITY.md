# Security Policy

## Reporting a vulnerability

Email **security@naijacloud.com**. Don't open a public issue, discussion or
pull request for a security problem.

Include the version, the Node or browser version, a minimal snippet and what
you expected instead. We acknowledge reports within two working days, tell you
our assessment and a fix timeline, and credit you in the changelog unless you
would rather we didn't.

## Supported versions

The latest minor release receives security fixes. Before 1.0.0 that is the
latest release.

## Keys

- **Publishable keys** (`sb_publishable_…`) are safe in a browser. What they
  can read and write is decided by your row level security and storage
  policies, so write those policies.
- **Secret keys** (`sb_secret_…`, and the legacy service_role key) bypass row
  level security. Use them on servers only. Never put one in a variable your
  bundler inlines into browser code (for example `NEXT_PUBLIC_*` or `VITE_*`).
  The ready-made `auth`, `db`, `storage`, `realtime` and `functions` read
  `NAIJACLOUD_BACKEND_KEY`; keep a secret key under another name and pass it
  to `create…` explicitly.

## What this SDK guarantees

- **No runtime dependencies.** The published package loads only its own
  files; CI fails a build that loads anything else.
- **The user's token goes only to the Backend URL you configured:** in the
  `Authorization` header, and for Realtime inside the channel join message on
  the Backend's WebSocket. It is never put in a URL.
- **A new-format key is never presented as a user token to Functions.**
- **Signing out removes the session from storage,** including a session an
  earlier supabase-js install left behind, so it can't be restored from there.
