// Serves dist/ the way a static host would: a directory serves its
// index.html, and an unknown path gets 404.html, which boots the machine
// and lets the firmware decide what to show.
//
//   node scripts/serve.mjs [--host 127.0.0.1] [--port 4173]
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf('--' + name)
  return i >= 0 ? args[i + 1] : fallback
}
const host = option('host', '127.0.0.1')
const port = Number(option('port', 4173))
const root = resolve(import.meta.dirname, '../dist')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

async function file(path) {
  try {
    const info = await stat(path)
    if (info.isDirectory()) return file(join(path, 'index.html'))
    return { path, body: await readFile(path) }
  } catch {
    return null
  }
}

createServer(async (req, res) => {
  let path
  try {
    path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  } catch {
    path = '/'
  }
  const target = normalize(join(root, path))
  const found = target.startsWith(root) ? await file(target) : null
  const page = found ?? (await file(join(root, '404.html')))
  if (!page) {
    res.writeHead(404).end('Not found')
    return
  }
  res.writeHead(found ? 200 : 404, {
    'content-type': types[extname(page.path)] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
  })
  res.end(req.method === 'HEAD' ? undefined : page.body)
}).listen(port, host, () => console.log(`Serving dist on http://${host}:${port}`))
