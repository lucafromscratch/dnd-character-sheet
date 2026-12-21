import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { offlineBuild } from './scripts/offline.mjs'
import { privateFileGuard, privateFiles } from './scripts/private-files.mjs'

export default defineConfig({
  base: './',
  plugins: [
    privateFileGuard(),
    svelte(),
    offlineBuild(),
    {
      name: 'application-license',
      apply: 'build',
      generateBundle() {
        const source = readFileSync(new URL('./LICENSE', import.meta.url), 'utf8')
        this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source })
      },
    },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', ...privateFiles] },
  },
  test: {
    include: ['tests/**/*.test.js'],
    exclude: ['tests/pack/**'],
    setupFiles: ['./tests/setup.js'],
  },
  build: {
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
    // Il catalogo SRD è un modulo locale separato, caricato solo quando è attivo.
    chunkSizeWarningLimit: 2000,
  },
})
