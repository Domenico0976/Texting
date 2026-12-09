import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_INSPECTOR_LIVE, buildCellLive, buildInspectorLive, buildKnobFeed, buildModulatedMap,
} from './modulated-feed.ts'
import type { DebugModulation } from './modulated-feed.ts'

const mod = (over: Partial<DebugModulation> = {}): DebugModulation => ({
  target: 'shape.goop', source: 'dB', scope: 'shape', applied: true, delta: 0.2, cells: [], ...over,
})

test('the global map keeps the legacy gridWidth control and maps every shape target', () => {
  const out = buildModulatedMap([mod({ target: 'grid.lineWidth', delta: 0.1 }), mod({ target: 'shape.goopProfile', delta: 0.3 })])
  assert.deepEqual(out.gridWidth, { delta: 0.1, source: 'dB' })
  assert.deepEqual(out.goopProfile, { delta: 0.3, source: 'dB' })
})

test('the global map drops unapplied, zero-delta and control-less targets', () => {
  const out = buildModulatedMap([
    mod({ applied: false }),
    mod({ delta: 0 }),
    mod({ target: 'cell.size', scope: 'cells', delta: 0.5 }),
    mod({ target: 'element.offsetX', delta: 0.5 }),
  ])
  assert.deepEqual(out, {})
})

test('the global map sums stacked deltas like the engine does', () => {
  const out = buildModulatedMap([mod({}), mod({ delta: 0.3 })])
  assert.equal(out.goop.delta, 0.5)
})

test('cell live keys per coordinate and target and sums stacked mods', () => {
  const map = buildCellLive([
    mod({ target: 'cell.goopForce', scope: 'cells', delta: 0.2, cells: [{ x: 1, y: 2 }] }),
    mod({ target: 'cell.goopForce', scope: 'cells', delta: 0.1, cells: [{ x: 1, y: 2 }] }),
    mod({ target: 'cell.goopForce', scope: 'cells', delta: 0.4, cells: [{ x: 3, y: 4 }] }),
  ])
  assert.ok(Math.abs((map.get('1:2|cell.goopForce')?.delta ?? 0) - 0.3) < 1e-9)
  assert.equal(map.get('3:4|cell.goopForce')?.delta, 0.4)
  assert.equal(map.size, 2)
})

test('cell live ignores shape scope, unapplied rows and zero deltas', () => {
  const map = buildCellLive([
    mod({ target: 'shape.goop', delta: 0.5 }),
    mod({ target: 'cell.size', scope: 'cells', applied: false, delta: 0.5, cells: [{ x: 0, y: 0 }] }),
    mod({ target: 'cell.size', scope: 'cells', delta: 0, cells: [{ x: 0, y: 0 }] }),
  ])
  assert.equal(map.size, 0)
})

test('inspector live folds cell targets into the row channels it owns', () => {
  const live = buildInspectorLive([
    mod({ target: 'cell.scale', scope: 'cells', delta: 0.2 }),
    mod({ target: 'cell.size', scope: 'cells', delta: 0.1 }),
    mod({ target: 'cell.rotation', scope: 'cells', delta: -30 }),
    mod({ target: 'cell.opacity', scope: 'cells', delta: 0.4 }),
    mod({ target: 'cell.offsetX', scope: 'cells', delta: 0.5 }),
    mod({ target: 'cell.offset', scope: 'cells', delta: 0.25 }),
    mod({ target: 'cell.offsetY', scope: 'cells', delta: -0.5 }),
  ])
  assert.ok(Math.abs(live.scale - 0.3) < 1e-9)
  assert.equal(live.rotation, -30)
  assert.equal(live.opacity, 0.4)
  assert.equal(live.offsetX, 0.75)
  assert.equal(live.offsetY, -0.5)
})

test('inspector live converts shape padding and radii into row units', () => {
  const live = buildInspectorLive([
    mod({ target: 'shape.padding', delta: 0.02 }),
    mod({ target: 'shape.cornerRadius', delta: 0.1 }),
    mod({ target: 'shape.innerRadius', delta: 0.05 }),
  ])
  assert.ok(Math.abs(live.padding - 2) < 1e-9)
  assert.ok(Math.abs(live.cornerRadius - 0.2) < 1e-9)
  assert.ok(Math.abs(live.innerRadius - 0.1) < 1e-9)
})

test('inspector live ignores element targets: the shape knob has no live feed today', () => {
  const live = buildInspectorLive([
    mod({ target: 'element.offsetX', delta: 0.4 }),
    mod({ target: 'element.rotation', delta: 90 }),
    mod({ target: 'element.scale', delta: 0.3 }),
    mod({ target: 'element.opacity', delta: 0.5 }),
  ])
  assert.deepEqual(live, EMPTY_INSPECTOR_LIVE)
})

test('the knob feed marks a bound path even when the field is silent', () => {
  const feed = buildKnobFeed({
    rows: [{ target: 'element.offsetX', scope: 'shape', cells: [], enabled: true }],
    readings: [],
    bases: { 'element.offsetX': 0 },
  })
  assert.deepEqual(feed['element.offsetX'], { base: 0, value: 0, assigned: true, active: false })
})

test('the knob feed adds the engine delta to the base and clamps it to the span', () => {
  const feed = buildKnobFeed({
    rows: [
      { target: 'element.offsetX', scope: 'shape', cells: [], enabled: true },
      { target: 'shape.goop', scope: 'shape', cells: [], enabled: true },
    ],
    readings: [
      mod({ target: 'element.offsetX', delta: 0.4 }),
      mod({ target: 'element.offsetX', delta: 0.3 }),
      mod({ target: 'shape.goop', delta: 0.9 }),
    ],
    bases: { 'element.offsetX': 0.25, 'shape.goop': 0.5 },
    spans: { 'element.offsetX': [-1, 1], 'shape.goop': [0, 1] },
  })
  assert.ok(Math.abs((feed['element.offsetX']?.value ?? 0) - 0.95) < 1e-9)
  assert.equal(feed['element.offsetX']?.active, true)
  assert.equal(feed['shape.goop']?.value, 1, 'the span is the last word')
})

test('a disabled row keeps its value but loses the assigned marker', () => {
  const feed = buildKnobFeed({
    rows: [{ target: 'element.rotation', scope: 'shape', cells: [], enabled: false }],
    bases: { 'element.rotation': 0 },
  })
  assert.equal(feed['element.rotation']?.assigned, false)
})

test('a Cells row never moves the global knob, but marks it when its cells are selected', () => {
  const row = { target: 'cell.scale', scope: 'cells' as const, cells: [{ x: 1, y: 1 }], enabled: true }
  const readings = [mod({ target: 'cell.scale', scope: 'cells', delta: -0.4, cells: [{ x: 1, y: 1 }] })]
  const bases = { 'cell.scale': 0.9 }
  const none = buildKnobFeed({ rows: [row], readings, bases })
  assert.deepEqual(none['cell.scale'], { base: 0.9, value: 0.9, assigned: false, active: false })
  const picked = buildKnobFeed({ rows: [row], readings, bases, selection: [{ x: 1, y: 1 }] })
  assert.equal(picked['cell.scale']?.assigned, true)
  assert.equal(picked['cell.scale']?.value, 0.9, 'the value still does not move globally')
})

test('the knob feed ignores paths without a finite base and bad readings', () => {
  const feed = buildKnobFeed({
    rows: [{ target: 'shape.goop', scope: 'shape', cells: [], enabled: true }],
    readings: [mod({ target: 'shape.goop', delta: Number.NaN }), mod({ target: 'shape.goop', applied: false, delta: 2 })],
    bases: { 'shape.goop': 0.5, 'shape.goopProfile': Number.NaN },
  })
  assert.deepEqual(Object.keys(feed), ['shape.goop'])
  assert.deepEqual(feed['shape.goop'], { base: 0.5, value: 0.5, assigned: true, active: false })
})

test('every property path can be carried by the feed', () => {
  const paths = ['element.offsetX', 'element.scale', 'cell.padding', 'cell.goopForce', 'shape.goopProfile', 'grid.lineWidth']
  const bases = Object.fromEntries(paths.map((p) => [p, 0.5]))
  const rows = paths.map((target) => ({ target, scope: 'shape' as const, cells: [], enabled: true }))
  const feed = buildKnobFeed({ rows, bases })
  assert.deepEqual(Object.keys(feed).sort(), [...paths].sort())
  for (const path of paths) assert.equal(feed[path]?.assigned, true)
})
