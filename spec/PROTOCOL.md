# Naijacloud Backend wire protocol, version 1

This is the contract between `@naijacloud/backend` (and every Naijacloud Backend SDK that follows it) and a Naijacloud Backend. The SDKs depend on what is written here and nothing else.

Version 1 is the protocol that supabase-js **2.120.0** speaks. Supabase's servers and clients can change. This document only changes when we choose to adopt a change, and an adopted change gets a new protocol version, a CHANGELOG entry and a contract test.

The servers behind a Backend are pinned in the control plane (`src/backends/backend-sidecars.ts`):

* GoTrue v2.198.0 (Auth)
* PostgREST v16.6 (Database)
* Realtime v2.171.0
* the Naijacloud storage adapter
* the Naijacloud Functions runtime

All of them sit behind one gateway per Backend (`naijacloud/nc-gateway`).

## 1. Base URL and keys

* **Base URL.** `https://<ref>.backend.naijacloud.app`, or a custom domain the Backend owner added. Every path below is relative to it.
* **Publishable key** (`sb_publishable_…`, or the legacy anon JWT). Safe in browsers. Requests run as the `anon` role until a user signs in.
* **Secret key** (`sb_secret_…`, or the legacy service_role JWT). Servers only. Runs as `service_role` and bypasses row level security.
* **The `sb_` prefix is part of the protocol.** The SDKs recognise keys by it. A Naijacloud prefix can be added later, as a protocol change.

### Headers on every request

| Header | Value |
|---|---|
| `apikey` | the publishable or secret key |
| `Authorization` | `Bearer <user access token>` when a user is signed in; otherwise `Bearer <key>`, **except** for Functions with an `sb_` key (§6) |
| `X-Client-Info` | `naijacloud-backend-js/<version>; platform=…; runtime=…` |

The gateway rejects a request with no `apikey`, apart from the key-free paths in §2.

## 2. Auth: `/auth/v1`

GoTrue's HTTP API. The SDK uses:

* **Sign-up and sign-in:**
  * `POST /signup`
  * `POST /token?grant_type=password|refresh_token|id_token|pkce|web3`
  * `POST /otp`, `POST /verify`, `POST /resend`
  * `POST /recover`
* **Sessions:** `GET|PUT /user`, `POST /logout?scope=global|local|others`, `POST /reauthenticate`.
* **OAuth and SSO:**
  * `GET /authorize?provider=…` (a redirect)
  * `POST /sso`
  * `/sso/saml/*`, `/oauth/*`, `/.well-known/*`. These are **key-free**: a browser reaches them without `apikey`.
* **MFA:** `POST /factors`, `POST /factors/{id}/challenge`, `POST /factors/{id}/verify`, `DELETE /factors/{id}`.
* **Passkeys:** `/passkeys/*`.
* **Identity linking:** `GET /user/identities/authorize`, `DELETE /user/identities/{id}`.
* **Admin (secret key only):** `/admin/users*`, `/admin/generate_link`, `/admin/sso/providers*`, `/admin/oauth/clients*`.
* **Not promised in version 1:** `/admin/custom-providers*` and `/factors/recovery-codes*`. The code inherited from auth-js 2.120.0 can call them (recovery codes only when `experimental.recoveryCodes` is set). They may answer 404 until the Backend's Auth server supports them and this document says so.
* **`X-Supabase-Api-Version: 2024-01-01`** is sent on every Auth request. It selects GoTrue's error-code behaviour. The header name is part of the protocol.
* **Where the session is kept:** a JSON-encoded session under the storage key `nc-<ref>-auth-token`, with `-code-verifier` (PKCE) and `-user` (when `userStorage` is used) beside it. On the first read that finds nothing there, a session under supabase-js's `sb-<ref>-auth-token` is moved across, so users stay signed in when an app changes SDK. Removing our entry also removes the `sb-` one.

## 3. Database: `/rest/v1`

PostgREST.

* **Reads and writes:**
  * `GET|HEAD /<table>?select=…&<col>=<op>.<value>`
  * `POST|PATCH|PUT|DELETE /<table>`
  * `POST|GET /rpc/<function>`
* **Prefer:** `return=representation|minimal`, `count=exact|planned|estimated`, `resolution=merge-duplicates|ignore-duplicates`, `missing=default`, `tx=rollback`, `max-affected=<n>`.
* **Schemas:** `Accept-Profile` (reads) and `Content-Profile` (writes) choose a schema. It must be one of the Backend's exposed schemas.
* **Row cap:** a Backend's max-rows setting caps the rows one request returns. `Content-Range` reports the range and the count.
* **Errors:** `{ code, message, details, hint }`.
* **`/graphql/v1`** is the same API's `rpc/graphql` (pg_graphql). The JS SDK has no GraphQL helper.

## 4. Storage: `/storage/v1`

The Naijacloud storage adapter.

* **Buckets:** `GET|POST /bucket`, `GET|PUT|DELETE /bucket/{id}`, `POST /bucket/{id}/empty`.
* **Objects:**
  * `POST|PUT /object/{bucket}/{path}` (upload; `x-upsert`, `cache-control`, `content-type`)
  * `GET /object/{bucket}/{path}`, `GET /object/authenticated/{bucket}/{path}`
  * `GET /object/public/{bucket}/{path}`
  * `DELETE /object/{bucket}` (with `prefixes`)
  * `POST /object/move`, `POST /object/copy`
  * `POST /object/list/{bucket}`, `POST /object/list-v2/{bucket}`
  * `GET|HEAD /object/info/{bucket}/{path}`
* **Signed URLs:**
  * `POST /object/sign/{bucket}/{path}` and `POST /object/sign/{bucket}` (many)
  * `POST /object/upload/sign/{bucket}/{path}`, `PUT /object/upload/sign/{bucket}/{path}?token=…`
* **Image transforms:** `GET /render/image/{public|authenticated|sign}/{bucket}/{path}` with `width`, `height`, `resize`, `quality` and `format`.
* **S3:** `/storage/v1/s3` is the S3 protocol endpoint (SigV4, key-free at the gateway). The SDK does not use it.
* **Not in version 1:** analytics (Iceberg) and vector buckets. The JS SDK does not ship them.

## 5. Realtime: `/realtime/v1`

Phoenix channels over WebSocket.

* **Socket:** `wss://<host>/realtime/v1/websocket?apikey=<key>&vsn=2.0.0`. The gateway rewrites it to Realtime's `/socket`.
* **Joining:**
  * Topic: `realtime:<name>`.
  * Join payload: `{ config: { broadcast, presence, postgres_changes, private }, access_token, version: "realtime-js/2.120.0" }`.
  * `version` names the protocol client, not our package version, because the server may gate behaviour on it.
* **Events:**
  * `postgres_changes`, `broadcast`, `presence`
  * `access_token` (sent when the user's token changes)
  * `system`: wait for `system` "Subscribed to PostgreSQL" before expecting changes.
* **HTTP broadcast:** `POST /realtime/v1/api/broadcast/<topic>/events/<event>` (`?private=true`, `persist` / `persist[ttl]`).
* **Private channels:** `private: true` on the channel. Their names must not end in `-private`.

## 6. Functions: `/functions/v1/<name>`

* **Methods:** any. The body is JSON, text, a form or binary.
* **Authorization:** with an `sb_` key, `Authorization` is only sent when a user is signed in. A Function with verify_jwt would refuse an opaque key presented as a JWT.
* **Inside a Function:** `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are set. `corsHeaders` (`@naijacloud/backend/functions`) lists the headers the SDKs send.

## 7. Configuration names the SDKs read

**URL:**
1. `NAIJACLOUD_BACKEND_URL`, then `NEXT_PUBLIC_NAIJACLOUD_BACKEND_URL`
2. then `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`

**Key:**
1. `NAIJACLOUD_BACKEND_KEY`, then `NEXT_PUBLIC_NAIJACLOUD_BACKEND_KEY`
2. then `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The Supabase names are read because "Connect to an app" writes `SUPABASE_URL` and `SUPABASE_ANON_KEY` today.

## Changing this document

1. Write the change here, with the new protocol version.
2. Add a contract test (`test/contract/`) that exercises it against staging.
3. Ship the server side first. An SDK release that relies on it comes after the server is in production.
