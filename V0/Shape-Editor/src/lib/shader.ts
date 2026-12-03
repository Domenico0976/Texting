// shader.ts - quoin: a modular grid of cells on grainy paper. One packed scalar field owns ink,
// junctions, shadow and glow; there is no second appearance pass. The field evaluator lives in
// field-shader.ts and reads effective primitive/junction/surface textures for the 3x3 neighbourhood.
// The RGBA8 grid texture still owns fill easing, hover, flash and selection marks only.
import * as THREE from 'three/webgpu'
import {
  Fn, If, uniform, float, vec2, vec3, vec4, uv, screenSize, screenCoordinate, texture, mx_noise_float,
  mix, clamp, smoothstep, pow, abs, length, exp, dot, cross, sin, cos, fract, floor, mod, step, min, max, luminance,
} from 'three/tsl'
import { makeFieldNode } from './field-shader'
import { makeKineticNode } from './kinetic-shader'

// The grid texture is fixed at GRID_MAX x GRID_MAX texels: columns and rows can never exceed it (4096
// cells, 16 KiB). A bigger grid would need a bigger texture and the React loop that eases every cell.
export const GRID_MAX = 64

export const makeUniforms = (
  tex: THREE.DataTexture,
  heightTex?: THREE.DataTexture,
  primitiveTex?: THREE.DataTexture,
  junctionTex?: THREE.DataTexture,
  surfaceTex?: THREE.DataTexture,
  kineticTex?: THREE.DataTexture,
) => ({
  time: uniform(0), px: uniform(1),
  // grid
  cols: uniform(5), rows: uniform(5), outsideFill: uniform(0), outsideWrap: uniform(0),
  // global fallbacks for cells outside the packed field (radii are in cell units)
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
  scatter: uniform(0.4),
  // global junction fallback and profile
  goop: uniform(0), goopHeight: uniform(0.6), goopProfile: uniform(0.65), goopStrength: uniform(1), goopDecay: uniform(0.35),
  goopProfileMode: uniform(0), joinAttack: uniform(1), joinRelease: uniform(1), diagonalGoop: uniform(0),
  // debug
  showField: uniform(0), showCells: uniform(0),
  grid: texture(tex),
  heightTex: texture(heightTex ?? tex),
  primitiveField: texture(primitiveTex ?? tex),
  junctionField: texture(junctionTex ?? tex),
  surfaceField: texture(surfaceTex ?? tex),
  kineticMap: texture(kineticTex ?? tex),
})
export type Uniforms = ReturnType<typeof makeUniforms>

const hueRotate = (c: any, a: any) => {
  const k = vec3(0.57735)
  const ca = cos(a), sa = sin(a)
  return c.mul(ca).add(cross(k, c).mul(sa)).add(k.mul(dot(k, c)).mul(float(1).sub(ca)))
}

export const buildPicture = (U: Uniforms) => {
  // Grid state still owns hover/flash/selection; the packed field owns all ink geometry.
  const cellAtWrap = Fn(([ij, wrap]: any[]) => {
    const g = vec2(U.cols, U.rows)
    const c: any = mix(ij, mod(ij, g), wrap)
    const inside = step(0, c.x).mul(step(c.x, g.x.sub(0.5))).mul(step(0, c.y)).mul(step(c.y, g.y.sub(0.5)))
    const t = U.grid.sample(c.add(0.5).div(GRID_MAX))
    const v = mix(U.outsideFill, t.r, inside)
    return vec4(v, t.g.mul(inside), t.b.mul(inside), t.a)
  })
  const cellAt = (ij: any) => cellAtWrap(ij, U.outsideWrap)
  const fieldAt = makeFieldNode(U)
  const kineticAt = makeKineticNode(U)

  return Fn(() => {
    const S = screenSize
    const pPx = uv().mul(S)
    const short = min(S.x, S.y)
    const padPx = U.framePadding.mul(short)
    const cellPx = min(S.x.sub(padPx.mul(2)).div(U.cols), S.y.sub(padPx.mul(2)).div(U.rows)).mul(U.zoom).max(1)
    const gridPx = vec2(U.cols, U.rows).mul(cellPx)
    const origin = S.sub(gridPx).mul(0.5).add(U.offset.mul(short))
    const cu = pPx.sub(origin).div(cellPx)          // unwarped: the grid before the manipulation
    // Debug ring follows the same selected-cell radius as the kinetic map.
    const dSel = vec2(cu.x.sub(U.selectedCell.x.add(0.5)), cu.y.sub(U.selectedCell.y.add(0.5)))
    const sigma = max(U.radiusCells, 0.25).mul(0.5)
    const hit = float(0).toVar()
    If(U.selectedOn.greaterThan(0.001), () => {
      hit.assign(U.selectedOn.mul(exp(dSel.x.mul(dSel.x).add(dSel.y.mul(dSel.y)).div(sigma.mul(sigma).mul(-2.0)))))
    })
    const c = kineticAt(cu)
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
    const selected = max(step(abs(ij.x.sub(U.selectedCell.x)), 0.1).mul(step(abs(ij.y.sub(U.selectedCell.y)), 0.1)).mul(U.selectedOn), step(0.5, self.a))
    const half = vec2(U.cols, U.rows).mul(0.5)
    const rectD = max(abs(cu.sub(half)).sub(half).x, abs(cu.sub(half)).sub(half).y).mul(cellPx)   // px, + outside
    const aaPx = U.aa.mul(U.px)
    const aaC = aaPx.div(cellPx)
    // T96 superseded T122c: frame-exact mask. Full paint through the frame line,
    // cut in the AA pixel outside; no feather inside, so tangent contacts render
    // whole (no halo feet, no notch on the line). The field clip already bounds ink.
    const rectMask = float(1).sub(smoothstep(float(0), aaPx, rectD))
    const emptyMask = float(1).sub(step(0.5, self.r)).mul(rectMask)
    // No stubs at the frame: guides die one half-width before the edge,
    // so with `borders` off the rim is clean; the outer frame belongs to `border` alone.
    const stubGw = U.gridWidth.mul(U.px).mul(0.5)
    const stubCut = stubGw.add(aaPx)
    const stubMask = smoothstep(stubCut.sub(aaPx), stubCut.add(aaPx), rectD.negate())

    // T96: outside the cell area do not evaluate the clamped edge cell; use the raw cu so the
    // field fallback/boundary returns empty. This is what kept the edge cell bleeding outward.
    const insideGrid = step(0, cu.x).mul(step(cu.x, U.cols)).mul(step(0, cu.y)).mul(step(cu.y, U.rows))
    const c2Field = mix(cu, c2, insideGrid)
    const field = fieldAt(c2Field)
    const d = field.x, opacity = field.y, fillet = field.z
    const Cf = step(0.5, field.w)
    // Print grain, per cell: the same seeded hash of the cell index moves the ink edge in or out and
    // darkens or thins the ink. It is an ink property, not a geometry one, so it cannot tear or
    // collapse a stroke; it reads as cells printed at different pressure. Gated by scatter * |amount|:
    // at silence both are 0 and the cell prints exactly as before.
    const cellTone = cellHash(41.7).sub(0.5)
    const cellEdge = cellHash(63.1).sub(0.5)
    const printGrain = U.scatter.mul(abs(U.grainAmt))
    const inkMask = float(1).sub(smoothstep(aaC.negate(), aaC, d.sub(cellEdge.mul(0.2).mul(printGrain)))).mul(rectMask)

    // paper: soft mottling (two octaves of noise) plus fine grain; ink gets a faint speckle
    const pN = pPx.div(short).mul(U.grainScale).mul(6)
    const mottle = mx_noise_float(vec3(pN, U.grainTime)).mul(0.6).add(mx_noise_float(vec3(pN.mul(2.7).add(3.1), U.grainTime.mul(1.3))).mul(0.4))
    const seed = screenCoordinate.xy.add(fract(U.grainTime).mul(61.7))
    const fine = fract(sin(dot(seed, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5)
    const paper = U.paper.mul(float(1).add(mottle.mul(U.grain).mul(0.12)).add(fine.mul(U.grainFine).mul(0.25)))
    // Background off: no sheet — paint void black. (Same rgb the transparent
    // path would composite to on a dark page; the canvas here is opaque.)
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
    const effectOpacity = float(1).toVar()
    If(U.shadowAmt.add(U.glowAmt).greaterThan(0.001), () => {
      const shiftedField = fieldAt(c2.sub(U.shadowOffset.mul(U.px).div(cellPx)))
      d2.assign(shiftedField.x)
      effectOpacity.assign(shiftedField.y)
    })
    const sh = float(1).sub(smoothstep(0, sizeC, d2)).mul(U.shadowAmt).mul(effectOpacity)
    const gl = exp(max(d, 0).div(sizeC).negate()).mul(U.glowAmt).mul(opacity)
    const spill = sizePx.add(length(U.shadowOffset).mul(U.px))
    const effectMask = float(1).sub(smoothstep(spill.sub(aaPx), spill.add(aaPx), rectD))
    col.assign(mix(col, U.effectColor, clamp(sh.add(gl), 0, 1).mul(effectMask)))

    // ink: density carries the same per-cell grain, so a cell is not just displaced but printed
    // darker or thinner than its neighbour
    const inkCol = U.ink.mul(float(1).add(fine.mul(U.inkGrain).mul(0.6)).add(cellTone.mul(0.6).mul(printGrain)))
    col.assign(mix(col, inkCol, inkMask.mul(opacity)))

    // circle ring: line colour in empty cells (but not in a fillet quadrant, where the ink edge takes its
    // place), paper colour cut into filled cells when asked. Guide tips die before the frame
    // (same stubMask as the grid lines) so with `borders` off no guide touches the rim.
    const circleMask = max(emptyMask.mul(float(1).sub(fillet)), Cf.mul(U.circleInFilled).mul(rectMask)).mul(U.circles).mul(stubMask)
    const ringCol = mix(U.lineColor, paper, Cf.mul(U.circleInFilled))
    col.assign(mix(col, ringCol, ring.mul(circleMask).mul(U.lineOpacity)))

    // the hovered cell tints (over ink too, so the cell about to be erased is visible); painted cells flash
    col.assign(mix(col, U.hoverColor, self.g.mul(U.hover).mul(0.5).mul(rectMask)))
    col.assign(mix(col, U.hoverColor, self.b.mul(U.flash).mul(rectMask)))
    // gridlines inside the rect and the border on its edge, over or under the ink
    // gridlines: interior cell borders only — the outer frame belongs to `border`
    // alone, so the two stay separately adjustable (gridWidth vs borderWidth)
    // and no thick outer grid ring ever sits over the edge ink.
    const nix = floor(c.x.add(0.5))
    const niy = floor(c.y.add(0.5))
    const interiorX = step(0.5, nix).mul(step(nix, U.cols.sub(0.5)))
    const interiorY = step(0.5, niy).mul(step(niy, U.rows.sub(0.5)))
    const vDist = abs(c.x.sub(nix)).mul(cellPx)
    const hDist = abs(c.y.sub(niy)).mul(cellPx)
    const gw = U.gridWidth.mul(U.px).mul(0.5)
    const vLine = float(1).sub(smoothstep(gw.sub(aaPx), gw.add(aaPx), vDist)).mul(interiorX)
    const hLine = float(1).sub(smoothstep(gw.sub(aaPx), gw.add(aaPx), hDist)).mul(interiorY)
    const gridLineCore = max(vLine, hLine).mul(U.gridOn).mul(step(rectD, 0))
    const gridLine = gridLineCore.mul(stubMask)
    const bwOut = U.borderWidth.mul(U.px)
    const border = smoothstep(aaPx.negate(), aaPx, rectD).mul(float(1).sub(smoothstep(bwOut.sub(aaPx), bwOut.add(aaPx), rectD))).mul(U.borderOn)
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
