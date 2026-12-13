import { random } from './landscape.ts'

const randomValue = random(7321)
const table = Float32Array.from({ length: 65536 }, randomValue)
export const sample = (n: number) => table[(Math.imul(n, 4241) ^ (n >>> 5)) & 65535]
