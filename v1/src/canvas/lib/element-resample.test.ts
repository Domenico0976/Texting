// element-resample.test.ts — T156: the whole-shape ink protocol (spec 141).
import test from 'node:test'
import assert from 'node:assert/strict'
import { forwardInkCell, forwardInkPoint, inkAnchor, inkBBox, inverseInkCentre, panRangeFor, scaleCapFor, scatterInk, type InkCellLike } from './element-resample.ts'

type TestCell = InkCellLike & { size?: number }

const cell = (id: number, x: number, y: number, extra: Partial<TestCell> = {}): TestCell => ({
  id, x, y, fill: extra.fill ?? 1, ...extra,
})

const at = (cells: TestCell[], x: number, y: number): TestCell | undefined =>
  cells.find((c) => c.x === x && c.y === y)

test('identity: scale 1 rotation 0 keeps every cell exactly', () => {
  const cells = [cell(1, 1, 0), cell(2, 0, 1), cell(3, 2, 1), cell(4, 1, 2)]
  const anchor = inkAnchor(cells, 3, 3)
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 1, rotation: 0 }, 3, 3)
  assert.deepEqual(out.map((c) => [c.x, c.y, c.id]), cells.map((c) => [c.x, c.y, c.id]))
})

test('scale 0 collapses the whole cluster onto the anchor cell', () => {
  // the user's Image 3 / Image 6: the drawing remains as a single point
  const cells = [cell(1, 0, 0), cell(2, 2, 2), cell(3, 4, 0)]
  const anchor = inkAnchor(cells, 5, 5)
  assert.equal(anchor.x, 2.5)
  assert.equal(anchor.y, 1.5)
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 0, rotation: 0 }, 5, 5)
  assert.equal(out.length, 1)
  assert.deepEqual([out[0].x, out[0].y], [2, 1])
  assert.equal(out[0].id, 1, 'the full tie goes to the lowest id')
})

test('shrink 0.5 fuses a full 3x3 into 4 dots, nearest source wins the properties', () => {
  const cells: TestCell[] = []
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    const id = cells.length + 1
    cells.push(cell(id, x, y, { size: id / 100 }))
  }
  const anchor = inkAnchor(cells, 5, 5)
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 0.5, rotation: 0 }, 5, 5)
  assert.deepEqual(out.map((c) => [c.x, c.y]), [[1, 1], [2, 1], [1, 2], [2, 2]], '9 cells lose their detail into 4')
  assert.equal(at(out, 1, 1)?.id, 5, 'the centred source owns the target')
  assert.equal(at(out, 2, 1)?.id, 6)
  assert.equal(at(out, 1, 2)?.id, 8)
  assert.equal(at(out, 2, 2)?.id, 9)
  assert.equal(at(out, 1, 1)?.size, 0.05, 'properties travel with the winning source')
})

test('the user diamond rotated +45 degrees lands on the corners', () => {
  const cells = [cell(1, 1, 0), cell(2, 0, 1), cell(3, 2, 1), cell(4, 1, 2)]
  const anchor = inkAnchor(cells, 3, 3)
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 1, rotation: 45 }, 3, 3)
  assert.deepEqual(out.map((c) => [c.x, c.y, c.id]), [[0, 0, 2], [2, 0, 1], [0, 2, 4], [2, 2, 3]])
})

test('growth keeps the form and the cap stops it at the grid border', () => {
  const cells = [cell(1, 1, 1), cell(2, 2, 1), cell(3, 1, 2), cell(4, 2, 2)]
  const anchor = inkAnchor(cells, 5, 5)
  const box = inkBBox(cells)!
  assert.equal(scaleCapFor(anchor, box, 5, 5), 2, 'one free cell of margin per side')
  const grown = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 2, rotation: 0 }, 5, 5)
  assert.deepEqual(grown.map((c) => [c.x, c.y]), [[1, 1], [3, 1], [1, 3], [3, 3]])
})

test('a shape touching the border cannot grow on that side', () => {
  const cells = [cell(1, 0, 0), cell(2, 0, 1)]
  const anchor = inkAnchor(cells, 5, 5)
  const box = inkBBox(cells)!
  assert.equal(scaleCapFor(anchor, box, 5, 5), 1)
})

test('growth targets outside the grid are dropped, not wrapped', () => {
  const cells = [cell(1, 0, 0), cell(2, 2, 0), cell(3, 0, 2), cell(4, 2, 2), cell(5, 1, 1)]
  const anchor = inkAnchor(cells, 3, 3)
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 3, rotation: 0 }, 3, 3)
  assert.deepEqual(out.map((c) => [c.x, c.y]), [[1, 1]], 'only the centre survives the clip')
})

test('empty ink anchors at the grid centre and scatters to nothing', () => {
  const anchor = inkAnchor([], 5, 4)
  assert.deepEqual([anchor.x, anchor.y], [2.5, 2])
  assert.deepEqual(scatterInk([], { anchorX: anchor.x, anchorY: anchor.y, scale: 0.5, rotation: 30 }, 5, 4), [])
})

test('sub-visible fill is not ink: it neither anchors nor scatters', () => {
  const cells = [cell(1, 0, 0, { fill: 0.0005 }), cell(2, 2, 2)]
  const anchor = inkAnchor(cells, 5, 5)
  assert.equal(anchor.x, 2.5, 'the ghost cell does not move the bbox')
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 0.5, rotation: 0 }, 5, 5)
  assert.deepEqual(out.map((c) => [c.x, c.y]), [[2, 2]])
})

test('scatter keeps the source of every displayed cell', () => {
  const cells = [cell(1, 0, 0), cell(2, 2, 2), cell(3, 4, 0)]
  const anchor = inkAnchor(cells, 5, 5)
  const out = scatterInk(cells, { anchorX: anchor.x, anchorY: anchor.y, scale: 0.5, rotation: 0 }, 5, 5)
  assert.deepEqual(out.map((c) => [c.x, c.y, c.fromX, c.fromY]), [[1, 1, 0, 0], [3, 1, 4, 0], [2, 2, 2, 2]])
})

test('forwardInkCell matches the scatter positions', () => {
  const t = { anchorX: 1.5, anchorY: 1.5, scale: 1, rotation: 45 }
  assert.deepEqual(forwardInkCell(1, 0, t), { x: 2, y: 0 })
  assert.deepEqual(forwardInkCell(0, 1, t), { x: 0, y: 0 })
  assert.deepEqual(forwardInkCell(2, 1, t), { x: 2, y: 2 })
  assert.deepEqual(forwardInkCell(1, 2, t), { x: 0, y: 2 })
})

test('T190: forwardInkPoint keeps the fractional centre, forwardInkCell floors it once', () => {
  const half = { anchorX: 2.5, anchorY: 2.5, scale: 0.5, rotation: 0 }
  assert.deepEqual(forwardInkPoint(0, 0, half), { x: 1.5, y: 1.5 })
  assert.deepEqual(forwardInkCell(0, 0, half), { x: 1, y: 1 })
  // the floor of the point is exactly the cell, for every rotation
  const turn = { anchorX: 1.5, anchorY: 1.5, scale: 1, rotation: 45 }
  for (const [x, y] of [[1, 0], [0, 1], [2, 1], [1, 2]]) {
    const point = forwardInkPoint(x, y, turn)
    assert.deepEqual(forwardInkCell(x, y, turn), { x: Math.floor(point.x), y: Math.floor(point.y) })
  }
})

test('inverseInkCentre answers the source for editing', () => {
  const identity = { anchorX: 2.5, anchorY: 2.5, scale: 1, rotation: 0 }
  assert.deepEqual(inverseInkCentre(3.5, 1.5, identity), { x: 3.5, y: 1.5 })
  const zero = { anchorX: 2.5, anchorY: 2.5, scale: 0, rotation: 45 }
  assert.deepEqual(inverseInkCentre(99, -4, zero), { x: 2.5, y: 2.5 }, 'at scale 0 everything answers with the anchor')
})

test('pan range: the shape is fully out at both ends of its own bbox', () => {
  const full: InkCellLike[] = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) full.push({ id: y * 5 + x + 1, x, y, fill: 1 })
  assert.deepEqual(panRangeFor(full, 'x', 5, 5), [-5, 5])
  assert.deepEqual(panRangeFor(full, 'y', 5, 5), [-5, 5])
  const corner = [{ id: 1, x: 0, y: 0, fill: 1 }, { id: 2, x: 1, y: 1, fill: 1 }]
  assert.deepEqual(panRangeFor(corner, 'x', 5, 5), [-2, 5], 'left exit needs 2 cells, right exit 5')
  assert.deepEqual(panRangeFor([], 'x', 5, 5), [-5, 5], 'empty ink keeps the full freedom')
})
