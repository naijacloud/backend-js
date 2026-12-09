import { defineConfig } from 'tsup'

// One build for every entry, so the parts share chunks instead of each carrying its
// own copy of auth: `@naijacloud/backend` and `@naijacloud/backend/auth` then load the
// same module and hand out the same ready-made `auth`.
//
// No source maps on purpose: esbuild embeds the original sources in the map,
// which would publish src/ to npm through the back door.
export default defineConfig({
  entry: {
    index: 'src/entries/index.ts',
    auth: 'src/entries/auth.ts',
    db: 'src/entries/db.ts',
    storage: 'src/entries/storage.ts',
    realtime: 'src/entries/realtime.ts',
    functions: 'src/entries/functions.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  splitting: true,
  treeshake: true,
  sourcemap: false,
  platform: 'neutral',
  target: 'es2020',
})
