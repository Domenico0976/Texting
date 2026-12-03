// kinetic-shader.ts — fragment-side sampler for the 64x1 map baked by kinetic.ts.
import { Fn, vec2, vec4, uv, clamp } from 'three/tsl'
import type { Uniforms } from './shader.ts'

export const makeKineticNode = (U: Uniforms) => Fn(([cu]: any[]) => {
  const sx = clamp(cu.x.div(U.cols), 0, 0.999999)
  const sy = clamp(cu.y.div(U.rows), 0, 0.999999)
  const mx = U.kineticMap.sample(vec2(sx, 0.5)).r.mul(U.cols)
  const my = U.kineticMap.sample(vec2(sy, 0.5)).g.mul(U.rows)
  return vec2(mx, my)
})

/** Offscreen picture for CPU/GPU map parity. RG stores warped grid coordinates normalised by cols/rows. */
export const buildMapProbePicture = (U: Uniforms) => {
  const kinetic = makeKineticNode(U)
  return Fn(() => {
    const cu = uv().mul(vec2(U.cols, U.rows))
    const c = kinetic(cu)
    return vec4(c.x.div(U.cols), c.y.div(U.rows), 0, 1)
  })()
}
