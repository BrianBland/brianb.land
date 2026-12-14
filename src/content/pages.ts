// Everything the BB-32E can show at a path. The page store in flash is
// built from this list, and the static build prerenders each internal page
// as plain HTML for search engines, link previews and screen readers.
//
// Body markup: [label](target) is a link to another entry's path. A blank
// line is a paragraph break.
//
// A few pages also run a command when they open: a routine in the firmware's
// ROM that changes the machine. They are the easter eggs, and /ls lists them
// along with everything else in flash.

/** Device entries ask the host to act: their body names the action. */
export type Kind = 'page' | 'external' | 'device'
/**
 * Firmware commands, numbered as in firmware/main.c. A page names one and an
 * argument byte, and the firmware runs it when the page opens.
 */
export const Command = { scene: 1, storm: 2, fog: 3, clear: 4, time: 5, lapse: 6, precip: 7, sky: 8 } as const
/** Weather register bits that the sky command toggles. */
export const Sky = { aurora: 0x20, fireflies: 0x40, meteors: 0x80 } as const
/** Precipitation kinds, as the weather register numbers them. */
export const Fall = { rain: 0, snow: 1, hail: 2, glyphs: 3 } as const
/** Scene presets in ROM: the four worlds, then two built-up valleys. */
export const Preset = { alpine: 0, dunes: 1, harbor: 2, caldera: 3, city: 4, keep: 5 } as const
/** Clock rates for the lapse command, in minutes a second. 1 is real time; FF rejoins the wall clock. */
export const Lapse = { real: 1, fast: 6, faster: 30, fastest: 120, now: 0xff } as const
export type Run = [command: number, argument: number]
export type Entry = {
  /** Internal pages are routed by path. Other entries are only link targets. */
  path: string
  kind: Kind
  title: string
  /** Page text, or the destination URL of an external link. */
  body: string
  description?: string
  run?: Run
  /** Left out of the directory listing. */
  hidden?: boolean
  /** An easter egg: listed by /ls, but kept out of the sitemap. */
  egg?: boolean
  /**
   * Truly hidden: out of /ls, the inspector's page store list, the static
   * build and the redirects. Only the firmware's flash knows the path.
   */
  secret?: boolean
}

/** Time of day as the time command's argument: hour, then tens of minutes. */
const time = (hour: number, minute = 0): Run => [Command.time, (hour << 3) | (minute / 10)]
const egg = (path: string, title: string, body: string, run?: Run, hidden = false): Entry => ({
  path,
  kind: 'page',
  title: title + ' — brianb.land',
  body: body + '\n\n[home](/)',
  run,
  hidden,
  egg: true,
})
/** Commands, grouped into directories. Each also answers at its short name. */
const groups: [dir: string, about: string, commands: [name: string, body: string, run: Run, hidden?: boolean][]][] = [
  [
    'scenes',
    'Each loads a world and its buildings.',
    [
      ['alpine', 'A perfect spot to pitch a tent.', [Command.scene, Preset.alpine]],
      ['dunes', 'Goggles and masks recommended.', [Command.scene, Preset.dunes]],
      ['harbor', 'Every port is open.', [Command.scene, Preset.harbor]],
      ['caldera', 'The core comes up for air.', [Command.scene, Preset.caldera]],
      ['city', 'Permits approved. The valley is no longer quiet.', [Command.scene, Preset.city]],
      ['keep', 'A city of spires above the lake.', [Command.scene, Preset.keep]],
    ],
  ],
  [
    'weather',
    'Each holds the weather where it puts it. Clear lets it drift again. Aurora, fireflies and meteors switch on and off.',
    [
      ['storm', 'Barometer falling.', [Command.storm, 0]],
      ['fog', 'Fog rolling in.', [Command.fog, 0]],
      ['snow', 'Snow falling.', [Command.precip, Fall.snow]],
      ['hail', 'Hail. Mind the car.', [Command.precip, Fall.hail]],
      ['clear', 'Skies clearing.', [Command.clear, 0]],
      ['aurora', 'Solar wind incoming. Best after dark.', [Command.sky, Sky.aurora]],
      ['fireflies', 'A summer night by the water. Best after dark.', [Command.sky, Sky.fireflies]],
      ['meteors', 'A shower of shooting stars. Best after dark.', [Command.sky, Sky.meteors]],
      ['glyphs', 'It is raining characters, straight out of font RAM.', [Command.precip, Fall.glyphs], true],
    ],
  ],
  [
    'time',
    'Set the clock, or its speed.',
    [
      ['dawn', 'Rise and shine.', time(5, 50)],
      ['noon', 'High noon.', time(12)],
      ['dusk', 'Golden hour.', time(18, 20)],
      ['midnight', 'Lights out, mostly.', time(0)],
      ['timelapse', 'Six hours a minute. Click the clock for faster.', [Command.lapse, Lapse.fast]],
      ['hyperlapse', 'A day every 48 seconds.', [Command.lapse, Lapse.faster]],
      ['warp', 'A day every 12 seconds.', [Command.lapse, Lapse.fastest]],
      ['realtime', 'Back to the wall clock.', [Command.lapse, Lapse.now]],
    ],
  ],
]
/** A directory page listing its commands, each command, and its hidden short name. */
const directory = ([dir, about, commands]: (typeof groups)[number]): Entry[] => [
  {
    path: '/' + dir,
    kind: 'page',
    title: dir + ' — brianb.land',
    body:
      about +
      '\n\n' +
      commands
        .filter(([, , , hidden]) => !hidden)
        .map(([name]) => `[${name}](/${dir}/${name})`)
        .join('\n') +
      '\n\n[home](/)',
    egg: true,
  },
  ...commands.flatMap(([name, body, run, hidden]): Entry[] => {
    const page = { ...egg('/' + dir + '/' + name, name, body, run), body: body + `\n\n[${dir}](/${dir})  [home](/)`, hidden }
    return [page, { ...page, path: '/' + name, hidden: true }]
  }),
]
const HOME = '[about](/about)  [projects](/projects)  [contact](/contact)'

/** This site's source. */
export const REPO = 'https://github.com/BrianBland/brianb.land'
/** Extra links after a project's name, as label and target. */
const extras: Record<string, [string, string]> = { wattcade: ['play', '/projects/wattcade/play'] }
/** The projects page, in order: name and one line. */
const projects = [
  ['warpseal', 'Lightning-fast cryptography.'],
  ['wattcade', 'Smart trainer arcade.'],
  ['mach205', 'Fastest SLH-DSA on Earth.'],
  ['base', 'Lead blockchain engineer.'],
  ['distribution', 'Docker registry. Original author.'],
  ['wtf', 'Watch Token Flows. DeFi browser.'],
  ['shor-thing', 'A Q-day primer.'],
  ['fossil', 'Archival EVM state.'],
  ['basescope', 'Base fee TUI.'],
  ['brianb.land', 'This very computer.'],
]
/** Where each project's name links. */
const outside: Record<string, string> = {
  warpseal: 'https://github.com/BrianBland/warpseal',
  wattcade: 'https://github.com/BrianBland/wattcade',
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

/**
 * An inbox for serious inquiries, kept off every listing. The address is
 * joined at run time so it never sits whole in the source or the bundle.
 */
const inbox = ['root', HOST].join('@')
const plan = `Login: brian
Name: Brian Bland
Shell: /bin/bb32e
Mail: [${inbox}](/finger/mail)

Plan:
Backend and systems work. If you are hiring or have something serious in mind, write here and it will be read.

[home](/)`
const secret = (path: string): Entry => ({ path, kind: 'page', title: 'finger — brianb.land', body: plan, hidden: true, secret: true })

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
    body: `${projects
      .map(([name, line]) => {
        const extra = extras[name] ? ` ([${extras[name][0]}](${extras[name][1]}))` : ''
        return `[${name}](/projects/${name})${extra}\n${line}`
      })
      .join('\n\n')}

[more on github](/github)  [home](/)`,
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
  // finger(1) was how you looked someone up before the web.
  secret('/finger'),
  secret('/finger brian'),
  secret('/.plan'),
  { path: '/finger/mail', kind: 'external', title: 'Email', body: 'mailto:' + inbox, hidden: true, secret: true },
  { path: '/projects/wattcade/play', kind: 'external', title: 'wattcade', body: 'https://wattcade.brianb.land' },
  // Nothing links to these. /ls finds them.
  egg('/sudo', 'sudo', 'brian is not in the sudoers file. This incident will be reported.'),
  egg('/teapot', '418', "418 I'm a teapot. BB-32E does not brew coffee, though it can run warm."),
  egg('/rm -rf', 'rm', 'Permission denied. Flash is read only, and so is the glass. Mostly.', undefined, true),
  ...groups.flatMap(directory),
]

// The directory listing is the store's own table of contents, sorted by
// path like ls, so each project's links follow it. The usual ways of asking
// for one all lead to it.
const listing = entries
  .filter((e) => !e.hidden)
  .sort((a, b) => (a.path < b.path ? -1 : 1))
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
