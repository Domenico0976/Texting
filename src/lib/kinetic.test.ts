import test from 'node:test'
import assert from 'node:assert/strict'
import { amountCol, amountRow, emptyField, groupCenter, groupRadius, kineticCell, mapAxis, type KineticField } from './kinetic.ts'

const field = (over: Partial<KineticField> = {}): KineticField => ({ ...emptyField(), ...over })

test('an empty field is the identity map: the pointer reads the plain grid', () => {
  const f = field()
  const n = 15
  for (let x = 0; x < n; x += 0.5) {
    assert.ok(Math.abs(mapAxis(x, n, (k) => 0, 0, f) - x) < 1e-9, `x=${x}`)
    assert.equal(kineticCell(x, n, 'col', f), Math.floor(x))
  }
  assert.equal(kineticCell(n - 0.001, n, 'col', f), n - 1)
})

test('the size warp is monotone: no cell is skipped and none goes backwards', () => {
  const f = field({ shapeAmt: 0.8 })
  const n = 15
  let prev = -1
  for (let x = 0; x < n; x += 0.05) {
    const c = mapAxis(x, n, (k, g) => g.shapeAmt * (0.7 + (Math.sin(k) * 0.5 + 0.5) * 0.3), 0, f)
    assert.ok(c >= prev - 1e-9, `fall back at x=${x}`)
    assert.ok(c >= 0 && c < n, `out of grid at x=${x}: ${c}`)
    prev = c
  }
})

test('a size amount actually warps the grid; zero amount does not', () => {
  const n = 15
  const flat = field()
  const warped = field({ shapeAmt: 0.9, roamSeed: 3, roamPhase: 1.2, shapePhase: 0.4 })
  let diff = 0
  for (let x = 0; x < n; x += 0.25) {
    const a = mapAxis(x, n, (k, g) => g.shapeAmt * (Math.sin(k + g.shapePhase) * 0.5 + 0.5), 0, flat)
    const b = mapAxis(x, n, (k, g) => g.shapeAmt * (Math.sin(k + g.shapePhase) * 0.5 + 0.5), 0, warped)
    diff = Math.max(diff, Math.abs(a - b))
  }
  assert.ok(diff > 0.05, `the warp moved the grid by ${diff.toFixed(3)} cells`)
})

test('degenerate grids keep the pointer inside the grid', () => {
  const f = field({ shapeAmt: 1 })
  for (const n of [2, 4, 16]) {
    const c = kineticCell(n / 2, n, 'col', f)
    assert.ok(c >= 0 && c < n, `n=${n} -> ${c}`)
  }
})

test('a size level localises the warp on the selected cell (T45)', () => {
  const f = field({ level: 0.9, selectedOn: 1, selected: { x: 7, y: 7 }, radiusCells: 2.5 })
  const at = amountCol(7, f)
  const near = amountCol(9, f)
  const away = amountCol(12, f)
  assert.ok(at > 0.1, `the selected column carries the level: ${at}`)
  assert.ok(at > near && near > away, `the bump falls off: ${at} > ${near} > ${away}`)
  assert.equal(amountCol(12, field({ level: 0.9, selectedOn: 0, selected: { x: 7, y: 7 } })), 0)
})

test('a Cells group uses its centroid and a radius that covers every picked cell (T46)', () => {
  const cells = [{ x: 2, y: 3 }, { x: 6, y: 7 }, { x: 8, y: 4 }]
  const center = groupCenter(cells)!
  assert.deepEqual(center, { x: 16 / 3, y: 14 / 3 })
  const radius = groupRadius(cells, center, 1.5)
  const f = field({ level: 0.9, selectedOn: 1, selected: center, radiusCells: radius })
  for (const cell of cells) {
    assert.ok(amountCol(cell.x, f) > 0.1, `column ${cell.x} is outside the group bump`)
    assert.ok(amountRow(cell.y, f) > 0.1, `row ${cell.y} is outside the group bump`)
  }
})

test('a single picked cell keeps the T45 center and base radius', () => {
  const cells = [{ x: 4, y: 9 }]
  const center = groupCenter(cells)!
  assert.deepEqual(center, cells[0])
  assert.equal(groupRadius(cells, center, 2.25), 2.25)
  assert.equal(groupCenter([]), null)
})
