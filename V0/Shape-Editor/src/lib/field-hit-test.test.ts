import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultCellGlobals, packCellFrames, resolveCellFrames, type CellOverride } from './cell-field.ts'
import { hitTestPackedField } from './field-hit-test.ts'

const fixture = (override: CellOverride) => {
  const globals = defaultCellGlobals()
  globals.roundness = 0
  globals.goopDiameter = 0
  const cells = resolveCellFrames({
    globals,
    overrides: new Map([[1, override]]),
    audio: new Map(),
    cells: [{ id: 1, x: 3, y: 3, fill: 1 }],
  })
  return { packed: packCellFrames(cells, 64), globals }
}
const hit = (packed: ReturnType<typeof fixture>['packed'], globals: ReturnType<typeof fixture>['globals'], x: number, y: number) =>
  hitTestPackedField({ x, y, cols: 8, rows: 8, packed, globals })

test('shape-aware hit testing accepts the primitive and rejects nearby empty space', () => {
  const { packed, globals } = fixture({})
  const centre = hit(packed, globals, 3.5, 3.5)
  assert.equal(centre?.x, 3)
  assert.equal(centre?.opacity, 1)
  assert.ok(Math.abs((centre?.distance ?? 9) + 0.4875) < 1e-9, 'hit depth follows the frame margin')
  assert.equal(hit(packed, globals, 2.9, 3.5), null)
})

test('a primitive never owns pointer space outside its home quadrant', () => {
  const { packed, globals } = fixture({ size: 1.4 })
  assert.equal(hit(packed, globals, 2.85, 3.5), null)
  assert.equal(hit(packed, globals, 3.49, 3.5)?.x, 3)
})

test('aspect and rotation are part of the inscribed hit shape', () => {
  const wide = fixture({ size: 1.4, aspect: 0.8 })
  assert.equal(hit(wide.packed, wide.globals, 3.1, 3.5)?.x, 3)
  const rotated = fixture({ size: 1.4, aspect: 0.8, rotation: 90 })
  assert.equal(hit(rotated.packed, rotated.globals, 3.1, 3.5), null)
  assert.equal(hit(rotated.packed, rotated.globals, 3.5, 3.1)?.y, 3)
})

test('zero opacity is not hit even when its primitive covers the point', () => {
  const { packed, globals } = fixture({ opacity: 0 })
  assert.equal(hit(packed, globals, 3.5, 3.5), null)
})
