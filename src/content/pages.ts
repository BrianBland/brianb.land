// Everything the BB-32E can show at a path. The page store in flash is
// built from this list, and the static build prerenders each internal page
// as plain HTML for search engines, link previews and screen readers.
//
// Body markup: [label](target) is a link to another entry's path. A blank
// line is a paragraph break.
//
// A few pages also poke RAM when they open. They are the easter eggs, and
// /ls lists them along with everything else in flash.
import { architecture, recipes } from '../landscape.ts'

/** Device entries ask the host to act: their body names the action. */
export type Kind = 'page' | 'external' | 'device'
/** Address and byte pairs the firmware writes when a page opens. */
export type Poke = [number, number]
export type Entry = {
  /** Internal pages are routed by path. Other entries are only link targets. */
  path: string
  kind: Kind
  title: string
  /** Page text, or the destination URL of an external link. */
  body: string
  description?: string
  pokes?: Poke[]
  /** Left out of the directory listing. */
  hidden?: boolean
  /** An easter egg: listed by /ls, but kept out of the sitemap. */
  egg?: boolean
}

// RAM addresses for pokes. These mirror src/machine.ts, which imports this file.
const at = {
  roof: 0x40,
  world: 0x50,
  seed: 0x51,
  height: 0x53,
  width: 0x54,
  sky: 0x56,
  hour: 0x2e8,
  minute: 0x2e9,
  timelapse: 0x2eb,
  rain: 0x2ec,
  fog: 0x2ed,
  weather: 0x2ef,
  rainTarget: 0x2f4,
  fogTarget: 0x2f5,
  windTarget: 0x2f6,
}
const scene = (world: number, arch = architecture[world]): Poke[] => [
  [at.world, recipes[world]],
  [at.height, 64],
  [at.width, 64],
  [at.sky, 0x88],
  ...arch.map((v, i): Poke => [at.roof + i, v]),
]
const time = (hour: number, minute = 0): Poke[] => [
  [at.hour, hour],
  [at.minute, minute],
]
const egg = (path: string, title: string, body: string, pokes: Poke[] = [], hidden = false): Entry => ({
  path,
  kind: 'page',
  title: title + ' — brianb.land',
  body: body + '\n\n[home](/)',
  pokes,
  hidden,
  egg: true,
})
const HOME = '[about](/about)  [projects](/projects)  [contact](/contact)'

/** This site's source. */
export const REPO = 'https://github.com/BrianBland/brianb.land'
/** The projects page, in order: name and one line. */
const projects = [
  ['warpseal', 'Lightning-fast cryptography.'],
  ['wattcade', 'Smart trainer arcade.'],
  ['mach205', 'Fastest SLH-DSA on Earth.'],
  ['base', 'Lead blockchain engineer.'],
  ['distribution', 'Docker registry. Original author.'],
  ['wtf', 'Live DeFi block explorer.'],
  ['shor-thing', 'A Q-day primer.'],
  ['fossil', 'Archival EVM state.'],
  ['basescope', 'Base fee TUI.'],
  ['brianb.land', 'This very computer.'],
]
/** Projects without a page here link straight out. */
const outside: Record<string, string> = {
  'brianb.land': REPO,
  mach205: 'https://github.com/BrianBland/mach205',
  base: 'https://github.com/base/base',
  distribution: 'https://github.com/distribution/distribution',
  wtf: 'https://github.com/BrianBland/wtf',
  'shor-thing': 'https://brianbland.github.io/shor-thing/',
  fossil: 'https://github.com/BrianBland/fossil',
  basescope: 'https://github.com/BrianBland/basescope',
}

export const HOST = 'brianb.land'

export const entries: Entry[] = [
  {
    path: '/',
    kind: 'page',
    title: 'brianb.land — Brian Bland',
    description: 'Brian Bland. A small, living computer you can take apart.',
    body: HOME,
  },
  {
    path: '/about',
    kind: 'page',
    title: 'About — brianb.land',
    description: 'Brian Bland, software engineer.',
    body: `Brian Bland. Software engineer, mostly backend and systems: protocols, performance and data, plus the occasional bike arcade.

This page runs on BB-32E, a 32-bit RISC-V computer with 64 KiB of RAM. Its firmware found this text in flash, wrapped it to fit your screen and drew it on an LCD you can press, crack and open up.

[projects](/projects)  [contact](/contact)  [open it up](/hardware)  [source](/source)  [home](/)`,
  },
  {
    path: '/contact',
    kind: 'page',
    title: 'Contact — brianb.land',
    description: 'How to reach Brian Bland.',
    body: `[email](/email)  contact@brianb.land
[github](/github)
[x](/x)
[linkedin](/linkedin)

[home](/)`,
  },
  {
    path: '/projects',
    kind: 'page',
    title: 'Projects — brianb.land',
    description: 'Things Brian Bland has built.',
    body: `${projects.map(([name, line]) => `[${name}](/projects/${name})\n${line}`).join('\n\n')}

[more on github](/github)  [home](/)`,
  },
  {
    path: '/projects/wattcade',
    kind: 'page',
    title: 'wattcade — brianb.land',
    description: 'A bike arcade for a smart trainer, played in the browser over Web Bluetooth.',
    body: `wattcade is a bike arcade. A smart trainer, a bike frame and a heart rate strap talk to an iPad over Web Bluetooth, and every game turns trainer resistance into gameplay: climbs are real climbs and sprints are real sprints.

There are eight games, from a music racer built from your own songs to an idle game where you are the water cycle.

[play](/projects/wattcade/play)  [source](/projects/wattcade/source)  [projects](/projects)`,
  },
  {
    path: '/projects/warpseal',
    kind: 'page',
    title: 'warpseal — brianb.land',
    description: 'Zero-dependency, high-throughput public-input cryptography with AVX-512.',
    body: `warpseal is zero-dependency, high-throughput public-input cryptography: batched secp256k1 ecrecover on AVX-512 IFMA, and AVX-512 Keccak-256.

[source](/projects/warpseal/source)  [projects](/projects)`,
  },
  {
    // Shown like home, under the address that missed.
    path: '/404',
    kind: 'page',
    title: 'Not found — brianb.land',
    body: 'No such page.\n\n' + HOME,
    hidden: true,
  },
  { path: '/hardware', kind: 'device', title: 'Hardware', body: 'hardware' },
  { path: '/shuffle', kind: 'device', title: 'Shuffle', body: 'shuffle' },
  { path: '/music', kind: 'device', title: 'Music', body: 'music' },
  { path: '/mute', kind: 'device', title: 'Mute', body: 'mute' },
  { path: '/github', kind: 'external', title: 'GitHub', body: 'https://github.com/BrianBland' },
  { path: '/source', kind: 'external', title: 'Source', body: REPO },
  ...Object.entries(outside).map(([name, url]): Entry => ({ path: '/projects/' + name, kind: 'external', title: name, body: url })),
  { path: '/x', kind: 'external', title: 'X', body: 'https://x.com/brianisbland' },
  { path: '/linkedin', kind: 'external', title: 'LinkedIn', body: 'https://www.linkedin.com/in/briantbland' },
  { path: '/email', kind: 'external', title: 'Email', body: 'mailto:contact@brianb.land' },
  { path: '/projects/wattcade/play', kind: 'external', title: 'wattcade', body: 'https://wattcade.brianb.land' },
  {
    path: '/projects/wattcade/source',
    kind: 'external',
    title: 'wattcade source',
    body: 'https://github.com/BrianBland/wattcade',
  },
  {
    path: '/projects/warpseal/source',
    kind: 'external',
    title: 'warpseal source',
    body: 'https://github.com/BrianBland/warpseal',
  },
  // Nothing links to these. /ls finds them.
  egg('/sudo', 'sudo', 'brian is not in the sudoers file. This incident will be reported.'),
  egg('/teapot', '418', "418 I'm a teapot. BB-32E does not brew coffee, though it can run warm."),
  egg('/rm -rf', 'rm', 'Permission denied. Flash is read only, and so is the glass. Mostly.', [], true),
  egg('/storm', 'storm', 'Barometer falling.', [
    [at.rainTarget, 235],
    [at.windTarget, 120],
    [at.weather, 3],
  ]),
  egg('/fog', 'fog', 'Fog rolling in.', [
    [at.fogTarget, 225],
    [at.rainTarget, 0],
  ]),
  egg('/clear', 'clear', 'Skies clearing.', [
    [at.rainTarget, 0],
    [at.fogTarget, 0],
    [at.weather, 1],
  ]),
  egg('/dawn', 'dawn', 'Rise and shine.', time(5, 50)),
  egg('/noon', 'noon', 'High noon.', time(12)),
  egg('/dusk', 'dusk', 'Golden hour.', time(18, 20)),
  egg('/midnight', 'midnight', 'Lights out, mostly.', time(0)),
  egg('/timelapse', 'timelapse', 'Six hours a minute. Click the clock to stop.', [[at.timelapse, 6]]),
  egg('/alpine', 'Alpine', 'Alpine.', scene(0)),
  egg('/dunes', 'Dunes', 'Dunes.', scene(1)),
  egg('/harbor', 'Harbor', 'Harbor.', scene(2)),
  egg('/caldera', 'Caldera', 'Caldera.', scene(3)),
  egg('/city', 'city', 'Permits approved. The valley is no longer quiet.', scene(0, [0xa0, 72, 64, 0xcd])),
  egg('/keep', 'keep', 'A city of spires above the lake.', scene(0, [0xce, 120, 84, 0x6a])),
]

// The directory listing is the store's own table of contents. The usual
// ways of asking for one all lead to it.
const listing = entries
  .filter((e) => !e.hidden)
  .map((e) => `[${e.path}](${e.path})` + (e.kind === 'external' ? ' ->' : ''))
  .join('\n')
entries.push({ path: '/ls', kind: 'page', title: 'ls — brianb.land', body: listing })
for (const path of ['/dir', '/ls -a', '/ls -l', '/ls -la', '/ls -al', '/tree', '/find', '/sitemap', '/index'])
  entries.push({ path, kind: 'page', title: path.slice(1) + ' — brianb.land', body: listing, hidden: true })

/** The index of the entry a link target names. */
export function resolve(target: string) {
  const i = entries.findIndex((e) => e.path === target)
  if (i < 0) throw new Error('Unknown link target ' + target)
  return i
}

export type Span = { text: string } | { text: string; link: number }
/** A body split into paragraphs of plain text and link spans. */
export function parse(body: string): Span[][] {
  return body.split(/\n\s*\n/).map((paragraph) => {
    const spans: Span[] = []
    const pattern = /\[([^\]]+)\]\(([^)]+)\)/g
    let last = 0
    for (const m of paragraph.matchAll(pattern)) {
      if (m.index > last) spans.push({ text: paragraph.slice(last, m.index) })
      spans.push({ text: m[1], link: resolve(m[2]) })
      last = m.index + m[0].length
    }
    if (last < paragraph.length) spans.push({ text: paragraph.slice(last) })
    return spans
  })
}
