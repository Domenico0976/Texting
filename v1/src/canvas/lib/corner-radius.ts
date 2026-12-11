// corner-radius.ts - T198: per-corner radius values and the anchor rule.
// Order is clockwise from the top left, as the radius control lays them out: TL TR BR BL.
export type CornerValues = readonly [number, number, number, number]

export const CORNER_LABELS = ['Top left', 'Top right', 'Bottom right', 'Bottom left'] as const
export type CornerIndex = 0 | 1 | 2 | 3

export const cornerValue = (values: CornerValues, index: number): number => values[index] ?? 0

/** Anchored: every corner takes the edited value. Not anchored: only that corner moves. */
export const setCorner = (values: CornerValues, index: number, next: number, anchored: boolean): CornerValues =>
  anchored
    ? [next, next, next, next]
    : (values.map((value, i) => (i === index ? next : value)) as unknown as CornerValues)

/** Linking the corners collapses them onto the active one: the user keeps what they were editing. */
export const anchorCorners = (values: CornerValues, index = 0): CornerValues => {
  const value = cornerValue(values, index)
  return [value, value, value, value]
}

export const isUniform = (values: CornerValues): boolean => values.every((value) => value === values[0])

export const maxCorner = (values: CornerValues): number => Math.max(...values)
