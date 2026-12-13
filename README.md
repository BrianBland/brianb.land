# brianb.land

A homepage with a 64 KiB computer inside it. BB-32E is a custom model with a small RV32E integer interpreter. Its firmware types and edits the terminal line, blinks the cursor and schedules display repair. The browser implements the input, graphics and scan hardware. The board monitor samples a frame that includes its own previous image.

## Run

Use Node 22.18+ or a current Node 24+ release.

```sh
npm ci
npm run dev
npm test
npm run build
```

The output in `dist/` works on a static host. Run `npm run standalone` to rebuild the single-file offline version at `preview/brianb.land.html`. The artwork, fonts and firmware are local. The firmware image ships in [boot.ts](src/boot.ts). After editing [boot.s](firmware/boot.s), run `sh firmware/assemble.sh` with Clang and LLD installed. The normal build requires neither.

## Exploring

The lake paints in on boot. Every 15 seconds of undisturbed viewing, the machine picks another landscape and generates a fresh seed. Shuffle advances immediately. Editing terrain or a pixel holds your scene. Set **Rotation** in Scene to `0F` to resume at 15 seconds or `00` to hold. Palette edits survive scene changes.

The panel bows under the pointer. Holding a mouse press for about five seconds or a finger for about six seconds breaks through. Dragging or tapping repeatedly can speed this up. Enter or Space with the screen focused also opens the board. Liquid crystal bleeds along the remaining glass. The board stays visible through earlier punctures as the dark edge rolls outward. The synth starts on interaction and can be muted in the footer.

Tap or rub a chip or a lit wire on the board. A pulse follows the affected bus and a brief readout shows the change. Touching the CPU stalls execution while SND keeps playing from its own registers. Display A edits rows of landscape pixels. Shorting A sends a second pulse into B. A short on B, a pulse from its wires or a write to its RGB332 memory feeds the corruption back across the full board.

Hold a component for 650 ms on touch or 850 ms with a mouse to magnify it and open its inspector. Keyboard users can focus a component and press Enter. After eight idle seconds on the board, the display grows back from the edges. An open inspector suspends that timer. The repair icon restores the display immediately. Reboot or reload to discard changes.

| Hardware | Inspector |
| --- | --- |
| SCENE | Change flags, the generator seed, height, width, stars, glow and rotation. |
| RGB | Sample a pixel, edit its canonical RGB channels, or select a scene to edit its hue byte. The split chip shows the source and current rendered color. |
| TEXT | Enter a character, freeze the line or resume automatic typing. |
| RAM | Inspect any address. Panel selects the subpixel layout register. |
| A and B | Inspect indexed scene pixels and the recursive RGB332 board buffer independently. |
| BB-32E | Read live registers, pause, step, or select an instruction. |
| SND | Edit an eight-bar score with eight steps per bar. Expand Rhythm, Voice, Mixer or Echo for the chip registers. The bar graph reads the chip output. |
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
| 0040–004A | Eleven terminal characters |
| 0050 | Scene flags and two-bit scene ID |
| 0051–0054 | Generator seed, boot typing interval, terrain height and width |
| 0055 | Seconds between automatic scene changes, zero to hold |
| 0056 | Star brightness in the upper four bits and horizon glow in the lower four. Both default to 8. |
| 005B | Panel geometry. Bit 0 selects stripes instead of triads. Bit 1 reverses RGB order. |
| 005C–005F | Program counter |
| 0060, 0070 | Eleven-byte URL and name sources |
| 0080–00DF | 32 RGB triplets. Color 16 is the prompt and 17 is the terminal ink. |
| 00E0–00F1 | Clocks, cursor, panel state, repair scan, sound, input, inspector and text hold |
| 00F2–00F5 | Per-scene hue offsets. A quarter turn is `40` hex. |
| 00F9–00FD | Temporary signal loss, speaker damping, X, Y and pressure faults. These charges decay after contact ends. |
| 0100–027F | Firmware |
| 0280–0284 | Lead, bass and pad levels (80 hex is unity), attack and swing |
| 0286–0289 | SND filter scale, echo send, feedback and delay |
| 028A | SND mix gate, one bit per step |
| 028B–028F | Tempo, automatic note mask, current bar, current step and bar loop (zero disables, 1–8 selects a bar) |
| 0290–0297 | Chords by bar. Zero follows the scene, 1–6 choose Dm9, B♭maj9, Fmaj9, Cadd9, Am7 or Gm9. |
| 0298–02D7 | SND score, one byte per step in bar order. Zero follows the generator, 1–8 select chord tones, 9 is a rest and decimal 36–95 select fixed MIDI pitches. |
| 02D8–02DA | SND pitch, oscillator and decay |
| 02DB–02DC | Amplifier level and stereo balance |
| 02E0–02E5 | Clock rate, drift, voltage, ripple, transient clock drift and transient voltage sag |
| 0300 | Six-bit glyph rows, nine per installed glyph in character code order |
| 0600–0FFF | 64 × 40 contact map. The glass controller maintains separate deadlines per subpixel. |
| 1000–DBFF | Indexed landscape pixels |
| DC00–FFFF | 128 × 72 RGB332 board feedback |

A value of `40` hex in either scale byte gives 1× size. Try `FF` in `$0053` for towering mountains or in `$0054` for wide harbor buildings. Automated scenes only use height bytes 57–71 and width bytes 53–76 in decimal.

At `$0050`, bits 1–0 select Alpine (`00`), Dunes (`01`), Harbor (`10`) or Caldera (`11`). Bits 2–7 toggle the aurora, moon, extra relief, snow, forest and water. All scenes use the same 32 RGB entries. Each scene rotates hue in OKLab and adjusts chroma and lightness for its shadows and highlights. The prompt and terminal ink bypass this transform. Terrain changes, seed edits and changes to the framebuffer dimensions regenerate the scenery. Raw pixel edits last until the next regeneration. Mirror writes hold the affected pixels while the inspector is open and for 2.4 seconds afterward. The remaining pixels continue to capture the board.

The interpreter supports the RV32E base integer operations used here with 16 registers. ECALL services the virtual scan controller and yields until the next 60 Hz frame. The browser limits execution to 256 instructions per slice and stops on invalid instructions or misaligned accesses. Opening Core slows execution to ten instructions per second. External panel controls stay available when firmware stops.
