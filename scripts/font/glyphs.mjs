// The panel font plus the inspector's extras, as JSON on stdout.
// node scripts/font/glyphs.mjs > glyphs.json && python3 scripts/font/build.py glyphs.json src/bb32e.woff2
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../../src/display.ts', import.meta.url), 'utf8')
const body = src.slice(src.indexOf('const glyphs'), src.indexOf('export const NOTE'))
const glyphs = new Function(body.replace(/: Record<string, number\[\]>/, '') + '; return glyphs')()
Object.assign(glyphs, {
  ' ': [0,0,0,0,0,0,0,0,0],
  $: [12,31,48,48,30,3,3,62,12],
  '←': [0,0,12,24,63,24,12,0,0],
  '→': [0,0,12,6,63,6,12,0,0],
  '↑': [12,30,63,12,12,12,12,12,0],
  '↓': [0,12,12,12,12,12,63,30,12],
  '·': [0,0,0,0,12,12,0,0,0],
  '×': [0,0,0,51,30,12,30,51,0],
  '↻': [28,55,50,48,51,51,30,0,0],
  '\u266d': [32,32,32,44,50,36,56,0,0],
  '\u266f': [0,20,62,20,20,62,20,0,0],
  '\u2013': [0,0,0,0,63,0,0,0,0],
  '\u2197': [0,15,3,5,9,16,32,0,0],
  '‖': [0,54,54,54,54,54,54,54,0],
  '▶': [0,48,60,62,63,62,60,48,0],
  '♪': glyphs['\x0e'],
  '{': [6,12,12,12,24,12,12,12,6],
  '}': [24,12,12,12,6,12,12,12,24],
  '\\': [48,48,24,24,12,6,6,3,3],
  '^': [12,30,51,0,0,0,0,0,0],
  '`': [24,12,0,0,0,0,0,0,0],
})
delete glyphs['\x0e']; delete glyphs['\x0f']
process.stdout.write(JSON.stringify(glyphs))
