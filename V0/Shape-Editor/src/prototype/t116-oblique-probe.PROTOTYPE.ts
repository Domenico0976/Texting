// T116 PROTOTYPE probe throwaway — misura obliqua attuale, non produzione.
import { defaultCellGlobals, packCellFrames, resolveCellFrames } from '../lib/cell-field.ts'
import { samplePackedCellField } from '../lib/field.ts'

const globals = () => ({ ...defaultCellGlobals(), roundness: 1, goopDiameter: 0, goopForce: 1, goopDecay: 0, bridgePinch: 0 })
const pack = (coords: {x:number;y:number}[], per: any, g = globals()) => {
  const cells = resolveCellFrames({ globals: g, overrides: new Map(), audio: new Map(), cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })) })
  const withPer = cells.map((c) => ({ ...c, ...per }))
  return packCellFrames(withPer, 4)
}
const S = (p: any, x: number, y: number, extra: any = {}) =>
  samplePackedCellField({ x, y, cols: 4, rows: 4, packed: p, globals: globals(), goopHeight: 0, ...extra }).distance

const goop = { roundness: 1, goopDiameter: 1, goopForce: 1, goopDecay: 0, bridgePinch: 0, innerRadius: 0.5 }
// 1. diagonal pair through shared corner
{
  const p = pack([{ x: 1, y: 1 }, { x: 2, y: 2 }], goop)
  console.log('diag corner(2,2)=', S(p, 2, 2).toFixed(3), '(ink <0 atteso)')
  console.log('diag voidCenter(2.5,1.5)=', S(p, 2.5, 1.5).toFixed(3), '(vuoto >0 atteso)')
  console.log('diag voidCorner(2.2,1.8)=', S(p, 2.2, 1.8).toFixed(3), '(angolo riempito <0 atteso)')
  for (const t of [0, 0.1, 0.2, 0.3]) console.log(`diag perp t=${t}`, S(p, 2 + t, 2 - t).toFixed(3))
}
// 2. L-shape inner corner carve
{
  const p = pack([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }], goop)
  console.log('L bridge(2.2,2.05)=', S(p, 2.2, 2.05).toFixed(3), '(<0 atteso)')
  console.log('L far(2.3,2.3)=', S(p, 2.3, 2.3).toFixed(3), '(>0 atteso)')
}
// 3. full quad no-X at mid
{
  const mid = { ...goop, goopDiameter: 0.5, bridgePinch: 0.65 }
  const p = pack([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }], mid)
  console.log('quad mid center(1,1)=', S(p, 1, 1, { cols: 2, rows: 2 }).toFixed(3), '(>0.05 no-X atteso)')
}
// 4. hard-line check: low-k diagonal width profile
{
  const low = { ...goop, goopDiameter: 0.35, bridgePinch: 0.9 }
  const p = pack([{ x: 1, y: 1 }, { x: 2, y: 2 }], low)
  for (const t of [0, 0.05, 0.1, 0.15]) console.log(`lowk perp t=${t}`, S(p, 2 + t, 2 - t).toFixed(3))
}
// 5. T116 sweep: diag vs side at low goop (before fix)
for (const d of [0.1, 0.2, 0.3, 0.5]) {
  const g = { ...goop, goopDiameter: d }
  const pd = pack([{ x: 1, y: 1 }, { x: 2, y: 2 }], g)
  const ps = pack([{ x: 0, y: 0 }, { x: 1, y: 0 }], g)
  console.log(`d=${d} diagCorner(2,2)=`, S(pd, 2, 2).toFixed(4), 'sideMid(1,0.5)=', S(ps, 1, 0.5).toFixed(4),
    'sideOff(1,0.4)=', S(ps, 1, 0.4).toFixed(4))
}
// 6. T116 empty-center L at low goop
for (const d of [0.1, 0.5, 1]) {
  const g = { ...goop, goopDiameter: d }
  const p = pack([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }], g)
  console.log(`L d=${d} bridge(2.2,2.05)=`, S(p, 2.2, 2.05).toFixed(4))
}
