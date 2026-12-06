// marching-squares.ts — deterministic iso-contours for the canonical scalar field.
export type ScalarField = { width: number; height: number; data: ArrayLike<number> }
export type Point = { x: number; y: number }
export type Contour = { points: Point[]; closed: boolean }

type Edge = { a: Point; b: Point; used: boolean }

const key = (p: Point) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`
const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6
const interpolate = (a: Point, b: Point, va: number, vb: number, iso: number): Point => {
  const t = Math.max(0, Math.min(1, (iso - va) / (vb - va || 1)))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

const simplifyCollinear = (points: Point[]): Point[] => {
  const unique: Point[] = []
  for (const point of points) if (!unique.length || !same(unique[unique.length - 1], point)) unique.push({ ...point })
  const out = unique
  let changed = true
  while (changed && out.length > 3) {
    changed = false
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length]
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
      if (Math.abs(cross) < 1e-9) { out.splice(i, 1); changed = true; break }
    }
  }
  return out
}

const signedArea = (points: Point[]): number => {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  return area * 0.5
}

const CASES: Record<number, [number, number][]> = {
  1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]],
  4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]],
  8: [[2, 3]], 9: [[0, 2]], 11: [[1, 2]],
  12: [[3, 1]], 13: [[0, 1]], 14: [[0, 3]],
}

export const marchingSquares = (field: ScalarField, iso = 0): Contour[] => {
  const sourceWidth = Math.max(2, Math.floor(field.width)), sourceHeight = Math.max(2, Math.floor(field.height))
  const width = sourceWidth + 2, height = sourceHeight + 2
  const padded = new Float32Array(width * height)
  padded.fill(iso + 1)
  for (let y = 0; y < sourceHeight; y++) for (let x = 0; x < sourceWidth; x++) {
    padded[(y + 1) * width + x + 1] = field.data[y * sourceWidth + x]
  }
  const edges: Edge[] = []
  const value = (x: number, y: number) => Number.isFinite(Number(padded[y * width + x])) ? Number(padded[y * width + x]) : iso + 1
  for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) {
    const a = { x, y }, b = { x: x + 1, y }, c = { x: x + 1, y: y + 1 }, d = { x, y: y + 1 }
    const va = value(x, y), vb = value(x + 1, y), vc = value(x + 1, y + 1), vd = value(x, y + 1)
    const code = (va <= iso ? 1 : 0) | (vb <= iso ? 2 : 0) | (vc <= iso ? 4 : 0) | (vd <= iso ? 8 : 0)
    if (code === 0 || code === 15) continue
    const edgePoints = [
      interpolate(a, b, va, vb, iso), interpolate(b, c, vb, vc, iso),
      interpolate(c, d, vc, vd, iso), interpolate(d, a, vd, va, iso),
    ]
    let pairs = CASES[code] ?? []
    if (code === 5 || code === 10) {
      const centerInside = (va + vb + vc + vd) * 0.25 <= iso
      pairs = code === 5
        ? (centerInside ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]])
        : (centerInside ? [[0, 3], [1, 2]] : [[0, 1], [2, 3]])
    }
    for (const [from, to] of pairs) edges.push({ a: edgePoints[from], b: edgePoints[to], used: false })
  }

  const adjacency = new Map<string, number[]>()
  edges.forEach((edge, index) => {
    for (const point of [edge.a, edge.b]) {
      const k = key(point)
      const list = adjacency.get(k) ?? []
      list.push(index)
      adjacency.set(k, list)
    }
  })

  const contours: Contour[] = []
  for (let start = 0; start < edges.length; start++) {
    if (edges[start].used) continue
    const first = edges[start]
    first.used = true
    const points = [first.a, first.b]
    let current = first.b, closed = false
    for (let guard = 0; guard <= edges.length; guard++) {
      if (same(current, first.a)) { closed = true; break }
      const nextIndex = (adjacency.get(key(current)) ?? []).find((index) => !edges[index].used)
      if (nextIndex === undefined) break
      const next = edges[nextIndex]
      next.used = true
      current = same(next.a, current) ? next.b : next.a
      points.push(current)
    }
    if (closed && points.length > 3) {
      points.pop()
      const simplified = simplifyCollinear(points.map((point) => ({ x: point.x - 1, y: point.y - 1 })))
      if (signedArea(simplified) < 0) simplified.reverse()
      contours.push({ points: simplified, closed: true })
    }
  }
  contours.sort((a, b) => key(a.points[0]).localeCompare(key(b.points[0])))
  return contours
}

export type SvgOptions = {
  width: number
  height: number
  color?: string
  scaleX?: number
  scaleY?: number
  offsetX?: number
  offsetY?: number
}

const n = (value: number) => Number.isFinite(value) ? Number(value.toFixed(6)).toString() : '0'

export const contoursToSvg = (contours: readonly Contour[], options: SvgOptions): string => {
  const color = (options.color ?? '#000000').replace(/["<>]/g, '')
  const sx = Number.isFinite(options.scaleX) ? options.scaleX! : 1
  const sy = Number.isFinite(options.scaleY) ? options.scaleY! : 1
  const ox = Number.isFinite(options.offsetX) ? options.offsetX! : 0
  const oy = Number.isFinite(options.offsetY) ? options.offsetY! : 0
  // ONE path with all loops as subpaths: evenodd cuts holes only within a
  // single path element — sibling <path> elements always union (independent
  // fills composited with source-over), so separate paths can never punch
  // holes. Parity handles arbitrary nesting (donut, island-in-hole, ...).
  const d = contours.filter((contour) => contour.closed && contour.points.length >= 3).map((contour) => {
    return contour.points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${n(ox + point.x * sx)} ${n(oy + point.y * sy)}`).join(' ') + ' Z'
  }).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(options.width)} ${n(options.height)}"><g fill="${color}" fill-rule="evenodd"><path d="${d}"/></g></svg>`
}
