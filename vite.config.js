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
      // Emit each field once. The Home only needs the searchable records,
      // while the offline cache also includes the full text.
      name: 'srd-catalog',
      resolveId(id) {
        if (id === 'virtual:srd-index' || id === 'virtual:srd-descriptions') return '\0' + id
      },
      load(id) {
        if (!id.startsWith('\0virtual:srd-')) return
        const output = {}
        for (const group of ['spells', 'features', 'subclassFeatures', 'subclasses', 'traits', 'feats', 'conditions', 'masteryRules']) {
          const file = fileURLToPath(new URL('./src/data/' + group + '.json', import.meta.url))
          this.addWatchFile(file)
          const rows = JSON.parse(readFileSync(file, 'utf8'))
          output[group] = id.endsWith('-index')
            ? rows.map(({ description, ...record }) => record)
            : rows.map(row => row.description)
        }
        return 'export default ' + JSON.stringify(output)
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
    coverage: {
      provider: 'v8',
      include: [
        'src/lib/{characterArchive,characterIntegrity,characterTransfer,characterProgression,levelUp}.js',
        'src/lib/{creationHp,hitDice,multiclass,characterNumbers,combatTurn,health,tableLife}.js',
        'src/lib/{tableSheet,liveTable,mapLibrary}.js',
        'src/lib/data/{browserStorage,archiveIndex}.js',
        'src/lib/{encounterSession,sheetSchema}.ts',
        'src/stores/{character,archive,deviceBackup}.js',
      ],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: { lines: 92, branches: 85, functions: 89, statements: 89 },
    },
  },
  build: {
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
    // Il catalogo SRD è un modulo locale separato, caricato solo quando è attivo.
    chunkSizeWarningLimit: 2000,
  },
})
