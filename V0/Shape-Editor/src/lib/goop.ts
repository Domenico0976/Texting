// goop.ts — pure topology and falloff rules for the canonical packed-cell field.
// The GPU evaluator mirrors these formulas; no second geometry path owns goop.

export type GoopValues = {
  diameter: number
  force: number
  decay: number
  pinch: number
}

export type GoopCell = GoopValues & {
  fill: number
  opacity: number
}

const unit = (value: number): number => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0
}

export const isGoopCell = (cell: GoopCell): boolean => cell.fill >= 0.5 && cell.opacity > 0.001

/** A shared side or vertex uses the mean so crossing its border cannot flip the field. */
export const sharedGoop = (cells: readonly GoopCell[]): GoopValues => {
  const filled = cells.filter(isGoopCell)
  if (!filled.length) return { diameter: 0, force: 0, decay: 0, pinch: 0 }
  const sum = filled.reduce((acc, cell) => {
    acc.diameter += unit(cell.diameter)
    acc.force += unit(cell.force)
    acc.decay += unit(cell.decay)
    acc.pinch += unit(cell.pinch)
    return acc
  }, { diameter: 0, force: 0, decay: 0, pinch: 0 })
  return {
    diameter: sum.diameter / filled.length,
    force: sum.force / filled.length,
    decay: sum.decay / filled.length,
    pinch: sum.pinch / filled.length,
  }
}

/**
 * T115: la primitiva non respira col goop. L'inchiostro resta fermo a ogni
 * `diameter`; cresce solo la gola (reach/neck/capsula). Resta per compat.
 */
export const goopMorph = (diameter: number): { inset: number } => {
  void diameter
  return { inset: 0 }
}

export const sideReach = (goop: GoopValues): number =>
  Math.min(0.5, 0.65 * Math.pow(goop.diameter, 3) * goop.force * (1 - 0.5 * goop.decay) * (1 - 0.75 * goop.pinch))

/** Waist radius at a corner contact: cubic like the sides (homogeneous shared grid),
 * capped, so the throat stays ink-sized at every diameter. T116: was quadratic. */
export const diagonalReach = (goop: GoopValues): number =>
  Math.min(0.28, 0.28 * goop.diameter * goop.diameter * goop.diameter * goop.force * (1 - 0.5 * goop.decay) * (1 - 0.75 * goop.pinch))

/** Radius of the rolling circle that fillets the four primitive corners. */
export const vertexRadius = (goop: GoopValues): number =>
  0.125 * goop.diameter * goop.diameter * goop.force * (1 - 0.5 * goop.decay)

export const innerSoftness = (innerRadius: number): number => {
  const inner = Math.max(0, Math.min(1, innerRadius / 0.5))
  return inner * inner
}

export const joinRamp = (attack: number, release: number, entering: boolean): number =>
  entering ? unit(attack) : unit(release)

/** Polynomial smooth min with zero dilation at h=0 and h=1. */
export const smoothUnion = (
  a: number,
  b: number,
  k: number,
  mode: number,
  attack: number,
  release: number,
): number => {
  if (k <= 1e-5) return Math.min(a, b)
  const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k))
  const linear = h * (1 - h)
  let shaped = linear
  if (mode >= 0.5 && mode < 1.5) shaped = Math.pow(Math.sin(Math.PI * h), 2)
  else if (mode >= 1.5 && mode < 2.5) {
    const stair = Math.floor(h * 4) / 4
    shaped = stair * (1 - stair)
  } else if (mode >= 2.5) shaped = Math.sqrt(Math.max(2 * h * (1 - h), 0))
  return Math.min(a, b) - shaped * k * 0.25 * joinRamp(attack, release, a <= b)
}
