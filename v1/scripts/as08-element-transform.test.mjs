import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ELEMENT_IDENTITY,
  composeElementTransform,
  forwardElementPoint,
  inverseElementPoint,
  resolveElementTransform,
  wrapElementCoord,
} from '../src/canvas/lib/element-transform.ts'

test('identity does not move a point', () => {
  const point = { x: 2.5, y: 2.5 }
  assert.deepEqual(inverseElementPoint(point, ELEMENT_IDENTITY, 5, 5), point)
  assert.deepEqual(forwardElementPoint(point, ELEMENT_IDENTITY, 5, 5), point)
})

test('offset is a translation around the grid centre', () => {
  const t = composeElementTransform(ELEMENT_IDENTITY, { offsetX: 1, offsetY: -1 })
  const shown = forwardElementPoint({ x: 2.5, y: 2.5 }, t, 5, 5)
  assert.deepEqual(shown, { x: 3.5, y: 1.5 })
  assert.deepEqual(inverseElementPoint(shown, t, 5, 5), { x: 2.5, y: 2.5 })
})

test('rotation and scale invert around the centre', () => {
  const t = composeElementTransform(ELEMENT_IDENTITY, { rotation: 90, scale: 2 })
  const local = { x: 3.5, y: 2.5 }
  const shown = forwardElementPoint(local, t, 5, 5)
  const back = inverseElementPoint(shown, t, 5, 5)
  assert.ok(Math.abs(back.x - local.x) < 1e-12)
  assert.ok(Math.abs(back.y - local.y) < 1e-12)
})

test('zero frame returns the base exactly, including a non-identity base', () => {
  const base = { offsetX: -0.5, offsetY: 0.25, rotation: 12, scale: 1.25, opacity: 0.8 }
  assert.deepEqual(resolveElementTransform(base, {}), base)
  assert.deepEqual(composeElementTransform(base, {}), base)
})

test('hard ranges clamp instead of inverting or hiding the element', () => {
  const t = composeElementTransform(ELEMENT_IDENTITY, { rotation: 720, scale: 9, opacity: -2 })
  assert.equal(t.rotation, 180)
  assert.equal(t.scale, 3)
  assert.equal(t.opacity, 0)
})

test('loop wraps a coordinate and a point through the edge', () => {
  assert.equal(wrapElementCoord(-1, 5), 4)
  assert.equal(wrapElementCoord(5, 5), 0)
  const t = composeElementTransform(ELEMENT_IDENTITY, { offsetX: 4 })
  const local = inverseElementPoint({ x: 5.5, y: 2.5 }, t, 5, 5, { x: true })
  assert.ok(local.x >= 0 && local.x < 5)
})
