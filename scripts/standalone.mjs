// Build a portable file from Vite's hashed output, including local fonts.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
const read = (path) => readFileSync('dist/' + path, 'utf8')
const inline = (path) => {
  const type = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' }[extname(path)]
  if (!type) throw new Error('Unsupported asset ' + path)
  return 'data:' + type + ';base64,' + readFileSync('dist/' + path).toString('base64')
}
const page = read('index.html')
  .replaceAll('/favicon.svg', inline('favicon.svg'))
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
    (_, path) => '<style>' + read(path).replace(/\/assets\/[\w.-]+/g, inline) + '</style>',
  )
  .replace(
    /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g,
    (_, path) =>
      '<script type="module">' + read(path).replace(/<\/script/gi, '<\\/script') + '</script>',
  )
if (page.includes('/assets/') || !page.includes('<script type="module">'))
  throw Error('Incomplete offline bundle')
mkdirSync('preview', { recursive: true })
writeFileSync('preview/brianb.land.html', page)
