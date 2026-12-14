// BB-32E integer core. The register file and PC live in the core. Only the
// debugger reaches them, through a window above RAM and flash.
export const REGS = 0x20000,
  ENTRY = 0x100,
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
  step() {
    const pc = this.pc
    const trap = () => {
      this.fault = 'Trap at $' + hex(pc, 4)
      this.waiting = true
    }
    const w = this.fetch(pc)
    if (w === null) return trap()
    const { op, d, f, s, t, i, offset, branch, jump } = unpack(w)
    const a = this.reg(s),
      b = this.reg(t)
    let result: number | undefined,
      next = pc + 4
    const upper = w >>> 25
    if ((s > 15 && [3, 19, 35, 51, 99, 103].includes(op)) || (t > 15 && [35, 51, 99].includes(op)))
      return trap()
    switch (op) {
      case 3:
      case 35: {
        const load = op === 3
        const addr = (a + (load ? i : offset)) >>> 0
        const count = 1 << (f & 3)
        if (!(load ? loads : stores)[f] || addr % count) return trap()
        if (load) {
          const at = this.map(addr, count)
          if (!at) return trap()
          const [view, k] = at
          if (addr < 0x10000) this.lastRead = addr
          result =
            f === 0
              ? view.getInt8(k)
              : f === 1
                ? view.getInt16(k, true)
                : f === 2
                  ? view.getInt32(k, true)
                  : f === 4
                    ? view.getUint8(k)
                    : view.getUint16(k, true)
        } else {
          // Flash is read only. A store there is a bus error.
          if (addr + count > 0x10000) return trap()
          for (let n = 0; n < count; n++) this.write(addr + n, b >>> (n * 8))
        }
        break
      }
      case 19:
      case 51: {
        const imm = op === 19
        const arg = imm ? i : b
        if (
          (!imm || f === 1 || f === 5) &&
          upper !== 0 &&
          !(upper === 32 && (f === 5 || (!imm && f === 0)))
        )
          return trap()
        switch (f) {
          case 0:
            result = !imm && upper === 32 ? a - b : a + arg
            break
          case 1:
            result = a << arg
            break
          case 2:
            result = +(a < arg)
            break
          case 3:
            result = +(a >>> 0 < arg >>> 0)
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
      case 99:
        if (!branches[f]) return trap()
        if ([a === b, a !== b, false, false, a < b, a >= b, a >>> 0 < b >>> 0, a >>> 0 >= b >>> 0][f])
          next = pc + branch
        break
      case 55:
        result = w & ~4095
        break
      case 23:
        result = pc + (w & ~4095)
        break
      case 111:
        result = next
        next = pc + jump
        break
      case 103:
        if (f) return trap()
        result = next
        next = (a + i) & ~1
        break
      case 15:
        if (f) return trap()
        break
      case 115:
        if (w !== 115) return trap()
        this.blank()
        break
      default:
        return trap()
    }
    if (next % 4) return trap()
    if (result !== undefined && d) {
      if (d > 15) return trap()
      this.regs[d] = result
    }
    this.history[this.cycles++ & 31] = pc >>> 0
    this.pc = next
    this.fault = ''
  }
}
