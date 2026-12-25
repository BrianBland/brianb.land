import { test } from 'node:test'
import assert from 'node:assert/strict'
import { M, Machine, Event, Out, Key, cString, title } from '../src/machine.ts'
import { entries, resolve } from '../src/content/pages.ts'
import { architecture, recipes } from '../src/landscape.ts'

const run = (m: Machine, frames: number) => {
  for (let i = 0; i < frames; i++) {
    m.frame()
    assert.equal(m.fault, '')
  }
}
function boot(path = '/', cols = 40, rows = 12) {
  const m = new Machine()
  m.ram[M.cols] = cols
  m.ram[M.rows] = rows
  request(m, path)
  run(m, 40)
  return m
}
function request(m: Machine, path: string) {
  m.ram.fill(0, M.request, M.request + 64)
  m.ram.set(new TextEncoder().encode(path), M.request)
  m.ram[M.events] |= Event.navigate
}
const screen = (m: Machine) => {
  const r = m.ram,
    cols = r[M.cols]
  return Array.from({ length: r[M.rows] }, (_, i) =>
    String.fromCharCode(...r.subarray(M.screen + i * cols, M.screen + (i + 1) * cols)).trimEnd(),
  )
}
const links = (m: Machine) =>
  Array.from({ length: m.ram[M.links] }, (_, i) => {
    const [row, col, length, entry] = m.ram.subarray(M.linkTable + i * 4, M.linkTable + i * 4 + 4)
    return { row, col, length, entry }
  })
const press = (m: Machine, ...keys: (number | string)[]) => {
  for (const k of keys)
    for (const code of typeof k === 'string' ? Array.from(k, (c) => c.charCodeAt(0)) : [k]) {
      m.ram[M.keys + (m.ram[M.keyWrite] & 15)] = code
      m.ram[M.keyWrite]++
      run(m, 1)
    }
  run(m, 12)
}

test('a deep link loads the page, types its address and commits', () => {
  const m = boot('/about')
  const r = m.ram
  assert.equal(r[M.page], resolve('/about'))
  assert.equal(r[M.pageView], 1)
  assert.ok(r[M.out] & Out.commit)
  assert.equal(cString(r, M.request), '/about')
  assert.equal(cString(r, M.target), title + '/about')
  run(m, 200)
  assert.equal(cString(r, M.terminal), title + '/about')
  assert.match(screen(m)[0], /^Brian Bland\. Software engineer/)
})

test('pages wrap on word boundaries within the screen width', () => {
  for (const cols of [18, 27, 40]) {
    const m = boot('/about', cols, 30)
    const lines = screen(m)
    // Words are never split: every line ends where the source had a space.
    const words = entries[resolve('/about')].body.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/)
    for (const w of lines.join(' ').split(/\s+/).filter(Boolean)) assert.ok(words.includes(w), w)
    assert.ok(m.ram[M.total] > 4)
  }
})

test('link labels are recorded in the link table where they are drawn', () => {
  const m = boot('/projects')
  const lines = screen(m)
  const table = links(m)
  assert.equal(table[0].entry, resolve('/projects/sidewinder'))
  for (const { row, col, length, entry } of table) {
    const label = lines[row].slice(col, col + length)
    assert.ok(entries[resolve('/projects')].body.includes(`[${label}](${entries[entry].path})`), label)
  }
})

test('clicking a link navigates, and an unknown path shows not found', () => {
  const m = boot('/')
  const r = m.ram
  const [first] = links(m)
  r[M.out] = 0
  r[M.pointerRow] = first.row
  r[M.pointerCol] = first.col + 1
  r[M.events] |= Event.click
  run(m, 2)
  assert.equal(r[M.page], resolve('/about'))
  assert.ok(r[M.out] & Out.commit)
  request(m, "/nope/")
  run(m, 12)
  assert.equal(r[M.page], resolve('/404'))
  assert.equal(cString(r, M.request), '/nope')
  assert.equal(cString(r, M.target), title + '/nope')
})

test('external links and the hardware path raise output requests', () => {
  const m = boot('/contact')
  const r = m.ram
  const github = links(m).find((l) => l.entry === resolve('/github'))!
  r[M.pointerRow] = github.row
  r[M.pointerCol] = github.col
  r[M.events] |= Event.click
  r[M.out] = 0
  run(m, 1)
  assert.equal(r[M.out], Out.external)
  assert.equal(r[M.outArg], resolve('/github'))
  assert.equal(r[M.page], resolve('/contact'))
  r[M.out] = 0
  request(m, '/hardware')
  run(m, 1)
  assert.equal(r[M.out], Out.hardware)
})

test('typing edits the address line and Enter goes there', () => {
  const m = boot('/')
  const r = m.ram
  press(m, 'proj')
  assert.equal(r[M.edit], 1)
  assert.equal(cString(r, M.terminal), title + '/proj')
  press(m, Key.backspace, Key.backspace, 'ojects', Key.enter)
  assert.equal(r[M.edit], 0)
  assert.equal(r[M.page], resolve('/projects'))
  press(m, '/', 'about', Key.escape)
  assert.equal(r[M.edit], 0)
  run(m, 200)
  assert.equal(cString(r, M.terminal), title + '/projects')
})

test('Tab cycles through links and Enter follows the selection', () => {
  const m = boot('/about', 40, 30)
  const r = m.ram
  const table = links(m)
  press(m, Key.tab)
  assert.equal(r[M.selected], 0)
  // Back past the first link lets go, so focus can leave the screen.
  press(m, Key.backTab)
  assert.equal(r[M.selected], 0xff)
  press(m, Key.backTab)
  assert.equal(r[M.selected], table.length - 1)
  press(m, Key.tab)
  assert.equal(r[M.selected], 0xff)
  press(m, Key.backTab)
  r[M.out] = 0
  press(m, Key.enter)
  assert.equal(r[M.page], table.at(-1)!.entry)
  assert.equal(r[M.page], 0)
})

test('arrow keys walk every link on a long page, scrolling to reach them', () => {
  const m = boot('/ls', 30, 6)
  const r = m.ram
  const all = entries[resolve('/ls')].body.match(/\]\(/g)!.length
  const seen: number[] = []
  // Down from the address line lands on the first link.
  for (let i = 0; i < r[M.total] + all; i++) {
    press(m, Key.down)
    if (r[M.selected] !== 0xff) {
      const e = links(m)[r[M.selected]].entry
      if (seen.at(-1) !== e) seen.push(e)
    }
  }
  assert.equal(seen.length, all)
  assert.equal(seen.at(-1), links(m).at(-1)!.entry)
  assert.equal(r[M.scroll], r[M.total] - 6)
  // Up walks back to the top, and one more returns to the address line.
  for (let i = 0; i < r[M.total] + all; i++) press(m, Key.up)
  assert.equal(r[M.scroll], 0)
  assert.equal(r[M.selected], 0xff)
  // Tab jumps to a link that is off screen, once the long page redraws there.
  press(m, Key.backTab)
  run(m, 4)
  assert.equal(links(m)[r[M.selected]].entry, seen.at(-1))
})

test('Down from an edit moves to the links, and Escape goes home', () => {
  const m = boot('/projects', 40, 20)
  const r = m.ram
  press(m, 'ab', Key.down)
  assert.equal(r[M.edit], 0)
  assert.equal(r[M.selected], 0)
  press(m, 'ab', Key.escape)
  assert.equal(r[M.edit], 0)
  assert.equal(r[M.page], resolve('/projects'))
  press(m, Key.escape)
  assert.equal(r[M.page], 0)
  assert.equal(cString(r, M.request), '/')
})

test('a missing page looks like home, under the address that missed', () => {
  const m = boot('/nope', 40, 6)
  const r = m.ram
  assert.equal(r[M.page], resolve('/404'))
  assert.equal(r[M.pageView], 0)
  assert.equal(cString(r, M.request), '/nope')
  assert.match(screen(m)[0], /^No such page/)
  assert.ok(links(m).some((l) => l.entry === resolve('/about')))
  run(m, 60)
  assert.equal(cString(r, M.terminal), title + '/nope')
  // Then the stray path backspaces away, one character at a time, to home.
  const seen = new Set<string>()
  for (let i = 0; i < 400; i++) {
    run(m, 1)
    seen.add(cString(r, M.terminal))
  }
  assert.equal(r[M.page], 0)
  assert.equal(cString(r, M.request), '/')
  for (const line of [title + '/nop', title + '/no', title + '/n', title + '/']) assert.ok(seen.has(line), line)
})

test('long pages scroll within their total height', () => {
  const m = boot('/about', 18, 6)
  const r = m.ram
  const total = r[M.total]
  assert.ok(total > 6)
  const top = screen(m)[0]
  press(m, Key.down)
  assert.equal(r[M.scroll], 1)
  assert.equal(screen(m)[0], screen(boot('/about', 18, 30))[1])
  press(m, Key.pageDown, Key.pageDown, Key.pageDown, Key.pageDown)
  assert.equal(r[M.scroll], total - 6)
  // Link rows are relative to the visible window.
  assert.ok(links(m).length && links(m).every((l) => l.row < 6))
  press(m, Key.pageUp, Key.pageUp, Key.pageUp, Key.pageUp)
  assert.equal(screen(m)[0], top)
})

test('easter eggs run commands from ROM, and /ls lists every path in flash', () => {
  const m = boot('/storm')
  const r = m.ram
  assert.equal(r[M.rainTarget], 235)
  // A storm with lightning, held where the command put it.
  assert.equal(r[M.weather] & 7, 6)
  // The firmware's scene presets match the host's defaults for each world.
  // Commands live in directories, and answer at their short names too.
  for (const [i, world] of ['/scenes/alpine', '/dunes', '/scenes/harbor', '/caldera'].entries()) {
    request(m, world)
    run(m, 12)
    assert.equal(r[M.world], recipes[i], world)
    assert.deepEqual([...r.subarray(M.roof, M.roof + 4)], architecture[i], world)
  }
  request(m, '/time/dusk')
  run(m, 12)
  assert.deepEqual([r[M.hour], r[M.minute]], [18, 20])
  for (const [path, rate] of [['/timelapse', 6], ['/hyperlapse', 30], ['/time/warp', 120], ['/realtime', 0xff]] as const) {
    request(m, path)
    run(m, 12)
    assert.equal(r[M.timelapse], rate, path)
  }
  const lines = boot('/ls', 40, 60)
  const listed = screen(lines).filter(Boolean)
  for (const e of entries)
    if (e.path !== '/ls') assert.equal(listed.some((l) => l === e.path || l.startsWith(e.path + ' ')), !e.hidden, e.path)
  // Every listed path is a link, even on a narrow panel where long paths
  // wrap. Page through the listing and collect them all.
  for (const cols of [40, 16]) {
    const tall = boot('/ls', cols, 12)
    const found: number[] = []
    for (let page = 0; page < 20; page++) {
      for (const l of links(tall)) if (!found.includes(l.entry)) found.push(l.entry)
      press(tall, Key.pageDown)
      run(tall, 4)
    }
    const listed = entries
      .filter((e) => !e.hidden && e.path !== '/ls')
      .map((e) => e.path)
      .sort()
      .map(resolve)
    assert.deepEqual(found, listed, `${cols} columns`)
  }
  // The usual ways of asking for a listing all get one.
  for (const alias of ['/dir', '/ls -la', '/tree', '/sitemap']) assert.deepEqual(screen(boot(alias, 40, 60)), screen(lines), alias)
  // External paths resolve too, as redirects.
  r[M.out] = 0
  request(m, '/x')
  run(m, 2)
  assert.equal(r[M.out], Out.external)
  assert.equal(r[M.outArg], resolve('/x'))
})

test('weather drifts toward its targets', () => {
  const m = boot('/')
  const r = m.ram
  r[M.rainTarget] = 40
  r[M.fogTarget] = 12
  run(m, 200)
  assert.equal(r[M.rain], 40)
  assert.equal(r[M.fog], 12)
})

test('the firmware drives the noise channel, lightning and the thunder after it', () => {
  const m = boot('/storm')
  const r = m.ram
  run(m, 400)
  assert.equal(r[M.hiss], r[M.rain])
  assert.ok(r[M.gust] >= 80)
  // Watch for a strike, then for its thunder a moment later.
  let struck = -1,
    thundered = -1
  for (let i = 0; i < 6000 && thundered < 0; i++) {
    run(m, 1)
    if (r[M.strike] && struck < 0) {
      struck = i
      r[M.strike] = 0
    }
    if (r[M.sfx] & 0x80 && struck >= 0) thundered = i
    r[M.sfx] = 0
  }
  assert.ok(struck >= 0, 'lightning struck')
  assert.ok(thundered - struck >= 9 && thundered - struck < 180, 'thunder followed after ' + (thundered - struck))
})

test('the weather register: what falls, how it sounds, and what lights the sky', () => {
  const m = boot('/weather/snow')
  const r = m.ram
  run(m, 800)
  assert.equal((r[M.weather] >> 3) & 3, 1)
  assert.equal(r[M.weather] & 1, 0, 'held')
  // Snow hushes the rain bed and silences the patter; hail clatters.
  assert.ok(r[M.rain] > 100 && r[M.hiss] === r[M.rain] >> 3)
  assert.equal(r[M.grain], 0)
  request(m, '/weather/hail')
  run(m, 12)
  assert.equal((r[M.weather] >> 3) & 3, 2)
  assert.equal(r[M.grain], 120)
  // The hidden fourth kind chirps.
  request(m, '/glyphs')
  run(m, 12)
  assert.equal((r[M.weather] >> 3) & 3, 3)
  assert.ok(r[M.grain] & 0x80)
  // Sky bits toggle.
  const before = r[M.weather] & 0x20
  request(m, '/weather/aurora')
  run(m, 12)
  assert.equal(r[M.weather] & 0x20, before ^ 0x20)
  // Clear lets it drift, back to rain.
  request(m, '/weather/clear')
  run(m, 12)
  assert.equal(r[M.weather] & 0x19, 1)
  // Without the lightning bit, a storm never strikes.
  request(m, '/storm')
  run(m, 400)
  r[M.weather] &= ~4
  r[M.strike] = 0
  for (let i = 0; i < 3000; i++) {
    run(m, 1)
    assert.equal(r[M.strike], 0)
  }
  // Wind is signed: below 128 it blows west, and either way it gusts.
  r[M.wind] = r[M.windTarget] = 28
  run(m, 8)
  assert.ok(r[M.gust] >= 200)
})

test('a foghorn sounds in harbor fog', () => {
  const m = boot('/harbor')
  const r = m.ram
  r[M.weather] = 0
  r[M.fog] = r[M.fogTarget] = 200
  let horns = 0
  for (let i = 0; i < 60 * 70; i++) {
    run(m, 1)
    if (r[M.sfx] & 0x40) horns++
    r[M.sfx] = 0
  }
  assert.ok(horns >= 1 && horns <= 4, horns + ' horns')
})

test('the program counter maps back to the line of C it came from', async () => {
  const { readFileSync } = await import('node:fs')
  const { sourceLine, functionAt } = await import('../src/source.ts')
  const { lines } = await import('../src/lines.ts')
  const source = readFileSync(new URL('../firmware/main.c', import.meta.url), 'utf8').split('\n')
  const m = boot('/')
  // Between frames the core waits at the ecall in frame().
  const line = sourceLine(lines, m.pc - 4)
  assert.ok(line > 0 && line <= source.length)
  assert.equal(functionAt(source, line), 'frame')
  assert.match(source[line - 1], /ecall/)
})

test('secret pages answer from flash but appear in no listing', () => {
  for (const path of ['/finger', '/finger brian', '/.plan']) {
    const m = boot(path, 40, 16)
    assert.match(screen(m)[3], /^Mail: \w+@brianb\.land$/, path)
    assert.equal(entries[links(m)[0].entry].body, 'mailto:' + screen(m)[3].slice(6), path)
  }
  const listing = screen(boot('/ls', 40, 60)).join('\n')
  for (const e of entries.filter((e) => e.secret)) assert.ok(!listing.includes(e.path), e.path)
})

test('the firmware draws the favicon and blinks its cursor with the LCD', () => {
  const m = boot('/')
  const r = m.ram
  const at = (x: number, y: number) => r[M.icon + y * 16 + x]
  // The prompt in colour 16 over a sky of colours 1 to 3, with clear corners.
  assert.equal(at(3, 4), 16)
  assert.equal(at(6, 7), 16)
  assert.ok(at(8, 8) >= 1 && at(8, 8) <= 3)
  for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) assert.equal(at(x, y), 0x80)
  // The cursor follows BLINK, and a pixel the cursor does not cover stays as written.
  r[M.icon + 2 * 16 + 8] = 13
  const states = new Set<number>()
  for (let i = 0; i < 70; i++) {
    run(m, 1)
    states.add(at(10, 10))
  }
  assert.ok(states.has(17) && [...states].some((c) => c < 16))
  assert.equal(at(8, 2), 13)
})

test('natural weather is seasonal and never thunders in the snow', () => {
  const spells = (path: string, month: number, n: number) => {
    const m = boot(path)
    const r = m.ram
    r[M.weather] = 7 // drifting, in a storm, lightning allowed
    r[M.rain] = 255
    r[M.month] = month
    r[M.hour] = 13
    const kinds = new Set<number>()
    for (let i = 0; i < n * 1800; i++) {
      run(m, 1)
      const kind = (r[M.weather] >> 3) & 3
      kinds.add(kind)
      // Dry air lets each spell roll again. Any snow becomes a blizzard.
      r[M.rainTarget] = kind === 1 ? 255 : 0
      if (kind === 1 || r[M.rain] < 100) assert.equal(r[M.weather] & 2, 0, 'a storm ends with the rain, and snow has none')
      if (kind === 1) assert.equal(r[M.strike], 0, 'no lightning in snow')
      r[M.strike] = 0
    }
    return kinds
  }
  assert.ok(spells('/alpine', 1, 6).has(1), 'Alpine snows in January')
  assert.ok(!spells('/alpine', 7, 6).has(1), 'but not in July')
  assert.ok(!spells('/dunes', 1, 12).has(1), 'and the desert never does')
})

test('the firmware rotates scenes, after the display has looked, and only while it runs', () => {
  const m = boot()
  m.ram[M.auto] = 0
  run(m, 1)
  m.ram[M.auto] = 2
  const scene = () => [m.ram[M.world], m.ram[M.seed], m.ram[M.height], m.ram[M.width]].join()
  const before = scene()
  run(m, 110)
  assert.equal(m.ram[M.rotate] & 0x80, 0)
  run(m, 12)
  // Two seconds of frames: it asks first, and waits for the display.
  assert.equal(m.ram[M.rotate] & 0x80, 0x80)
  run(m, 20)
  assert.equal(scene(), before)
  m.ram[M.rotate] &= ~0x80
  run(m, 1)
  const world = recipes.indexOf(m.ram[M.world])
  assert.ok(world >= 0 && m.ram[M.world] !== Number(before.split(',')[0]))
  assert.deepEqual([...m.ram.subarray(M.roof, M.roof + 4)], architecture[world])
  // A hand on the glass holds it, and Hold means hold.
  m.ram[M.rotate] = 2
  run(m, 200)
  assert.equal(m.ram[M.rotate], 2)
  m.ram[M.rotate] = 0
  m.ram[M.auto] = 0
  run(m, 400)
  assert.equal(m.ram[M.rotate], 0)
  // Shuffle asks at once, Hold or not.
  m.ram[M.rotate] = 1
  run(m, 1)
  assert.equal(m.ram[M.rotate], 0x80)
  // Always a different world at an ordinary size, whatever the last one was edited to,
  // and the colors stay as they were.
  const colors = () => [...m.ram.slice(M.hue, M.hue + 4), ...m.ram.slice(M.palette, M.palette + 96)]
  const kept = colors()
  for (let i = 0; i < 120; i++) {
    const last = m.ram[M.world]
    m.ram[M.height] = m.ram[M.width] = m.ram[M.sky] = 0xff
    m.ram[M.rotate] = 0
    run(m, 1)
    assert.notEqual(m.ram[M.world], last)
    assert.equal(m.ram[M.sky], 0x88)
    assert.ok(m.ram[M.height] >= 57 && m.ram[M.height] < 72 && m.ram[M.width] >= 53 && m.ram[M.width] < 77)
    m.ram[M.rotate] = 1
    run(m, 1)
  }
  assert.deepEqual(colors(), kept)
})

test('a key press ends with the page it opened finished, within its share of the CPU', async () => {
  Object.assign(globalThis, { location: { protocol: 'file:' }, document: {} })
  const { Console } = await import('../src/console.ts')
  const m = boot(),
    r = m.ram,
    c = new Console(m)
  // Pages have more rows than home, as on the panel.
  c.onPage = () => {
    r[M.rows] = r[M.pageView] ? 13 : 6
    r[M.events] |= Event.resize
  }
  const settled = (what: string) => assert.ok(m.waiting && !r[M.events] && r[M.keyRead] === r[M.keyWrite], what)
  for (const e of entries.filter((e) => e.kind === 'page')) {
    c.request(e.path)
    c.pump(true)
    settled(e.path)
  }
  // The longest walk there is: Tab backwards to the last link in the listing.
  c.request('/ls')
  c.pump(true)
  c.key(Key.backTab)
  c.pump(true)
  settled('/ls, last link')
})
