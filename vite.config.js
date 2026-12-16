import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { privateFileGuard, privateFiles } from './scripts/private-files.mjs'

export default defineConfig({
  base: './',
  plugins: [
    privateFileGuard(),
    svelte(),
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
    // App local-first: tutti i dati di gioco (~1,1 MB) sono importati staticamente per
    // funzionare offline. Il chunk principale è dominato dai dati per design, quindi si
    // alza la soglia per evitare rumore; se cresce molto, valutare il lazy-load dei dati.
    chunkSizeWarningLimit: 2000,
  },
})
