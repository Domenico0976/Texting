// element-transform.ts — the element layer's one geometry transform.
//
// This is deliberately not a second modulation resolver: it only states what "the element" means
// (offset, rotation, scale, opacity). T157/spec 141: scale and rotation are a per-cell resample of
// the ink around its own anchor (`element-resample.ts`), applied when packing; the offset stays a
// live shader translation. The grid itself (fill / target / identity) is never touched by this
// module, and the pointer resolves through the display->source map the scatter produces.

export type ElementTransform = {
  /** translation from the grid centre, in cells */
  offsetX: number
  offsetY: number
  /** orbit around the grid centre, in degrees */
  rotation: number
  /** ratio around the grid centre; 1 is the identity */
  scale: number
  /** whole-element multiplier; 1 is opaque */
  opacity: number
}

export type ElementDelta = Partial<ElementTransform>

export type ElementFrame = ElementDelta & {
  /** ink wrap: default Pac-Man and loop follow; the grid layer uses gridWrapX/Y */
  wrapX?: number
  wrapY?: number
  /** grid layer only (loop): the grid lines move/wrap, the ink pingpong does not move them */
  gridOffsetX?: number
  gridOffsetY?: number
  gridWrapX?: number
  gridWrapY?: number
}

export const ELEMENT_IDENTITY: ElementTransform = {
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  scale: 1,
  opacity: 1,
}

export const ELEMENT_SCALE_MIN = 0
export const ELEMENT_SCALE_MAX = 3
/** T157: the element rotates a full turn, clockwise on screen (y points down). */
export const ELEMENT_ROTATION_MAX = 360

const finite = (value: unknown, fallback = 0): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value))

/** Compose a runtime delta over a base transform, clamping only the fields with a hard range. */
export const composeElementTransform = (
  base: ElementTransform = ELEMENT_IDENTITY,
  delta: ElementDelta = {},
): ElementTransform => ({
  offsetX: finite(base.offsetX) + finite(delta.offsetX),
  offsetY: finite(base.offsetY) + finite(delta.offsetY),
  rotation: clamp(finite(base.rotation) + finite(delta.rotation), 0, ELEMENT_ROTATION_MAX),
  scale: clamp(finite(base.scale, 1) + finite(delta.scale), ELEMENT_SCALE_MIN, ELEMENT_SCALE_MAX),
  opacity: clamp(finite(base.opacity, 1) + finite(delta.opacity), 0, 1),
})

/**
 * Resolve a runtime frame over the base transform. A zero frame returns the base exactly, which is
 * the pause / disable contract; opacity and scale are clamped because the renderer would otherwise
 * invert or hide the whole element.
 */
export const resolveElementTransform = (
  base: ElementTransform = ELEMENT_IDENTITY,
  frame: ElementFrame = {},
): ElementTransform => composeElementTransform(base, frame)
