#!/usr/bin/env node
/**
 * The point of this package is that Supabase can change their client without moving
 * ours. So the build must not load any @supabase/* package (or anything else) at run
 * time: every import in dist/ is one of our own chunks. Mentions inside comments are
 * fine; import and require statements are not.
 *
 * Run after `npm run build`.
 */
import { readdirSync, readFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const problems = []
const IMPORT = /^\s*(?:import|export)\b[^'"]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\brequire\(\s*['"]([^'"]+)['"]\s*\)|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm

for (const file of readdirSync(dist)) {
  if (!/\.(c?js)$/.test(file)) continue
  const text = readFileSync(new URL(file, dist), 'utf8')
  // Drop block and line comments so examples in docs don't count.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  for (const m of code.matchAll(IMPORT)) {
    const spec = m[1] ?? m[2] ?? m[3] ?? m[4]
    if (!spec.startsWith('./')) problems.push(`${file} loads "${spec}"`)
  }
}

if (problems.length) {
  for (const p of problems) console.error(`✗ ${p}`)
  console.error('dist/ must load only its own chunks: no @supabase/* and no other runtime dependency.')
  process.exit(1)
}
console.log('✓ dist/ loads only its own chunks: no runtime dependencies')
