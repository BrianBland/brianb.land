#!/bin/sh
# Builds the BB-32E firmware into src/boot.ts: a reset stub for RAM and the
# program for flash. Its line table goes in src/lines.ts, which the page loads
# later. Needs clang and ld.lld with the RISC-V target.
set -eu
cd "$(dirname "$0")"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
flags="-Qunused-arguments --target=riscv32 -march=rv32e -mabi=ilp32e -mno-relax -Os -ffreestanding -fno-builtin -nostdlib -Wall -Wextra"
clang $flags -c start.s -o "$temp/start.o"
# Debug info only feeds the line table below; it does not change the code.
clang $flags -g -c main.c -o "$temp/main.o"
ld.lld -T link.ld --gc-sections "$temp/start.o" "$temp/main.o" -o "$temp/firmware.elf"
llvm-objcopy -O binary --only-section=.reset "$temp/firmware.elf" "$temp/reset.bin"
llvm-objcopy -O binary --only-section=.text "$temp/firmware.elf" "$temp/flash.bin"
llvm-dwarfdump --debug-line "$temp/firmware.elf" > "$temp/lines.txt"
node --input-type=module - "$temp/reset.bin" "$temp/flash.bin" "$temp/lines.txt" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs'
const [reset, flash, dump] = process.argv.slice(2).map((f) => readFileSync(f))
// Which line of main.c each instruction came from: (flash offset << 16) | line,
// sorted by address, for the CPU inspector's source view.
const rows = new Map()
for (const m of dump.toString().matchAll(/^0x([0-9a-f]{16})\s+(\d+)\s/gm)) {
  const address = parseInt(m[1], 16) - 0x10000, line = +m[2]
  if (line && address >= 0 && address < flash.length) rows.set(address, line)
}
const lines = [...rows].sort((a, b) => a[0] - b[0]).map(([a, l]) => (a << 16) | l)
if (flash.length > 0x8000) throw Error('Firmware overflows flash')
const array = (name, bytes) =>
  `export const ${name} = new Uint8Array([\n` +
  bytes.toString('hex').match(/.{1,32}/g).map((l) => '  ' + l.match(/../g).map((h) => '0x' + h).join(', ') + ',').join('\n') +
  '\n])\n'
const note = '// Generated from firmware/*.c by firmware/build.sh. Do not edit.\n'
writeFileSync('../src/boot.ts', note +
  '/** Reset stub, copied to RAM at $0000. */\n' + array('boot', reset) +
  '/** Program code, mapped at $10000. */\n' + array('flash', flash))
writeFileSync('../src/lines.ts', note +
  '/** Source lines of main.c by flash offset: (offset << 16) | line, sorted. */\n' +
  'export const lines = new Uint32Array([\n' + lines.map((v) => '0x' + (v >>> 0).toString(16)).join(',').replace(/(([^,]*,){12})/g, '$1\n') + '\n])\n')
console.log(`reset ${reset.length} B, flash ${flash.length} B, ${lines.length} line entries`)
JS
