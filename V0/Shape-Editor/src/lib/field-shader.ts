// field-shader.ts — the single TSL scalar-field evaluator shared by rendering and GPU probes.
import { Fn, float, vec2, vec4, uv, mix, clamp, step, min, max, abs, length, cos, sin, floor, mod, exp } from 'three/tsl'
import type { Uniforms } from './shader.ts'

const BIG = 10

/** Build the canonical 3x3 packed-cell field. Input/output coordinates are grid units, y up. */
export const makeFieldNode = (U: Uniforms, gridMax = 64) => Fn(([c]: any[]) => {
  const g = vec2(U.cols, U.rows)
  // T122h frame margin (mirror of field.ts, FM=0.1): similarity about the grid
  // centre — the ink scales by 1/k staying cell-concentric, cell tangencies are
  // preserved, a ~FM margin opens from the frame. Wrap axes keep k=1.
  // The boundary clip below stays in display coordinates (uses c, not cw).
  const kk = mix(vec2(float(1).add(float(0.2).div(U.cols)), float(1).add(float(0.2).div(U.rows))), vec2(1, 1), U.outsideWrap)
  const cw: any = g.mul(0.5).add(c.sub(g.mul(0.5))).mul(kk)
  const fallbackPrimitive = vec4(clamp(float(1).sub(U.padding.mul(2)), 0, 1.5), U.cornerRadius.mul(2), 0, 0)
  const fallbackJunction = vec4(U.goopStrength, U.goopDecay, U.goopProfile, U.goop)
  const fallbackSurface = vec4(1, U.innerRadius, 0, U.outsideFill)

  const insideOf = (cell: any) => {
    const wrapped: any = mix(cell, mod(cell, g), U.outsideWrap)
    return step(0, wrapped.x).mul(step(wrapped.x, g.x.sub(0.5)))
      .mul(step(0, wrapped.y).mul(step(wrapped.y, g.y.sub(0.5))))
  }
  const at = (cell: any) => {
    const wrapped: any = mix(cell, mod(cell, g), U.outsideWrap)
    const inside = insideOf(cell)
    const st = wrapped.add(0.5).div(gridMax)
    return {
      primitive: mix(fallbackPrimitive, U.primitiveField.sample(st), inside),
      junction: mix(fallbackJunction, U.junctionField.sample(st), inside),
      surface: mix(fallbackSurface, U.surfaceField.sample(st), inside),
      inside,
    }
  }
  const ij: any = floor(cw)
  const q = cw.sub(ij).sub(0.5)
  const primitive9: any[] = [], junction9: any[] = [], surface9: any[] = [], inside9: any[] = []
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const field = at(ij.add(vec2(dx, dy)))
    primitive9.push(field.primitive); junction9.push(field.junction); surface9.push(field.surface); inside9.push(field.inside)
  }
  const n9 = (dx: number, dy: number) => (dy + 1) * 3 + dx + 1
  const C = surface9[n9(0, 0)].a
  const visibleGeometry = (index: number) => step(0.001, surface9[index].a).mul(step(0.001, surface9[index].r))
  const occupied = (index: number) => inside9[index].mul(step(0.5, surface9[index].a)).mul(step(0.001, surface9[index].r))

  const rbox = (p: any, radius: any) => length(max(p, 0)).add(min(max(p.x, p.y), 0)).sub(radius)
  const primitiveAt = (index: number, local: any) => {
    const p = primitive9[index], s = surface9[index]
    // T115: primitiva ferma — niente inset da diameter (goop solo su gola).
    const inset = float(0)
    // T99: no edge inset — every cell owns the same silhouette; the grid border is a hard clip.
    const hx = p.r.mul(0.5).mul(float(1).add(p.b.mul(0.5))).mul(float(1).sub(inset))
    const hy = p.r.mul(0.5).mul(float(1).sub(p.b.mul(0.5))).mul(float(1).sub(inset))
    const cs = cos(p.a), sn = sin(p.a)
    const extentX = abs(cs).mul(hx).add(abs(sn).mul(hy))
    const extentY = abs(sn).mul(hx).add(abs(cs).mul(hy))
    const fit = min(float(1), min(float(0.5).div(max(extentX, 0.0001)), float(0.5).div(max(extentY, 0.0001))))
    const hxf = hx.mul(fit), hyf = hy.mul(fit)
    // T95: cornerRadius (p.g) is the only owner of the cell radius; goop never flattens it.
    const radius = min(hxf, hyf).mul(p.g)
    const rotated = vec2(local.x.mul(cs).add(local.y.mul(sn)), local.x.mul(sn).negate().add(local.y.mul(cs)))
    const box = rbox(abs(rotated).sub(vec2(hxf, hyf)).add(radius), radius)
    const growingDisc = length(local).sub(s.a)
    // T99: expose the cell inradius so every goop reach can be capped by the silhouette.
    return { pd: mix(float(BIG), max(box, growingDisc), visibleGeometry(index)), inradius: min(min(hxf, hyf), s.a) }
  }
  const primitiveDistance = (dx: number, dy: number) => primitiveAt(n9(dx, dy), q.sub(vec2(dx, dy)))
  const pd9: any[] = []
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const primitive = primitiveDistance(dx, dy)
    pd9.push(primitive.pd)
  }


  let bestPrimitive: any = float(BIG)
  let opacityWeight: any = float(0)
  let weightSum: any = float(0)
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const index = n9(dx, dy), pd = pd9[index], visible = visibleGeometry(index)
    bestPrimitive = min(bestPrimitive, mix(float(BIG), pd, visible))
    const weight = exp(max(pd, 0).mul(-12)).mul(visible)
    opacityWeight = opacityWeight.add(surface9[index].r.mul(weight))
    weightSum = weightSum.add(weight)
  }

  let distance: any = bestPrimitive
  const centerIndex = n9(0, 0)

  // Bench field (T120, mirror of field.ts): F = max + G*(sum-max) over filled
  // 3x3, ink where F >= 1. Per cell: R_i = diameter*force (opt-out at 0),
  // cross 1-0.75*pinch, decay, G = mean inner. Inspector/audio per cella vivi.
  // No lenses, capsules, blobs, carves, holes: the union plus the field do it all.
  let sumF: any = float(0)
  let bestF: any = float(0)
  let gSum: any = float(0)
  let occCount: any = float(0)
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const n = n9(dx, dy)
    const occ = occupied(n)
    occCount = occCount.add(occ)
    const Ri = min(max(junction9[n].a, 0), 1).mul(min(max(junction9[n].r, 0), 1))
    const Gi = min(max(surface9[n].g.mul(2), 0), 1)
    gSum = gSum.add(Gi.mul(occ))
    const cross = float(1).sub(min(max(junction9[n].b, 0), 1).mul(0.75))
    const dec = max(junction9[n].g, 0)
    const Rc = Ri.mul(cross)
    const d = pd9[n]
    const hasR = float(1).sub(step(Rc, float(0)))
    const inSup = step(d, Rc)
    const inOwn = step(d, float(0))
    const t = float(1).sub(d.div(max(Rc, float(1e-4))))
    const fall = inSup.mul(t).mul(t).mul(exp(dec.mul(-2).mul(max(d, float(0)))))
    const f = mix(fall.mul(hasR), float(1), inOwn)
    sumF = sumF.add(f)
    bestF = max(bestF, f)
  }
  const Gall = gSum.div(max(occCount, float(1e-4)))
  const Ff = bestF.add(Gall.mul(sumF.sub(bestF)))
  const gateF = float(1).sub(step(Ff, float(0)))
  distance = min(bestPrimitive, mix(float(BIG), float(1).sub(Ff).mul(0.5), gateF))

  // T120 bench: no carves, no vertex pass. The union + field do it all; the
  // fillet below is guide-only (rings), never ink.
  const qxSign = step(0, q.x), qySign = step(0, q.y)

  // T122r contenimento (mirror of field.ts): la griglia e` il limite, hard clip.
  // T95: hard grid clip; the outer rounding comes from the cells, never from the border.
  const boundaryRadius = float(0)
  const boundary = rbox(abs(c.sub(g.mul(0.5))).sub(g.mul(0.5)).add(boundaryRadius), boundaryRadius)
  distance = max(distance, mix(boundary, float(-BIG), U.outsideWrap))

  // Guide-only fillet (rings): live where the two orthogonal neighbours both
  // emit (diameter + force) with inner gain; gated by the diagonalGoop toggle.
  // It never touches `distance` (inert knob for the field, see T121).
  const diagGate = (a: number, b: number) => {
    const diameter = junction9[a].a.add(junction9[b].a).mul(0.5)
    const force = junction9[a].r.add(junction9[b].r).mul(0.5)
    const inner = clamp(surface9[a].g.add(surface9[b].g).mul(0.5).div(0.5), 0, 1)
    return step(0.001, diameter.mul(force)).mul(step(0.001, inner.mul(inner))).mul(U.diagonalGoop)
  }
  const tr = qxSign.mul(qySign).mul(occupied(n9(1, 0))).mul(occupied(n9(0, 1))).mul(diagGate(n9(1, 0), n9(0, 1)))
  const tl = float(1).sub(qxSign).mul(qySign).mul(occupied(n9(-1, 0))).mul(occupied(n9(0, 1))).mul(diagGate(n9(-1, 0), n9(0, 1)))
  const br = qxSign.mul(float(1).sub(qySign)).mul(occupied(n9(1, 0))).mul(occupied(n9(0, -1))).mul(diagGate(n9(1, 0), n9(0, -1)))
  const bl = float(1).sub(qxSign).mul(float(1).sub(qySign)).mul(occupied(n9(-1, 0))).mul(occupied(n9(0, -1))).mul(diagGate(n9(-1, 0), n9(0, -1)))
  const fillet: any = max(max(tr, tl), max(br, bl)).mul(float(1).sub(step(0.5, C))).mul(primitive9[centerIndex].g)
  const opacity = mix(float(0), opacityWeight.div(max(weightSum, 0.000001)), step(0.000001, weightSum))
  return vec4(distance, opacity, fillet, C)
})

/** Small offscreen picture used by the parity probe. R encodes distance as d * 0.05 + 0.5. */
export const buildFieldProbePicture = (U: Uniforms) => {
  const field = makeFieldNode(U)
  return Fn(() => {
    const c = uv().mul(vec2(U.cols, U.rows))
    const value = field(c)
    const encoded = clamp(value.x.mul(0.05).add(0.5), 0, 1)
    return vec4(encoded, value.y, value.z, 1)
  })()
}

