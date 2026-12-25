// The BL64 memory stick: five chips, each with an 8 × 8 grid of LEDs that
// shows eight bytes, most significant bit on the left. A touch flips the bit
// under the finger, so the LED you press is the bit that changes.
//
// Coordinates are in the stick's own drawing space, 400 × 136.
import { M } from './machine.ts'

export const chips = ['SCENE', 'RGB', 'TEXT', 'RAM', 'RTC'] as const
/** Left edge of chip i's package. */
export const chipX = (i: number) => 16 + i * 75
export const CHIP_W = 68
/** The touch target around each chip, centred on the package. */
export const TARGET = { w: 72, top: 12, h: 100 }
/** The LED grid within a chip. */
export const GRID = { x: 6, y: 54, dx: 7.1, dy: 4.4, w: 5.2, h: 2.9 }

/**
 * The eight bytes a chip shows, one per LED row. SCENE shows the landscape
 * registers, RGB the prompt and terminal colours, TEXT the start of the
 * address line, RAM the firmware's own variables (wait, pick, dirty,
 * opened, hurry, home_name, all, above), and RTC the time and date.
 */
export function rows(chip: number): number[] {
  if (chip === 4) return [M.hour, M.minute, M.second, M.timelapse, M.day, M.month, M.year, M.weekday]
  const base = [M.world, M.palette + 48, M.terminal, M.variables][chip]
  return Array.from({ length: 8 }, (_, k) => base + k)
}
