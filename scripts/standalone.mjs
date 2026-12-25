// Build a portable file from Vite's hashed output, including local fonts.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
const read = (path) => readFileSync('dist/' + path, 'utf8')
const inline = (path) => {
  const type = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' }[extname(path)]
  if (!type) throw new Error('Unsupported asset ' + path)
  return 'data:' + type + ';base64,' + readFileSync('dist/' + path).toString('base64')
}
// Chunks loaded on demand go in as data: modules, which can't find other files.
const script = (path) => {
  const js = read(path).replace(
    /import\(([`'"])\.\/([\w.-]+)\1\)/g,
    (_, quote, chunk) =>
      `import("data:text/javascript;base64,${Buffer.from(script('assets/' + chunk)).toString('base64')}")`,
  )
  if (/\b(from|import)\b[\s(]*[`'"]\.\.?\//.test(js)) throw Error(path + ' still imports a chunk')
  return js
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
      '<script type="module">' + script(path).replace(/<\/script/gi, '<\\/script') + '</script>',
  )
if (page.includes('/assets/') || !page.includes('<script type="module">'))
  throw Error('Incomplete offline bundle')
mkdirSync('preview', { recursive: true })
writeFileSync('preview/brianb.land.html', page)
