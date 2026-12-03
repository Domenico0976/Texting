import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultCellGlobals, packCellFrames, resolveCellFrames, cellGlobalsFromControls, type CellOverride, type GlobalCellDefaults } from './cell-field.ts'
import { canonicalCellAudio } from './cell-audio.ts'
import { samplePackedCellField } from './field.ts'

// T120: bench contract. Per-cell R_i = diameter*force, cross 1-0.75*pinch,
// decay per-cell, G = mean(inner/0.5). Union SDF is the floor: the field only
// ADDS ink (F>0 -> min). Tangent contact counts as ink (F>=1 on d<=0).

const baseGlobals = (): GlobalCellDefaults => ({
  ...defaultCellGlobals(),
  roundness: 0,
  goopDiameter: 0,
  goopForce: 1,
  goopDecay: 0.35,
  bridgePinch: 0.65,
})

const packed = (
  overrides: Map<number, CellOverride>,
  coords = [{ x: 0, y: 0 }],
  globals = baseGlobals(),
  audio: Map<number, Partial<CellOverride>> = new Map(),
) => {
  const cells = resolveCellFrames({
    globals,
    overrides,
    audio: audio as Map<number, never>,
    cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })),
  })
  return packCellFrames(cells, 4)
}

const sample = (
  buffers: ReturnType<typeof packed>,
  x: number,
  y: number,
  extra: Partial<Parameters<typeof samplePackedCellField>[0]> = {},
) => samplePackedCellField({ x, y, cols: 4, rows: 4, packed: buffers, globals: baseGlobals(), ...extra })

const circleOverride = (extra: CellOverride = {}): CellOverride => ({ roundness: 1, ...extra })
const G = (extra: CellOverride = {}): CellOverride =>
  ({ roundness: 1, goopDiameter: 1, goopForce: 1, goopDecay: 0, bridgePinch: 0, innerRadius: 0.5, ...extra })

// --- primitive / opacity / continuity (unchanged seams) ---

test('an isolated square has exact literal distances and padding shrinks its packed primitive', () => {
  const coords = [{ x: 1, y: 1 }]
  const buffers = packed(new Map([[1, { padding: 0.1 }]]), coords)
  // T122h: the frame margin shifts every sample inward by the same similarity.
  assert.ok(Math.abs(sample(buffers, 1.5, 1.5).distance + 0.375) < 1e-6)
  assert.ok(Math.abs(sample(buffers, 1.9, 1.5).distance + 0.005) < 1e-6)
  assert.ok(Math.abs(sample(buffers, 2.0, 1.5).distance - 0.1) < 1e-6)
})

test('size, aspect and rotation keep the primitive inside its home quadrant', () => {
  const wide = packed(new Map([[1, { size: 1.4, aspect: 0.8 }]]))
  assert.ok(sample(wide, 0.95, 0.5).distance < -0.09)
  assert.ok(sample(wide, 1.1, 0.5).distance > 0.04)

  const rotated = packed(new Map([[1, { size: 1.4, aspect: 0.8, rotation: 90 }]]))
  assert.ok(sample(rotated, 0.5, 0.95).distance < -0.09)
  assert.ok(sample(rotated, 0.5, 1.1).distance > 0.04)
})

test('interior cells share the same silhouette (up to the frame similarity)', () => {
  const goop = { roundness: 1, goopDiameter: 0, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65 }
  const at = (cx: number, cy: number) => {
    const buffers = packed(new Map([[1, goop]]), [{ x: cx, y: cy }])
    return [sample(buffers, cx + 0.5, cy + 0.5).distance, sample(buffers, cx + 0.9, cy + 0.5).distance, sample(buffers, cx + 1.1, cy + 0.5).distance]
  }
  const a = at(1, 1), b = at(2, 2)
  assert.ok(Math.abs(a[0] - b[0]) < 1e-9, 'centres match')
  assert.ok(a[1] < 0 && b[1] < 0, 'both ink at the edge offset')
  assert.ok(a[2] > 0.1 && b[2] > 0.1, 'both empty outside')
})

test('the field is continuous across internal cell borders', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const goop = { roundness: 1, goopDiameter: 0.75, goopForce: 1, goopDecay: 0.35, bridgePinch: 0, innerRadius: 0.5 }
  const buffers = packed(new Map([[1, goop], [2, goop]]), coords)
  const eps = 1e-5
  for (const [x, y, axis] of [[1, 0.5, 'x'], [0.5, 1, 'y'], [0.2, 1, 'y'], [0.8, 1, 'y']] as const) {
    const a = sample(buffers, x - (axis === 'x' ? eps : 0), y - (axis === 'y' ? eps : 0), { goopHeight: 0 }).distance
    const b = sample(buffers, x + (axis === 'x' ? eps : 0), y + (axis === 'y' ? eps : 0), { goopHeight: 0 }).distance
    assert.ok(Math.abs(a - b) < 1e-3, `${axis} border jumped ${a} -> ${b}`)
  }
})

test('shared goop opacity is the weighted mean of its four cells', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }]
  const goop = { roundness: 1, goopDiameter: 0.75, goopForce: 1, goopDecay: 0.35, bridgePinch: 0 }
  const buffers = packed(new Map(coords.map((_, i) => [i + 1, { ...goop, opacity: 0.2 + i * 0.2 }])), coords)
  assert.ok(Math.abs(sample(buffers, 1, 1, { cols: 2, rows: 2, goopHeight: 0 }).opacity - 0.5) < 1e-6)
})

test('a zero-opacity cell does not contribute geometry or junctions', () => {
  const buffers = packed(new Map([[1, { opacity: 0 }], [2, { opacity: 1 }]]), [{ x: 0, y: 0 }, { x: 1, y: 0 }])
  assert.ok(Math.abs(sample(buffers, 0.5, 0.5).distance - 0.575) < 1e-6)
  assert.equal(sample(buffers, 0.5, 0.5).opacity, 1)
})

test('opacity belongs to the nearest primitive and empty cells stay empty', () => {
  const buffers = packed(new Map([[1, { opacity: 0.2 }], [2, { opacity: 0.8 }]]), [{ x: 0, y: 0 }, { x: 2, y: 2 }])
  assert.ok(Math.abs(sample(buffers, 0.5, 0.5).opacity - 0.2) < 1e-6)
  assert.ok(Math.abs(sample(buffers, 2.5, 2.5).opacity - 0.8) < 1e-6)
  assert.equal(sample(buffers, 3.5, 0.5).opacity, 0)
  assert.equal(sample(buffers, 3.5, 0.5).distance, 10)
})

test('T115 the ink never breathes: same primitive at goop 0 / 0.5 / 1', () => {
  const at = (diameter: number) => {
    const buffers = packed(new Map([[1, { roundness: 1, goopDiameter: diameter, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65 }]]), [{ x: 1, y: 1 }])
    return [sample(buffers, 1.5, 1.5).distance, sample(buffers, 1.9, 1.5).distance]
  }
  const d0 = at(0), d5 = at(0.5), d1 = at(1)
  assert.ok(Math.abs(d0[0] - d5[0]) < 1e-9 && Math.abs(d0[0] - d1[0]) < 1e-9, `center moved ${d0} ${d5} ${d1}`)
  assert.ok(Math.abs(d0[1] - d5[1]) < 1e-9 && Math.abs(d0[1] - d1[1]) < 1e-9, `edge moved ${d0} ${d5} ${d1}`)
})

test('cornerRadius owns the cell radius at full goop', () => {
  const coords = [{ x: 0, y: 0 }]
  const goop = { goopDiameter: 1, goopForce: 1, goopDecay: 0, bridgePinch: 0 }
  const round = packed(new Map([[1, { ...goop, roundness: 1 }]]), coords)
  const square = packed(new Map([[1, { ...goop, roundness: 0 }]]), coords)
  const extra = { goopHeight: 0 } as const
  assert.ok(sample(round, 0.95, 0.95, extra).distance > 0.05, 'high corner stays round')
  assert.ok(sample(square, 0.95, 0.95, extra).distance < -0.1, 'low corner fills the cell corner')
})

test('maximum goop never pushes the field outside the grid rectangle', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }]
  const strong = { roundness: 1, goopDiameter: 1, goopForce: 1, goopDecay: 0, bridgePinch: 0, innerRadius: 0.5 }
  const globals = { ...baseGlobals(), ...strong }
  const buffers = packed(new Map(coords.map((_, i) => [i + 1, strong])), coords, globals)
  for (const [x, y] of [[2, 0.5], [-0.01, 0.5], [0.5, 2], [0.5, -0.01], [2.01, 2.01]]) {
    assert.ok(sample(buffers, x, y, { cols: 2, rows: 2, globals, goopHeight: 0 }).distance >= -1e-6, `field escaped at ${x},${y}`)
  }
})

test('T122r the grid is the limit: border cells stay inside, tangent touches', () => {
  const coords = [0, 1, 2, 3, 4].map((y) => ({ x: 0, y }))
  const bar = { roundness: 1, goopDiameter: 1, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65, innerRadius: 0.5 }
  const buffers = packed(new Map(coords.map((_, i) => [i + 1, bar])), coords)
  const ex = { cols: 5, rows: 5, goopHeight: 0 } as const
  // T122h margin: the tangent leaves a daylight gap; the frame never cuts ink.
  assert.ok(sample(buffers, 0, 0.5, ex).distance > 0.05, 'margin gap at the tangent')
  assert.ok(sample(buffers, 0, 0.5, ex).distance < 0.15, 'gap stays tight')
  assert.ok(sample(buffers, 0, 1, ex).distance > 0.2, 'valley dips deeper')
  assert.ok(sample(buffers, -0.05, 1, ex).distance > 0.25, 'outside stays empty')
  assert.ok(sample(buffers, -0.5, 2.5, ex).distance > 0.4, 'far outside stays empty')
})

test('T122r oversized border cells are still contained by the frame', () => {
  const coords = [{ x: 0, y: 0 }]
  const big = { roundness: 1, size: 1.2, goopDiameter: 0, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65, innerRadius: 0.5 }
  const buffers = packed(new Map([[1, big]]), coords)
  const ex = { goopHeight: 0 } as const
  // Even inflated primitives never paint past the grid limit.
  assert.ok(sample(buffers, -0.05, 0.5, ex).distance > 0.04, 'nothing past the left frame')
  assert.ok(sample(buffers, 0.5, -0.05, ex).distance > 0.04, 'nothing past the bottom frame')
  assert.ok(sample(buffers, 0.5, 0.5, ex).distance < 0, 'inside stays ink')
})

test('T122r dotted border ring: every wing dies at the frame, both pinches', () => {
  const cols = 7, rows = 7
  const coords: { x: number; y: number }[] = []
  for (let x = 0; x < cols; x += 2) { coords.push({ x, y: 0 }, { x, y: rows - 1 }) }
  for (let y = 2; y < rows - 1; y += 2) { coords.push({ x: 0, y }, { x: cols - 1, y }) }
  for (const pinch of [0, 0.65]) {
    const dot = { roundness: 1, goopDiameter: 1, goopForce: 1, goopDecay: 0, bridgePinch: pinch, innerRadius: 0.5 }
    const globals = { ...baseGlobals(), ...dot }
    const cells = resolveCellFrames({
      globals, overrides: new Map(), audio: new Map(),
      cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })),
    })
    const buf = packCellFrames(cells, 8)
    const at = (x: number, y: number) =>
      samplePackedCellField({ x, y, cols, rows, packed: buf, globals, goopHeight: 0 }).distance
    // The margin gaps every border tangent; outside stays empty at any pinch.
    for (let t = 0; t <= 7; t += 0.1) {
      for (const off of [0.01, 0.05, 0.2]) {
        assert.ok(at(t, -off) > 0, `pinch ${pinch}: spill below (${t},${-off})`)
        assert.ok(at(t, rows + off) > 0, `pinch ${pinch}: spill above (${t},${rows + off})`)
        assert.ok(at(-off, t) > 0, `pinch ${pinch}: spill left (${-off},${t})`)
        assert.ok(at(cols + off, t) > 0, `pinch ${pinch}: spill right (${cols + off},${t})`)
      }
    }
    // T122h margin: tangent dots keep a daylight gap from the frame.
    assert.ok(at(2.5, 0) > 0.05 && at(2.5, 0) < 0.15, `pinch ${pinch}: bottom gap`)
    assert.ok(at(0, 2.5) > 0.05 && at(0, 2.5) < 0.15, `pinch ${pinch}: left gap`)
  }
})

// --- bench field: sides ---

test('goop 0 divides, goop 1 fuses the cardinal pair (margin gaps the tangent)', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const off = packed(new Map([[1, G({ goopDiameter: 0 })], [2, G({ goopDiameter: 0 })]]), coords)
  assert.ok(sample(off, 1, 0.5, { goopHeight: 0 }).distance < 0, 'union contact is ink')
  assert.ok(sample(off, 1, 0.85, { goopHeight: 0 }).distance > 0.03, 'no field ink beyond the silhouette')

  const on = packed(new Map([[1, G()], [2, G()]]), coords)
  assert.ok(sample(on, 1, 0.5, { goopHeight: 0 }).distance < 0)
  assert.ok(sample(on, 1, 0.45, { goopHeight: 0 }).distance < -0.2, 'fused off the tangent')
  assert.ok(sample(on, 1, 1.6, { goopHeight: 0 }).distance > 0.3, 'no halo far away')
})

test('innerRadius 0 mutes the side bridge even at full goop', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const buffers = packed(new Map([[1, G({ innerRadius: 0 })], [2, G({ innerRadius: 0 })]]), coords)
  // G=0: no fusion volume beyond the bare union (probed off-silhouette).
  assert.ok(sample(buffers, 1, 0.9, { goopHeight: 0 }).distance > 0.05)
})

test('T100 goop and force are the sole governors', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const noForce = packed(new Map([[1, G({ goopForce: 0 })], [2, G({ goopForce: 0 })]]), coords)
  assert.ok(sample(noForce, 1, 0.9, { goopHeight: 0 }).distance > 0.05, 'force 0 mutes')
})

// --- bench field: diagonals (no capsules, only the field) ---

test('T116 diagonals stay divided at low goop and fuse from ~0.9 (pinch 0)', () => {
  const globals = { ...baseGlobals(), roundness: 1 }
  const at = (diameter: number) => {
    const g = G({ goopDiameter: diameter })
    return packed(new Map([[1, g], [2, g]]), [{ x: 1, y: 1 }, { x: 2, y: 2 }], globals)
  }
  const extra = { goopHeight: 0, globals } as const
  assert.ok(sample(at(0.1), 2, 2, extra).distance > 0.1, 'low goop shows the bare corner')
  assert.ok(sample(at(0.3), 2, 2, extra).distance > 0.1)
  assert.ok(sample(at(0.9), 2, 2, extra).distance < 0, 'fuses near full')
  assert.ok(sample(at(1), 2, 2, extra).distance < 0)
})

test('T122r pinch governs border flats: threshold measured on adjacent dots', () => {
  const at = (pinch: number, x: number, y: number) => {
    const g = { roundness: 1, goopDiameter: 1, goopForce: 1, goopDecay: 0, bridgePinch: pinch, innerRadius: 0.5 }
    const coords = [{ x: 1, y: 6 }, { x: 2, y: 6 }]
    const globals = { ...baseGlobals(), ...g }
    const cells = resolveCellFrames({
      globals, overrides: new Map(), audio: new Map(),
      cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })),
    })
    const buf = packCellFrames(cells, 8)
    return samplePackedCellField({ x, y, cols: 7, rows: 7, packed: buf, globals, goopHeight: 0 }).distance
  }
  // T122h margin: tangency never touches — a daylight gap at every pinch.
  for (const pinch of [0, 0.5, 1]) {
    const g = at(pinch, 1.5, 7)
    assert.ok(g > 0.03 && g < 0.2, `pinch ${pinch}: tangent gap, got ${g}`)
  }
  // Low pinch fuses the valley onto the frame region (contained by the clip);
  // the margin keeps it off the line itself.
  assert.ok(Math.abs(at(0, 2, 7)) < 1e-6, 'pinch 0: valley reaches the frame band')
  assert.ok(at(0, 2, 5.9) < 0, 'pinch 0: inner valley fuses too')
  // From ~0.5 the valley dips on its own: individual arcs, daylight everywhere.
  assert.ok(at(0.5, 2, 7) > 0.15, 'pinch 0.5: outer valley dips')
  assert.ok(at(1, 2, 7) > 0.2, 'pinch 1: outer valley dips deep')
})

test('pinch and decay switch the diagonal off', () => {
  const globals = { ...baseGlobals(), roundness: 1 }
  const at = (extra: CellOverride) => {
    const g = G(extra)
    return packed(new Map([[1, g], [2, g]]), [{ x: 1, y: 1 }, { x: 2, y: 2 }], globals)
  }
  const ex = { goopHeight: 0, globals } as const
  assert.ok(sample(at({}), 2, 2, ex).distance < 0, 'baseline fuses')
  assert.ok(sample(at({ bridgePinch: 0.75 }), 2, 2, ex).distance > 0.1, 'pinch 0.75 divides')
  assert.ok(sample(at({ bridgePinch: 1 }), 2, 2, ex).distance > 0.1, 'pinch 1 divides')
  assert.ok(sample(at({ goopDecay: 1 }), 2, 2, ex).distance > 0, 'decay 1 divides')
})

// --- bench field: quad (no carved hole, gap noto) ---

test('the full quad fuses, goop 0 or inner 0 keeps it open', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }]
  const at = (extra: CellOverride) => {
    const g = G(extra)
    return packed(new Map(coords.map((_, i) => [i + 1, g])), coords)
  }
  const ex = { cols: 2, rows: 2, goopHeight: 0 } as const
  assert.ok(sample(at({ goopDiameter: 0 }), 1, 1, ex).distance > 0.1, 'goop 0 open')
  assert.ok(sample(at({ goopDiameter: 0.75 }), 1, 1, ex).distance < 0, 'mid fuses')
  assert.ok(sample(at({}), 1, 1, ex).distance < 0, 'full fuses (no carved void)')
  assert.ok(sample(at({ innerRadius: 0 }), 1, 1, ex).distance > 0.1, 'inner 0 open')
})

test('T117 Image8: a diameter-0 override isolates the red cell, no new flag', () => {
  const globals = { ...baseGlobals(), roundness: 1 }
  const blue = G()
  const red = G({ goopDiameter: 0 })
  const cells = resolveCellFrames({ globals, overrides: new Map(), audio: new Map(),
    cells: [{ id: 1, x: 0, y: 0, fill: 1 }, { id: 2, x: 1, y: 0, fill: 1 }] })
  const withPer = cells.map((c) => ({ ...c, ...(c.id === 1 ? blue : red) }))
  const buffers = packCellFrames(withPer, 4)
  const extra = { goopHeight: 0, globals } as const
  assert.ok(sample(buffers, 0.5, 0.5, extra).distance < -0.3, 'blue keeps its ink')
  // Red emits nothing beyond its own silhouette: same point, with and without
  // red emission, differs only by red's missing field volume.
  const redOff = sample(buffers, 1, 0.62, extra).distance
  assert.ok(redOff > -0.06 && redOff < -0.03, 'red-off point holds blue ink only')
  const redCells = cells.map((c) => ({ ...c, ...(c.id === 1 ? blue : G()) }))
  const redOn = packCellFrames(redCells, 4)
  assert.ok(sample(redOn, 1, 0.62, extra).distance < redOff - 0.2, 'red emission fuses the waist')
  assert.ok(sample(buffers, 2.2, 0.5, extra).distance > 0.15, 'nothing reaches far past red')
  assert.ok(sample(redOn, 2.2, 0.5, extra).distance > 0.15, 'red stays local even when on')
})

test('padding shrinks the side bridge with the cell', () => {
  const coords = [{ x: 1, y: 1 }, { x: 2, y: 1 }]
  const wide = G()
  const padded = G({ padding: 0.2 })
  const a = packed(new Map([[1, wide], [2, wide]]), coords)
  const b = packed(new Map([[1, padded], [2, padded]]), coords)
  const extra = { goopHeight: 0 } as const
  assert.ok(sample(a, 2, 1.05, extra).distance < 0, 'full cells bridge')
  assert.ok(sample(b, 2, 1.05, extra).distance > 0, 'padding stops the neck')
})

test('per-cell pinch moves the shared neck', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const full = G({ goopDiameter: 0.75 })
  const pinched = G({ goopDiameter: 0.75, bridgePinch: 0.9 })
  const a = packed(new Map([[1, full], [2, full]]), coords)
  const b = packed(new Map([[1, pinched], [2, pinched]]), coords)
  const fa = sample(a, 1, 0.75, { goopHeight: 0 }).distance
  const fb = sample(b, 1, 0.75, { goopHeight: 0 }).distance
  assert.ok(fb > fa + 0.01, `pinch narrows the throat: ${fa} vs ${fb}`)
})

// --- inspector + audio reach the field on every channel ---

test('inspector per-cell overrides reach the field on every channel', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const side = (ov: CellOverride) => packed(new Map([[1, G(ov)], [2, G(ov)]]), coords)
  // diameter: 0 divides, 1 fuses (off-silhouette probe, margin-aware)
  assert.ok(sample(side({ goopDiameter: 0 }), 1, 0.85, { goopHeight: 0 }).distance > 0.03)
  assert.ok(sample(side({}), 1, 0.45, { goopHeight: 0 }).distance < -0.2)
  // force: 0 divides even at full diameter
  assert.ok(sample(side({ goopForce: 0 }), 1, 0.85, { goopHeight: 0 }).distance > 0.03)
  // decay: 1 divides the diagonal, 0 fuses it (invariant corner point)
  const globals = { ...baseGlobals(), roundness: 1 }
  const diag = (ov: CellOverride) => {
    const g = G(ov)
    return packed(new Map([[1, g], [2, g]]), [{ x: 1, y: 1 }, { x: 2, y: 2 }], globals)
  }
  const ex = { goopHeight: 0, globals } as const
  assert.ok(sample(diag({}), 2, 2, ex).distance < 0)
  assert.ok(sample(diag({ goopDecay: 1 }), 2, 2, ex).distance > 0)
  assert.ok(sample(diag({ bridgePinch: 1 }), 2, 2, ex).distance > 0.1)
  // inner: 0 mutes the side waist
  assert.ok(sample(side({ innerRadius: 0 }), 1, 0.9, { goopHeight: 0 }).distance > 0.05)
  assert.ok(sample(side({ innerRadius: 0.5 }), 1, 0.9, { goopHeight: 0 }).distance < 0)
})

test('audio deltas reach the field on every channel', () => {
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  // diameter +1 fuses a divided pair (margin-aware probe)
  const divided = packed(new Map([[1, G({ goopDiameter: 0 })], [2, G({ goopDiameter: 0 })]]), coords)
  assert.ok(sample(divided, 1, 0.85, { goopHeight: 0 }).distance > 0.03)
  const fusedByAudio = packed(
    new Map([[1, G({ goopDiameter: 0 })], [2, G({ goopDiameter: 0 })]]), coords,
    baseGlobals(), new Map([[1, { goopDiameter: 1 }], [2, { goopDiameter: 1 }]]),
  )
  assert.ok(sample(fusedByAudio, 1, 0.45, { goopHeight: 0 }).distance < -0.2, 'audio diameter fuses')
  // force -1 mutes a fused pair
  const fused = packed(new Map([[1, G()], [2, G()]]), coords)
  assert.ok(sample(fused, 1, 0.45, { goopHeight: 0 }).distance < 0)
  const mutedByAudio = packed(new Map([[1, G()], [2, G()]]), coords,
    baseGlobals(), new Map([[1, { goopForce: -1 }], [2, { goopForce: -1 }]]))
  assert.ok(sample(mutedByAudio, 1, 0.85, { goopHeight: 0 }).distance > 0.03, 'audio force mutes')
  // pinch +1 divides the diagonal via audio
  const globals = { ...baseGlobals(), roundness: 1 }
  const diagCoords = [{ x: 1, y: 1 }, { x: 2, y: 2 }]
  const diagFused = packed(new Map([[1, G()], [2, G()]]), diagCoords, globals)
  assert.ok(sample(diagFused, 2, 2, { goopHeight: 0, globals }).distance < 0)
  const diagPinched = packed(new Map([[1, G()], [2, G()]]), diagCoords, globals,
    new Map([[1, { bridgePinch: 1 }], [2, { bridgePinch: 1 }]]))
  assert.ok(sample(diagPinched, 2, 2, { goopHeight: 0, globals }).distance > 0.1, 'audio pinch divides')
  // decay +1 divides the diagonal via audio
  const diagDecayed = packed(new Map([[1, G()], [2, G()]]), diagCoords, globals,
    new Map([[1, { goopDecay: 1 }], [2, { goopDecay: 1 }]]))
  assert.ok(sample(diagDecayed, 2, 2, { goopHeight: 0, globals }).distance > 0, 'audio decay divides')
  // inner -0.5 mutes the side waist via audio
  const innerMuted = packed(new Map([[1, G()], [2, G()]]), coords,
    baseGlobals(), new Map([[1, { innerRadius: -0.5 }], [2, { innerRadius: -0.5 }]]))
  assert.ok(sample(innerMuted, 1, 0.85, { goopHeight: 0 }).distance > 0.03, 'audio inner mutes')
})

test('Shape globals flow into the field through resolve (inspector base path)', () => {
  const globals = cellGlobalsFromControls({
    cornerRadius: 1, innerCorners: true, innerRadius: 1, padding: 0,
    goop: 1, goopProfile: 0, goopStrength: 1, goopDecay: 0,
  })
  assert.equal(globals.goopDiameter, 1)
  assert.equal(globals.goopForce, 1)
  const coords = [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  const cells = resolveCellFrames({ globals, overrides: new Map(), audio: new Map(),
    cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })) })
  const buffers = packCellFrames(cells, 4)
  assert.ok(sample(buffers, 1, 0.45, { goopHeight: 0, globals }).distance < -0.2, 'Shape goop fuses')
  const quiet = cellGlobalsFromControls({
    cornerRadius: 1, innerCorners: true, innerRadius: 1, padding: 0,
    goop: 0, goopProfile: 0, goopStrength: 1, goopDecay: 0,
  })
  const cells0 = resolveCellFrames({ globals: quiet, overrides: new Map(), audio: new Map(),
    cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })) })
  const buffers0 = packCellFrames(cells0, 4)
  assert.ok(sample(buffers0, 1, 0.85, { goopHeight: 0, globals: quiet }).distance > 0.03, 'Shape goop 0 divides')
})

test('canonical audio signs keep every goop channel live', () => {
  const delta = canonicalCellAudio({
    scaleDelta: 0, rotationDelta: 0, alphaDelta: 0, radiusDelta: 0,
    innerRadiusDelta: 0.2, paddingDelta: 0, active: true,
    roundnessDelta: 0, aspectDelta: 0,
    goopDiameterDelta: 0.3, goopForceDelta: 0.4, goopDecayDelta: 0.1, bridgePinchDelta: 0.2,
  })
  assert.equal(delta.goopDiameter, 0.3)
  assert.equal(delta.goopForce, 0.4)
  assert.equal(delta.goopDecay, 0.1)
  assert.equal(delta.bridgePinch, 0.2)
  assert.equal(delta.innerRadius, -0.2)
})
