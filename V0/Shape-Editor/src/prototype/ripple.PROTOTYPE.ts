// Misura ripple del bordo barra: 4 dischi in fila, quanto scava la giunzione.
import { defaultCellGlobals, packCellFrames, resolveCellFrames } from '../lib/cell-field.ts'
import { samplePackedCellField } from '../lib/field.ts'
const g = () => ({ ...defaultCellGlobals(), roundness: 1, goopDiameter: 0, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65, innerRadius: 0.5 })
const coords = [{ x: 0, y: 2 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 }]
const S = (p: any, x: number, y: number, extra: any = {}) =>
  samplePackedCellField({ x, y, cols: 5, rows: 5, packed: p, globals: g(), goopHeight: 0, ...extra }).distance
for (const d of [0, 0.2, 0.5, 0.8, 1]) {
  const cells = resolveCellFrames({ globals: g(), overrides: new Map(), audio: new Map(), cells: coords.map((c, i) => ({ id: i + 1, ...c, fill: 1 })) })
  const p = packCellFrames(cells.map((c) => ({ ...c, roundness: 1, goopDiameter: d, goopForce: 1, goopDecay: 0.35, bridgePinch: 0.65, innerRadius: 0.5 })), 8)
  // V = vertice condiviso in alto tra cella 1 e 2; T = sopra il centro del disco 1
  const v = S(p, 2, 3), t = S(p, 1.5, 3)
  // larghezza barra: distanza dal bordo a y=2.5 (centro) vs x=2 (giunzione)
  const wMid = S(p, 1.5, 2.5), wJoint = S(p, 2, 2.5)
  console.log(`d=${d} V(2,3)=${v.toFixed(3)} T(1.5,3)=${t.toFixed(3)} belly(1.5,2.5)=${wMid.toFixed(3)} neck(2,2.5)=${wJoint.toFixed(3)}`)
}
