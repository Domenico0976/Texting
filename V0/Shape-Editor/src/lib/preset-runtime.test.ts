import test from 'node:test'
import assert from 'node:assert/strict'
import { makePresetRow, type PresetRow } from './preset-row.ts'
import { modulationFromConfig, PROPERTY_PATHS, type EffectTarget, type PropertyPath } from './modulation.ts'
import { createPresetRuntime } from './preset-runtime.ts'

const reader = { value: () => 1, onsetCount: () => 0 }

const row = (id: string, target: PropertyPath, cells: PresetRow['cells'] = []): PresetRow =>
  makePresetRow(id, { scene: 'Grid', element: target.startsWith('shape.') ? 'Whole Shape' : 'Cells', param: target }, 'dB', {
    scope: target.startsWith('shape.') || target.startsWith('grid.') ? 'shape' : 'cells',
    cells,
    sensitivity: 50,
    reactivity: { threshold: 0, attack: 0, release: 0, response: 0, force: 1, curve: 'linear' },
    modulations: [modulationFromConfig(`${id}-m`, 'db', { response: 0, range: [1, 0.55], force: 1, curve: 'linear' }, target)],
  })

test('all enabled rows execute together and route to their own target', () => {
  const runtime = createPresetRuntime()
  const frame = runtime.step({
    rows: [row('shape', 'shape.padding'), row('cells', 'cell.rotation', [{ x: 2, y: 3 }])],
    reader,
    dt: 1 / 60,
    audioActive: true,
    playing: true,
    autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: [{ x: 2, y: 3 }] },
  })

  assert.equal(frame.modulations.length, 2)
  assert.equal(frame.modulations.every((m) => m.applied), true)
  assert.ok(frame.properties['shape.padding'] > 0)
  assert.ok(frame.cells['2:3'].rotationDelta > 0)
  assert.deepEqual(Object.keys(frame.cells), ['2:3'])
})

test('each row keeps its own band, threshold and sensitivity', () => {
  const gated = row('gated', 'shape.padding')
  gated.band = [100, 100]
  gated.reactivity.threshold = 0.4
  gated.sensitivity = 0
  const open = row('open', 'cell.rotation', [{ x: 0, y: 0 }])
  open.band = [1000, 1000]
  open.reactivity.threshold = 0
  open.sensitivity = 100
  const frame = createPresetRuntime().step({
    rows: [gated, open],
    reader: { value: (_key, opts) => opts?.band?.[0] === 100 ? 0.5 : 0.8, onsetCount: () => 0 },
    dt: 1 / 60,
    audioActive: true,
    playing: true,
    autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: [{ x: 0, y: 0 }] },
  })
  assert.ok(frame.modulations[1].amount > frame.modulations[0].amount)
  assert.ok(frame.properties['shape.padding'] >= 0)
  assert.ok(frame.cells['0:0'].rotationDelta > frame.properties['shape.padding'])
})

test('attack and release envelopes advance independently per row', () => {
  const fast = row('fast', 'shape.padding')
  const slow = row('slow', 'shape.goop')
  slow.reactivity.attack = 0.5
  slow.reactivity.release = 0.5
  let raw = 1
  const input = { rows: [fast, slow], reader: { value: () => raw, onsetCount: () => 0 }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 5, rows: 5, filledCells: [] } }
  const attack = createPresetRuntime().step(input)
  assert.ok(attack.properties['shape.padding'] > attack.properties['shape.goop'])
  const runtime = createPresetRuntime()
  runtime.step(input)
  raw = 0
  const release = runtime.step(input)
  assert.equal(release.properties['shape.padding'], 0)
  assert.ok(release.properties['shape.goop'] > 0)
})

test('row response smooths only its own contribution', () => {
  const immediate = row('immediate', 'shape.padding')
  const smooth = row('smooth', 'shape.padding')
  smooth.reactivity.response = 1
  const input = { reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 5, rows: 5, filledCells: [] } }
  const fast = createPresetRuntime().step({ ...input, rows: [immediate] })
  const slow = createPresetRuntime().step({ ...input, rows: [smooth] })
  assert.ok(fast.properties['shape.padding'] > slow.properties['shape.padding'])
})

test('disabled, unbound and cell-less rows do not block or leak into enabled rows', () => {
  const disabled = row('disabled', 'shape.goop')
  disabled.enabled = false
  const unbound = makePresetRow('unbound', { scene: 'Grid', element: 'Cells', param: '' }, 'dB', { scope: 'cells' })
  const emptyCells = row('empty', 'cell.opacity')
  const live = row('live', 'cell.rotation', [{ x: 3, y: 1 }])
  const frame = createPresetRuntime().step({
    rows: [disabled, unbound, emptyCells, live], reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: [{ x: 3, y: 1 }] },
  })
  assert.equal(frame.properties['shape.goop'], 0)
  assert.deepEqual(Object.keys(frame.cells), ['3:1'])
  assert.equal(frame.modulations.find((m) => m.rowId === 'disabled')?.applied, false)
  assert.equal(frame.modulations.find((m) => m.rowId === 'empty')?.applied, false)
  assert.equal(frame.modulations.find((m) => m.rowId === 'live')?.applied, true)
})

test('ink transforms do not redraw or claim an empty selected cell', () => {
  const empty = row('empty', 'cell.rotation', [{ x: 4, y: 4 }])
  const frame = createPresetRuntime().step({
    rows: [empty], reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 6, rows: 6, filledCells: [{ x: 1, y: 1 }] },
  })
  assert.equal(frame.modulations[0].applied, false)
  assert.deepEqual(frame.cells, {})
})

test('radius targets require the geometry that can actually show them', () => {
  const inner = row('inner', 'cell.innerRadius', [{ x: 1, y: 1 }])
  const frame = createPresetRuntime().step({
    rows: [inner], reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 4, rows: 4, filledCells: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }] },
  })
  assert.equal(frame.modulations[0].applied, true)
  assert.ok(frame.cells['1:1'].innerRadiusDelta > 0)

  const isolated = row('isolated', 'cell.innerRadius', [{ x: 1, y: 1 }])
  const noGeometry = createPresetRuntime().step({
    rows: [isolated], reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 4, rows: 4, filledCells: [{ x: 1, y: 1 }] },
  })
  assert.equal(noGeometry.modulations[0].applied, false)
  assert.equal(noGeometry.modulations[0].reason, 'no-geometry')
  assert.deepEqual(noGeometry.cells, {})

  const surrounded = row('surrounded', 'cell.cornerRadius', [{ x: 1, y: 1 }])
  const noFreeCorner = createPresetRuntime().step({
    rows: [surrounded], reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 4, rows: 4, filledCells: [{ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 0 }, { x: 1, y: 2 }] },
  })
  assert.equal(noFreeCorner.modulations[0].applied, false)
  assert.equal(noFreeCorner.modulations[0].reason, 'no-geometry')
})

test('overlapping cell groups compose different parameters on the shared cell', () => {
  const frame = createPresetRuntime().step({
    rows: [row('rotate', 'cell.rotation', [{ x: 2, y: 2 }]), row('fade', 'cell.opacity', [{ x: 2, y: 2 }, { x: 3, y: 2 }])],
    reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: [{ x: 2, y: 2 }, { x: 3, y: 2 }] },
  })
  assert.ok(frame.cells['2:2'].rotationDelta > 0)
  assert.ok(frame.cells['2:2'].alphaDelta > 0)
  assert.equal(frame.cells['2:2'].active, true)
  assert.equal(frame.cells['3:2'].rotationDelta, 0)
  assert.ok(frame.cells['3:2'].alphaDelta > 0)
})

test('long playback stays bounded and silence returns every row to rest', () => {
  const shape = row('shape', 'shape.padding')
  shape.reactivity.attack = 0.01
  shape.reactivity.release = 0.05
  shape.reactivity.response = 0.2
  const cells = row('cells', 'cell.rotation', [{ x: 1, y: 1 }])
  cells.reactivity.attack = 0.01
  cells.reactivity.release = 0.05
  cells.reactivity.response = 0.2
  const runtime = createPresetRuntime()
  let raw = 0
  const input = { rows: [shape, cells], reader: { value: () => raw, onsetCount: () => 0 }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 5, rows: 5, filledCells: [{ x: 1, y: 1 }] } }
  for (let i = 0; i < 600; i++) {
    raw = 0.5 + 0.5 * Math.sin(i / 9)
    const frame = runtime.step(input)
    for (const value of [...Object.values(frame.properties), ...Object.values(frame.cells).flatMap((c) => Object.values(c).filter((v) => typeof v === 'number')), ...Object.values(frame.dancing)]) {
      assert.equal(Number.isFinite(value), true, `frame ${i}`)
    }
    assert.ok(Math.abs(frame.properties['shape.padding']) <= 0.600001)
    assert.ok(frame.cells['1:1'].rotationDelta <= 180.0001)
  }
  raw = 0
  for (let i = 0; i < 240; i++) runtime.step(input)
  const rest = runtime.step(input)
  assert.ok(Math.abs(rest.properties['shape.padding']) < 0.001)
  assert.ok(Math.abs(rest.cells['1:1'].rotationDelta) < 0.01)
})

test('offset does not move an empty pick or claim a visual application', () => {
  const empty = row('empty', 'cell.offsetX', [{ x: 4, y: 4 }])
  const runtime = createPresetRuntime()
  let onsets = 0
  const input = { rows: [empty], reader: { value: () => 1, onsetCount: () => onsets }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 6, rows: 6, filledCells: [{ x: 1, y: 1 }] } }
  runtime.step(input)
  onsets = 1
  const frame = runtime.step(input)
  assert.equal(frame.modulations[0].applied, false)
  assert.equal(frame.modulations[0].reason, 'no-ink')
  assert.deepEqual(frame.moves, [])
  assert.deepEqual(empty.cells, [{ x: 4, y: 4 }])
})

test('a mixed selection moves only filled ink and keeps empty picks in place', () => {
  const mixed = row('mixed', 'cell.offsetX', [{ x: 1, y: 1 }, { x: 4, y: 4 }])
  const runtime = createPresetRuntime()
  let onsets = 0
  const input = { rows: [mixed], reader: { value: () => 1, onsetCount: () => onsets }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 6, rows: 6, filledCells: [{ x: 1, y: 1 }] } }
  runtime.step(input)
  onsets = 1
  const frame = runtime.step(input)
  assert.equal(frame.moves.length, 1)
  assert.deepEqual(frame.moves[0].cells, [{ x: 1, y: 1 }])
  assert.deepEqual(frame.moves[0].selection, [{ x: 2, y: 1 }, { x: 4, y: 4 }])
})

test('movement rows keep independent groups and follow their own translated selection', () => {
  const x = row('x', 'cell.offsetX', [{ x: 1, y: 1 }])
  const y = row('y', 'cell.offsetY', [{ x: 3, y: 3 }])
  x.modulations[0].direction = 'right'
  y.modulations[0].direction = 'down'
  const runtime = createPresetRuntime()
  let onsets = 0
  const filledCells = [{ x: 1, y: 1 }, { x: 3, y: 3 }]
  const input = { rows: [x, y], reader: { value: () => 1, onsetCount: () => onsets }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 6, rows: 6, filledCells } }
  runtime.step(input)
  onsets = 1
  let frame = runtime.step(input)
  assert.deepEqual(frame.moves.map((m) => [m.rowId, m.dx, m.dy]), [['x', 1, 0], ['y', 0, 1]])
  x.cells = [{ x: 2, y: 1 }]
  y.cells = [{ x: 3, y: 4 }]
  filledCells.splice(0, filledCells.length, { x: 2, y: 1 }, { x: 3, y: 4 })
  onsets = 2
  frame = runtime.step(input)
  assert.deepEqual(frame.moves.map((m) => [m.rowId, m.dx, m.dy]), [['x', 1, 0], ['y', 0, 1]])
})

test('offsetX and offsetY on one group keep both axes across consecutive onsets', () => {
  const x = row('x', 'cell.offsetX', [{ x: 2, y: 2 }])
  const y = row('y', 'cell.offsetY', [{ x: 2, y: 2 }])
  const runtime = createPresetRuntime()
  let onsets = 0
  const filledCells = [{ x: 2, y: 2 }]
  const input = { rows: [x, y], reader: { value: () => 1, onsetCount: () => onsets }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 6, rows: 6, filledCells } }
  runtime.step(input)
  onsets = 1
  const first = runtime.step(input)
  assert.deepEqual(first.moves[0].selection, [{ x: 3, y: 2 }])
  assert.deepEqual(first.moves[1].cells, [{ x: 3, y: 2 }])
  assert.deepEqual(first.moves[1].selection, [{ x: 3, y: 3 }])
  x.cells = [{ x: 3, y: 3 }]
  y.cells = [{ x: 3, y: 3 }]
  filledCells.splice(0, 1, { x: 3, y: 3 })
  onsets = 2
  const frame = runtime.step(input)
  assert.deepEqual(frame.moves.map((m) => [m.rowId, m.dx, m.dy]), [['x', 1, 0], ['y', 0, 1]], JSON.stringify(frame.modulations))
})

test('overlapping movement presets compose per cell and update every affected selection', () => {
  const x = row('x', 'cell.offsetX', [{ x: 1, y: 1 }])
  const y = row('y', 'cell.offsetY', [{ x: 1, y: 1 }, { x: 2, y: 2 }])
  const runtime = createPresetRuntime()
  let onsets = 0
  const filledCells = [{ x: 1, y: 1 }, { x: 2, y: 2 }]
  const input = { rows: [x, y], reader: { value: () => 1, onsetCount: () => onsets }, dt: 1 / 60, audioActive: true, playing: true, autoGain: false, grid: { cols: 6, rows: 6, filledCells } }
  runtime.step(input)
  onsets = 1
  const frame = runtime.step(input)
  assert.deepEqual(frame.moves[1].cells, [{ x: 2, y: 1 }, { x: 2, y: 2 }])
  assert.deepEqual(frame.selections, {
    x: [{ x: 2, y: 2 }],
    y: [{ x: 2, y: 2 }, { x: 2, y: 3 }],
  })
  x.cells = frame.selections.x
  y.cells = frame.selections.y
  filledCells.splice(0, filledCells.length, { x: 2, y: 2 }, { x: 2, y: 3 })
  const held = runtime.step(input)
  assert.deepEqual(held.selections, frame.selections)
})

test('a signed peak range reverses Shape and Cells deltas instead of silencing them', () => {
  const shape = row('shape', 'shape.padding')
  shape.range = [1, 1.2]
  const cells = row('cells', 'cell.rotation', [{ x: 1, y: 1 }])
  cells.range = [1, 1.2]
  const frame = createPresetRuntime().step({
    rows: [shape, cells], reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: [{ x: 1, y: 1 }] },
  })
  assert.ok(frame.modulations.every((m) => m.amount < 0))
  assert.ok(frame.properties['shape.padding'] < 0)
  assert.ok(frame.cells['1:1'].rotationDelta < 0)
})

test('Dancing rows keep independent parameters and combine their manual scopes', () => {
  const effectRow = (id: string, param: 'radius' | 'grain', force: number, effectScope: 'shape' | 'cells'): PresetRow =>
    makePresetRow(id, { scene: 'Grid', element: 'Dancing', param }, 'dB', {
      scope: 'shape',
      reactivity: { threshold: 0, attack: 0, release: 0, response: 0, force, curve: 'linear' },
      effectScope,
      modulations: [modulationFromConfig(`${id}-m`, 'db', { response: 0, range: [1, 0.55], force, curve: 'linear' }, { effect: 'dancing', param } as EffectTarget)],
    })
  const frame = createPresetRuntime().step({
    rows: [effectRow('radius', 'radius', 1, 'shape'), effectRow('grain', 'grain', 0.5, 'cells')],
    reader,
    dt: 1 / 60,
    audioActive: true,
    playing: true,
    autoGain: false,
    grid: { cols: 5, rows: 5, filledCells: [] },
  })
  assert.equal(frame.dancingEnabled, true)
  assert.equal(frame.dancingScope, 'both')
  assert.ok(frame.dancing.radius! > 0)
  assert.ok(frame.dancing.grain! > 0)
  assert.ok(frame.dancingDrive > 0)
  assert.equal(frame.modulations.every((m) => m.applied), true)
})

test('canonical junction and shape targets change their own cell channel', () => {
  const cases: [string, string][] = [
    ['cell.roundness', 'roundnessDelta'],
    ['cell.aspect', 'aspectDelta'],
    ['cell.goopDiameter', 'goopDiameterDelta'],
    ['cell.goopForce', 'goopForceDelta'],
    ['cell.goopDecay', 'goopDecayDelta'],
    ['cell.bridgePinch', 'bridgePinchDelta'],
    ['cell.attractionRange', 'goopDiameterDelta'],
    ['cell.orthoAttraction', 'goopForceDelta'],
    ['cell.diagAttraction', 'goopForceDelta'],
  ]
  for (const [target, channel] of cases) {
    const frame = createPresetRuntime().step({
      rows: [row('r', target as PropertyPath, [{ x: 1, y: 1 }])],
      reader, dt: 1 / 60, audioActive: true, playing: true, autoGain: false,
      grid: { cols: 5, rows: 5, filledCells: [{ x: 1, y: 1 }] },
    })
    assert.equal(frame.modulations[0].applied, true, target)
    assert.ok((frame.cells['1:1'] as any)[channel] > 0, target)
    assert.equal(frame.cells['1:1'].scaleDelta, 0, target)
  }
})

test('every advertised property target changes its own channel and never falls back to scale', () => {
  for (const target of PROPERTY_PATHS) {
    const runtime = createPresetRuntime()
    let onsets = 0
    const input = {
      rows: [row('r', target, target.startsWith('cell.') ? [{ x: 1, y: 1 }] : [])],
      reader: { value: () => 1, onsetCount: () => onsets },
      dt: 1 / 60,
      audioActive: true,
      playing: true,
      autoGain: false,
      grid: { cols: 5, rows: 5, filledCells: target === 'cell.innerRadius'
        ? [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }]
        : [{ x: 1, y: 1 }] },
    }
    runtime.step(input)
    onsets = 1
    const frame = runtime.step(input)
    const reading = frame.modulations[0]
    assert.equal(reading.target, target === 'cell.offset' ? 'cell.offset' : target)
    assert.equal(reading.applied, true, target)

    if (target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset') {
      assert.equal(frame.moves.length, 1, target)
      assert.equal(frame.moves[0].target, target === 'cell.offsetY' ? 'cell.offsetY' : 'cell.offsetX', target)
      assert.ok(frame.moves[0].dx !== 0 || frame.moves[0].dy !== 0, target)
      assert.deepEqual(Object.keys(frame.cells), [], target)
    } else if (target.startsWith('shape.') || target.startsWith('grid.')) {
      assert.ok(frame.properties[target] > 0, target)
      assert.deepEqual(Object.keys(frame.cells), [], target)
    } else {
      const cell = frame.cells['1:1']
      assert.ok(cell, target)
      const channel = target === 'cell.size' || target === 'cell.scale' ? cell.scaleDelta
        : target === 'cell.rotation' ? cell.rotationDelta
          : target === 'cell.opacity' ? cell.alphaDelta
            : target === 'cell.cornerRadius' ? cell.radiusDelta
              : target === 'cell.roundness' ? cell.roundnessDelta
                : target === 'cell.aspect' ? cell.aspectDelta
                  : target === 'cell.innerRadius' ? cell.innerRadiusDelta
                    : target === 'cell.padding' ? cell.paddingDelta
                      : target === 'cell.goopDiameter' || target === 'cell.attractionRange' ? cell.goopDiameterDelta
                        : target === 'cell.goopForce' || target === 'cell.orthoAttraction' || target === 'cell.diagAttraction' ? cell.goopForceDelta
                          : target === 'cell.goopDecay' ? cell.goopDecayDelta
                            : target === 'cell.bridgePinch' ? cell.bridgePinchDelta : 0
      assert.ok(channel > 0, target)
      assert.equal(frame.properties['shape.size'], 0, target)
    }
  }
})
