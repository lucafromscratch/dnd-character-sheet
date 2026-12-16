import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createFilter } from 'vite'

export const privateFiles = [
  '**/*.dndpack.json',
  '**/*.bundle',
  '**/*.pdf',
  '**/tests-private/**',
  '**/dnd-private-data/**',
  '**/App-dnd-privati*.zip',
  '**/App-dnd-fasi-*.zip',
]

const isPrivate = createFilter(privateFiles, null, { resolve: false })

function checkFile(path) {
  if (isPrivate(path)) throw new Error('File privato nella build. Sposta il file fuori dal progetto: ' + path)
}

// Vite copies public/ verbatim and serves it independently of server.fs.deny.
export function privateFileGuard() {
  let publicDir
  let building
  return {
    name: 'exclude-private-files',
    enforce: 'pre',
    configResolved(config) {
      publicDir = config.publicDir
      building = config.command === 'build'
    },
    buildStart() {
      if (!building || !publicDir || !existsSync(publicDir)) return
      for (const file of readdirSync(publicDir, { recursive: true })) checkFile(join(publicDir, file))
    },
    load(id) {
      if (building && !id.startsWith('\0')) checkFile(id.split('?')[0])
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        let path
        try {
          path = decodeURIComponent(request.url.split('?')[0])
        } catch {
          response.writeHead(400).end()
          return
        }
        if (isPrivate(path)) response.writeHead(403).end()
        else next()
      })
    },
  }
}
