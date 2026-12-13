import { entries, parse, HOST } from './pages.ts'

/** Escapes text for HTML. */
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** A link target as a real URL: internal paths stay paths, external entries open their URL. */
export const href = (i: number) => (entries[i].kind === 'external' ? entries[i].body : entries[i].path)

/** The page as HTML, shared by the live mirror and the static prerender. */
export function pageHTML(i: number, path = entries[i].path) {
  const heading = HOST + (path === '/' ? '' : path)
  const body = parse(entries[i].body)
    .map(
      (paragraph) =>
        '<p>' +
        paragraph
          .map((span) => {
            const text = esc(span.text).replace(/\n/g, '<br>')
            if (!('link' in span)) return text
            const external = entries[span.link].kind === 'external'
            return `<a href="${esc(href(span.link))}"${external ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`
          })
          .join('') +
        '</p>',
    )
    .join('')
  return `<h1>${esc(heading)}</h1>${body}`
}

/** Fills the app shell for one page: title, description and readable text. */
export function prerender(shell: string, i: number) {
  const e = entries[i]
  return shell
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(e.title)}</title>`)
    .replace(
      /<meta name="description" content="[^"]*"/,
      `<meta name="description" content="${esc(e.description ?? entries[0].description ?? '')}"`,
    )
    .replace('<!--page-->', pageHTML(i))
}
