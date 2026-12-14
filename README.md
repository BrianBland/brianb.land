# brianb.land

![The LCD at night in Alpine and Caldera](docs/screen.webp)

A homepage with a 64 KiB computer inside it. BB-32E is a custom model with a small RV32E integer interpreter. Its firmware, written in C and compiled for RV32E, serves the site: it finds each page in flash, word-wraps it to the panel, hit-tests links, handles the keyboard, animates the address line and drifts the weather. The browser implements the input, graphics, clock and scan hardware. The board monitor samples a frame that includes its own previous image.

![Under the glass: the BB-32E board](docs/board.webp)

## Navigating

The address line is the URL. Every page has a real path, such as `/about` or `/projects`, that loads directly and works with Back and Forward. Click or tap a link on the LCD, or start typing a path and press Enter. The arrow keys walk from the address line down through every link on the page, scrolling to reach links below the fold, and Up from the first link returns to the address line. Tab and Shift-Tab jump between links and let focus leave the screen past either end. Escape cancels an edit, then goes home. A path that is not in flash lands on home: the stray path sits on the address line for a moment with a short note, then backspaces away. Tapping the address line on a phone brings up the keyboard. Wheel, arrow keys, Page Up and Page Down, or a finger drag scroll long pages. Typing `/hardware` or following "open it up" breaks the glass.

Page text lives in [pages.ts](src/content/pages.ts). The build encodes it into the flash page store and also prerenders each page as plain HTML in `dist/<path>/index.html`, so search engines, link previews and screen readers get real text. The same HTML is mirrored live into the page for assistive technology. Its links and the footer's fallback buttons stay out of the tab order while the console has the keyboard.

The address line always ends in `/`, ready for a path. When it changes on its own the block cursor walks to each wrong run, backspaces it and types the replacement, one cell at a time. External links have paths too: `/github`, `/linkedin`, `/x` and `/source` open in a new tab when typed, and redirect when loaded directly. `/email` opens a message to contact@brianb.land. A few pages are easter eggs that run a command from the firmware's ROM as they open. They live in three directories, each with a page listing its commands: `/weather` (storm, fog, snow, hail and clear, which hold the weather until clear lets it drift again, and aurora, fireflies and meteors, which switch on and off), `/time` (dawn, noon, dusk and midnight, then timelapse, hyperlapse and realtime for the clock's speed) and `/scenes` (each world, plus city and keep). Every command also answers at its short name, such as `/storm`. `/ls` lists most of what is in flash, sorted by path, and so do `/dir`, `/tree`, `/sitemap` and the usual flags.

## Time and weather

The machine keeps the browser's local time. Evening lights windows one by one and their reflections smear across the water, day lifts the palette and hides the stars, and dawn and dusk warm the horizon. The sun and moon cross the sky and set behind the hills, and the stars turn westward with the hour. Rain, fog, wind and storms drift on their own. The firmware keeps it seasonal by the RTC's month: Alpine snows through the winter and Harbor now and then, summer thunderstorms sometimes hail, heavy snow is a blizzard without thunder, and what falls only changes between showers. Clear nights bring aurora where the world has one, the odd meteor shower, and fireflies in summer. The sound comes from SND's noise channel, driven by the firmware through three registers: HISS for rain and droplets, GUST for wind, and SFX for one-shot thunder and a foghorn in a foggy harbor. The firmware also decides when lightning strikes and fires the thunder later the farther away it was. The noise shares SND's bus with the music, so the mix gate, amplifier, speaker faults and brownouts all reach it. Click the clock in the corner to run six hours a minute (one chevron), again for a day every 48 seconds (two), and again to run in real time from wherever it got to. `/time/realtime` rejoins the wall clock. Set the time in the RTC inspector, and rain or fog in SCENE.

## Architecture

Buildings are generated from four bytes at `$0040`, the way SND builds a voice from a waveform and an envelope. The form byte picks a roof waveform (square for flat roofs, sine for domes, triangle for spires, saw for sheds), how much of each building is roof, setback tiers and finials. Height, block width and a spread byte for density, clustering and depth complete the set. Each scene loads its own defaults: Alpine is wilderness with a height of zero, Dunes has a low domed town, Harbor a skyline and Caldera tiered spires on the volcano's flanks. Write a height into Alpine to build there.

## Run

Use Node 22.18+ or a current Node 24+ release.

```sh
npm ci
npm run dev
npm test
npm run build
```

The output in `dist/` works on a static host. Serve `404.html` for unknown paths; `npm run serve` does this locally. The build also writes `_redirects`, `_headers`, `sitemap.xml` and `robots.txt`, and `npm run deploy` publishes `dist/` to Cloudflare as static assets using [wrangler.jsonc](wrangler.jsonc). Run `npm run standalone` to rebuild the single-file offline version at `preview/brianb.land.html`, which always opens at the home page. The artwork, fonts and firmware are local. The firmware image ships in [boot.ts](src/boot.ts). After editing [firmware/](firmware/main.c), run `npm run firmware` with Clang, LLD, llvm-objcopy and llvm-dwarfdump installed. The normal build requires none of them.

## Exploring

The lake paints in on boot. Every 32 seconds the machine picks another landscape and generates a fresh seed. Pressing or cracking the glass holds the scene. The die in the status corner, or `/shuffle`, advances immediately, and the note beside it, or `/music` and `/mute`, switches the sound. Editing terrain or a pixel holds your scene. Set **Rotation** in Scene to `0F` to resume at 15 seconds or `00` to hold. Palette edits survive scene changes.

The panel is a real LCD at one cell per indexed pixel. Each cell is drawn as red, green and blue subpixels at a whole number of device pixels, so the grille stays crisp at any display density. Pressing the glass squeezes the liquid crystal: the centre goes dark, light leaks around it in thin-film colours that land on individual subpixels, and the displaced fluid lingers and smears behind a moving finger. The glass refracts the grid beneath it as it bends.

Stress builds while you press and faster with quick repeated taps. At three thresholds the front glass cracks. Radial and ring cracks cut it into shards that shift the image beneath them, cells under a crack lose their drive, and a long enough crack severs a row or column driver, leaving a lit or dead line. The last crack punches through to the board. Hold a little longer and the liquid crystal floods out along the cracks and the panel goes clear. Enter or Space with the screen focused breaks it from the centre.

Each chip on the memory stick lights eight bytes as an 8 × 8 grid, most significant bit on the left. A tap flips the bit under your finger: SCENE shows the landscape registers, RGB the prompt and terminal colours, TEXT the address line, RAM the firmware's own variables and RTC the time and date. Flip a RAM bit and the firmware misbehaves: `pick` moves the keyboard selection and `home_name` swaps the name on the address line. In the CPU inspector a register edits as a full 32-bit word, and the firmware's C source follows the program counter line by line, mapped through the compiler's debug line table. Tap or rub a chip or a lit wire on the board. A pulse follows the affected bus and a brief readout shows the change. Touching the CPU stalls execution while SND keeps playing from its own registers. Display A edits rows of landscape pixels. Shorting A sends a second pulse into B. A short on B, a pulse from its wires or a write to its RGB332 memory feeds the corruption back across the full board.

Hold a component for 650 ms on touch or 850 ms with a mouse to magnify it and open its inspector. Keyboard users can focus a component and press Enter. After eight idle seconds on the board, the display grows back from the edges. An open inspector suspends that timer. The repair icon restores the display immediately. Reboot or reload to discard changes.

| Hardware | Inspector |
| --- | --- |
| SCENE | Change flags, the generator seed, height, width, stars, glow, rotation, architecture and weather. |
| RTC | The time to the second, timelapse and the date. |
| RGB | Sample a pixel, edit its canonical RGB channels, or select a scene to edit its hue byte. The split chip shows the source and current rendered color. |
| TEXT | The console: the address line and where it is heading, the console registers, the live link table and every entry in the flash page store. Pick a page to open it, or type to use the console. |
| RAM | Inspect any address. Panel selects the subpixel layout and grille register. |
| A and B | Inspect indexed scene pixels and the recursive RGB332 board buffer independently. |
| BB-32E | Read and edit live registers as 32-bit words, pause, step, or select an instruction. The C source follows the program counter. |
| SND | Edit an eight-bar score with eight steps per bar. Expand Rhythm, Voice, Mixer, Echo or Noise for the chip registers. The bar graph reads the chip output. |
| Speaker | Inspect the waveform after the amplifier. Edit level and stereo balance. |
| XTAL | Watch the square wave as you adjust clock rate and drift. The blue traces distribute the clock to the CPU and SND. |
| VREG | Adjust the supply voltage and ripple. The scope tracks three seconds of voltage history. The orange traces carry the regulated supply. |

Pause, Step and Reboot are available in BB-32E and RAM. Pick an address to enter four hex digits or a byte to enter two. The on-screen keypad and a physical keyboard both work. Arrow keys navigate. Escape closes the keypad or returns to the board.

## Music

The four scenes share a set of chord voicings. Scene selection changes the progression, the seed chooses a melodic phrase, and the terminal and scan bytes shape its octave and accents. The sound chip owns its score and mixer. The CPU can read and write these through memory-mapped registers. The amplifier has its own output settings.

Select a numbered bar and step in SND. Mint shows your selection. The amber bar and transport line track playback independently. Loop bar repeats the selected bar while editing. The eight note choices follow the chord. The semitone buttons set a fixed pitch. Rest silences a cell, and Auto returns it to the generator and its eight-step gate mask. A dot marks a manual edit. Reset SND and Reset amp act independently.

Under Rhythm, Auto notes controls the generated melody. Mix gate controls the whole mix, including manually entered notes, bass, pads and echo. Each bit corresponds to one step, starting with the high bit. A zero silences that step. The default mix gate of `FF` lets all eight steps through.

The two gold leads above SND carry the signal to the speaker. Touch the left for dropouts or the right to muffle the output. The cone and the waveform show the affected signal. The score and chip spectrum keep running. Hold a lead to sustain the short or let go to let it clear.

## Input, clock and power

The three contacts along the edge feed the CPU’s input registers. Short X or Y to disturb the sampled coordinates or P to disturb pressure. The crosshair and ring show what the CPU receives. Physical hit testing stays aligned with your finger. These contacts have no audio connection.

Tap the crystal or its traces to disturb CPU speed, animation timing, tempo and tuning together. A short at VREG dims the panel, weakens and detunes the output, and can interrupt CPU execution. Shorts decay in real time. Edits in the inspectors persist until changed. Restore defaults in the corresponding inspector returns the clock to 1× or the supply to 3.3 V. The inspectors remain available during a brownout.

## Memory map

| Hex | Function |
| --- | --- |
| 0000–003F | Debugger window into 16 little-endian registers. The core always reads x0 as zero. |
| 0040–0043 | Architecture: roof form, height (zero for none), block width and spread |
| 0050 | Scene flags and two-bit scene ID |
| 0051–0054 | Generator seed, boot typing interval, terrain height and width |
| 0055 | Seconds between automatic scene changes, zero to hold |
| 0056 | Star brightness in the upper four bits and horizon glow in the lower four. Both default to 8. |
| 005B | Panel geometry. Bit 0 selects stripes instead of triads. Bit 1 reverses RGB order. Bits 4–7 raise the grille contrast. |
| 005C–005F | Program counter |
| 0060, 0070 | Host name and owner name, sixteen bytes each, NUL padded |
| 0080–00DF | 32 RGB triplets. Color 16 is the prompt and 17 is the terminal ink. |
| 00E0–00F1 | Clocks, cursor, panel state, repair scan, sound, input, inspector and text hold |
| 00F2–00F5 | Per-scene hue offsets. A quarter turn is `40` hex. |
| 00F9–00FD | Temporary signal loss, speaker damping, X, Y and pressure faults. These charges decay after contact ends. |
| 0100–011F | Reset stub. It sets the stack pointer and jumps to flash. |
| 0120–017F | Firmware variables |
| 0180–027F | Stack |
| 0280–0284 | Lead, bass and pad levels (80 hex is unity), attack and swing |
| 0286–0289 | SND filter scale, echo send, feedback and delay |
| 028A | SND mix gate, one bit per step |
| 028B–028F | Tempo, automatic note mask, current bar, current step and bar loop (zero disables, 1–8 selects a bar) |
| 0290–0297 | Chords by bar. Zero follows the scene, 1–6 choose Dm9, B♭maj9, Fmaj9, Cadd9, Am7 or Gm9. |
| 0298–02D7 | SND score, one byte per step in bar order. Zero follows the generator, 1–8 select chord tones, 9 is a rest and decimal 36–95 select fixed MIDI pitches. |
| 02D8–02DA | SND pitch, oscillator and decay |
| 02DB–02DC | Amplifier level and stereo balance |
| 02DD–02DF | SND noise channel: rain hiss, wind gust, and one-shot effects (bit 7 thunder, bit 6 foghorn, bits 5–0 thunder distance), cleared once played |
| 02E0–02E5 | Clock rate, drift, voltage, ripple, transient clock drift and transient voltage sag |
| 02E6 | SND noise grain: how hard the patter lands in bits 0–6 (rain 40, hail 120, snow 0), and bit 7 rings each one like a tiny bell |
| 02E8–02EB | RTC hour, minute and second, and timelapse (0 stops, 1 is real time, n runs n minutes per second). Writing any of them sets the clock. Writing FF to the timelapse rejoins the wall clock and reads back as 1. |
| 02EC–02EF | Rain and fog; wind, signed around 80 hex (below blows west, above east); and the weather register: bit 0 drift (the firmware picks new weather every half minute or so), bit 1 storm, bit 2 lightning allowed, bits 3–4 what falls (rain, snow, hail, or a fourth kind), bit 5 aurora, bit 6 fireflies, bit 7 meteor shower |
| 02F0–02F6 | Weather random state, then rain, fog and wind targets |
| 02F7 | Lightning: the firmware writes a strike's distance, and the display clears it once drawn |
| 02F8–02FB | RTC day of month, month, year since 2000 and weekday (0 is Sunday) |
| 0300–06FF | Six-bit glyph rows, nine per installed glyph in character code order |
| 0700–097F | 32 × 20 contact map. Each byte records recent load on that patch of glass and decays with the scan. |
| 0980–09AF | Address line, NUL terminated |
| 09B0–09DF | The address the line is animating toward |
| 09E0–09EF | Key ring. The browser writes characters and control codes (8 Backspace, 9 Tab, 11 Shift-Tab, 13 Enter, 17/18 up/down, 19/20 page up/down, 21/22 previous/next link, 27 Escape). |
| 09F0–09FF | Console: columns, rows, view, scroll, page, link count, selection, pointer column and row, events (1 click, 2 navigate, 4 resize), key write and read indices, output latch (1 commit, 2 open external link, 4 open hardware) and its argument, edit flag, total lines |
| 0A00–0ABF | Link table: row, column, length and page store entry for up to 48 visible links |
| 0AC0–0AFF | Request path |
| 0B00–0FFF | Text screen, columns × rows characters |
| 1000–DAFF | Indexed landscape pixels |
| DB00–DBFF | Favicon: 16 × 16 palette indices, bit 7 clear. The firmware draws a prompt over the sky's colours 1–3 and blinks the cursor with the LCD's; the tab shows it through the LCD's graded palette, so its sky follows the scene, weather and hour. |
| DC00–FFFF | 128 × 72 RGB332 board feedback |
| 10000–17FFF | Flash: firmware code, executed in place. Stores trap. |
| 18000– | Flash: page store. A count, the not-found entry, then ten-byte entries (path, body and title offsets, a command and its argument, kind) and NUL-terminated strings. The command, if any, is a firmware routine the page runs when it opens: a scene preset, weather, a time of day or a clock speed. Links are encoded as 01, entry index, label, 02. |

A value of `40` hex in either scale byte gives 1× size. Try `FF` in `$0053` for towering mountains or in `$0054` for wide harbor buildings. Automated scenes only use height bytes 57–71 and width bytes 53–76 in decimal.

At `$0050`, bits 1–0 select Alpine (`00`), Dunes (`01`), Harbor (`10`) or Caldera (`11`). Bits 2–7 toggle the aurora, moon, extra relief, snow, forest and water. All scenes use the same 32 RGB entries. Each scene rotates hue in OKLab and adjusts chroma and lightness for its shadows and highlights. The prompt and terminal ink bypass this transform, so the console is phosphor green in every scene. Terrain changes, seed edits and changes to the framebuffer dimensions regenerate the scenery. Raw pixel edits last until the next regeneration. Mirror writes hold the affected pixels while the inspector is open and for 2.4 seconds afterward. The remaining pixels continue to capture the board.

The interpreter supports the RV32E base integer operations used here with 16 registers. ECALL services the virtual scan controller and yields until the next 60 Hz frame. The browser limits execution to 4096 instructions per slice and stops on invalid instructions or misaligned accesses. Opening BB-32E slows execution to ten instructions per second. External panel controls stay available when firmware stops.
