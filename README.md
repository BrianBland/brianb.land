# brianb.land

![The LCD at night in Alpine and Caldera](docs/screen.webp)

My homepage is a small simulated computer, the BB-32E: an RV32E CPU, 64 KiB of RAM, an LCD you can press and crack, and a board you can poke at underneath.

The pages are served by firmware written in C and compiled for RV32E. It looks pages up in flash, wraps the text, hit-tests links, handles the keyboard and runs the weather. The browser plays the hardware: display, input, clock, sound.

![Under the glass: the BB-32E board](docs/board.webp)

## Running it

Node 22.18 or newer.

```sh
npm ci
npm run dev        # dev server
npm test
npm run build      # static site in dist/
npm run serve      # serve dist/ locally, with the 404 fallback
npm run look       # screenshots of the LCD and board in shots/
npm run deploy     # build and publish to Cloudflare (wrangler.jsonc)
npm run standalone # single-file offline copy in preview/
```

The compiled firmware is checked in as `src/boot.ts`, so a normal build needs no toolchain. After changing anything in `firmware/`, run `npm run firmware`. That needs Clang, LLD, llvm-objcopy and llvm-dwarfdump with the RISC-V target.

Page text lives in `src/content/pages.ts`. The build packs it into the flash page store and also prerenders plain HTML for each page, for crawlers and screen readers.

## Things to try

- Type a path into the address line, such as `/about` or `/ls`. Arrow keys and Tab move between links, and Escape goes home.
- `/weather`, `/time` and `/scenes` list commands that run firmware routines: storms, snow, timelapse, different worlds.
- Press the screen. Press harder and it cracks. Keep going and it breaks open onto the board.
- Hold a chip on the board to open its inspector. You can edit registers, step the CPU and watch the C source follow the program counter.
- Tap an LED on a memory chip to flip that bit. The RAM chip holds the firmware's own variables.
- Short the crystal or the voltage regulator and watch the clock, the sound and the screen suffer.
- Click the clock for a timelapse (`>`, `>>`, `>>>`). The favicon is a framebuffer in RAM too.

Edits last until you reboot or reload.

## The machine

The CPU is a small RV32E interpreter with 16 registers. The firmware runs in slices of up to 4096 instructions, and an `ecall` ends each slice and waits for the next 60 Hz frame. Invalid instructions and misaligned accesses stop the CPU, and so does a brownout. A sagging rail also makes memory forget: the landscape, text, font, palette, favicon and SND pick up flipped bits.

The landscape is generated from a few bytes: scene flags, a seed, terrain size, and four architecture bytes for buildings. All four scenes share one 32-colour palette, and each grades it differently. The prompt and terminal colours are left alone, so the console stays green everywhere.

Weather runs in firmware. It drifts between spells, follows the RTC's month (snow in winter, hail in summer storms), decides when lightning strikes, and drives the sound chip's noise channel. The music comes from the SND chip, which owns its own score and mixer registers.

## Memory map

| Hex | |
| --- | --- |
| 0000–001F | Reset stub |
| 0020–007F | Firmware variables |
| 0080–017F | Stack |
| 0180–018E | Devices: frame clock, cursor blink, glass, touch input, scan, panel layout |
| 01C0–01C7 | RTC: hour, minute, second, timelapse, day, month, year since 2000, weekday. FF in the timelapse rejoins the wall clock |
| 01D0–01D1 | Clock rate and supply voltage |
| 0200–025C | SND: levels, filter, echo, tempo, chords, an 8 × 8 score, oscillator, amplifier |
| 025D–0260 | SND noise: rain, wind, one-shot effects (thunder, foghorn), and how hard the patter lands |
| 0280–04FF | Contact map, 32 × 20, for pressure on the glass |
| 0500–051F | Host name and owner name |
| 0520–06BF | Console: address line, target, key ring, registers, typing speed, accent, link table, request path |
| 0700–0AFF | Font, nine 6-bit rows per glyph |
| 0B00–0FFF | Text screen |
| 1000–1006 | Scene flags (bits 1–0 pick Alpine, Dunes, Harbor or Caldera; bits 2–7 are aurora, moon, relief, snow, forest, water), seed, terrain height and width, stars and glow, seconds between scenes, the rotation handshake |
| 1008–100F | Architecture (roof form, height, block width, spread) and a hue per scene |
| 1010–101B | Weather: rain, fog, wind (signed around 80), the weather register, random state, targets, lightning |
| 10A0–10FF | Palette, 32 RGB triplets. 16 is the prompt, 17 the terminal |
| 1100–DAFF | Landscape pixels, palette indices |
| DB00–DBFF | Favicon, 16 × 16 palette indices, bit 7 transparent |
| DC00–FFFF | Board feedback image, 128 × 72 RGB332 |
| 10000–17FFF | Flash: firmware code |
| 18000– | Flash: page store |
| 20000–20043 | Debugger only: the 16 CPU registers and the PC |
| 20100–20108 | Debugger only: physical faults (shorted contacts, crystal drift, rail ripple and sag) |

The weather register at `1013`:

| Bit | |
| --- | --- |
| 0 | Drift: the firmware picks new weather now and then |
| 1 | Storm |
| 2 | Lightning allowed |
| 3–4 | What falls: rain, snow, hail, or something else |
| 5 | Aurora |
| 6 | Fireflies |
| 7 | Meteor shower |
