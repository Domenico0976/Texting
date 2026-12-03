import test from 'node:test'
import assert from 'node:assert/strict'
import { makeDemoKickWav } from './demo-audio.ts'

test('the built-in demo is a valid 8s 16-bit WAV', async () => {
  const blob = makeDemoKickWav()
  assert.equal(blob.size, 44 + 44100 * 8 * 2)
  const view = new DataView(await blob.arrayBuffer())
  const tag = (off: number) => String.fromCharCode(view.getUint8(off), view.getUint8(off + 1), view.getUint8(off + 2), view.getUint8(off + 3))
  assert.equal(tag(0), 'RIFF')
  assert.equal(tag(8), 'WAVE')
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint16(34, true), 16)
})
