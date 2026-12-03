import test from 'node:test'
import assert from 'node:assert/strict'
import { contoursToSvg, marchingSquares } from './marching-squares.ts'

const field = (width: number, height: number, inside: (x: number, y: number) => boolean) => ({
  width, height,
  data: Float32Array.from({ length: width * height }, (_, i) => inside(i % width, Math.floor(i / width)) ? -1 : 1),
})

test('contours have deterministic clockwise orientation in SVG coordinates', () => {
  const loops = marchingSquares(field(3, 3, (x, y) => !(x === 1 && y === 1)))
  for (const loop of loops) {
    let area = 0
    for (let i = 0; i < loop.points.length; i++) {
      const a = loop.points[i], b = loop.points[(i + 1) % loop.points.length]
      area += a.x * b.y - b.x * a.y
    }
    assert.ok(area > 0, `area=${area}`)
  }
})

test('SVG serialization emits one path with every loop as a subpath, even-odd fill and the requested viewBox', () => {
  const loops = marchingSquares(field(3, 2, (x, y) => x === 1 && y === 0))
  const svg = contoursToSvg(loops, { width: 3, height: 2, color: '#123456' })
  assert.ok(svg.includes('viewBox="0 0 3 2"'))
  assert.ok(svg.includes('fill-rule="evenodd"'))
  assert.ok(svg.includes('fill="#123456"'))
  assert.ok(svg.includes('Z'))
  assert.equal((svg.match(/<path/g) ?? []).length, 1)
})

test('holes and islands share one path so evenodd parity cuts them', () => {
  const loops = marchingSquares(field(3, 3, (x, y) => !(x === 1 && y === 1)))
  assert.equal(loops.length, 2)
  const svg = contoursToSvg(loops, { width: 3, height: 3 })
  assert.equal((svg.match(/<path/g) ?? []).length, 1)
  assert.equal(svg.match(/M /g)?.length, 2)
})

test('saddle cases resolve from the centre value', () => {
  const connected = { width: 2, height: 2, data: new Float32Array([-1, 1, 1, -1]) }
  const separated = { width: 2, height: 2, data: new Float32Array([-1, 3, 3, -1]) }
  assert.equal(marchingSquares(connected).length, 1)
  assert.equal(marchingSquares(separated).length, 2)
})

test('edge crossings use float interpolation instead of flooring', () => {
  const loops = marchingSquares({ width: 2, height: 2, data: new Float32Array([-1, 1, 1, 1]) })
  assert.equal(loops.length, 1)
  assert.ok(loops[0].points.some((point) => Math.abs(point.x - 0.5) < 1e-6 || Math.abs(point.y - 0.5) < 1e-6))
})

test('a full field becomes a closed outer boundary', () => {
  const loops = marchingSquares(field(3, 3, () => true))
  assert.equal(loops.length, 1)
  assert.equal(loops[0].closed, true)
  assert.ok(loops[0].points.length >= 4)
})

test('a hole produces a separate closed inner loop', () => {
  const loops = marchingSquares(field(3, 3, (x, y) => !(x === 1 && y === 1)))
  assert.equal(loops.length, 2)
  assert.ok(loops.every((loop) => loop.closed))
})

test('a shape touching the field border still closes', () => {
  const loops = marchingSquares(field(3, 3, (x) => x === 0))
  assert.equal(loops.length, 1)
  assert.equal(loops[0].closed, true)
})

test('one inside sample produces one closed interpolated loop and an empty field produces none', () => {
  const loops = marchingSquares(field(3, 3, (x, y) => x === 1 && y === 1))
  assert.equal(loops.length, 1)
  assert.equal(loops[0].closed, true)
  assert.ok(loops[0].points.length >= 4)
  assert.deepEqual(marchingSquares(field(3, 3, () => false)), [])
})
