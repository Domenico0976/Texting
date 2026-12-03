// field.ts — CPU reference for the single packed-cell scalar field.
// The GPU evaluator in field-shader.ts mirrors this contract; tests use literal worked examples here.
import type { GlobalCellDefaults, PackedCellFrames } from './cell-field.ts'
import {
  goopMorph, innerSoftness, isGoopCell, sharedGoop, type GoopCell,
} from './goop.ts'

export type FieldSample = { distance: number; opacity: number; fillet: number; cell: { x: number; y: number } | null }
export type HeightmapRef = { data: ArrayLike<number>; stride: number; channels?: number }
export type FieldSampleInput = {
  x: number
  y: number
  cols: number
  rows: number
  packed: PackedCellFrames
  globals: GlobalCellDefaults
  outsideFill?: number
  wrapX?: boolean
  wrapY?: boolean
  goopHeight?: number
  goopProfileMode?: number
  joinAttack?: number
  joinRelease?: number
  diagonalGoop?: boolean
  heightmap?: HeightmapRef
}

const BIG = 10
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const mod = (v: number, n: number) => ((v % n) + n) % n
const finite = (v: unknown, fallback: number) => Number.isFinite(Number(v)) ? Number(v) : fallback

const roundedBox = (x: number, y: number, hx: number, hy: number, radius: number): number => {
  const qx = Math.abs(x) - hx + radius, qy = Math.abs(y) - hy + radius
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
}

type PackedCell = GoopCell & {
  x: number
  y: number
  size: number
  roundness: number
  aspect: number
  rotation: number
  innerRadius: number
}

export const samplePackedCellField = (input: FieldSampleInput): FieldSample => {
  const cols = Math.max(1, Math.floor(input.cols)), rows = Math.max(1, Math.floor(input.rows))
  const stride = Math.max(1, Math.round(Math.sqrt(input.packed.primitive.length / 4)))
  // T122h frame margin: nessuna tangente col bordo. Similarità centrata sulla
  // griglia (k>1 campiona un intorno allargato): l'inchiostro scala di 1/k
  // restando concentrico per cella — le tangenze tra celle restano intatte,
  // dal frame si apre un margine ~m. Solo assi non wrappati.
  const FM = 0.1
  const kx = input.wrapX ? 1 : 1 + 2 * FM / cols
  const ky = input.wrapY ? 1 : 1 + 2 * FM / rows
  const tx = cols / 2 + (input.x - cols / 2) * kx
  const ty = rows / 2 + (input.y - rows / 2) * ky
  const g = input.globals
  const fallback: PackedCell = {
    x: 0, y: 0,
    size: clamp(1 - 2 * g.padding, 0, 1.5), roundness: g.roundness, aspect: g.aspect,
    rotation: g.rotation * Math.PI / 180, opacity: g.opacity, innerRadius: g.innerRadius,
    diameter: g.goopDiameter, force: g.goopForce, decay: g.goopDecay, pinch: g.bridgePinch,
    fill: clamp(finite(input.outsideFill, 0), 0, 1),
  }
  const read = (cx: number, cy: number): PackedCell => {
    let x = cx, y = cy, inside = x >= 0 && y >= 0 && x < cols && y < rows
    if (input.wrapX) { x = mod(x, cols); inside = true }
    if (input.wrapY) { y = mod(y, rows); inside = true }
    if (!inside) return { ...fallback, x: cx, y: cy }
    const o = (y * stride + x) * 4, p = input.packed
    return {
      x, y,
      size: finite(p.primitive[o], fallback.size), roundness: finite(p.primitive[o + 1], fallback.roundness),
      aspect: finite(p.primitive[o + 2], fallback.aspect), rotation: finite(p.primitive[o + 3], fallback.rotation),
      opacity: finite(p.surface[o], fallback.opacity), innerRadius: finite(p.surface[o + 1], fallback.innerRadius),
      diameter: finite(p.junction[o + 3], fallback.diameter), force: finite(p.junction[o], fallback.force),
      decay: finite(p.junction[o + 1], fallback.decay), pinch: finite(p.junction[o + 2], fallback.pinch),
      fill: finite(p.surface[o + 3], fallback.fill),
    }
  }

  const ix = Math.floor(tx), iy = Math.floor(ty)
  const qx = tx - ix - 0.5, qy = ty - iy - 0.5

  // T98: the junction is bounded by the cell silhouette. The cell's inscribed radius
  // (after size/padding/aspect/rotation) is the hard cap for every goop reach.
  // T99: no edge inset — every cell owns the same silhouette; the grid border is a hard
  // clip, not a resize.
  const primitiveExtents = (value: PackedCell): { hx: number; hy: number } => {
    const morph = goopMorph(value.diameter)
    const hx0 = 0.5 * value.size * (1 + 0.5 * value.aspect) * (1 - morph.inset)
    const hy0 = 0.5 * value.size * (1 - 0.5 * value.aspect) * (1 - morph.inset)
    const cs = Math.cos(value.rotation), sn = Math.sin(value.rotation)
    const extentX = Math.abs(cs) * hx0 + Math.abs(sn) * hy0
    const extentY = Math.abs(sn) * hx0 + Math.abs(cs) * hy0
    const fit = Math.min(1, 0.5 / Math.max(extentX, 0.0001), 0.5 / Math.max(extentY, 0.0001))
    return { hx: hx0 * fit, hy: hy0 * fit }
  }

  const primitiveDistance = (value: PackedCell, lx: number, ly: number): { distance: number; inradius: number; shape: number } => {
    const { hx, hy } = primitiveExtents(value)
    // T95: cornerRadius is the only owner of the cell radius; goop never flattens it.
    const radius = Math.min(hx, hy) * value.roundness
    const cs = Math.cos(value.rotation), sn = Math.sin(value.rotation)
    const rx = lx * cs + ly * sn, ry = -lx * sn + ly * cs
    const box = roundedBox(rx, ry, hx, hy, radius)
    const growingDisc = Math.hypot(lx, ly) - value.fill
    // T99: `shape` is the bare silhouette (no fill disc) so an empty cell can act as a void.
    return { distance: Math.max(box, growingDisc), inradius: Math.min(hx, hy, value.fill), shape: box }
  }

  const cells: { dx: number; dy: number; value: PackedCell; distance: number; inradius: number }[] = []
  let bestPrimitive = BIG, opacityWeight = 0, weightSum = 0
  let bestCell: { x: number; y: number } | null = null
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const value = read(ix + dx, iy + dy)
    if (value.fill <= 0.001 || value.opacity <= 0.001) continue
    const primitive = primitiveDistance(value, qx - dx, qy - dy)
    const { distance } = primitive
    cells.push({ dx, dy, value, distance, inradius: primitive.inradius })
    const tie = Math.abs(distance - bestPrimitive) <= 1e-9
    if (distance < bestPrimitive - 1e-9 || (tie && (!bestCell || value.x < bestCell.x || (value.x === bestCell.x && value.y < bestCell.y)))) {
      bestPrimitive = distance
      bestCell = { x: value.x, y: value.y }
    }
    const weight = Math.exp(-Math.max(distance, 0) * 12)
    opacityWeight += value.opacity * weight
    weightSum += weight
  }

  // Bench field (T120): F = max + G*(sum-max) over filled 3x3, ink where F >= 1.
  // Per cell: R_i = diameter_i*force_i (ink-sized reach, opt-out at 0),
  // cross 1-0.75*pinch_i, decay_i, G = mean(inner_i/0.5).
  // Inspector/audio per cella restano vivi su tutti i canali (ogni valore arriva
  // gia` risolto in c.value); nessun secondo percorso globale.
  // No lenses, capsules, blobs, carves, holes: the union plus the field do it all.
  let distance = bestPrimitive
  const filled = cells.filter((c) => isGoopCell(c.value));
  if (filled.length > 0) {
    let sum = 0, best = 0, gSum = 0;
    for (const c of filled) {
      const Ri = Math.max(0, Math.min(1, finite(c.value.diameter, 0))) * Math.max(0, Math.min(1, finite(c.value.force, 1)));
      const cross = 1 - 0.75 * Math.max(0, Math.min(1, finite(c.value.pinch, 0.65)));
      const decay = Math.max(0, finite(c.value.decay, 0.35));
      gSum += Math.max(0, Math.min(1, finite(c.value.innerRadius, 0.5) * 2));
      const Rc = Ri * cross;
      const d = c.distance;
      let f;
      if (d <= 0) f = 1;
      else if (Rc <= 0) f = 0;
      else {
        const t = 1 - d / Math.max(Rc, 1e-4);
        f = t <= 0 ? 0 : t * t * Math.exp(-decay * 2 * d);
      }
      sum += f;
      if (f > best) best = f;
    }
    const G = gSum / filled.length;
    const F = best + G * (sum - best);
    // Union SDF stays the floor: the field only ADDS ink, never carves it.
    if (F > 0) distance = Math.min(distance, (1 - F) * 0.5);
  }

  // T122r contenimento: la griglia e` il limite dell'effetto, tutto resta dentro.
  // Il clip rigido taglia lo spill oltre il frame; i contatti piatti dove la
  // fusione arriva al bordo sono la conseguenza onesta del contenimento.
  if (!input.wrapX && !input.wrapY) {
    // T95: the grid is a hard clip; the outer rounding comes from the cells, never from the border.
    const radius = 0
    distance = Math.max(distance, roundedBox(input.x - cols / 2, input.y - rows / 2, cols / 2, rows / 2, radius))
  } else {
    if (!input.wrapX) distance = Math.max(distance, input.x - cols, -input.x, 0)
    if (!input.wrapY) distance = Math.max(distance, input.y - rows, -input.y, 0)
  }

  const self = read(ix, iy)
  let fillet = 0
  if (self.fill < 0.5) {
    const sx = qx >= 0 ? 1 : -1, sy = qy >= 0 ? 1 : -1
    const horizontal = read(ix + sx, iy), vertical = read(ix, iy + sy)
    // T99: the fillet marks the quadrant where the oblique bridge may replace the guide
    // ring, so it is active only when that bridge is on (force + inner radius) and uses
    // the empty cell's own corner radius.
    if (isGoopCell(horizontal) && isGoopCell(vertical) && input.diagonalGoop !== false) {
      const goop = sharedGoop([horizontal, vertical])
      const inner = (horizontal.innerRadius + vertical.innerRadius) * 0.5
      if (goop.diameter > 0.001 && goop.force > 0.001 && innerSoftness(inner) > 0.001) {
        fillet = clamp(finite(self.roundness, 1), 0, 1)
      }
    }
  }
  const opacity = weightSum > 1e-6 ? opacityWeight / weightSum : 0
  return { distance, opacity, fillet, cell: bestCell }
}

