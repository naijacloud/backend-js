// Staging driver for the contract suite (TGL-3378). Runs on deveu next to the other
// Backend e2e harnesses: creates a fresh Backend through the control-plane API, runs
// setup.sql, switches Realtime on for the table, deploys a Function, then runs
// test/contract/run.mjs four times — {@naijacloud/backend, supabase-js 2.120.0} ×
// {legacy JWT keys, sb_publishable_/sb_secret_ keys} — and deletes everything.
//
//   CP_TOKEN, TEAM_ID   a session for the test team's owner (minted by run-contract.sh)
//   NC_API              default https://api.naijacloud-staging.com/graphql
//   KEEP=1              leave the Backend in place afterwards
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import jwt from 'jsonwebtoken'
import { strToU8, zipSync } from 'fflate'

const API = process.env.NC_API ?? 'https://api.naijacloud-staging.com/graphql'
const TEAM = process.env.TEAM_ID
const CP_TOKEN = process.env.CP_TOKEN
const stamp = Date.now().toString(36)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (m) => console.log(m)

async function gql(query, variables = {}) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${CP_TOKEN}`, 'apollo-require-preflight': 'true' },
    body: JSON.stringify({ query, variables }),
  })
  const j = await r.json()
  if (j.errors?.length) throw new Error(j.errors.map((e) => e.message).join('; '))
  return j.data
}

const BF = 'id name url state anonKey error database { id }'
let project, backend
let failed = false
let functionName = ''
let functionProblem = ''

async function provision() {
  project = (await gql(`mutation($t:ID!,$n:String!){createProject(teamId:$t,name:$n,region:"eu-west"){id environments{id}}}`, { t: TEAM, n: `sdk-contract-${stamp}` })).createProject
  const env = project.environments[0].id
  backend = (await gql(`mutation($i:CreateBackendInput!){createBackend(CreateBackendInput:$i){${BF}}}`, { i: { projectId: project.id, environmentId: env, name: `sdkc${stamp}`, region: 'eu-west', tier: 'STARTER' } })).createBackend
  log(`backend ${backend.id} ${backend.url}`)
  const t = Date.now()
  for (;;) {
    backend = (await gql(`query($id:ID!){getBackend(id:$id){${BF}}}`, { id: backend.id })).getBackend
    if (backend.state === 'ACTIVE') break
    if (backend.state === 'FAILED') throw new Error(`Backend FAILED: ${backend.error}`)
    if (Date.now() - t > 8 * 60_000) throw new Error(`still ${backend.state} after 8 min`)
    await sleep(5000)
  }
  for (const t0 = Date.now(); ; ) {
    const a = await fetch(`${backend.url}/auth/v1/health`, { headers: { apikey: backend.anonKey } }).catch(() => null)
    const r = await fetch(`${backend.url}/rest/v1/`, { headers: { apikey: backend.anonKey, authorization: `Bearer ${backend.anonKey}` } }).catch(() => null)
    if (a?.ok && r?.ok) break
    if (Date.now() - t0 > 120_000) throw new Error(`not serving 120 s after ACTIVE (auth ${a?.status}, rest ${r?.status})`)
    await sleep(2000)
  }
  log(`ACTIVE and serving after ${Math.round((Date.now() - t) / 1000)} s`)

  // setup.sql, as a customer would run it in the SQL editor
  const sql = readFileSync(new URL('../setup.sql', import.meta.url), 'utf8')
  await gql('mutation($s:ID!,$q:String!){runDatabaseQuery(serviceId:$s,statement:$q){rowCount}}', { s: backend.database.id, q: sql })
  log('setup.sql applied')

  // Realtime on, streaming contract_todos
  await gql(`mutation($i:UpdateBackendSettingsInput!){updateBackendSettings(UpdateBackendSettingsInput:$i){realtimeEnabled}}`, { i: { id: backend.id, realtimeEnabled: true } })
  await gql(`mutation($i:SetBackendRealtimeTablesInput!){setBackendRealtimeTables(SetBackendRealtimeTablesInput:$i){__typename}}`, { i: { backendId: backend.id, tables: ['contract_todos'] } })
  for (const t0 = Date.now(); ; ) {
    const st = (await gql(`query($id:ID!){getBackendRealtimeStats(backendId:$id){enabled needsRestart error tables}}`, { id: backend.id })).getBackendRealtimeStats
    if (st.enabled && !st.needsRestart && st.tables.includes('public.contract_todos')) break
    if (st.error) throw new Error(`realtime: ${st.error}`)
    if (Date.now() - t0 > 180_000) throw new Error(`realtime not ready: ${JSON.stringify(st)}`)
    await sleep(3000)
  }
  log('realtime streaming contract_todos')

  // A Function with verify_jwt on, so the suite proves the user's token reaches it.
  // NC_SKIP_FUNCTION=1 skips it (e.g. while staging builds can't push to the registry).
  if (process.env.NC_SKIP_FUNCTION !== '1') {
  // A deploy problem is reported but doesn't stop the rest of the contract.
  try {
    const zip = zipSync({ 'index.ts': strToU8(`Deno.serve(async (req) => new Response(JSON.stringify({ ok: true, auth: !!req.headers.get('authorization'), body: await req.text() }), { headers: { 'content-type': 'application/json' } }));`) })
    const slot = (await gql(`mutation($i:CreateCloudFunctionUploadInput!){createCloudFunctionUpload(CreateCloudFunctionUploadInput:$i){uploadId url method headers{name value}}}`, { i: { projectId: project.id, environmentId: env, name: 'contract', sizeBytes: zip.length } })).createCloudFunctionUpload
    const put = await fetch(slot.url, { method: slot.method, headers: Object.fromEntries(slot.headers.map((h) => [h.name, h.value])), body: zip })
    if (!put.ok) throw new Error(`function upload ${put.status}`)
    const dep = (await gql(`mutation($i:DeployCloudFunctionInput!){deployCloudFunction(DeployCloudFunctionInput:$i){function{id} deployment{id status}}}`, { i: { projectId: project.id, environmentId: env, name: 'contract', uploadId: slot.uploadId, verifyJwt: true, tier: 'STARTER' } })).deployCloudFunction
    log(`function deploy ${dep.deployment.id}: ${dep.deployment.status}`)
    let last = ''
    for (const t0 = Date.now(); ; ) {
      const r = await fetch(`${backend.url}/functions/v1/contract`, { method: 'POST', headers: { apikey: backend.anonKey, authorization: `Bearer ${backend.anonKey}` } }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }))
      if (r.ok) break
      last = `${r.status} ${(await r.text()).slice(0, 200)}`
      if (Date.now() - t0 > 10 * 60_000) throw new Error(`never answered in 10 min (last ${last})`)
      await sleep(10_000)
    }
    functionName = 'contract'
    log('function "contract" deployed and answering')
  } catch (e) {
    functionProblem = e.message
    log(`✗ function: ${e.message} — running the contract without it`)
  }
  } else log('function step skipped (NC_SKIP_FUNCTION=1)')

  const secret = (await gql(`query($id:ID!){getBackend(id:$id){jwtSecret}}`, { id: backend.id })).getBackend.jwtSecret
  const serviceJwt = jwt.sign({ role: 'service_role', iss: 'naijacloud', ref: backend.name }, secret, { expiresIn: '2h' })
  const mk = async (type, name) => (await gql('mutation($i:CreateBackendApiKeyInput!){createBackendApiKey(CreateBackendApiKeyInput:$i){key}}', { i: { backendId: backend.id, type, name } })).createBackendApiKey.key
  const pub = await mk('PUBLISHABLE', `contract-pub-${stamp}`)
  const sec = await mk('SECRET', `contract-sec-${stamp}`)
  // New keys reach the gateway on its next route-table pull (every 5 s).
  for (const t0 = Date.now(); ; ) {
    const r = await fetch(`${backend.url}/rest/v1/contract_todos?select=id`, { headers: { apikey: pub } }).catch(() => null)
    if (r?.ok) break
    if (Date.now() - t0 > 90_000) throw new Error(`publishable key not accepted after 90 s (${r?.status})`)
    await sleep(2000)
  }
  return { legacy: { pub: backend.anonKey, sec: serviceJwt }, opaque: { pub, sec } }
}

function runSuite(label, keys) {
  log(`\n== contract, ${label} keys`)
  const r = spawnSync('node', [new URL('../run.mjs', import.meta.url).pathname], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NC_CONTRACT_URL: backend.url,
      NC_CONTRACT_PUBLISHABLE_KEY: keys.pub,
      NC_CONTRACT_SECRET_KEY: keys.sec,
      NC_CONTRACT_FUNCTION: functionName,
    },
  })
  if (r.status !== 0) failed = true
}

try {
  const keys = await provision()
  runSuite('legacy JWT', keys.legacy)
  runSuite('sb_publishable_/sb_secret_', keys.opaque)
} catch (e) {
  failed = true
  console.error(`✗ provisioning: ${e.message}`)
} finally {
  if (process.env.KEEP === '1') log(`KEEP=1: leaving project ${project?.id}, backend ${backend?.id}`)
  else {
    if (backend) await gql(`mutation($i:DeleteBackendInput!){deleteBackend(DeleteBackendInput:$i)}`, { i: { id: backend.id, deleteDatabase: true } }).catch((e) => console.error(`cleanup backend: ${e.message}`))
    if (project) await gql(`mutation($id:ID!){deleteProject(id:$id)}`, { id: project.id }).catch((e) => console.error(`cleanup project: ${e.message}`))
    log('cleaned up')
  }
}
if (functionProblem) { failed = true; log(`\n✗ the Function step failed: ${functionProblem}`) }
log(failed ? '\n✗ contract FAILED' : '\n✓ contract passed: both SDKs, both key formats')
process.exit(failed ? 1 : 0)
