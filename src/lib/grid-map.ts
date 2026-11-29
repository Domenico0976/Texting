// grid-map.ts - where the grid is on screen, in physical pixels.
//
// The shader lays the grid out with `cellPx = min(w / cols, h / rows) * zoom` after the frame padding and
// centres it; the pointer hit test must use the same numbers or a click lands on the wrong cell. This
// module is the one copy of that maths, shared by the hit test and the debug readout.

export type GridMetrics = { cellPx: number; ox: number; oy: number }

/**
 * Cell pitch and grid origin in physical pixels. `ox`/`oy` are the top-left corner of the grid in the
 * stage's pixel space (y up, because the shader samples `uv * size`).
 */
export const gridMetrics = (
  pw: number,
  ph: number,
  cols: number,
  rows: number,
  padPx: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
): GridMetrics => {
  const c = Math.max(1, cols), r = Math.max(1, rows)
  const short = Math.min(pw, ph)
  // never below one pixel: a zero pitch would divide the pointer mapping by zero
  const cellPx = Math.max(1, Math.min((pw - 2 * padPx) / c, (ph - 2 * padPx) / r) * zoom)
  const ox = (pw - c * cellPx) / 2 + offsetX * short
  const oy = (ph - r * cellPx) / 2 + offsetY * short
  return { cellPx, ox, oy }
}
