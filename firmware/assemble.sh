#!/bin/sh
set -eu
cd "$(dirname "$0")"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
clang --target=riscv32 -march=rv32e -mabi=ilp32e -mno-relax -c boot.s -o "$temp/boot.o"
ld.lld --image-base=0 -Ttext=0x100 --oformat=binary "$temp/boot.o" -o "$temp/boot.bin"
node --input-type=module - "$temp/boot.bin" <<'JS'
import {readFileSync,writeFileSync} from "node:fs"
const bytes=readFileSync(process.argv[2])
if(bytes.length>416) throw Error('Firmware overflow')
writeFileSync('../src/boot.ts', '// Generated from firmware/boot.s by firmware/assemble.sh\nexport const boot = new Uint8Array([\n'+bytes.toString('hex').match(/.{1,32}/g).map(line=>'  '+line.match(/../g).map(h=>'0x'+h).join(', ')+',').join('\n')+'\n])\n')
JS
