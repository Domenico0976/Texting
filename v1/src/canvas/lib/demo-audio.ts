// demo-audio.ts — T74: a built-in kick loop so the timeline can start sound without a file.
const RATE = 44100
const SECONDS = 8

export const makeDemoKickWav = (): Blob => {
  const n = RATE * SECONDS
  const data = new ArrayBuffer(44 + n * 2)
  const view = new DataView(data)
  const str = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); str(8, 'WAVE')
  str(12, 'fmt '); view.setUint32(16, 16, true)
  view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  str(36, 'data'); view.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    const phase = t % 0.5
    const env = Math.exp(-phase * 22)
    const freq = 70 - 40 * Math.exp(-phase * 30)
    const s = Math.sin(2 * Math.PI * freq * t) * env * 0.9
    view.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(s * 32767))), true)
  }
  return new Blob([data], { type: 'audio/wav' })
}
