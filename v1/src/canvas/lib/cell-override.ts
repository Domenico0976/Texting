// cell-override.ts — AS-09: the cell layer's composition contract.
//
// Element and cell are different layers:
// - offset is an absolute cell override (amount 0 keeps the cell at its base and suppresses the
//   element translation for that axis);
// - rotation/scale are additive to the element;
// - opacity is multiplicative.
//
// A selected cell must not be moved by the element's translation, so the renderer also needs the
// inverse translation it must add back while sampling that cell. `sampleShiftX/Y` is that value:
// unselected cells have zero shift; a cell with an offset override is sampled at
// `screen - elementOffset + sampleShift`, which lands at its own base offset.
import {
  ELEMENT_ROTATION_MAX,
  ELEMENT_SCALE_MAX,
  ELEMENT_SCALE_MIN,
  type ElementTransform,
} from './element-transform.ts'

export type CellTransformOverride = {
  /** absolute offset from the cell base, in cells; presence is the override */
  offsetX?: number
  offsetY?: number
  /** local additive delta, degrees */
  rotation?: number
  /** local additive ratio delta; 0 inherits the element */
  scale?: number
  /** local multiplier; 1 inherits the element */
  opacity?: number
  /** row amount, 0..1; 0 on offset means "stay at base" */
  amount?: number
}

export type ResolvedCellTransform = {
  offsetX: number
  offsetY: number
  rotation: number
  scale: number
  opacity: number
  /** true when the axis is owned by the cell override, including an explicit zero */
  offsetXOverride: boolean
  offsetYOverride: boolean
  /** translation the renderer adds back to a packed cell; one entry per axis */
  sampleShiftX: number
  sampleShiftY: number
}

const finite = (value: unknown, fallback = 0): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value))

/**
 * Resolve one cell over the resolved element transform. This is the single place where the
 * absolute/additive/multiplicative precedence is expressed; the field packing only consumes the
 * sample shift, while rotation/scale/opacity stay in the existing per-cell channels.
 */
export const resolveCellTransform = (
  element: ElementTransform,
  override: CellTransformOverride = {},
): ResolvedCellTransform => {
  const amount = clamp(finite(override.amount, 1), 0, 1)
  const hasX = override.offsetX !== undefined
  const hasY = override.offsetY !== undefined
  const cellOffsetX = finite(override.offsetX) * amount
  const cellOffsetY = finite(override.offsetY) * amount
  const offsetX = hasX ? cellOffsetX : finite(element.offsetX)
  const offsetY = hasY ? cellOffsetY : finite(element.offsetY)
  return {
    offsetX,
    offsetY,
    rotation: clamp(
      finite(element.rotation) + finite(override.rotation) * amount,
      0,
      ELEMENT_ROTATION_MAX,
    ),
    scale: clamp(
      finite(element.scale, 1) + finite(override.scale) * amount,
      ELEMENT_SCALE_MIN,
      ELEMENT_SCALE_MAX,
    ),
    opacity: clamp(finite(element.opacity, 1) * (1 + (clamp(finite(override.opacity, 1), 0, 1) - 1) * amount), 0, 1),
    offsetXOverride: hasX,
    offsetYOverride: hasY,
    sampleShiftX: hasX ? finite(element.offsetX) - offsetX : 0,
    sampleShiftY: hasY ? finite(element.offsetY) - offsetY : 0,
  }
}

/** A cell offset row with amount 0 still owns the axis: it keeps the cell at its base. */
export const cellOffsetAmount = (amount: number): number => clamp(finite(amount, 0), 0, 1)
