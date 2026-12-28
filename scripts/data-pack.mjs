import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { root, manifest, defaultPath, readJson } from './pack-files.mjs'
import { composeCatalog } from '../src/lib/data/composeCatalog.js'
import { catalogSchema, packageSchema } from '../src/lib/data/packageSchema.js'

function bundledPackage() {
  const readSource = key => readJson(join(root, 'src/data', key + '.json'))
  const data = Object.fromEntries(Object.keys(catalogSchema.shape).map(key => [key, readSource(key)]))
  const compatibility = { legacyIds: readSource('legacyIds') }
  return { manifest, data, compatibility }
}

function exportCatalog(path) {
  const pack = bundledPackage()
  const contents = JSON.stringify(pack, null, 2) + '\n'
  const catalog = composeCatalog({}, [JSON.parse(contents)])
  if (!isDeepStrictEqual(catalog, pack.data)) throw new Error('Catalogo ricostruito diverso dai dati originali')

  // Non generare mai il pacchetto in src, public, dist o nel checkout.
  if (!path.endsWith('.dndpack.json')) throw new Error('Estensione richiesta: .dndpack.json')
  if (path.startsWith(root)) throw new Error('Scegli una destinazione fuori dal repository')
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const dest = join(realpathSync(dirname(path)), basename(path))
  if (dest.startsWith(realpathSync(root) + sep)) throw new Error('Scegli una destinazione fuori dal repository')
  try {
    writeFileSync(dest, contents, { flag: 'wx', mode: 0o600 })
    console.log('Pacchetto SRD esportato e verificato:', dest)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    if (readFileSync(dest, 'utf8') !== contents) throw new Error('File esistente diverso. Scegli un altro percorso: ' + dest, { cause: error })
    console.log('Pacchetto già aggiornato:', dest)
  }
}

const [command, ...args] = process.argv.slice(2)
try {
  if (command === 'build' && args.length <= 1) {
    exportCatalog(resolve(args[0] ?? defaultPath))
  } else if (command === 'validate') {
    const bundled = bundledPackage()
    const packages = args.length ? args.map(readJson) : [bundled]
    composeCatalog(args.length ? bundled.data : {}, packages)
    for (const { manifest } of packages) console.log('Validato:', manifest.id, manifest.version)
  } else if (command === 'schema' && !args.length) {
    console.log(JSON.stringify(packageSchema.toJSONSchema({ reused: 'ref' }), null, 2))
  } else {
    throw new Error('Uso: node scripts/data-pack.mjs build [file] | validate [file ...] | schema')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
