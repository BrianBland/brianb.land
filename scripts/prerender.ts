// Writes a static copy of each page into dist, so every path loads directly
// from a plain static host and reads well without JavaScript.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { entries } from '../src/content/pages.ts'
import { prerender } from '../src/content/html.ts'
import { iconSvg, iconPng, iconIco } from './icon.ts'

const shell = readFileSync('dist/index.html', 'utf8')
if (!shell.includes('<!--page-->')) throw new Error('dist/index.html has no page slot')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
entries.forEach((e, i) => {
  // Secret paths exist only in flash: a direct load boots the machine from 404.html.
  if (e.secret) return
  // External paths such as /github redirect from a plain static host too.
  if (e.kind === 'external') {
    const url = esc(e.body)
    mkdirSync('dist' + e.path, { recursive: true })
    writeFileSync(
      'dist' + e.path + '/index.html',
      `<!doctype html><meta charset="utf-8"><title>${esc(e.title)}</title><meta http-equiv="refresh" content="0;url=${url}"><link rel="canonical" href="${url}"><a href="${url}">${url}</a>\n`,
    )
    return
  }
  if (e.kind !== 'page' || /[^\w/.-]/.test(e.path)) return
  const html = prerender(shell, i)
  if (e.path === '/404') return writeFileSync('dist/404.html', html)
  const dir = 'dist' + (e.path === '/' ? '' : e.path)
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/index.html', html)
  console.log('prerendered', e.path)
})

// The favicon as the firmware first draws it. The page repaints it live.
writeFileSync('dist/favicon.svg', iconSvg())
writeFileSync('dist/favicon.ico', iconIco())
writeFileSync('dist/apple-touch-icon.png', iconPng(180, true))

// For Cloudflare, which serves dist/ as static assets: real redirects for
// external paths (the pages above stay as a fallback for other hosts),
// long-lived caching for hashed assets, and a sitemap of the pages worth
// finding. Easter eggs and listings are left for visitors to discover.
const SITE = 'https://brianb.land'
writeFileSync(
  'dist/_redirects',
  entries
    .filter((e) => e.kind === 'external' && !e.secret && /^https?:/.test(e.body))
    .map((e) => `${e.path} ${e.body} 302`)
    .join('\n') + '\n',
)
writeFileSync(
  'dist/_headers',
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`,
)
const listed = entries.filter(
  (e) => e.kind === 'page' && !e.hidden && !e.egg && e.path !== '/ls' && !/[^\w/.-]/.test(e.path),
)
writeFileSync(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    listed.map((e) => `  <url><loc>${SITE}${e.path}</loc></url>`).join('\n') +
    '\n</urlset>\n',
)
writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`)
console.log('wrote _redirects, _headers, sitemap.xml and robots.txt')
