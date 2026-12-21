import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Vite copies public/ verbatim. Only precache the known application files.
const publicAssets = [
  'site.webmanifest', 'favicon.ico', 'grimoire.svg', 'grimoire-180.png',
  'grimoire-192.png', 'grimoire-512.png', 'twilight-valley.webp', 'ATTRIBUTION.txt',
]

export function renderWorker(files, readAsset) {
  const worker = readFileSync(new URL('../src/service-worker.js', import.meta.url), 'utf8')
  const assets = files.toSorted().map(file => {
    const digest = createHash('sha256').update(readAsset(file)).digest('base64')
    return [file, 'sha256-' + digest]
  })
  const manifest = JSON.stringify(assets)
  const version = createHash('sha256').update(worker).update(manifest).digest('hex')
  return worker.replace('__OFFLINE_VERSION__', version).replace('__OFFLINE_ASSETS__', manifest)
}

export function offlineBuild() {
  return {
    name: 'offline-build',
    apply: 'build',
    writeBundle({ dir }, bundle) {
      const files = [...publicAssets, ...Object.keys(bundle)]
      const worker = renderWorker(files, file => readFileSync(join(dir, file)))
      writeFileSync(join(dir, 'sw.js'), worker)
    },
  }
}
