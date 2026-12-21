import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, relative, sep } from 'node:path'

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.webp': 'image/webp',
  '.txt': 'text/plain', '.md': 'text/markdown',
}

// Serve only dist, under a project path as on Pages. Disable the HTTP cache
// so a successful offline navigation must come from the service worker.
export async function serveBuild(root = 'dist') {
  const base = '/scheda-5e/'
  const files = new Map()
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    files.set(relative(root, path).split(sep).join('/'), readFileSync(path))
  }
  const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    if (path === '/outside') return response.writeHead(200, { 'Content-Type': 'text/html' }).end('<p>Outside scope</p>')
    const file = path.slice(base.length) || 'index.html'
    if (!path.startsWith(base) || !files.has(file)) return response.writeHead(404).end()
    response.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    response.end(files.get(file))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: 'http://127.0.0.1:' + server.address().port + base,
    files,
    close: () => server.close(),
  }
}
