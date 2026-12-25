import { cellAddress, chordNames, noteName, pitchName, rest, score } from './audio.ts'
import { M, type Machine } from './machine.ts'

const eight = (kind: string) =>
  Array.from(
    { length: 8 },
    (_, i) => `<button data-${kind}="${i}"><small>${i + 1}</small><b></b></button>`,
  ).join('')
const choices = (kind: string, labels: string[]) =>
  labels.map((label, i) => `<button data-${kind}="${i}">${label}</button>`).join('')
export const sequencerMarkup = `<div class="sequencer">
  <div class="transport"><span id="playing"></span><button id="loopBar">Loop bar</button></div>
  <div class="seq-title">Bars</div>
  <div class="seq-grid">${eight('bar')}</div>
  <div class="seq-title" id="chordLabel"></div>
  <div class="chords">${choices('chord', ['Auto', ...chordNames])}</div>
  <div class="seq-title">Steps</div>
  <div class="seq-grid">${eight('step')}</div>
  <div class="note-editor">
    <div id="editPosition" aria-live="polite"></div>
    <div class="notes">${choices('note', ['Auto', ...Array(8).fill(''), 'Rest'])}</div>
    <div class="transpose"><button data-shift="-1">− semitone</button><button data-shift="1">+ semitone</button></div>
  </div>
</div>`

/** Set an element's text, only when it changed. */
export function text(el: Element, value: string) {
  if (el.textContent !== value) el.textContent = value
}
function selected(el: HTMLElement, on: boolean) {
  if (el.getAttribute('aria-pressed') !== String(on)) el.setAttribute('aria-pressed', String(on))
}

// Editing and playback have separate cursors, even while looping one bar.
export class Sequencer {
  bar = 0
  step = 0
  get address() {
    return cellAddress(this.bar, this.step)
  }
  choose(m: Machine, d: DOMStringMap) {
    const r = m.ram
    if (d.bar !== undefined) {
      this.bar = Number(d.bar)
      if (r[M.loop]) m.write(M.loop, this.bar + 1)
      return M.harmony + this.bar
    }
    if (d.step !== undefined) this.step = Number(d.step)
    if (d.chord !== undefined) {
      m.write(M.harmony + this.bar, Number(d.chord))
      return M.harmony + this.bar
    }
    if (d.note !== undefined) m.write(this.address, Number(d.note))
    if (d.shift !== undefined) {
      const note = score(r, this.bar * 8 + this.step).note
      m.write(this.address, Math.min(95, Math.max(36, note + Number(d.shift))))
    }
    return this.address
  }
  render(root: HTMLElement, r: Uint8Array, playing: boolean) {
    const bar = r[M.bar] & 7,
      step = r[M.beat] & 7
    const edit = score(r, this.bar * 8 + this.step)
    const active = score(r, bar * 8 + step)
    text(
      root.querySelector('#playing')!,
      playing
        ? '▶ Bar ' +
            (bar + 1) +
            ' · Step ' +
            (step + 1) +
            ' · ' +
            (active.play ? pitchName(active.note) : 'Rest')
        : '‖ Music off',
    )
    const loop = root.querySelector<HTMLElement>('#loopBar')!
    selected(loop, !!r[M.loop])
    text(loop, (r[M.loop] ? 'Looping ' : 'Loop bar ') + (this.bar + 1))
    text(
      root.querySelector('#chordLabel')!,
      'Bar ' + (this.bar + 1) + ' · ' + chordNames[edit.chordIndex],
    )
    const value = r[this.address]
    const note = edit.play ? pitchName(edit.note) : 'Rest'
    text(
      root.querySelector('#editPosition')!,
      'Edit · Bar ' +
        (this.bar + 1) +
        ' / Step ' +
        (this.step + 1) +
        ' / ' +
        note +
        (value === 0 ? ' · Auto' : ''),
    )
    for (const kind of ['bar', 'step']) {
      const bars = kind === 'bar'
      root.querySelectorAll<HTMLElement>('[data-' + kind + ']').forEach((el, i) => {
        const cell = score(r, bars ? i * 8 : this.bar * 8 + i)
        const shown = bars ? chordNames[cell.chordIndex] : cell.play ? pitchName(cell.note) : '–'
        text(el.querySelector('b')!, shown)
        selected(el, i === (bars ? this.bar : this.step))
        el.classList.toggle('playhead', playing && (bars ? bar === i : bar === this.bar && step === i))
        el.classList.toggle('pinned', !!r[bars ? M.harmony + i : cellAddress(this.bar, i)])
        const name = (bars ? 'Bar ' : 'Step ') + (i + 1) + ', ' + (shown === '–' ? 'Rest' : shown)
        if (el.getAttribute('aria-label') !== name) el.setAttribute('aria-label', name)
      })
    }
    root
      .querySelectorAll<HTMLElement>('[data-chord]')
      .forEach((el, i) => selected(el, i === r[M.harmony + this.bar] % 7))
    root.querySelectorAll<HTMLElement>('[data-note]').forEach((el, i) => {
      if (i > 0 && i < rest) text(el, noteName(edit.chord, i - 1))
      selected(el, value === i || (value >= 36 && el.textContent === note))
    })
  }
}
