import test from 'node:test'
import assert from 'node:assert/strict'
import { CONTROLLED_PATHS } from '../canvas/lib/modulation-catalog.ts'
import { targetDisplay } from './target-display.ts'

test('every controlled target has a human label and an icon', () => {
  for (const path of CONTROLLED_PATHS) {
    const display = targetDisplay(path)
    assert.notEqual(display.label, path, `${path} has no label`)
    assert.ok(display.icon.length > 0, `${path} has no icon`)
  }
})

test('unknown targets stay visible instead of disappearing', () => {
  assert.deepEqual(targetDisplay('element.loop'), { label: 'element.loop', icon: 'blend' })
})
