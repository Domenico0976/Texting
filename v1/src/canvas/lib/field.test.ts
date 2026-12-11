import test from 'node:test'
import assert from 'node:assert/strict'
import { samplePackedCellField } from './field.ts'
import { defaultCellGlobals, packCellFrames, resolveCellFrames, type GlobalCellDefaults } from './cell-field.ts'
import type { CornerValues } from './corner-radius.ts'

const cols = 4
const rows = 4

const build = (globals: Partial<GlobalCellDefaults> = {}, cells = [{ id: 1, x: 0, y: 0, fill: 1 }]) => {
  const g: GlobalCellDefaults = {
    ...defaultCellGlobals(),
    goopDiameter: 1,
    goopForce: 1,
    goopDecay: 0.35,
    bridgePinch: 0.65,
    innerRadius: 0.5,
    ...globals,
  }
  const packed = packCellFrames(
    resolveCellFrames({ globals: g, overrides: new Map(), audio: new Map(), cells }),
    64,
  )
  return { packed, globals: g }
}

const sample = (
  at: { x: number; y: number },
  built: ReturnType<typeof build>,
  extra: Partial<Parameters<typeof samplePackedCellField>[0]> = {},
) => samplePackedCellField({
  ...at, cols, rows, packed: built.packed, globals: built.globals, ...extra,
})

test('a filled cell is ink at its own centre', () => {
  const out = sample({ x: 0.5, y: 0.5 }, build())
  assert.ok(out.distance < 0, `expected ink, got distance ${out.distance}`)
})

test('goop at full reach never paints outside the grid rectangle', () => {
  const built = build()
  for (const point of [{ x: cols + 0.05, y: 2 }, { x: -0.05, y: 2 }, { x: 2, y: rows + 0.05 }, { x: 2, y: -0.05 }]) {
    const out = sample(point, built)
    assert.ok(out.distance > 0, `no ink outside at ${JSON.stringify(point)}: ${out.distance}`)
  }
})

test('the goop field cannot push ink past the border either', () => {
  const built = build()
  const out = sample({ x: cols + 0.02, y: 0.5 }, built, { diagonalGoop: true })
  assert.ok(out.distance > 0)
})

test('the border clip is the grid, not the cell: inside the frame goop may reach the edge', () => {
  const built = build({}, [{ id: 1, x: 3, y: 0, fill: 1 }])
  const inside = sample({ x: cols - 0.02, y: 0.5 }, built)
  assert.ok(inside.distance <= 0.001, 'the fusion reaches the frame from inside')
})

test('wrap turns the same outside point into ink', () => {
  const built = build()
  const plain = sample({ x: cols + 0.05, y: 0.5 }, built)
  const wrapped = sample({ x: cols + 0.05, y: 0.5 }, built, { wrapX: true })
  assert.ok(plain.distance > 0)
  assert.ok(wrapped.distance < 0, 'wrapped sampling lands on the filled cell at x = 0')
})

test('outsideFill does not create ink beyond the clipped frame', () => {
  const built = build()
  const out = sample({ x: cols + 0.5, y: 2 }, built, { outsideFill: 1 })
  assert.ok(out.distance > 0)
})

test('T151: loop on x keeps ink across the x border and clips the y border', () => {
  const built = build({}, [{ id: 1, x: cols - 1, y: 0, fill: 1 }])
  const acrossX = sample({ x: -0.05, y: 0.5 }, built, { wrapX: true })
  const acrossY = sample({ x: cols - 0.5, y: -0.05 }, built, { wrapX: true })
  assert.ok(acrossX.distance < 0, `x wraps onto the filled cell: ${acrossX.distance}`)
  assert.ok(acrossY.distance > 0, `y must stay clipped with wrapX only: ${acrossY.distance}`)
})

test('T151: loop on y keeps ink across the y border and clips the x border', () => {
  const built = build({}, [{ id: 1, x: 0, y: rows - 1, fill: 1 }])
  const acrossY = sample({ x: 0.5, y: -0.05 }, built, { wrapY: true })
  const acrossX = sample({ x: -0.05, y: rows - 0.5 }, built, { wrapY: true })
  assert.ok(acrossY.distance < 0, `y wraps onto the filled cell: ${acrossY.distance}`)
  assert.ok(acrossX.distance > 0, `x must stay clipped with wrapY only: ${acrossX.distance}`)
})

test('T151: both axes wrap leaves no clip at all', () => {
  const built = build({}, [{ id: 1, x: cols - 1, y: rows - 1, fill: 1 }])
  const corner = sample({ x: -0.2, y: -0.2 }, built, { wrapX: true, wrapY: true })
  assert.ok(corner.distance < 0, `both axes wrap onto the filled corner cell: ${corner.distance}`)
})

test('T200: each corner takes its own radius', () => {
  const withCorners = (factors: CornerValues) =>
    build({ roundness: 0.9, cornerFactors: factors, goopDiameter: 0 })
  const tlBig = withCorners([1, 0.1, 0.1, 0.1])
  const brBig = withCorners([0.1, 0.1, 1, 0.1])
  const tlPoint = { x: 0.05, y: 0.95 }
  const brPoint = { x: 0.95, y: 0.05 }
  assert.ok(
    sample(tlPoint, tlBig).distance > sample(tlPoint, brBig).distance,
    'a big top-left radius cuts the top-left corner',
  )
  assert.ok(
    sample(brPoint, brBig).distance > sample(brPoint, tlBig).distance,
    'a big bottom-right radius cuts the bottom-right corner',
  )
})
