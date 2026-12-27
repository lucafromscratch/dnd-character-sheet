import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { offlineBuild } from './scripts/offline.mjs'
import { privateFileGuard, privateFiles } from './scripts/private-files.mjs'

export default defineConfig({
  base: './',
  plugins: [
    {
      // One source of truth for both chunks. Keep the descriptions out of
      // the Home index without duplicating spell metadata in the offline cache.
      name: 'srd-spells',
      resolveId(id) {
        if (id === 'virtual:srd-spells-index' || id === 'virtual:srd-spells-descriptions') return '\0' + id
      },
      load(id) {
        if (!id.startsWith('\0virtual:srd-spells-')) return
        const file = fileURLToPath(new URL('./src/data/spells.json', import.meta.url))
        this.addWatchFile(file)
        const spells = JSON.parse(readFileSync(file, 'utf8'))
        return 'export default ' + JSON.stringify(id.endsWith('-index')
          ? spells.map(({ description, ...spell }) => spell)
          : spells.map(spell => spell.description))
      },
    },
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
