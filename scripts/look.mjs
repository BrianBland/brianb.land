// Screenshots of the site in headless Chromium, on a fake clock: scripts skip
// ahead instead of sleeping while a scene settles. Randomness is seeded, so
// the same steps draw the same pixels.
//
//   npm run look -- [path] [--size desktop,phone] [--view screen,board,ram] [--out shots]
//
// Views are screen, board, or a chip to inspect. For anything else, import it.
// `page` is a Playwright page, and `bb` is the handle at the end of main.ts:
//
//   import { open, close } from '../scripts/look.mjs'
//   const { page, run, shot } = await open('/about', { size: 'phone' })
//   await page.keyboard.press('Tab')
//   await run(500)
//   await shot('tab')
//   await close()
//
// Don't measure speed with it: frames here don't take real time. It needs
// Playwright's Chromium: npx playwright-core install chromium-headless-shell
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const sizes = {
  desktop: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
// In the order of board.targets.
const chips = 'cpu scene palette text ram lcd mirror sound speaker crystal regulator clock'.split(' ')

let started
async function start() {
  const root = resolve(import.meta.dirname, '..')
  const server = await createServer({
    root,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 5300, hmr: false, watch: null },
  })
  const [browser] = await Promise.all([
    chromium.launch({
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
    }),
    server.listen(),
  ])
  return { server, browser, url: server.resolvedUrls.local[0] }
}

/** Opens a page and lets it settle. `size` is a name above or Playwright page options. */
export async function open(path = '/', { size = 'desktop', out = 'shots', time = '2026-06-15T12:00', seed = 1 } = {}) {
  const { browser, url } = await (started ??= start())
  const page = await browser.newPage(sizes[size] ?? size)
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.addInitScript((n) => {
    Math.random = () => (n = (n * 48271) % 2147483647) / 2147483647
    crypto.getRandomValues = (a) => a.fill(Math.random() * 2 ** 32)
  }, seed)
  // The clock runs until it is paused, and it can't be paused in its own past.
  await page.clock.install({ time: new Date(time).getTime() - 60_000 })
  await page.clock.pauseAt(new Date(time))
  await page.goto(new URL(path, url).href)
  const gpu = await page.evaluate(async () => {
    await document.fonts.ready
    const gl = document.createElement('canvas').getContext('webgl2')
    return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) ?? 'no WebGL'
  })
  if (/SwiftShader|no WebGL/.test(gpu)) console.warn('No GPU, so this will be slow:', gpu)
  /** Skips ahead, one frame per step. The page counts at most 100 ms a frame; use 16 for gestures. */
  const run = async (ms, step = 100) => {
    for (let t = 0; t < ms; t += step) await page.clock.fastForward(Math.min(step, ms - t))
  }
  const shot = async (name) => {
    await mkdir(out, { recursive: true })
    const file = resolve(out, name + '.png')
    await page.screenshot({ path: file, animations: 'disabled' })
    console.log(file)
  }
  await run(1500)
  return { page, run, shot }
}

export async function close() {
  const { server, browser } = await started
  await Promise.all([browser.close(), server.close()])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const option = (name, fallback) => {
    const i = args.indexOf('--' + name)
    return i >= 0 ? args.splice(i, 2)[1] : fallback
  }
  const views = option('view', 'screen,board').split(',')
  const names = option('size', 'desktop,phone').split(',')
  const out = option('out', 'shots')
  const bad = [...views.filter((v) => !['screen', 'board', ...chips].includes(v)), ...names.filter((n) => !sizes[n])]
  if (bad.length) {
    console.error(`Unknown: ${bad}\nViews: screen board ${chips.join(' ')}\nSizes: ${Object.keys(sizes).join(' ')}`)
    process.exit(1)
  }
  const look = async (size) => {
    const { page, run, shot } = await open(args[0], { size, out })
    for (const view of views) {
      const chip = chips.indexOf(view)
      if (view !== 'screen' && (await page.evaluate(() => !bb.glass.mode && !bb.glass.collapse(true)))) await run(2500)
      if (chip >= 0) {
        await page.evaluate((n) => bb.inspector.open(n), chip)
        await run(900)
      }
      await shot(`${size}-${view}`)
    }
  }
  try {
    await Promise.all(names.map(look))
  } finally {
    await close()
  }
}
