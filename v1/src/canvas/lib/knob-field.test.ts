import test from 'node:test'
import assert from 'node:assert/strict'
import {
  NEUTRAL_CALIBRATION, depthFromRange, rangeFromDepth, resolveField, shapeField,
} from './knob-field.ts'

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps

test('the neutral calibration is the identity inside 0..1 and clamps outside', () => {
  assert.equal(shapeField(0, NEUTRAL_CALIBRATION), 0)
  assert.equal(shapeField(0.25, NEUTRAL_CALIBRATION), 0.25)
  assert.equal(shapeField(1, NEUTRAL_CALIBRATION), 1)
  assert.equal(shapeField(-3, NEUTRAL_CALIBRATION), 0)
  assert.equal(shapeField(9, NEUTRAL_CALIBRATION), 1)
  assert.equal(shapeField(Number.NaN, NEUTRAL_CALIBRATION), 0)
})

test('floor and ceiling narrow the raw window instead of clipping the output', () => {
  const cal = { floor: -40, ceiling: -6, curve: 1 }
  assert.equal(shapeField(-40, cal), 0)
  assert.equal(shapeField(-6, cal), 1)
  assert.ok(near(shapeField(-23, cal), 0.5))
  assert.equal(shapeField(-60, cal), 0, 'below the floor is silence')
  assert.equal(shapeField(0, cal), 1, 'above the ceiling is full')
  assert.equal(shapeField(0.7, { floor: 0.5, ceiling: 0.5, curve: 1 }), 1, 'a zero-width window is a step')
  assert.equal(shapeField(0.2, { floor: 0.5, ceiling: 0.5, curve: 1 }), 0)
})

test('the S-curve is symmetric, pins 0/0.5/1 and pushes away from the middle', () => {
  for (const curve of [0.5, 2, 3.8, 12]) {
    assert.ok(near(shapeField(0, { floor: 0, ceiling: 1, curve }), 0), `f(0) for curve ${curve}`)
    assert.ok(near(shapeField(0.5, { floor: 0, ceiling: 1, curve }), 0.5), `f(.5) for curve ${curve}`)
    assert.ok(near(shapeField(1, { floor: 0, ceiling: 1, curve }), 1), `f(1) for curve ${curve}`)
    const low = shapeField(0.25, { floor: 0, ceiling: 1, curve })
    const high = shapeField(0.75, { floor: 0, ceiling: 1, curve })
    assert.ok(near(low + high, 1), `symmetry at curve ${curve}`)
  }
  assert.ok(shapeField(0.25, { floor: 0, ceiling: 1, curve: 3.8 }) < 0.25)
  assert.ok(shapeField(0.25, { floor: 0, ceiling: 1, curve: 0.5 }) > 0.25)
  assert.equal(shapeField(0.25, { floor: 0, ceiling: 1, curve: 0 }), 0.25, 'curve 0 falls back to linear')
  assert.equal(shapeField(0.25, { floor: 0, ceiling: 1, curve: Number.NaN }), 0.25)
})

test('resolveField maps the field onto the range, in the parameter own unit', () => {
  const field = { range: [3.8, 20] as [number, number], span: [1, 20] as [number, number] }
  assert.ok(near(resolveField({ ...field, raw: 0 }), 3.8))
  assert.ok(near(resolveField({ ...field, raw: 1 }), 20))
  assert.ok(near(resolveField({ ...field, raw: 0.5 }), 11.9))
  assert.ok(near(resolveField({ ...field, raw: 2 }), 20), 'raw above 1 is clamped')
  assert.ok(near(resolveField({ ...field, raw: -1 }), 3.8))
})

test('the gate turns the field off below its threshold', () => {
  const field = { range: [0, 100] as [number, number], span: [0, 100] as [number, number] }
  assert.equal(resolveField({ ...field, raw: 0.2, gate: 0.3 }), 0)
  assert.equal(resolveField({ ...field, raw: 0.3, gate: 0.3 }), 30, 'the threshold itself opens the gate')
  assert.equal(resolveField({ ...field, raw: 0.2, gate: 0.3, inverted: true }), 100, 'inverted silence is the top')
})

test('inverted mirrors the curve without moving the endpoints', () => {
  const field = { range: [0, 10] as [number, number], span: [0, 10] as [number, number] }
  assert.equal(resolveField({ ...field, raw: 0, inverted: true }), 10)
  assert.equal(resolveField({ ...field, raw: 1, inverted: true }), 0)
  assert.ok(near(resolveField({ ...field, raw: 0.25, inverted: true }), 7.5))
})

test('an inverted range works too, and a degenerate range is a dead field', () => {
  assert.equal(resolveField({ raw: 1, range: [10, 0], span: [0, 10] }), 0)
  assert.equal(resolveField({ raw: 0, range: [10, 0], span: [0, 10] }), 10)
  assert.equal(resolveField({ raw: 0.7, range: [5, 5], span: [0, 10] }), 5)
})

test('the result never leaves the parameter span', () => {
  assert.equal(resolveField({ raw: 1, range: [0, 100], span: [0, 1] }), 1)
  assert.equal(resolveField({ raw: 0, range: [-100, 0], span: [0, 1] }), 0)
  assert.equal(resolveField({ raw: 1, range: [0, 100], span: [1, 0] }), 1, 'an inverted span still bounds')
})

test('a legacy depth converts to an absolute range that starts at the base', () => {
  assert.deepEqual(rangeFromDepth(65, 35, [0, 100]), [65, 100])
  assert.deepEqual(rangeFromDepth(65, 35, [0, 70]), [65, 100], 'the model range may exceed the span: the value clamps')
  assert.deepEqual(rangeFromDepth(65, -35, [0, 100]), [65, 30])
  assert.deepEqual(rangeFromDepth(65, 0, [0, 100]), [65, 65])
  assert.deepEqual(rangeFromDepth(Number.NaN, 10, [0, 100]), [0, 10])
  assert.deepEqual(rangeFromDepth(65, Number.NaN, [0, 100]), [65, 65])
  assert.equal(depthFromRange([65, 100]), 35)
  assert.equal(resolveField({ raw: 1, range: [65, 100], span: [0, 70] }), 70, 'the span is the last word')
})

test('depth -> range -> resolve reproduces the legacy delta curve for every field value', () => {
  const span: [number, number] = [0, 100]
  for (const base of [0, 12, 65, 100]) {
    for (const depth of [-40, -1, 0, 1, 40]) {
      const range = rangeFromDepth(base, depth, span)
      for (const raw of [0, 0.2, 0.5, 0.8, 1]) {
        const legacy = Math.min(span[1], Math.max(span[0], base + depth * raw))
        const got = range[1] === range[0] ? range[0] : resolveField({ raw, range, span })
        assert.ok(near(got, legacy, 1e-9), `base ${base} depth ${depth} raw ${raw}: ${got} vs ${legacy}`)
      }
    }
  }
})
