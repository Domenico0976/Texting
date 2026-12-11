import test from 'node:test'
import assert from 'node:assert/strict'
import { centerCore, maxRing, mooreRotate, mooreScale, mooreScaleCap, ringCells, ringIndex } from './moore.ts'

const cell = (x: number, y: number, extra = {}) => ({ x, y, ...extra })

test('the core follows the parity of the grid', () => {
  assert.deepEqual(centerCore(5, 5), { x0: 2, x1: 2, y0: 2, y1: 2 })
  assert.deepEqual(centerCore(4, 4), { x0: 1, x1: 2, y0: 1, y1: 2 })
  assert.deepEqual(centerCore(5, 4), { x0: 2, x1: 2, y0: 1, y1: 2 })
  assert.deepEqual(centerCore(4, 5), { x0: 1, x1: 2, y0: 2, y1: 2 })
})

test('the max ring touches the grid border', () => {
  assert.equal(maxRing(centerCore(5, 5), 5, 5), 2)
  assert.equal(maxRing(centerCore(4, 4), 4, 4), 1)
  assert.equal(maxRing(centerCore(16, 9), 16, 9), 7)
})

test('rings are Chebyshev distances from the core', () => {
  const core = centerCore(5, 5)
  assert.equal(ringIndex(cell(2, 2), core), 0)
  assert.equal(ringIndex(cell(1, 1), core), 1)
  assert.equal(ringIndex(cell(0, 4), core), 2)
  assert.equal(ringIndex(cell(4, 0), core), 2)
})

test('ring cells are the rectangle perimeter, clockwise from top-left', () => {
  const core = centerCore(5, 5)
  assert.deepEqual(ringCells(core, 0), [{ x: 2, y: 2 }])
  const one = ringCells(core, 1)
  assert.equal(one.length, 8)
  assert.deepEqual(one[0], { x: 1, y: 1 })
  assert.deepEqual(one[1], { x: 2, y: 1 })
  assert.deepEqual(one[4], { x: 3, y: 3 })
  assert.equal(ringCells(core, 2).length, 16)
})

test('scale 1 is the identity (and returns copies)', () => {
  const cells = [cell(0, 0, { id: 1 }), cell(3, 2, { id: 2 })]
  const out = mooreScale(cells, 1, 5, 5)
  assert.deepEqual(out, cells)
  assert.notEqual(out[0], cells[0])
})

test('scale 0 collapses the ink onto the core', () => {
  const full = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) full.push(cell(x, y, { id: y * 5 + x }))
  assert.deepEqual(mooreScale(full, 0, 5, 5).map((c) => ({ x: c.x, y: c.y })), [{ x: 2, y: 2 }])
})

test('reduction keeps the outer ring over the inner ones', () => {
  const core = centerCore(5, 5)
  const tagged: Array<{ x: number; y: number; id: number; tag: number }> = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) tagged.push({ x, y, id: y * 5 + x, tag: ringIndex(cell(x, y), core) })
  const out = mooreScale(tagged, 0.5, 5, 5)
  // rings 1 and 2 both land on ring 1; the outer source (tag 2) must win.
  const atRing1 = out.filter((c) => ringIndex(c, core) === 1)
  assert.equal(atRing1.length, 8)
  assert.ok(atRing1.every((c) => c.tag === 2))
  // the core only receives ring 0.
  assert.deepEqual(out.filter((c) => ringIndex(c, core) === 0).map((c) => c.tag), [0])
})

test('expansion spreads the shape outward without losing cells', () => {
  const block: Array<{ x: number; y: number; id: number }> = []
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) block.push({ x, y, id: y * 5 + x })
  const out = mooreScale(block, 1.5, 5, 5)
  const core = centerCore(5, 5)
  assert.ok(out.length >= block.length)
  assert.equal(Math.max(...out.map((c) => ringIndex(c, core))), 2)
  // every source id survives somewhere
  for (const source of block) assert.ok(out.some((c) => c.id === source.id))
})

test('the scale cap comes from the outermost ink ring', () => {
  const full = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) full.push({ x, y })
  assert.equal(mooreScaleCap(full, 5, 5), 1, 'ink on the last ring cannot grow')
  const block = []
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) block.push({ x, y })
  assert.equal(mooreScaleCap(block, 5, 5), 2, 'inner shape has two rings of headroom')
  assert.equal(mooreScaleCap([{ x: 2, y: 2 }], 5, 5), 1, 'a dot has no ring extent')
})

test('rotation 0 and 360 are the identity', () => {
  const cells = [{ x: 1, y: 1, id: 1 }, { x: 4, y: 2, id: 2 }]
  assert.deepEqual(mooreRotate(cells, 0, 5, 5), cells)
  assert.deepEqual(mooreRotate(cells, 360, 5, 5), cells)
})

test('a quarter turn moves every ring a quarter of its perimeter', () => {
  // ring 1 of a 5x5 has 8 cells: a quarter is 2 steps clockwise
  const first = ringCells(centerCore(5, 5), 1)[0]
  const out = mooreRotate([{ ...first, id: 9 }], 90, 5, 5)
  assert.deepEqual({ x: out[0].x, y: out[0].y }, ringCells(centerCore(5, 5), 1)[2])
})

test('the core rotates inside itself (2x2 cycles its four cells)', () => {
  const core = centerCore(4, 4)
  const cells = ringCells(core, 0).map((p, i) => ({ ...p, id: i + 1 }))
  const out = mooreRotate(cells, 90, 4, 4)
  // one step clockwise on the 4-cell core ring
  assert.deepEqual(out.map((c) => ({ x: c.x, y: c.y })), [cells[1], cells[2], cells[3], cells[0]].map((c) => ({ x: c.x, y: c.y })))
})

test('rotation is a permutation that keeps identity and properties', () => {
  const cells = [{ x: 0, y: 0, id: 4, tag: 'a' }, { x: 3, y: 3, id: 5, tag: 'b' }]
  const out = mooreRotate(cells, 45, 5, 5)
  assert.equal(out.length, 2)
  assert.deepEqual(out.map((c) => c.id).sort(), [4, 5])
  assert.deepEqual(out.map((c) => c.tag).sort(), ['a', 'b'])
})

test('a negative rotation moves counterclockwise', () => {
  const core = centerCore(5, 5)
  const ring = ringCells(core, 1)
  const out = mooreRotate([{ ...ring[0], id: 1 }], -90, 5, 5)
  assert.deepEqual({ x: out[0].x, y: out[0].y }, ring[ring.length - 2])
})

test('a single dot does not inflate to the whole grid', () => {
  const out = mooreScale([cell(2, 2, { id: 7 })], 2, 5, 5)
  // its own ring extent is 0: nothing to grow into, no invented rings
  assert.deepEqual(out.map((c) => ({ x: c.x, y: c.y })), [{ x: 2, y: 2 }])
})
