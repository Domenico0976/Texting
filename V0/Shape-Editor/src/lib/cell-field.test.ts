import test from 'node:test'
import assert from 'node:assert/strict'
import { CELL_PROPERTIES,  CELL_PROPERTY_NAMES,  cellGlobalsFromControls,  createPackedCellFrames,  defaultCellGlobals,  packCellFrames,  resolveCellFrames,  resolveCellValues} from './cell-field.ts'

test('the canonical cell registry defines every real appearance and junction property', () => {
  assert.deepEqual(CELL_PROPERTY_NAMES, [
    'size', 'roundness', 'aspect', 'rotation', 'opacity', 'padding', 'innerRadius',
    'goopDiameter', 'goopForce', 'goopDecay', 'bridgePinch',
  ])
  for (const name of CELL_PROPERTY_NAMES) {
    const property = CELL_PROPERTIES[name]
    assert.ok(property.min < property.max, `${name} span is inverted`)
    assert.ok(property.default >= property.min && property.default <= property.max, `${name} default is outside its span`)
    assert.ok(property.target.startsWith('cell.'), `${name} has no real cell target`)
  }
})

test('the resolver replaces the global with an override, adds audio, and clamps once', () => {
  const globals = { ...defaultCellGlobals(), size: 1, opacity: 1 }
  const overrides = new Map([[1, { size: 1.2, opacity: 0.8 }]])
  const audio = new Map([[1, { size: 0.1, opacity: -0.2 }]])
  const cells = resolveCellFrames({
    globals,
    overrides,
    audio,
    cells: [{ id: 1, x: 3, y: 3, fill: 1 }, { id: 2, x: 4, y: 3, fill: 0.5 }],
  })

  assert.equal(cells[0].size, 1.3)
  assert.ok(Math.abs(cells[0].opacity - 0.6) < 1e-9)
  assert.equal(cells[1].size, 1, 'a cell without an override inherits the global')
  assert.equal(cells[1].opacity, 1)
  assert.equal(overrides.get(1)?.size, 1.2, 'audio does not mutate the saved override')
  assert.deepEqual(globals, { ...defaultCellGlobals(), size: 1, opacity: 1 })
})

test('packing writes primitive, junction and surface channels at the 64-wide texel', () => {
  const globals = defaultCellGlobals()
  const cells = resolveCellFrames({
    globals,
    overrides: new Map([[1, {
      size: 1.2, roundness: 0.4, aspect: -0.5, rotation: 90, opacity: 0.7,
      innerRadius: 0.3, goopDiameter: 0.9, goopForce: 0.8, goopDecay: 0.2, bridgePinch: 0.6,
    }]]),
    audio: new Map(),
    cells: [{ id: 1, x: 3, y: 3, fill: 1 }],
  })
  const packed = packCellFrames(cells, 64)
  const o = (3 * 64 + 3) * 4

  const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`)
  assert.equal(packed.primitive.length, 64 * 64 * 4)
  near(packed.primitive[o], 1.2)
  near(packed.primitive[o + 1], 0.4)
  near(packed.primitive[o + 2], -0.5)
  near(packed.primitive[o + 3], Math.PI / 2)
  const junction = [...packed.junction.slice(o, o + 4)]
  const surface = [...packed.surface.slice(o, o + 4)]
  ;[0.8, 0.2, 0.6, 0.9].forEach((value, i) => near(junction[i], value))
  ;[0.7, 0.3, 0, 1].forEach((value, i) => near(surface[i], value))
  assert.deepEqual([...packed.primitive.slice(o + 4, o + 8)], [0, 0, 0, 0], 'the next texel stays empty')
})

test('packing can reuse one float buffer set and clears texels that lost ink', () => {
  const target = createPackedCellFrames(4)
  const globals = defaultCellGlobals()
  const first = resolveCellFrames({ globals, overrides: new Map(), audio: new Map(), cells: [{ id: 1, x: 1, y: 1, fill: 1 }] })
  packCellFrames(first, 4, target)
  assert.equal(target.primitive[(1 * 4 + 1) * 4], 1)
  assert.equal(target.surface[(1 * 4 + 1) * 4 + 3], 1)

  packCellFrames([], 4, target)
  assert.equal(target.primitive[(1 * 4 + 1) * 4], 0)
  assert.equal(target.surface[(1 * 4 + 1) * 4 + 3], 0)
})

test('padding shrinks the packed primitive while the canonical size stays unchanged', () => {
  const cells = resolveCellFrames({
    globals: defaultCellGlobals(),
    overrides: new Map([[1, { padding: 0.1 }]]),
    audio: new Map(),
    cells: [{ id: 1, x: 2, y: 2, fill: 1 }],
  })
  const packed = packCellFrames(cells, 64)
  const o = (2 * 64 + 2) * 4
  assert.equal(cells[0].size, 1)
  assert.ok(Math.abs(packed.primitive[o] - 0.8) < 1e-6)
})

test('the resolver clamps once and ignores non finite overrides, audio and seeds', () => {
  const cells = resolveCellFrames({
    globals: defaultCellGlobals(),
    overrides: new Map([[1, { size: 99, aspect: Number.NaN, opacity: -1 }]]),
    audio: new Map([[1, { size: -200, opacity: 0.2, roundness: 2 }]]),
    cells: [
      { id: 1, x: 2, y: 2, fill: 1 },
      { id: 0, x: 1, y: 1, fill: 1 },
      { id: 2, x: Number.NaN, y: 1, fill: 1 },
    ],
  })
  assert.equal(cells.length, 1)
  assert.equal(cells[0].size, 0)
  assert.equal(cells[0].aspect, 0)
  assert.equal(cells[0].opacity, 0)
  assert.equal(cells[0].roundness, 1)
})

test('packing never emits non finite values from a malformed effective cell', () => {
  const resolved = resolveCellFrames({
    globals: defaultCellGlobals(), overrides: new Map(), audio: new Map(),
    cells: [{ id: 1, x: 2, y: 2, fill: 1 }],
  })[0]
  const packed = packCellFrames([{ ...resolved, size: Number.NaN, rotation: Infinity, opacity: Number.NaN, goopDiameter: Number.NaN }], 64)
  const o = (2 * 64 + 2) * 4
  assert.ok([...packed.primitive, ...packed.junction, ...packed.surface].every(Number.isFinite))
  assert.equal(packed.primitive[o], 1)
  assert.equal(packed.primitive[o + 3], 0)
  assert.equal(packed.surface[o], 1)
  assert.equal(packed.junction[o + 3], 0)
})

test('legacy junction overrides migrate to diameter and force without losing precedence', () => {
  const globals = defaultCellGlobals()
  const values = resolveCellValues(globals, { attractionRange: 0.4, orthoAttraction: 0.7, goopDiameter: 0.9 })
  assert.equal(values.goopDiameter, 0.9)
  assert.equal(values.goopForce, 0.7)
})

test('single-cell resolution is the same contract used by the inspector', () => {
  const values = resolveCellValues(defaultCellGlobals(), { size: 1.2 }, { size: 0.1 })
  assert.equal(values.size, 1.3)
  assert.equal(values.roundness, 1)
})

test('global controls map into canonical cell defaults without inventing values', () => {
  const globals = cellGlobalsFromControls({
    cornerRadius: 0.4, innerCorners: true, innerRadius: 0.6, padding: 0.1,
    goop: 0.5, goopProfile: 0.3, goopStrength: 0.8, goopDecay: 0.2,
  })
  assert.equal(globals.size, 1)
  assert.equal(globals.roundness, 0.4)
  assert.equal(globals.aspect, 0)
  assert.equal(globals.rotation, 0)
  assert.equal(globals.opacity, 1)
  assert.equal(globals.padding, 0.1)
  assert.equal(globals.innerRadius, 0.3)
  assert.equal(globals.goopForce, 0.8)
  assert.equal(globals.goopDecay, 0.2)
  assert.equal(globals.bridgePinch, 0.3)
  assert.equal(globals.goopDiameter, 0.5)
})
