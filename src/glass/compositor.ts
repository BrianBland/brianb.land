import { calmFragment, fragment, runVertex, vertex } from './shader.ts'

export type Stuck = { axis: 0 | 1; index: number; width: number; lit: boolean; color: [number, number, number] }
export type Frame = {
  frame: HTMLCanvasElement
  /** Device pixels per LCD cell. */
  pitch: number
  layout: number
  tick: number
  mask: number
  membrane: { w: number; h: number; texels: Float32Array; active: boolean }
  /** Per-cell crack damage, or null while the glass is whole. */
  severed: Uint8Array | null
  /** Changes whenever `severed` does. */
  revision: number
  mode: number
  front: number
  release: number
  wave: number
  origin: [number, number]
  stuck: Stuck[]
}

// Thin-film colours at the edge of a liquid crystal leak.
const fringe = [
  [3, 2, 10],
  [13, 7, 32],
  [46, 23, 76],
  [113, 44, 111],
  [213, 92, 111],
  [250, 179, 100],
  [139, 244, 200],
  [49, 172, 201],
  [35, 44, 99],
  [13, 9, 36],
  [12, 19, 46],
  [48, 122, 122],
].flatMap((c) => c.map((v) => v / 255))

/** Device pixels of offset per encoded shard unit. See Cracks.render. */
export const SHARD_SCALE = 255 / 20

type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }

export class Compositor {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext | null
  private ctx2d: CanvasRenderingContext2D | null = null
  private full?: Program
  /** Draws calm glass a few cells at a time, where WebGL runs in software. */
  private calm?: Program
  /** The cells on the canvas, unless something other than calm glass is there. */
  private shown?: Uint32Array
  private look = ''
  private membraneSize = [0, 0]
  private uploaded = -1
  private membraneLive = false
  private frameSize = [0, 0]
  /** The browser took the context away and gave it back empty. */
  onRestore?: () => void

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const options: WebGLContextAttributes = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    }
    // Refused where WebGL would run in software and every pixel costs CPU time.
    // There the canvas keeps its picture, and only cells that change are drawn.
    const gl =
      canvas.getContext('webgl2', { ...options, failIfMajorPerformanceCaveat: true }) ??
      canvas.getContext('webgl2', { ...options, preserveDrawingBuffer: true })
    this.gl = gl && this.setup(gl) ? gl : null
    if (!this.gl) this.ctx2d = canvas.getContext('2d')
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => {
      if (this.gl && this.setup(this.gl)) this.onRestore?.()
    })
  }

  private link(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program | undefined {
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        console.error(gl.getShaderInfoLog(shader))
      return shader
    }
    const program = gl.createProgram()!
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program))
      return
    }
    gl.useProgram(program)
    const uniforms: Program['uniforms'] = {}
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(program, i)!.name.replace(/\[0\]$/, '')
      uniforms[name] = gl.getUniformLocation(program, name)
    }
    gl.uniform1f(uniforms.uShardScale, SHARD_SCALE)
    return { program, uniforms }
  }

  private setup(gl: WebGL2RenderingContext) {
    this.shown = undefined
    if (gl.getContextAttributes()!.preserveDrawingBuffer) {
      this.calm = this.link(gl, runVertex, calmFragment)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 4, gl.SHORT, false, 0, 0)
      gl.vertexAttribDivisor(0, 1)
    }
    this.full = this.link(gl, vertex, fragment)
    if (!this.full) return false
    const u = this.full.uniforms
    const texture = (unit: number, filter: number) => {
      const t = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    texture(0, gl.NEAREST) // frame
    texture(1, gl.LINEAR) // membrane
    texture(2, gl.NEAREST) // faults
    texture(3, gl.LINEAR) // cracks
    texture(4, gl.LINEAR) // bleed
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    // Every sampler needs storage even before it is first used.
    for (const [unit, internal, format, type, data] of [
      [1, gl.RG16F, gl.RG, gl.FLOAT, new Float32Array(2)],
      [2, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1)],
      [3, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 128, 128, 255])],
      [4, gl.R16F, gl.RED, gl.FLOAT, new Float32Array(1)],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, 1, 1, 0, format, type, data)
    }
    this.membraneSize = [1, 1]
    this.frameSize = [0, 0]
    ;['uFrame', 'uMembrane', 'uFaults', 'uCracks', 'uBleed'].forEach((name, unit) => gl.uniform1i(u[name], unit))
    gl.uniform3fv(u.uFringe, fringe)
    return true
  }

  resize(width: number, height: number) {
    // Setting the size clears the canvas.
    this.shown = undefined
    if (this.canvas.width !== width) this.canvas.width = width
    if (this.canvas.height !== height) this.canvas.height = height
  }

  /** Crack map at device resolution. */
  cracks(image: HTMLCanvasElement) {
    const gl = this.gl
    if (!gl) return
    gl.activeTexture(gl.TEXTURE3)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image)
  }

  /** Ink arrival times for a collapse. */
  bleed(field: Float32Array, w: number, h: number) {
    const gl = this.gl
    if (!gl) return
    gl.activeTexture(gl.TEXTURE4)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, field)
  }

  /**
   * The part of each row that differs from the canvas: first column and row,
   * then one past the last. Several parts a row cost more to set up than they save.
   */
  private changes(f: Frame, cells: Uint32Array) {
    const { width: w, height: h } = f.frame
    const look = [f.pitch, f.layout, f.mask].join()
    const old = look === this.look ? this.shown : undefined
    this.shown = cells
    this.look = look
    if (!old) return [0, 0, w, h]
    const runs: number[] = []
    for (let y = 0; y < h; y++) {
      const row = y * w
      let from = 0,
        to = w
      while (from < to && cells[row + from] === old[row + from]) from++
      while (from < to && cells[row + to - 1] === old[row + to - 1]) to--
      if (from < to) runs.push(from, y, to, y + 1)
    }
    return runs
  }

  render(f: Frame) {
    const gl = this.gl
    if (!gl) return this.fallback(f)
    const { width, height } = this.canvas
    const m = f.membrane
    // Calm glass shows nothing but the picture through the emitters, and
    // the shader takes a short way through.
    const calm = !m.active && !f.severed && f.mode === 0
    gl.viewport(0, 0, width, height)
    // The picture lives in memory: hand WebGL its bytes, which skips the
    // conversions an upload straight from a canvas goes through.
    const { width: fw, height: fh } = f.frame
    const pixels = f.frame.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, fw, fh).data
    const runs = calm && this.calm && this.changes(f, new Uint32Array(pixels.buffer))
    if (!runs) this.shown = undefined
    else if (!runs.length) return
    gl.activeTexture(gl.TEXTURE0)
    if (fw !== this.frameSize[0] || fh !== this.frameSize[1]) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      this.frameSize = [fw, fh]
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fw, fh, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    gl.activeTexture(gl.TEXTURE1)
    if (m.w !== this.membraneSize[0] || m.h !== this.membraneSize[1]) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, m.w, m.h, 0, gl.RG, gl.FLOAT, m.texels)
      this.membraneSize = [m.w, m.h]
    } else if (m.active || this.membraneLive)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, m.w, m.h, gl.RG, gl.FLOAT, m.texels)
    this.membraneLive = m.active
    if (f.severed && f.revision !== this.uploaded) {
      gl.activeTexture(gl.TEXTURE2)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, f.frame.width, f.frame.height, 0, gl.RED, gl.UNSIGNED_BYTE, f.severed)
      this.uploaded = f.revision
    }
    const { program, uniforms: u } = runs && this.calm ? this.calm : this.full!
    gl.useProgram(program)
    gl.uniform2f(u.uRes, width, height)
    gl.uniform2f(u.uFrameSize, f.frame.width, f.frame.height)
    gl.uniform1f(u.uPitch, f.pitch)
    gl.uniform1i(u.uLayout, f.layout)
    gl.uniform1f(u.uTick, f.tick)
    gl.uniform1f(u.uMask, f.mask)
    // Compensate for the dark matrix between emitters, short of clipping.
    gl.uniform1f(u.uGain, f.layout & 1 ? 2.9 : 3.3)
    gl.uniform1f(u.uScar, f.severed ? 1 : 0)
    gl.uniform1f(u.uCrackOn, f.severed ? 1 : 0)
    gl.uniform1i(u.uMode, f.mode)
    gl.uniform1f(u.uFront, f.front)
    gl.uniform1f(u.uRelease, f.release)
    gl.uniform1f(u.uWave, f.wave)
    gl.uniform2f(u.uOrigin, f.origin[0], f.origin[1])
    gl.uniform1f(
      u.uReach,
      Math.hypot(Math.max(f.origin[0], 1 - f.origin[0]) * width, Math.max(f.origin[1], 1 - f.origin[1]) * height),
    )
    const stuck = new Float32Array(16),
      colors = new Float32Array(12)
    f.stuck.slice(0, 4).forEach((s, i) => {
      stuck.set([s.axis, s.index, s.width, s.lit ? 1 : 0], i * 4)
      colors.set(s.color, i * 3)
    })
    gl.uniform1i(u.uStuckCount, Math.min(4, f.stuck.length))
    gl.uniform1f(u.uCalm, calm ? 1 : 0)
    gl.uniform4fv(u.uStuck, stuck)
    gl.uniform3fv(u.uStuckColor, colors)
    if (runs) {
      gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(runs), gl.STREAM_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, runs.length / 4)
    } else gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  // Without WebGL2 the panel still shows the picture and still opens.
  private fallback(f: Frame) {
    const ctx = this.ctx2d
    if (!ctx) return
    const { width, height } = this.canvas
    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = f.mode === 1 ? 1 - f.release : f.mode === 3 ? 1 - f.wave : 1
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(f.frame, 0, 0, f.frame.width * f.pitch, f.frame.height * f.pitch)
    ctx.globalAlpha = 1
  }
}
