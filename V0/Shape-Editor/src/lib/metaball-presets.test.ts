import test from 'node:test'
import assert from 'node:assert/strict'
import { rasterGlyph } from './glyphs.ts'
import { METABALL_PRESETS, metaballCellOverride, metaballStyleForGlyph, type MetaballStyle } from './metaball-presets.ts'
import { defaultCellGlobals, resolveCellFrames } from './cell-field.ts'

test('the four study presets encode the requested junction families', () => {
  assert.equal(METABALL_PRESETS.organic.globals.roundness, 1)
  assert.ok(METABALL_PRESETS.organic.globals.goopDiameter! > 0)
  assert.ok(METABALL_PRESETS.organic.globals.goopForce! > 0)
  assert.ok(METABALL_PRESETS.tight.globals.bridgePinch! > 0.8)
  assert.equal(METABALL_PRESETS.diagonal.globals.roundness, 0.25)
  assert.equal(METABALL_PRESETS.diagonal.globals.goopDiameter, 0)
  assert.equal(METABALL_PRESETS.diagonal.globals.goopForce, 0)
  assert.equal(METABALL_PRESETS.ortho.globals.goopForce, 1)
  assert.ok(METABALL_PRESETS.ortho.globals.goopDiameter! > 0.7)
})

test('each study glyph has a distinct non-empty deterministic pattern', () => {
  const masks = new Set<string>()
  for (const style of Object.keys(METABALL_PRESETS) as MetaballStyle[]) {
    const glyph = METABALL_PRESETS[style].glyph
    assert.equal(metaballStyleForGlyph(glyph), style)
    const a = new Float32Array(25), b = new Float32Array(25)
    rasterGlyph(a, 5, 5, glyph, 1, 0.5, 7)
    rasterGlyph(b, 5, 5, glyph, 1, 0.5, 7)
    assert.deepEqual(a, b)
    assert.ok(a.some((value) => value === 1))
    masks.add(a.join(''))
  }
  assert.equal(masks.size, 4)
  assert.equal(metaballStyleForGlyph('reference'), null)
})

test('ortho halftone size stays per-cell and still accepts audio deltas', () => {
  const globals = { ...defaultCellGlobals(), ...METABALL_PRESETS.ortho.globals }
  const first = metaballCellOverride('ortho', 1, 1)!
  const second = metaballCellOverride('ortho', 4, 2)!
  assert.notEqual(first.size, second.size)
  const frames = resolveCellFrames({
    globals,
    overrides: new Map([[1, first], [2, second]]),
    audio: new Map([[1, { size: 0.1 }]]),
    cells: [{ id: 1, x: 1, y: 1, fill: 1 }, { id: 2, x: 4, y: 2, fill: 1 }],
  })
  assert.ok(Math.abs(frames[0].size - (first.size! + 0.1)) < 1e-6)
  assert.equal(frames[1].size, second.size)
})
