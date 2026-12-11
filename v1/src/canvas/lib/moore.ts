// moore.ts - S4/spec 144: Moore-ring resampling for the element scale.
//
// The rings are Chebyshev distances from the centre core (the parity rectangle of the grid, so an
// even grid has a 2x2 or 1x2 core). Reducing maps every source ring to round(k * s); when rings
// collide the OUTER one wins, so the silhouette survives while the centre collapses. Expanding
// leaves gaps and every empty target ring is grown from its inner one (Moore dilation), so the
// shape is recreated outward with fewer details. The resample always starts from the base cells,
// never from its own output: s = 1 is the identity and nothing is destroyed.

export type RingPoint = { x: number; y: number }
/** Inclusive rectangle of the centre core. */
export type CoreRect = { x0: number; x1: number; y0: number; y1: number }

const count = (value: number): number => Math.max(1, Math.floor(Number.isFinite(value) ? value : 1))

/** The centre core: 1x1 (odd/odd), 2x2 (even/even), 1x2 or 2x1 (mixed parity). */
export const centerCore = (cols: number, rows: number): CoreRect => {
  const c = count(cols), r = count(rows)
  return {
    x0: Math.floor((c - 1) / 2), x1: Math.floor(c / 2),
    y0: Math.floor((r - 1) / 2), y1: Math.floor(r / 2),
  }
}

/** Chebyshev distance of a cell from the core: 0 is the core itself. */
export const ringIndex = (cell: RingPoint, core: CoreRect): number =>
  Math.max(0, core.x0 - cell.x, cell.x - core.x1, core.y0 - cell.y, cell.y - core.y1)

/** Largest ring that still touches the grid. */
export const maxRing = (core: CoreRect, cols: number, rows: number): number =>
  Math.max(core.x0, count(cols) - 1 - core.x1, core.y0, count(rows) - 1 - core.y1)

/** Cells of one ring, clockwise from the top-left corner of the ring rectangle. */
export const ringCells = (core: CoreRect, ring: number): RingPoint[] => {
  const k = Math.max(0, Math.floor(ring))
  const x0 = core.x0 - k, x1 = core.x1 + k, y0 = core.y0 - k, y1 = core.y1 + k
  const out: RingPoint[] = []
  for (let x = x0; x <= x1; x++) out.push({ x, y: y0 })
  for (let y = y0 + 1; y <= y1; y++) out.push({ x: x1, y })
  for (let x = x1 - 1; x >= x0; x--) out.push({ x, y: y1 })
  for (let y = y1 - 1; y > y0; y--) out.push({ x: x0, y })
  return out
}

const ringCache = new Map<string, RingPoint[]>()
const cachedRing = (core: CoreRect, ring: number): RingPoint[] => {
  const key = `${core.x0}:${core.x1}:${core.y0}:${core.y1}:${ring}`
  let cells = ringCache.get(key)
  if (!cells) {
    cells = ringCells(core, ring)
    if (ringCache.size > 512) ringCache.clear()
    ringCache.set(key, cells)
  }
  return cells
}

/** The proportional position of a cell on another ring of the same rectangle family. */
const mapPosition = (cell: RingPoint, from: RingPoint[], to: RingPoint[]): RingPoint => {
  if (!from.length || !to.length) return cell
  const t = from.findIndex((p) => p.x === cell.x && p.y === cell.y)
  if (t < 0) return cell
  return to[Math.round((t * to.length) / from.length) % to.length]
}

/**
 * S5: rotate every Moore ring along its own perimeter. `rotation` is degrees (0..360, negative
 * accepted); each ring advances `round(pct * L_k)` cells clockwise, so 25% is a quarter lap on
 * every ring (the geometric 90° at ring resolution) and 100% is a full turn. Ring 0 rotates inside
 * itself (a 2x2 core cycles its four cells). It is a permutation: identity and properties follow.
 */
export const mooreRotate = <T extends RingPoint>(cells: readonly T[], rotation: number, cols: number, rows: number): T[] => {
  const c = count(cols), r = count(rows)
  const deg = Number.isFinite(rotation) ? rotation : 0
  const pct = ((deg / 360) % 1 + 1) % 1
  if (pct < 1e-9) return cells.map((cell) => ({ ...cell }))
  const core = centerCore(c, r)
  const out: T[] = []
  for (const cell of cells) {
    const ring = cachedRing(core, ringIndex(cell, core))
    const t = ring.findIndex((p) => p.x === cell.x && p.y === cell.y)
    if (t < 0) { out.push({ ...cell }); continue }
    const shift = Math.round(pct * ring.length) % ring.length
    const at = ring[(t + shift) % ring.length]
    out.push({ ...cell, x: at.x, y: at.y })
  }
  return out
}

/**
 * S4: the scale cap from the rings - how far the ink may grow before its outermost ring reaches
 * the grid border. A shape already on the last ring cannot grow; a single dot has no ring extent
 * to spread (cap 1, matching what the resample can actually do).
 */
export const mooreScaleCap = (cells: readonly RingPoint[], cols: number, rows: number): number => {
  const core = centerCore(cols, rows)
  const inkRing = cells.reduce((top, cell) => Math.max(top, ringIndex(cell, core)), 0)
  if (inkRing <= 0) return 1
  return Math.max(1, maxRing(core, count(cols), count(rows)) / inkRing)
}

type ScalableCell = RingPoint & { id?: number }

/**
 * Resample the cells by Moore rings. `scale` 0 collapses to the core, 1 is the identity, > 1
 * expands. Collisions in reduction keep the outer source; expansion fills from the inner ring.
 */
export const mooreScale = <T extends ScalableCell>(cells: readonly T[], scale: number, cols: number, rows: number): T[] => {
  const c = count(cols), r = count(rows)
  const s = Math.max(0, Number.isFinite(scale) ? scale : 1)
  if (Math.abs(s - 1) < 1e-9) return cells.map((cell) => ({ ...cell }))
  const core = centerCore(c, r)
  const K = maxRing(core, c, r)
  const inkRing = cells.reduce((top, cell) => Math.max(top, ringIndex(cell, core)), 0)
  // The shape only grows as far as its own ink would reach at this scale (never the whole grid
  // just because a ring has a gap).
  const Kt = Math.min(K, Math.round(inkRing * s))
  const target = new Map<number, T>()
  // inner -> outer, lower id first: the outer ring overwrites (the user's rule) and a tie keeps
  // the lower id (the same tie-break the scatter uses).
  const ranked = [...cells].sort((a, b) => ringIndex(a, core) - ringIndex(b, core) || (b.id ?? 0) - (a.id ?? 0))
  for (const cell of ranked) {
    const k = ringIndex(cell, core)
    const kt = Math.min(K, Math.round(k * s))
    const at = mapPosition(cell, cachedRing(core, k), cachedRing(core, kt))
    if (at.x < 0 || at.y < 0 || at.x >= c || at.y >= r) continue
    target.set(at.y * c + at.x, { ...cell, x: at.x, y: at.y })
  }
  // Expansion: a Moore dilation ring by ring (the inner neighbour is already final).
  if (s > 1) {
    for (let kt = 1; kt <= Kt; kt++) {
      const ring = cachedRing(core, kt)
      for (const p of ring) {
        if (target.has(p.y * c + p.x)) continue
        let donor: T | undefined
        for (let oy = -1; oy <= 1 && !donor; oy++) for (let ox = -1; ox <= 1 && !donor; ox++) {
          if (!ox && !oy) continue
          donor = target.get((p.y + oy) * c + (p.x + ox))
        }
        if (donor) target.set(p.y * c + p.x, { ...donor, x: p.x, y: p.y })
      }
    }
  }
  return [...target.values()]
}
