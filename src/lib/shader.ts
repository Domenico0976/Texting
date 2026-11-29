// shader.ts - quoin: a modular grid of cells on grainy paper. Filled cells fuse into a rounded letterform:
// exposed corners get a convex quarter circle, empty cells wedged between two filled neighbours get the
// matching concave fillet, and two cells that only touch diagonally join through an hourglass neck
// (square corners at the shared point, fillets on both empty sides), so blocks read as one smooth glyph.
// Empty cells carry an inscribed circle.
// The signed distance is exact for every 2x2 junction and continuous across cell and quadrant
// boundaries, so antialiasing, glow and shadow never show a seam.
// The cell state is a 64x64 RGBA8 DataTexture written from the React side (R fill, G hover, B flash).
// Everything tunable reads a uniform from U; nothing is a bare number the owner might want to move.
import * as THREE from 'three/webgpu'
import {
  Fn, If, uniform, float, vec2, vec3, vec4, uv, screenSize, screenCoordinate, texture, mx_noise_float,
  mix, clamp, smoothstep, pow, abs, length, exp, dot, cross, sin, cos, fract, floor, mod, step, min, max, luminance,
} from 'three/tsl'
import { EMPTY_PROPENSITY } from './goop'

// The grid texture is fixed at GRID_MAX x GRID_MAX texels: columns and rows can never exceed it (4096
// cells, 16 KiB). A bigger grid would need a bigger texture and the React loop that eases every cell.
export const GRID_MAX = 64

export const makeUniforms = (tex: THREE.DataTexture, heightTex?: THREE.DataTexture, goopTex?: THREE.DataTexture, cellModTex?: THREE.DataTexture, cellShapeTex?: THREE.DataTexture) => ({
  time: uniform(0), px: uniform(1),
  // grid
  cols: uniform(5), rows: uniform(5), outsideFill: uniform(0), outsideWrap: uniform(0),
  // corners (radii already in cell units, 0..0.5)
  cornerRadius: uniform(0.5), innerRadius: uniform(0.5), padding: uniform(0),
  // lines
  gridOn: uniform(1), gridWidth: uniform(1.2), borderOn: uniform(1), borderWidth: uniform(1.6),
  lineColor: uniform(new THREE.Color('#202020')), lineOpacity: uniform(0.9), gridOverInk: uniform(1),
  // circles
  circles: uniform(1), circleStroke: uniform(1.8), circleScale: uniform(1), circleFill: uniform(0),
  circleFillColor: uniform(new THREE.Color('#ffffff')), circleInFilled: uniform(0),
  // look
  ink: uniform(new THREE.Color('#202020')), paper: uniform(new THREE.Color('#e8e5e8')),
  grain: uniform(0.35), grainScale: uniform(1.5), grainFine: uniform(0.15), inkGrain: uniform(0.08), grainTime: uniform(0),
  // effect
  effectColor: uniform(new THREE.Color('#000000')), shadowAmt: uniform(0), glowAmt: uniform(0), effectSize: uniform(24),
  shadowOffset: uniform(new THREE.Vector2(6, -6)),
  // pointer
  hover: uniform(0.5), hoverColor: uniform(new THREE.Color('#ff5a3c')), flash: uniform(0.6),
  // shading
  brightness: uniform(1), contrast: uniform(1), gamma: uniform(1), saturation: uniform(1), hueShift: uniform(0),
  // film
  vignette: uniform(0.15), vignetteRadius: uniform(0.4), filmGrain: uniform(0.02), dither: uniform(1),
  // frame
  framePadding: uniform(0.06), offset: uniform(new THREE.Vector2(0, 0)), zoom: uniform(1), aa: uniform(0.8),
  // selected-cell audio reactivity
  selectedCell: uniform(new THREE.Vector2(-1, -1)), selectedOn: uniform(0), selectedScale: uniform(1), shapeOn: uniform(0), audioAmt: uniform(0), grainAmt: uniform(0), shapeAmt: uniform(0), bandAmt: uniform(0), roamSeed: uniform(0), roamPhase: uniform(0), shapePhase: uniform(0), ringOn: uniform(0), radiusCells: uniform(1.5),
  // scatter: how much the per-cell hash is allowed to break the smooth bell (0 = a clean radius)
  scatter: uniform(0.4),
  // T27: modulated cells. off/scale/rot act on the ink inside the cell (not on the grid); alpha is the
  // fade; on gates the whole pass. 1 in the mask = the cell belongs to a modulated group. wrap is per
  // axis: only the offset with edge `loop` reads the far side (T42).
  cellOn: uniform(0), cellOff: uniform(new THREE.Vector2(0, 0)), cellScale: uniform(1), cellRot: uniform(0), cellAlpha: uniform(1), cellRadius: uniform(0.5), cellInnerRadius: uniform(0.5), cellWrap: uniform(new THREE.Vector2(0, 0)), cellScope: uniform(0), cellPadding: uniform(0), cellDataOn: uniform(0),
  // shape SDF: global defaults plus the per-cell field (R goop, G profile, B union strength)
  goop: uniform(0), goopHeight: uniform(0.6), goopProfile: uniform(0.65), goopStrength: uniform(1),
  // T51: lateral profile (0 linear, 1 wave, 2 steps, 3 arc) and asymmetric join ramps
  goopProfileMode: uniform(0), joinAttack: uniform(1), joinRelease: uniform(1),
  // debug
  showField: uniform(0), showCells: uniform(0),
  // cellMask removed: the A channel of the grid marks the picked cells (T27)
  // the cell grid
  grid: texture(tex),
  // shape SDF heightmap: a smooth field that varies the goop's joint width per pixel
  heightTex: texture(heightTex ?? tex),
  // per-cell goop: R value, G junction profile, B union strength
  goopField: texture(goopTex ?? tex),
  // T82: per-cell preset transforms and shape parameters, sampled only while the cell pass is active.
  cellMods: texture(cellModTex ?? tex),
  cellShape: texture(cellShapeTex ?? tex),
})
export type Uniforms = ReturnType<typeof makeUniforms>

const hueRotate = (c: any, a: any) => {
  const k = vec3(0.57735)
  const ca = cos(a), sa = sin(a)
  return c.mul(ca).add(cross(k, c).mul(sa)).add(k.mul(dot(k, c)).mul(float(1).sub(ca)))
}

export const buildPicture = (U: Uniforms) => {
  // one cell: vec4(fill, hover, flash, inside). Outside the grid: empty, filled or wrapped (params).
  const cellAtWrap = Fn(([ij, wrap]: any[]) => {
    const g = vec2(U.cols, U.rows)
    const c: any = mix(ij, mod(ij, g), wrap)
    const inside = step(0, c.x).mul(step(c.x, g.x.sub(0.5))).mul(step(0, c.y)).mul(step(c.y, g.y.sub(0.5)))
    const t = U.grid.sample(c.add(0.5).div(GRID_MAX))
    const v = mix(U.outsideFill, t.r, inside)
    return vec4(v, t.g.mul(inside), t.b.mul(inside), t.a)
  })
  const cellAt = (ij: any) => cellAtWrap(ij, U.outsideWrap)
  // Per-cell goop field. Outside the active grid it falls back to the global controls, so every
  // variant and every outside mode share one contract.
  const goopAtWrap = Fn(([ij, wrap]: any[]) => {
    const g = vec2(U.cols, U.rows)
    const c: any = mix(ij, mod(ij, g), wrap)
    const inside = step(0, c.x).mul(step(c.x, g.x.sub(0.5))).mul(step(0, c.y)).mul(step(c.y, g.y.sub(0.5)))
    const t = U.goopField.sample(c.add(0.5).div(GRID_MAX))
    const fallback = vec3(U.goop, U.goopProfile, U.goopStrength)
    return vec4(mix(fallback, t.rgb, inside), inside)
  })

  // signed distance to the ink in cell units (negative inside), from the cell's 3x3 neighbourhood.
  // Returns vec2(distance, fillet): fillet is 1 in a quadrant of an empty cell that carries a concave
  // fillet (both orthogonal neighbours filled), where the inscribed ring must yield to the ink edge.
  const big = float(10)
  // the classic iq rounded box: p = |local| - halfSize + r
  const rboxP = (p: any, r: any) => length(max(p, 0)).add(min(max(p.x, p.y), 0)).sub(r)
  // distance from pt to the unit box centred at ctr, corners rounded by r (all in cell units)
  const boxD = (pt: any, ctr: any, r: any) => rboxP(abs(pt.sub(ctr)).sub(0.5).add(r), r)

  const sdfCore = (c: any, R: any, Ri: any, wrap: any, pad: any): any => {
    const ij = floor(c)
    const q = c.sub(ij).sub(0.5)
    // the pass can wrap the neighbourhood (loop) so the joints survive the seam, without changing the
    // cell data: the same texels are read modulo the grid
    const at = (cell: any) => cellAtWrap(cell, wrap)
    // T50: sample the 3x3 neighbourhood once. The goop junction used to read the same two textures
    // repeatedly (up to 30 samples per pixel); caching them is the biggest win on a full frame.
    const cell9: any[] = [], goop9: any[] = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cell = ij.add(vec2(dx, dy))
      cell9.push(at(cell))
      goop9.push(goopAtWrap(cell, wrap))
    }
    const n9 = (dx: number, dy: number) => (dy + 1) * 3 + dx + 1
    const C = cell9[n9(0, 0)].r
    const F = (dx: number, dy: number) => step(0.5, cell9[n9(dx, dy)].r)
    const gAt = (dx: number, dy: number) => goop9[n9(dx, dy)]
    const L = F(-1, 0), Rt = F(1, 0), T = F(0, 1), B = F(0, -1)
    const TL = F(-1, 1), TR = F(1, 1), BL = F(-1, -1), BR = F(1, -1)
    const not = (x: any) => float(1).sub(x)
    const sxp = step(0, q.x), syp = step(0, q.y)
    const aq: any = abs(q)

    // ---- filled cell: the pixel's quadrant and its three neighbours (H beside, V above/below, D diagonal)
    // decide the local shape. Every case is the exact distance to the exposed ink boundary.
    const H = mix(L, Rt, sxp), V = mix(B, T, syp)
    const D = mix(mix(BL, TL, syp), mix(BR, TR, syp), sxp)
    const hBox = boxD(aq, vec2(1, 0), Ri).negate()          // the empty side cell's paper, filleted at the corner
    const vBox = boxD(aq, vec2(0, 1), Ri).negate()
    const dBox = boxD(aq, vec2(1, 1), Ri).negate()          // the empty diagonal's paper (inside corner)
    const dCorner = rboxP(aq.sub(0.5).add(R), R)            // free corner: convex rounding
    const dNeck = max(hBox, vBox)                            // diagonal-only neighbour: square corner, fillets both sides
    const dNone = mix(dCorner, dNeck, D)                     // H empty, V empty
    const dEdgeX = mix(aq.x.sub(0.5), hBox, D)               // H empty, V filled: straight edge, or H's fillet
    const dEdgeY = mix(aq.y.sub(0.5), vBox, D)               // V empty, H filled
    const dHV = mix(dBox, float(-1), D)                      // both filled: inside corner or interior
    const dFilledExact = mix(mix(dNone, dEdgeX, V), mix(dEdgeY, dHV, V), H)
    // T47: goop is a per-cell value. A junction is owned by the filled cells around it: the lowest
    // goop and union strength win, while the strongest side profile shapes the diamond. The heightmap
    // still varies the bridge per pixel, and padding can only win where the shared goop is weak.
    const G0 = gAt(0, 0)
    const hm = U.heightTex.sample(clamp(c.div(vec2(U.cols, U.rows)), vec2(0.001), vec2(0.999))).r
    const hmap = mix(float(1), hm.mul(1.6).add(0.2), U.goopHeight)
    const junction = (dx: number, dy: number) => {
      const entries: any[] = [{ g: G0, filled: C }, { g: gAt(dx, dy), filled: F(dx, dy) }]
      if (dx !== 0 && dy !== 0) {
        entries.push({ g: gAt(dx, 0), filled: F(dx, 0) })
        entries.push({ g: gAt(0, dy), filled: F(0, dy) })
      }
      let shared: any = float(1), profile: any = float(0), strength: any = float(1), count: any = float(0)
      for (const entry of entries) {
        shared = min(shared, mix(float(1), entry.g.r, entry.filled))
        profile = max(profile, mix(float(0), entry.g.g, entry.filled))
        strength = min(strength, mix(float(1), entry.g.b, entry.filled))
        count = count.add(entry.filled)
      }
      // T53: the propensity is read from the arrival grid, so a cell that moves in data (T48)
      // carries its connection. A diagonal needs both orthogonal neighbours to count as joined.
      const connected = dx !== 0 && dy !== 0 ? F(dx, 0).mul(F(0, dy)) : F(dx, dy)
      const propensity = mix(float(EMPTY_PROPENSITY), float(1), connected)
      return vec4(shared.mul(propensity), profile, strength.mul(propensity), count)
    }
    // T58: goop is an ink-space field, not a cell property. The grid only says which cells carry
    // ink; the bridge is built from the ink radius (padding/scale aware), so it cannot create a mesh
    // outside the ink or detach from it.
    const inkR = clamp(float(0.5).sub(pad), 0.05, 0.6)
    const inkRound = clamp(R.mul(inkR).mul(2), 0, inkR)
    const inkBox = (pt: any, ctr: any, rr: any) => rboxP(abs(pt.sub(ctr)).sub(inkR).add(rr), rr)
    const inkCell = (dx: number, dy: number) => mix(big, inkBox(q, vec2(dx, dy), inkRound), F(dx, dy))
    const smin2 = (a: any, b: any, j: any) => {
      // T55: entering the bridge is the attack, leaving it is the release. 1/1 keeps T54 exactly.
      const ramp = mix(U.joinRelease, U.joinAttack, step(a, b))
      // T58: the k follows the gap between two padded inks (2 * padding), so the bridge connects
      // without inflating the exposed sides.
      const gk = max(pow(j.x, 0.5).mul(j.z).mul(mix(float(1), hmap, 0.1)).mul(float(0.25).add(abs(pad).mul(4))).mul(ramp), 1e-4)
      const h = max(gk.sub(abs(a.sub(b))), 0).div(gk)
      // T54: four lateral profiles of the metaball bridge over the same smooth-union bound.
      // `linear` keeps the T53 quadratic ramp exactly; the others reshape only h.
      const linear = h.mul(h)
      const wave = linear.mul(float(0.75).add(cos(h.mul(12.56637)).mul(0.25)))
      const stair = floor(h.mul(4)).div(4)
      const stepped = stair.mul(stair)
      const arc = pow(max(float(2).mul(h).sub(linear), 0), 0.5)
      const m = U.goopProfileMode
      let shaped: any = linear
      shaped = mix(shaped, wave, step(0.5, m).mul(step(m, 1.5)))
      shaped = mix(shaped, stepped, step(1.5, m).mul(step(m, 2.5)))
      shaped = mix(shaped, arc, step(2.5, m))
      return min(a, b).sub(shaped.mul(gk).mul(0.25))
    }
    const neighbours = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
    // T59: the goop field is clipped to the ink corridor: each filled cell plus a capsule toward
    // every filled orthogonal neighbour. Bridges live inside that corridor; nothing protrudes into
    // an empty quadrant at maximum padding.
    let dCorridor: any = inkCell(0, 0)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const axis = vec2(dx, dy)
      const t = clamp(dot(q, axis).div(2), 0, 1)
      const capsule = length(q.sub(axis.mul(t))).sub(inkR)
      dCorridor = min(dCorridor, mix(big, capsule, F(dx, dy)))
    }
    let dGoop: any = inkCell(0, 0)
    for (const [dx, dy] of neighbours) dGoop = smin2(dGoop, inkCell(dx, dy), junction(dx, dy))
    dGoop = max(dGoop, dCorridor)
    // T58: the vertex diamond is bounded by the ink radius, so it closes cluster holes without
    // leaving a drop that hangs into an empty quadrant. It needs at least three filled cells.
    let dDiamond: any = big
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const j = junction(sx, sy)
      const v: any = abs(q.sub(vec2(sx * 0.5, sy * 0.5)))
      const radius = pow(j.x, 0.5).mul(j.z).mul(inkR).mul(0.25)
      const diamond = v.x.add(v.y).sub(radius).mul(0.70710678)
      const arc = clamp(U.innerRadius, 0, 0.5).mul(inkR).mul(0.48)
      const square = rboxP(v.sub(radius).add(arc), arc)
      const shape = mix(diamond, square, j.y)
      const d = shape.add(pad.mul(float(1).sub(j.x.mul(j.z))))
      dDiamond = min(dDiamond, mix(big, d, step(2.5, j.w)))
    }
    // T58: the goop field is additive and weighted by goop; at 0 it is exactly the plain ink.
    const goopW = pow(G0.r, 0.5)
    const dFilledPad = mix(dFilledExact.add(pad), min(min(dFilledExact.add(pad), dGoop), dDiamond), goopW)
    // a cell still filling grows from the inscribed disc out to its full shape (the disc is always inside it)
    const grow = clamp(C.sub(0.5).mul(2), 0, 1)
    const dFilledTPad = max(dFilledPad, length(q).sub(mix(0.5, 1.0, grow)).add(pad))

    // ---- empty cell: the nearest of every neighbour's ink. A neighbour's corner toward this cell is
    // rounded only when the two cells beside that corner are empty too; otherwise it is square and flush.
    const rr = (a: any, b: any) => R.mul(not(a)).mul(not(b))
    const pR = mix(big, boxD(q, vec2(1, 0), mix(rr(BR, B), rr(TR, T), syp)), Rt)
    const pL = mix(big, boxD(q, vec2(-1, 0), mix(rr(BL, B), rr(TL, T), syp)), L)
    const pT = mix(big, boxD(q, vec2(0, 1), mix(rr(TL, L), rr(TR, Rt), sxp)), T)
    const pB = mix(big, boxD(q, vec2(0, -1), mix(rr(BL, L), rr(BR, Rt), sxp)), B)
    const pTR = mix(big, boxD(q, vec2(1, 1), rr(Rt, T)), TR)
    const pTL = mix(big, boxD(q, vec2(-1, 1), rr(L, T)), TL)
    const pBR = mix(big, boxD(q, vec2(1, -1), rr(Rt, B)), BR)
    const pBL = mix(big, boxD(q, vec2(-1, -1), rr(L, B)), BL)
    // the concave fillet between two filled orthogonal neighbours: ink outside the paper's rounded corner
    const c0 = float(0.5).sub(Ri)
    const wedge = (sx: number, sy: number, gate: any) => {
      const l = q.mul(vec2(sx, sy)).sub(c0)
      return mix(big, Ri.sub(length(l)), gate.mul(step(0, l.x)).mul(step(0, l.y)))
    }
    const wTR = wedge(1, 1, Rt.mul(T)), wTL = wedge(-1, 1, L.mul(T)), wBR = wedge(1, -1, Rt.mul(B)), wBL = wedge(-1, -1, L.mul(B))
    // the growing dot of a cell in transition
    const dDot = mix(big, length(q).sub(C), step(0.001, C))
    const dEmpty = min(
      min(min(min(pR, pL), min(pT, pB)), min(min(pTR, pTL), min(pBR, pBL))),
      min(min(min(wTR, wTL), min(wBR, wBL)), dDot),
    )
    const fillet = mix(mix(L.mul(B), L.mul(T), syp), mix(Rt.mul(B), Rt.mul(T), syp), sxp)
    // Goop can spill into an empty cell when a filled neighbour declares it. This closes diagonal
    // holes and lets the diamond belong to the junction rather than to one clipped cell.
    let nearGoop: any = float(0)
    for (const [dx, dy] of neighbours) nearGoop = max(nearGoop, gAt(dx, dy).r.mul(F(dx, dy)))
    const dEmptyGoop = mix(dEmpty.add(pad), min(dEmpty.add(pad), min(dGoop, dDiamond)), nearGoop)
    return vec2(mix(dEmptyGoop, dFilledTPad, step(0.5, C)), fillet)
  }
  // the ink shape at a position; R is the convex corner radius of the filled cell. The base pass uses
  // the global radius, the moved-cell pass uses the cell's own (base + modulation).
  const sdf = Fn(([c]: any[]) => sdfCore(c, U.cornerRadius, U.innerRadius, U.outsideWrap, U.padding))
  const sdfR = Fn(([c, r, ri, wrap, pad]: any[]) => sdfCore(c, r, ri, wrap, pad))

  return Fn(() => {
    const S = screenSize
    const pPx = uv().mul(S)
    const short = min(S.x, S.y)
    const padPx = U.framePadding.mul(short)
    const cellPx = min(S.x.sub(padPx.mul(2)).div(U.cols), S.y.sub(padPx.mul(2)).div(U.rows)).mul(U.zoom).max(1)
    const gridPx = vec2(U.cols, U.rows).mul(cellPx)
    const origin = S.sub(gridPx).mul(0.5).add(U.offset.mul(short))
    const cu = pPx.sub(origin).div(cellPx)          // unwarped: the grid before the manipulation
    // Kinetic grid: a cell changes size and the rest of its row/column absorbs the difference, so
    // lines stay straight and the grid keeps its exact extent. WHICH cells are touched is a radius:
    // the nearest selected quadrant is read from the selection channel of the cell texture and the
    // radius grows with the audio level (high = more cells compensate, low = fewer).
    const ixc = floor(cu.x), iyc = floor(cu.y)
    const recalc = (x: any, i: any, s: any, f: any): any => {
      const before = x.mul(f)
      const inside = i.mul(f).add(x.sub(i).mul(s))
      const after = i.mul(f).add(s).add(x.sub(i).sub(1).mul(f))
      return mix(mix(before, inside, step(i, x)), after, step(i.add(1), x))
    }
    // Kinetic grid: per-cell sizes with a cumulative map. Every quadrant has its own width and
    // height, the sizes always sum to the grid extent (compensation built in), and the SDF gets
    // (index + u) from the cumulative, so the lines really move and junctions stay unique.
    const sSel = clamp(U.selectedScale, 0.25, 1.6)
    const level = clamp(U.audioAmt, -1, 1)   // signed amount: positive shrinks, negative grows, 0 silence
    // effect radius: computed on the CPU (radiusCells) so the global scatter cap is one number
    const dSel = vec2(cu.x.sub(U.selectedCell.x.add(0.5)), cu.y.sub(U.selectedCell.y.add(0.5)))
    const radCells = max(U.radiusCells, 0.25)
    const sigma = radCells.mul(0.5)
    const hit = float(0).toVar()
    If(U.selectedOn.greaterThan(0.001), () => {
      hit.assign(U.selectedOn.mul(exp(dSel.x.mul(dSel.x).add(dSel.y.mul(dSel.y)).div(sigma.mul(sigma).mul(-2.0)))))
    })
    const cellAmt = (d: any): any => U.selectedOn.mul(level).mul(exp(d.mul(d).div(sigma.mul(sigma).mul(-2.0))))
    // roaming: slow seeded drift, per quadrant, always scaled by the audio level.
    // The phase is integrated on the CPU (roamPhase) and not `time * speed`: multiplying an
    // absolute time by a rate that changes makes the phase jump, and the grid snapped whenever
    // the band moved or the audio paused.
    const hashk = (k: any): any => fract(sin(float(k).add(U.roamSeed).mul(12.9898)).mul(43758.5453))
    const roam = (k: any): any => float(0.4).add(float(0.6).mul(sin(U.roamPhase.add(hashk(k).mul(6.2831))).mul(0.5).add(0.5)))
    const shapeAmtAt = (k: any): any => U.shapeAmt.mul(sin(float(k).mul(2.1).add(U.shapePhase).add(hashk(k).mul(2.0))).mul(0.5).add(0.5).mul(0.7).add(0.15)).mul(roam(k))
    const amtCol = (k: any): any => { const c0 = cellAmt(float(k).sub(U.selectedCell.x)).mul(roam(k)); return c0.add(shapeAmtAt(k).mul(float(1).sub(c0))) }
    const amtRow = (k: any): any => { const c0 = cellAmt(float(k).sub(U.selectedCell.y)).mul(roam(float(k).add(11.7))); return c0.add(shapeAmtAt(float(k).add(7.3)).mul(float(1).sub(c0))) }
    // Per-cell scatter: a seeded hash breaks the smooth bell, so the band reads as grains instead of
    // a clean disc. It multiplies the amount, never adds to it: the rest value of the warp is 0, and
    // 0 * anything is still 0, so silence stays flat whatever the scatter. Deterministic in roamSeed:
    // the same seed draws the same pattern on every reload, and Seed re-rolls it.
    const jit = (k: any, salt: any): any => {
      const h = fract(sin(float(k).add(salt).add(U.roamSeed.mul(13.7)).mul(12.9898)).mul(43758.5453))
      return float(1).add(U.scatter.mul(h.sub(0.5)))
    }
    const mapAxis = (x: any, n: any, amtAt: any, salt: any): any => {
      const A: any[] = []
      for (let k = 0; k < 16; k++) A.push(amtAt(k).mul(jit(k, salt)))   // evaluate each cell once
      let sum: any = float(0), amin: any = float(1), amax: any = float(0)
      for (let k = 0; k < 16; k++) {
        const gk = step(float(k), n.sub(1))
        const a = A[k]
        sum = sum.add(a.mul(gk))
        amin = min(amin, mix(float(1), a, gk))
        amax = max(amax, mix(float(1), a, gk))
      }
      const mean = sum.div(n.max(1))
      const dev = max(amax.sub(mean), mean.sub(amin)).max(0.001)
      const gain = min(float(2.6), float(0.8).div(dev))
      let P: any = float(0), idx: any = float(0), u: any = float(0)
      for (let k = 0; k < 16; k++) {
        const a2 = A[k].mul(step(float(k), n.sub(1)))
        const w = float(1).add(gain.mul(mean.sub(a2)))
        const inCell = step(P, x).mul(float(1).sub(step(P.add(w), x))).mul(step(float(k), n.sub(1)))
        idx = mix(idx, float(k), inCell)
        u = mix(u, x.sub(P).div(w), inCell)
        P = P.add(w)
      }
      return idx.add(clamp(u, 0, 0.999))
    }
    // T50: at rest the kinetic field is exactly the identity. Skip the 16-step maps and their
    // sin/hash work unless a warp amount is actually present; this is the idle frame's biggest cost.
    const c = vec2(cu).toVar()
    If(abs(U.shapeAmt).add(abs(U.audioAmt)).add(U.scatter).greaterThan(0.0001), () => {
      c.assign(vec2(mapAxis(cu.x, U.cols, amtCol, 0.0), mapAxis(cu.y, U.rows, amtRow, 37.3)))
    })
    const ij = floor(c)
    const f0 = c.sub(ij)
    // Per-cell wobble of the intra-cell coordinate. The hash is per cell (two independent draws, one
    // per axis) and the displacement is a sine of the local coordinate: zero on the cell border, max
    // in the middle. So the borders stay put, the interior shifts, and nothing can cross into the
    // neighbour cell (no tearing). Amplitude is gated by |amount| * scatter: at silence the grid is
    // exactly as before, whatever the seed.
    const cellHash = (salt: any): any => fract(sin(ij.x.mul(12.9898).add(ij.y.mul(78.233)).add(salt).add(U.roamSeed.mul(13.7))).mul(43758.5453))
    const f = f0.toVar()
    If(U.scatter.mul(abs(U.grainAmt)).greaterThan(0.00001), () => {
      const wobble = vec2(cellHash(0.0), cellHash(19.3)).sub(0.5).mul(2.0)
      const wobAmp = U.scatter.mul(abs(U.grainAmt)).mul(0.12)
      f.assign(f0.add(wobble.mul(sin(f0.mul(3.14159265))).mul(wobAmp)))
    })
    const c2 = ij.add(f)
    const q = f.sub(0.5)
    const self = cellAt(ij)
    // Sample preset textures outside the dynamic cell pass so WebGPU binds them. Row movement lives
    // in grid data, therefore home === ij whenever cellDataOn is 1.
    const selfMod = U.cellMods.sample(ij.add(0.5).div(GRID_MAX))
    const selfShape = U.cellShape.sample(ij.add(0.5).div(GRID_MAX))
    const Cf = step(0.5, self.r)
    const selected = max(step(abs(ij.x.sub(U.selectedCell.x)), 0.1).mul(step(abs(ij.y.sub(U.selectedCell.y)), 0.1)).mul(U.selectedOn), step(0.5, self.a))
    const half = vec2(U.cols, U.rows).mul(0.5)
    const rectD = max(abs(cu.sub(half)).sub(half).x, abs(cu.sub(half)).sub(half).y).mul(cellPx)   // px, + outside
    const aaPx = U.aa.mul(U.px)
    const aaC = aaPx.div(cellPx)
    const rectMask = float(1).sub(smoothstep(aaPx.negate(), aaPx, rectD))
    const emptyMask = float(1).sub(Cf).mul(rectMask)

    const field = sdf(c2)
    const d = field.x, fillet = field.y
    // Print grain, per cell: the same seeded hash of the cell index moves the ink edge in or out and
    // darkens or thins the ink. It is an ink property, not a geometry one, so it cannot tear or
    // collapse a stroke; it reads as cells printed at different pressure. Gated by scatter * |amount|:
    // at silence both are 0 and the cell prints exactly as before.
    const cellTone = cellHash(41.7).sub(0.5)
    const cellEdge = cellHash(63.1).sub(0.5)
    const printGrain = U.scatter.mul(abs(U.grainAmt))
    // T27: is this cell part of a modulated group? The A channel of the cell texture already marks the
    // picked cells (it draws their frame), so the group has one source of truth and no second upload:
    // the home ink of a moving cell is removed before it is drawn again at its destination.
    const dataMask = max(step(0.5, selfMod.a), step(0.5, selfShape.a))
    const selHome = U.cellOn.mul(mix(mix(step(0.5, self.a), dataMask, U.cellDataOn), Cf, U.cellScope))
    const inkMask = float(1).sub(smoothstep(aaC.negate(), aaC, d.sub(cellEdge.mul(0.2).mul(printGrain)))).mul(rectMask).mul(float(1).sub(selHome))

    // paper: soft mottling (two octaves of noise) plus fine grain; ink gets a faint speckle
    const pN = pPx.div(short).mul(U.grainScale).mul(6)
    const mottle = mx_noise_float(vec3(pN, U.grainTime)).mul(0.6).add(mx_noise_float(vec3(pN.mul(2.7).add(3.1), U.grainTime.mul(1.3))).mul(0.4))
    const seed = screenCoordinate.xy.add(fract(U.grainTime).mul(61.7))
    const fine = fract(sin(dot(seed, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5)
    const paper = U.paper.mul(float(1).add(mottle.mul(U.grain).mul(0.12)).add(fine.mul(U.grainFine).mul(0.25)))
    const col = paper.toVar()

    // inscribed circle in empty cells: optional fill, then the ring (drawn after the ink)
    const circ = length(q).sub(U.circleScale.mul(0.5))
    const strokeHalf = U.circleStroke.mul(U.px).div(cellPx).mul(0.5)
    const ring = float(1).sub(smoothstep(strokeHalf.sub(aaC), strokeHalf.add(aaC), abs(circ)))
    const disc = float(1).sub(smoothstep(aaC.negate(), aaC, circ))
    col.assign(mix(col, U.circleFillColor, disc.mul(U.circleFill).mul(emptyMask)))

    // shadow (second SDF at an offset) or glow, under the ink; allowed to spill past the border
    const sizePx = U.effectSize.mul(U.px)
    const sizeC = sizePx.div(cellPx).max(0.001)
    // T50: skip the second full SDF when neither shadow nor glow is active.
    const d2 = float(10).toVar()
    If(U.shadowAmt.add(U.glowAmt).greaterThan(0.001), () => {
      d2.assign(sdf(c2.sub(U.shadowOffset.mul(U.px).div(cellPx))).x)
    })
    const sh = float(1).sub(smoothstep(0, sizeC, d2)).mul(U.shadowAmt)
    const gl = exp(max(d, 0).div(sizeC).negate()).mul(U.glowAmt)
    const spill = sizePx.add(length(U.shadowOffset).mul(U.px))
    const effectMask = float(1).sub(smoothstep(spill.sub(aaPx), spill.add(aaPx), rectD))
    col.assign(mix(col, U.effectColor, clamp(sh.add(gl), 0, 1).mul(effectMask)))

    // ink: density carries the same per-cell grain, so a cell is not just displaced but printed
    // darker or thinner than its neighbour
    const inkCol = U.ink.mul(float(1).add(fine.mul(U.inkGrain).mul(0.6)).add(cellTone.mul(0.6).mul(printGrain)))
    col.assign(mix(col, inkCol, inkMask))

    // ---- modulated cells (T27). The ink of a selected cell is drawn again, transformed, ABOVE the
    // grid: a cell moving over a filled neighbour covers it for a moment and changes nothing, the
    // neighbour keeps its own ink and data. The transform is the inverse of the one that moved the
    // ink: a destination pixel reads the source position p - offset, rotated by -rot and scaled by
    // 1/scale around the source cell centre.
    If(U.cellOn.greaterThan(0.5), () => {
      const shifted = c2.sub(U.cellOff)
      // loop wraps the source on the grid: leaving on the right comes back on the left, and the pass
      // still reads only the picked (or whole-shape) cells
      const home = mix(shifted, mod(shifted, vec2(U.cols, U.rows)), U.cellWrap)
      const homeCell = floor(home).add(0.5)
      const local = home.sub(homeCell)
      const passScale = mix(U.cellScale, max(selfMod.r, 0.05), U.cellDataOn)
      const passRot = mix(U.cellRot, selfMod.g.mul(6.2831853).sub(3.14159265), U.cellDataOn)
      const passAlpha = mix(U.cellAlpha, selfMod.b, U.cellDataOn)
      const passRadius = mix(U.cellRadius, selfShape.r.mul(0.5), U.cellDataOn)
      const passInner = mix(U.cellInnerRadius, selfShape.g.mul(0.5), U.cellDataOn)
      const passPadding = mix(U.cellPadding, selfShape.b.mul(0.6).sub(0.3), U.cellDataOn)
      const cs = cos(passRot.negate()), sn = sin(passRot.negate())
      const rotated = vec2(local.x.mul(cs).sub(local.y.mul(sn)), local.x.mul(sn).add(local.y.mul(cs)))
      const src = homeCell.add(rotated.div(max(passScale, 0.05)))
      const srcCell = cellAt(floor(home))
      const groupMask = mix(step(0.5, srcCell.a), step(0.5, selfMod.a), U.cellDataOn)
      const sel = U.cellOn.mul(mix(groupMask, step(0.5, srcCell.r), U.cellScope))
      // the ink belongs to the source cell: when scale shrinks it, the inverse map reaches into the
      // neighbours, and sampling them would drag their ink inside this cell. Keep the source cell only.
      const sameCell = step(abs(floor(src).x.sub(floor(home).x)).add(abs(floor(src).y.sub(floor(home).y))), 0.5)
      const srcInk = float(1).sub(smoothstep(aaC.negate(), aaC, sdfR(src, passRadius, passInner, U.cellWrap, passPadding).x))
      col.assign(mix(col, inkCol, srcInk.mul(sel).mul(sameCell).mul(passAlpha).mul(rectMask)))
    })

    // circle ring: line colour in empty cells (but not in a fillet quadrant, where the ink edge takes its
    // place), paper colour cut into filled cells when asked
    const circleMask = max(emptyMask.mul(float(1).sub(fillet)), Cf.mul(U.circleInFilled).mul(rectMask)).mul(U.circles)
    const ringCol = mix(U.lineColor, paper, Cf.mul(U.circleInFilled))
    col.assign(mix(col, ringCol, ring.mul(circleMask).mul(U.lineOpacity)))

    // the hovered cell tints (over ink too, so the cell about to be erased is visible); painted cells flash
    col.assign(mix(col, U.hoverColor, self.g.mul(U.hover).mul(0.5).mul(rectMask)))
    col.assign(mix(col, U.hoverColor, self.b.mul(U.flash).mul(rectMask)))
    // gridlines inside the rect and the border on its edge, over or under the ink
    const lf = abs(f.sub(0.5))
    const edgeDist = float(0.5).sub(max(lf.x, lf.y)).mul(cellPx)
    const gw = U.gridWidth.mul(U.px).mul(0.5)
    const gridLine = float(1).sub(smoothstep(gw.sub(aaPx), gw.add(aaPx), edgeDist)).mul(U.gridOn).mul(step(rectD, 0))
    const bw = U.borderWidth.mul(U.px).mul(0.5)
    const border = float(1).sub(smoothstep(bw.sub(aaPx), bw.add(aaPx), abs(rectD))).mul(U.borderOn)
    const lines = max(gridLine, border).mul(U.lineOpacity).mul(mix(float(1).sub(inkMask), 1, U.gridOverInk))
    col.assign(mix(col, U.lineColor, lines))
    // debug: heat of the effect radius + contour at half strength (toggled by showField)
    col.assign(mix(col, vec3(1.0, 0.35, 0.12), hit.mul(U.showField).mul(0.18)))
    const ringD = abs(hit.sub(0.5))
    col.assign(mix(col, vec3(0.55, 0.36, 0.96), float(1).sub(smoothstep(float(0.0), float(0.05), ringD)).mul(U.ringOn).mul(hit.max(0.05))))
    // selected cell keeps a visible frame even when the audio scale is at rest
    const selEdge = float(1).sub(smoothstep(gw, gw.add(aaPx), float(0.5).sub(max(abs(q.x), abs(q.y)))))
    col.assign(mix(col, U.hoverColor, selEdge.mul(selected).mul(rectMask).mul(0.9)))

    // grade: brightness, contrast, gamma, saturation, hue
    col.assign(col.mul(U.brightness))
    col.assign(col.sub(0.5).mul(U.contrast).add(0.5))
    col.assign(pow(max(col, 0), vec3(float(1).div(U.gamma))))
    col.assign(mix(vec3(luminance(col)), col, U.saturation))
    col.assign(hueRotate(col, U.hueShift))

    // film: vignette, grain, dither
    const sc = uv().sub(0.5)
    const vig = float(1).sub(clamp(length(sc).sub(U.vignetteRadius), 0, 1).pow(2).mul(U.vignette))
    col.mulAssign(vig)
    const fseed = screenCoordinate.xy.add(fract(U.time).mul(61.7))
    const fnoise = fract(sin(dot(fseed, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5)
    col.addAssign(fnoise.mul(U.filmGrain))
    col.addAssign(fnoise.mul(U.dither.div(255)))

    // debug views: the signed distance (warm inside, cool outside, banded), the raw cell texture
    const fieldVis = mix(vec3(1, 0.45, 0.2), vec3(0.2, 0.55, 1), step(0, d)).mul(float(1).sub(abs(d).mul(1.2)).max(0.15)).add(fract(d.mul(4)).mul(0.15))
    col.assign(mix(col, fieldVis, U.showField))
    const cellVis = vec3(self.r).mul(0.8).add(vec3(self.g, 0, self.b).mul(0.6)).add(vec3(0.1).mul(self.a))
    col.assign(mix(col, cellVis, U.showCells))
    return max(col, 0)
  })()
}
