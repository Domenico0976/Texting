import test from 'node:test'
import assert from 'node:assert/strict'
import { amountCol, amountRow, createKineticMap, emptyField, groupCenter, groupRadius, kineticCell, kineticPoint, mapAxis, sampleKineticMap, updateKineticMap, type KineticField } from './kinetic.ts'

const field = (over: Partial<KineticField> = {}): KineticField => ({ ...emptyField(), ...over })

test('an empty field is the identity map through the full 64-cell grid', () => {
  const f = field()
  for (const n of [2, 15, 16, 17, 32, 64]) {
    for (let x = 0; x < n; x += 0.5) {
      assert.ok(Math.abs(mapAxis(x, n, (k) => 0, 0, f) - x) < 1e-9, `n=${n} x=${x}`)
      assert.equal(kineticCell(x, n, 'col', f), Math.floor(x))
    }
    assert.equal(kineticCell(n - 0.001, n, 'col', f), n - 1)
  }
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

test('kinetic map inputs are bounded and malformed sizes stay usable', () => {
  const tiny = createKineticMap(0)
  assert.equal(tiny.size, 1)
  assert.equal(tiny.data.length, 4)
  const f = field({ shapeAmt: 1 })
  for (const n of [Number.NaN, -4, 65]) {
    const value = mapAxis(0.5, n, amountCol, 0, f)
    assert.ok(Number.isFinite(value) && value >= 0 && value < 64, `n=${n} -> ${value}`)
  }
})

test('a 64x1 kinetic LUT is identity at rest and matches mapAxis at its texel centres', () => {
  const map = createKineticMap()
  const rest = field()
  updateKineticMap(map, 64, 64, rest)
  for (const k of [0, 1, 15, 31, 63]) {
    const x = k + 0.5, y = 63 - k + 0.5
    const sampled = sampleKineticMap(map, 64, 64, x, y)
    assert.ok(Math.abs(sampled.x - x) < 1e-5)
    assert.ok(Math.abs(sampled.y - y) < 1e-5)
  }
  // Edge-exact LUT: the frame maps exactly by construction (no half-texel
  // inset, no frozen band), so ink, grid lines and the hard clip share it.
  for (const n of [5, 64]) {
    updateKineticMap(map, n, n, rest)
    assert.deepEqual(sampleKineticMap(map, n, n, 0, 0), { x: 0, y: 0 })
    const far = sampleKineticMap(map, n, n, n, n)
    assert.ok(Math.abs(far.x - n) < 1e-2 && Math.abs(far.y - n) < 1e-2, `far edge ~${n}`)
    const near = sampleKineticMap(map, n, n, 0.01, 0.01)
    assert.ok(near.x > 0 && near.x < 0.05 && near.y > 0 && near.y < 0.05, 'no frozen band at the rim')
  }

  const warped = field({ shapeAmt: 0.9, roamSeed: 3, roamPhase: 1.2, shapePhase: 0.4 })
  updateKineticMap(map, 64, 64, warped)
  // Nodes (x = k/63*64) hit stored texels exactly; off-node points interpolate
  // smoothly (bounded below).
  // Nodes (x = k/63*64) hit stored texels: exact edges, smooth inside.
  // mapAxis itself is only defined on [0, n): the far edge is n by construction.
  for (const k of [1, 15, 31, 62]) {
    const x = (k / 63) * 64, y = ((63 - k) / 63) * 64
    const sampled = sampleKineticMap(map, 64, 64, x, y)
    assert.ok(Math.abs(sampled.x - mapAxis(x, 64, amountCol, 0, warped)) < 1e-5)
    assert.ok(Math.abs(sampled.y - mapAxis(y, 64, amountRow, 37.3, warped)) < 1e-5)
  }
  assert.deepEqual(sampleKineticMap(map, 64, 64, 0, 0), { x: 0, y: 0 })
  assert.deepEqual(sampleKineticMap(map, 64, 64, 64, 64), { x: 64, y: 64 })
  // Off-node the 64-texel LUT interpolates: lock monotonicity and bounds
  // (the properties renderer and pointer rely on), not analytic identity.
  let px = -1, py = -1
  for (let i = 0; i <= 128; i++) {
    const x = (i / 128) * 64, y = (i / 128) * 64
    const s = sampleKineticMap(map, 64, 64, x, y)
    assert.ok(s.x >= px - 1e-9 && s.x <= 64 + 1e-9, `monotone x at ${x}`)
    assert.ok(s.y >= py - 1e-9 && s.y <= 64 + 1e-9, `monotone y at ${y}`)
    px = s.x; py = s.y
  }
})

test('kineticPoint mirrors both map axes and keeps wobble inside the warped cell', () => {
  const rest = field()
  assert.deepEqual(kineticPoint(3.25, 4.75, 15, 15, rest, 1), { x: 3.25, y: 4.75 })

  const warped = field({ shapeAmt: 0.9, level: 0.4, selectedOn: 1, selected: { x: 7, y: 7 }, radiusCells: 3, scatter: 0.8, roamSeed: 5, roamPhase: 0.7, shapePhase: 1.1 })
  const mappedX = mapAxis(3.25, 64, amountCol, 0, warped)
  const mappedY = mapAxis(4.75, 64, amountRow, 37.3, warped)
  const noWobble = kineticPoint(3.25, 4.75, 64, 64, warped, 0)
  assert.ok(Math.abs(noWobble.x - mappedX) < 1e-9)
  assert.ok(Math.abs(noWobble.y - mappedY) < 1e-9)

  const wobbled = kineticPoint(3.25, 4.75, 64, 64, warped, 1)
  assert.equal(Math.floor(wobbled.x), Math.floor(mappedX))
  assert.equal(Math.floor(wobbled.y), Math.floor(mappedY))
  assert.ok(wobbled.x >= 0 && wobbled.x < 64 && wobbled.y >= 0 && wobbled.y < 64)
  assert.ok(Math.abs(wobbled.x - noWobble.x) > 1e-6 || Math.abs(wobbled.y - noWobble.y) > 1e-6)
})

test('a 64-cell warp stays monotone and bounded', () => {
  const f = field({ shapeAmt: 0.8, roamSeed: 3, roamPhase: 1.2, shapePhase: 0.4 })
  const n = 64
  let prev = -1
  for (let x = 0; x < n; x += 0.05) {
    const c = mapAxis(x, n, amountCol, 0, f)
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
