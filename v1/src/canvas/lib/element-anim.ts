// element-anim.ts — T161/S7: the animation layer over the element transform.
//
// Three pure pieces, kept out of the render loop so they are unit-tested:
// - relaxValue: one exponential step of a value toward its target (wrapping the short way);
// - easeAt: the easing catalogue (enter/exit presets);
// - stepPresetFade: the crossfade bookkeeping of the displayed cells with enter/exit easing.
//
// The same preset shapes the manual edit and the audio reactivity: both go through this layer.

/** One exponential step. `k` is 1 - exp(-dt/tau). Snaps exactly to the target when close. */
export const relaxValue = (from: number, to: number, k: number, wrap = 0): number => {
  if (!Number.isFinite(from)) return to
  let d = to - from
  if (wrap > 0) d -= Math.round(d / wrap) * wrap
  if (Math.abs(d) < 1e-3) return to
  return from + d * Math.max(0, Math.min(1, k))
}

export type EasingName = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'expo-out' | 'spring'

const clamp01 = (value: number): number => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))

/**
 * Easing curve on [0, 1]. `spring` is an underdamped settle and may overshoot 1 in the middle
 * (the fade and the glide clamp it); every other curve stays inside.
 */
export const easeAt = (name: EasingName, t: number): number => {
  const x = clamp01(t)
  if (x >= 1) return 1
  switch (name) {
    case 'linear': return x
    case 'ease-in': return x * x
    case 'ease-out': return 1 - (1 - x) * (1 - x)
    case 'ease-in-out': return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x)
    case 'expo-out': return x === 0 ? 0 : 1 - 2 ** (-10 * x)
    case 'spring': return 1 - Math.exp(-6 * x) * Math.cos(9 * x)
  }
}

export type AnimationPreset = {
  id: string
  label: string
  /** easing while a cell enters the display */
  enter: EasingName
  /** easing while a cell leaves it */
  exit: EasingName
  /** one transition, milliseconds */
  durationMs: number
}

export const ANIMATION_PRESETS: readonly AnimationPreset[] = [
  { id: 'smooth', label: 'Smooth', enter: 'ease-out', exit: 'ease-in', durationMs: 140 },
  { id: 'snap', label: 'Snap', enter: 'expo-out', exit: 'ease-in', durationMs: 60 },
  { id: 'float', label: 'Float', enter: 'ease-in-out', exit: 'ease-in-out', durationMs: 320 },
  { id: 'spring', label: 'Spring', enter: 'spring', exit: 'ease-out', durationMs: 420 },
]

export const DEFAULT_ANIMATION: AnimationPreset = ANIMATION_PRESETS[0]

export type PresetFadeEntry<T> = { cell: T; fade: number; /** 0..1 transition progress */ progress: number }

/**
 * Advance the crossfade with enter/exit easing: displayed keys rise to 1, keys that left fall
 * back to 0 and are dropped when the transition completes. At rest every entry is exactly 1.
 */
export const stepPresetFade = <T>(
  previous: ReadonlyMap<number, PresetFadeEntry<T>>,
  displayed: ReadonlyMap<number, T>,
  dtMs: number,
  preset: AnimationPreset = DEFAULT_ANIMATION,
): Map<number, PresetFadeEntry<T>> => {
  const step = Math.max(0, Number.isFinite(dtMs) ? dtMs : 0) / Math.max(1, preset.durationMs)
  const next = new Map<number, PresetFadeEntry<T>>()
  for (const [key, cell] of displayed) {
    const progress = Math.min(1, (previous.get(key)?.progress ?? 0) + step)
    next.set(key, { cell, progress, fade: clamp01(easeAt(preset.enter, progress)) })
  }
  for (const [key, prev] of previous) {
    if (next.has(key)) continue
    const progress = prev.progress - step
    if (progress <= 0) continue
    next.set(key, { cell: prev.cell, progress, fade: clamp01(1 - easeAt(preset.exit, 1 - progress)) })
  }
  return next
}

/** The fade curve a preset draws, for the preview (progress 0..1 sampled at `steps`). */
export const previewFade = (preset: AnimationPreset, steps = 24): number[] => {
  const out: number[] = []
  for (let i = 0; i <= steps; i++) out.push(clamp01(easeAt(preset.enter, i / Math.max(1, steps))))
  return out
}
