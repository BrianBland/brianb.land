// BB-32E integer core. The register file and PC live in the core. Only the
// debugger reaches them, through a window above RAM and flash.
export const REGS = 0x20000,
  ENTRY = 0,
  /** Flash is mapped above the 64 KiB of RAM. It executes in place and ignores writes. */
  ROM = 0x10000,
  ROM_SIZE = 0x10000
export const regNames = [
  'zero',
  'ra',
  'sp',
  'gp',
  'tp',
  't0',
  't1',
  't2',
  's0',
  's1',
  'a0',
  'a1',
  'a2',
  'a3',
  'a4',
  'a5',
]
const alu = ['add', 'sll', 'slt', 'sltu', 'xor', 'srl', 'or', 'and']
const branches = ['beq', 'bne', '', '', 'blt', 'bge', 'bltu', 'bgeu']
const loads = ['lb', 'lh', 'lw', '', 'lbu', 'lhu']
const stores = ['sb', 'sh', 'sw']
export function hex(n: number, length = 2) {
  return (n >>> 0).toString(16).toUpperCase().padStart(length, '0')
}
function unpack(word: number) {
  const op = word & 127,
    d = (word >>> 7) & 31,
    f = (word >>> 12) & 7,
    s = (word >>> 15) & 31,
    t = (word >>> 20) & 31
  const i = word >> 20
  const offset = ((word >> 25) << 5) | d
  const branch = ((word >> 31) << 12) | ((d & 1) << 11) | (((word >>> 25) & 63) << 5) | (d & 30)
  const jump =
    ((word >> 31) << 20) | (word & 0xff000) | (((word >>> 20) & 1) << 11) | (((word >>> 21) & 1023) << 1)
  return { op, d, f, s, t, i, offset, branch, jump }
}
export class Core {
  ram = new Uint8Array(65536)
  bus = new DataView(this.ram.buffer)
  /** x0 to x15, then the PC. */
  regs = new Int32Array(17)
  private regBytes = new Uint8Array(this.regs.buffer)
  rom = new Uint8Array(ROM_SIZE)
  flash = new DataView(this.rom.buffer)
  cycles = 0
  history = new Uint32Array(32)
  /** Instructions per scan slice. ECALL ends a slice early. */
  budget = 4096
  lastWrite = 0
  lastRead = 0
  waiting = false
  fault = ''
  constructor() {
    this.pc = ENTRY
  }
  get pc() {
    return this.regs[16] >>> 0
  }
  set pc(n: number) {
    this.regs[16] = n
  }
  reg(i: number) {
    return i ? this.regs[i] : 0
  }
  write(addr: number, value: number) {
    this.lastWrite = addr
    this.ram[addr] = value
  }
  blank() {
    this.waiting = true
  }
  frame() {
    this.waiting = false
    for (let i = 0; i < this.budget && !this.waiting && !this.fault; i++) this.step()
  }
  /** The view and offset that back an aligned access, or null for a bus error. */
  private map(addr: number, count: number): [DataView, number] | null {
    if (addr + count <= 0x10000) return [this.bus, addr]
    if (addr >= ROM && addr + count <= ROM + ROM_SIZE) return [this.flash, addr - ROM]
    return null
  }
  /** Instruction fetch from RAM or flash. */
  fetch(pc: number) {
    const at = pc % 4 ? null : this.map(pc, 4)
    return at ? at[0].getInt32(at[1], true) : null
  }
  /** A debugger read of any mapped byte, or of the register window. */
  peek(addr: number) {
    if (addr >= REGS && addr < REGS + 68) return this.regBytes[addr - REGS]
    const at = this.map(addr, 1)
    return at ? at[0].getUint8(at[1]) : 0
  }
  /** A debugger write: RAM, or the register window. Flash ignores it. */
  poke(addr: number, value: number) {
    if (addr >= REGS && addr < REGS + 68) this.regBytes[addr - REGS] = value
    else if (addr < 0x10000) this.write(addr, value)
  }
  decode(pc: number) {
    const w = this.fetch(pc)
    if (w === null) return 'trap'
    const { op, d, f, s, t, i, offset, branch, jump } = unpack(w)
    const a = regNames[s],
      b = regNames[t],
      rd = regNames[d]
    const target = (off: number) => '$' + hex(pc + off, 4)
    switch (op) {
      case 3:
        return loads[f] + ' ' + rd + ', ' + i + '(' + a + ')'
      case 35:
        return stores[f] + ' ' + b + ', ' + offset + '(' + a + ')'
      case 99:
        return branches[f] + ' ' + a + ', ' + b + ', ' + target(branch)
      case 111:
        return 'jal ' + rd + ', ' + target(jump)
      case 103:
        return 'jalr ' + rd + ', ' + i + '(' + a + ')'
      case 19:
      case 51: {
        const name =
          w & 0x40000000 && f === 5 ? 'sra' : op === 51 && f === 0 && w & 0x40000000 ? 'sub' : alu[f]
        return (
          name +
          (op === 19 ? 'i' : '') +
          ' ' +
          rd +
          ', ' +
          a +
          ', ' +
          (op === 51 ? b : f === 1 || f === 5 ? t : i)
        )
      }
      case 55:
      case 23:
        return (op === 55 ? 'lui ' : 'auipc ') + rd + ', ' + (w >>> 12)
      case 115:
        return w === 115 ? 'ecall' : 'ebreak'
      case 15:
        return 'fence'
      default:
        return '.word ' + hex(w, 8)
    }
  }
  private trap() {
    this.fault = 'Trap at $' + hex(this.pc, 4)
  }
  /** Runs one instruction. It allocates nothing: this is the page's busiest loop. */
  step() {
    const { regs } = this
    const pc = regs[16] >>> 0
    let w: number
    if (pc % 4) return this.trap()
    if (pc < ROM) w = this.bus.getInt32(pc, true)
    else if (pc < ROM + ROM_SIZE) w = this.flash.getInt32(pc - ROM, true)
    else return this.trap()
    const op = w & 127,
      d = (w >>> 7) & 31,
      f = (w >>> 12) & 7,
      s = (w >>> 15) & 31,
      t = (w >>> 20) & 31
    let next = pc + 4,
      result = 0,
      // Whether the instruction writes a register.
      sets = true
    switch (op) {
      case 3: {
        if (s > 15 || f === 3 || f > 5) return this.trap()
        const count = 1 << (f & 3)
        const addr = ((s && regs[s]) + (w >> 20)) >>> 0
        if (addr % count) return this.trap()
        let view = this.bus,
          at = addr
        if (addr < ROM) this.lastRead = addr
        else if (addr < ROM + ROM_SIZE) {
          view = this.flash
          at -= ROM
        } else return this.trap()
        result =
          f === 0
            ? view.getInt8(at)
            : f === 1
              ? view.getInt16(at, true)
              : f === 2
                ? view.getInt32(at, true)
                : f === 4
                  ? view.getUint8(at)
                  : view.getUint16(at, true)
        break
      }
      case 35: {
        if (s > 15 || t > 15 || f > 2) return this.trap()
        const count = 1 << f
        const addr = ((s && regs[s]) + (((w >> 25) << 5) | d)) >>> 0
        // Flash is read only. A store there is a bus error.
        if (addr % count || addr >= ROM) return this.trap()
        const b = t && regs[t]
        for (let n = 0; n < count; n++) this.write(addr + n, b >>> (n * 8))
        sets = false
        break
      }
      case 19:
      case 51: {
        const imm = op === 19
        if (s > 15 || (!imm && t > 15)) return this.trap()
        const upper = w >>> 25
        if (
          (!imm || f === 1 || f === 5) &&
          upper !== 0 &&
          !(upper === 32 && (f === 5 || (!imm && f === 0)))
        )
          return this.trap()
        const a = s && regs[s],
          arg = imm ? w >> 20 : t && regs[t]
        switch (f) {
          case 0:
            result = !imm && upper === 32 ? a - arg : a + arg
            break
          case 1:
            result = a << arg
            break
          case 2:
            result = a < arg ? 1 : 0
            break
          case 3:
            result = a >>> 0 < arg >>> 0 ? 1 : 0
            break
          case 4:
            result = a ^ arg
            break
          case 5:
            result = upper === 32 ? a >> arg : a >>> arg
            break
          case 6:
            result = a | arg
            break
          case 7:
            result = a & arg
            break
        }
        break
      }
      case 99: {
        if (s > 15 || t > 15 || f === 2 || f === 3) return this.trap()
        const a = s && regs[s],
          b = t && regs[t]
        // The low bit of the function code inverts the test.
        const met = f < 2 ? a === b : f < 6 ? a < b : a >>> 0 < b >>> 0
        if (met !== !!(f & 1))
          next = pc + (((w >> 31) << 12) | ((d & 1) << 11) | (((w >>> 25) & 63) << 5) | (d & 30))
        sets = false
        break
      }
      case 55:
        result = w & ~4095
        break
      case 23:
        result = pc + (w & ~4095)
        break
      case 111:
        result = next
        next =
          pc + (((w >> 31) << 20) | (w & 0xff000) | (((w >>> 20) & 1) << 11) | (((w >>> 21) & 1023) << 1))
        break
      case 103:
        if (f || s > 15) return this.trap()
        result = next
        next = ((s && regs[s]) + (w >> 20)) & ~1
        break
      case 15:
        if (f) return this.trap()
        sets = false
        break
      case 115:
        if (w !== 115) return this.trap()
        this.blank()
        sets = false
        break
      default:
        return this.trap()
    }
    if (next % 4 || (sets && d > 15)) return this.trap()
    if (sets && d) regs[d] = result
    this.history[this.cycles++ & 31] = pc
    regs[16] = next
    this.fault = ''
  }
}
