// analysis.ts — AS-05 contract for the audio hub, plus the pure helpers the runtime uses.
// One immutable frame per engine update; per-row source settings (division, pulse preset,
// snap mode) are applied here so the engine never carries a second, duplicated trim.

export type BpmDivision = '1/1' | '1/2' | '1/4' | '1/8' | '1/16'
export const BPM_DIVISIONS: readonly BpmDivision[] = ['1/1', '1/2', '1/4', '1/8', '1/16']
export const DIVISION_BEATS: Record<BpmDivision, number> = {
  '1/1': 4, '1/2': 2, '1/4': 1, '1/8': 0.5, '1/16': 0.25,
}

export type PulsePreset = 'default' | 'punchy' | 'soft'
export const PULSE_PRESETS: Record<PulsePreset, { attack: number; sustain: number; releaseMs: number; gate: number }> = {
  default: { attack: 1, sustain: 0.7, releaseMs: 140, gate: 0.05 },
  punchy: { attack: 1, sustain: 0.35, releaseMs: 90, gate: 0.08 },
  soft: { attack: 0.75, sustain: 0.9, releaseMs: 220, gate: 0.03 },
}

export type SnapMode = 'bpm' | 'db'

export type RowAnalysis = {
  bpmDivision: BpmDivision
  pulsePreset: PulsePreset
  pulseGate: number
  snapMode: SnapMode
  snapDivision: BpmDivision
  snapGate: number
  snapHoldMs: number
}

export const DEFAULT_ROW_ANALYSIS: RowAnalysis = {
  bpmDivision: '1/4',
  pulsePreset: 'default',
  pulseGate: PULSE_PRESETS.default.gate,
  snapMode: 'bpm',
  snapDivision: '1/4',
  snapGate: 0.2,
  snapHoldMs: 250,
}

const clamp01 = (value: number): number => (!Number.isFinite(value) ? 0 : value < 0 ? 0 : value > 1 ? 1 : value)

export const clampRowAnalysis = (partial?: Partial<RowAnalysis> | null): RowAnalysis => {
  const p = partial ?? {}
  const division = (value: unknown, fallback: BpmDivision): BpmDivision =>
    BPM_DIVISIONS.includes(value as BpmDivision) ? value as BpmDivision : fallback
  const preset = (value: unknown): PulsePreset =>
    value === 'punchy' || value === 'soft' ? value : 'default'
  const mode = (value: unknown): SnapMode => value === 'db' ? 'db' : 'bpm'
  const hold = Number(p.snapHoldMs)
  return {
    bpmDivision: division(p.bpmDivision, DEFAULT_ROW_ANALYSIS.bpmDivision),
    pulsePreset: preset(p.pulsePreset),
    pulseGate: clamp01(Number.isFinite(Number(p.pulseGate)) ? Number(p.pulseGate) : DEFAULT_ROW_ANALYSIS.pulseGate),
    snapMode: mode(p.snapMode),
    snapDivision: division(p.snapDivision, DEFAULT_ROW_ANALYSIS.snapDivision),
    snapGate: clamp01(Number.isFinite(Number(p.snapGate)) ? Number(p.snapGate) : DEFAULT_ROW_ANALYSIS.snapGate),
    snapHoldMs: Number.isFinite(hold) ? Math.max(50, Math.min(1000, hold)) : DEFAULT_ROW_ANALYSIS.snapHoldMs,
  }
}

export type BpmFrame = {
  value: number | null
  confidence: number
  /** fractional beat, 0..1 */
  phase: number
  /** absolute beats since the phase anchor; the runtime counts division boundaries */
  beat: number
  source: 'detected' | 'manual' | 'none'
  locked: boolean
}

export type PulseFrame = {
  /** attack envelope per analysis preset; the row picks one */
  attack: Record<PulsePreset, number>
  sustain: number
}

/** T144: the three band levels carried by the frame, 0..1 (byte/255 mean of the spectrum). */
export type AnalysisBands = { low: number; mid: number; high: number }
/** T144: cumulative onset counters, one per detector band. */
export type AnalysisOnsets = { kick: number; snare: number; hihat: number; low: number }

export type AnalysisFrame = {
  time: number
  playing: boolean
  level: number
  bands: AnalysisBands
  onsets: AnalysisOnsets
  bpm: BpmFrame
  pulse: PulseFrame
}

export const EMPTY_ANALYSIS: AnalysisFrame = {
  time: 0,
  playing: false,
  level: 0,
  bands: { low: 0, mid: 0, high: 0 },
  onsets: { kick: 0, snare: 0, hihat: 0, low: 0 },
  bpm: { value: null, confidence: 0, phase: 0, beat: 0, source: 'none', locked: false },
  pulse: { attack: { default: 0, punchy: 0, soft: 0 }, sustain: 0 },
}

/** The frame's band split: low < 250 Hz, mid < 2 kHz, high above. */
export const FRAME_BAND_EDGES = { low: 250, mid: 2000 } as const

/** True for the default wide band, which keeps reading the whole-track level. */
export const isFullBand = (band?: [number, number] | null): boolean => {
  if (!band) return true
  const lo = Math.max(20, Math.min(band[0], band[1]))
  const hi = Math.min(20000, Math.max(band[0], band[1]))
  return lo <= 25 && hi >= 19000
}

/**
 * T144: a binding's Hz band maps to one of the frame's three bands by geometric centre. The frame is
 * computed once per tick by the engine, so two rows with different bands read different curves in the
 * same frame without a second analyser.
 */
export const frameBandOf = (bands: AnalysisBands, band?: [number, number] | null): number => {
  if (!band || !Number.isFinite(band[0]) || !Number.isFinite(band[1])) return bands.low
  const lo = Math.max(20, Math.min(band[0], band[1]))
  const hi = Math.min(20000, Math.max(band[0], band[1]))
  const centre = Math.sqrt(lo * hi)
  if (centre < FRAME_BAND_EDGES.low) return bands.low
  if (centre < FRAME_BAND_EDGES.mid) return bands.mid
  return bands.high
}

/** T144: onset counter for a source key, same mapping as the engine's `onsetBand`. */
export const frameOnsetOf = (onsets: AnalysisOnsets, key: string): number =>
  key === 'snare' ? onsets.snare
    : key === 'hihat' ? onsets.hihat
      : key === 'low-freq' ? onsets.low
        : onsets.kick

/** AS-05: regularity (sd/mean) weighted with the number of observed intervals. */
export const bpmConfidence = (intervals: readonly number[]): number => {
  const values = intervals.filter((value) => Number.isFinite(value) && value > 0)
  if (!values.length) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  if (!(mean > 0)) return 0
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  const sd = Math.sqrt(variance)
  const consistency = 1 - Math.min(1, sd / mean)
  const count = Math.min(1, values.length / 8)
  return clamp01(0.7 * consistency + 0.3 * count)
}

export const bpmLocked = (confidence: number, intervalCount: number): boolean =>
  confidence >= 0.6 && intervalCount >= 4

/** Absolute beats since the anchor; negative time is clamped to the anchor. */
export const bpmBeatOf = (time: number, anchor: number, bpm: number): number => {
  if (!Number.isFinite(time) || !Number.isFinite(anchor) || !Number.isFinite(bpm) || bpm <= 0) return 0
  return Math.max(0, (time - anchor) * (bpm / 60))
}

export const bpmPhaseOf = (time: number, anchor: number, bpm: number): number => {
  const beat = bpmBeatOf(time, anchor, bpm)
  return beat - Math.floor(beat)
}

/** Index of the division cell at an absolute beat. */
export const bpmBoundary = (beat: number, division: BpmDivision): number => {
  const span = DIVISION_BEATS[division] || 1
  return Math.floor(Math.max(0, beat) / span)
}

/** Pulse mix: weights are ceilings, the attack leads and the sustain fills underneath. */
export const pulseMix = (attack: number, sustain: number, preset: PulsePreset): number => {
  const spec = PULSE_PRESETS[preset] ?? PULSE_PRESETS.default
  return clamp01(Math.max(clamp01(attack) * spec.attack, clamp01(sustain) * spec.sustain))
}

/** Rising edge above the user gate; the close threshold is lower, so a wobbling attack cannot chatter. */
export const pulseGateTrigger = (attack: number, gate: number, wasOpen: boolean): { trigger: boolean; open: boolean } => {
  const value = clamp01(attack)
  const threshold = Math.max(0.001, clamp01(gate))
  const open = value >= threshold
  return { trigger: open && !wasOpen, open: value >= threshold * 0.8 }
}

export type SnapState = {
  held: number
  at: number
  boundary: number
  open: boolean
}

export const createSnapState = (): SnapState => ({ held: 0, at: -1e9, boundary: -1, open: false })

/**
 * Snap & Hold: sample the normalized level on the trigger, hold it for `holdMs`, then release.
 * BPM mode uses division boundaries (only when the tempo is locked); dB mode uses a gate
 * with hysteresis. The trigger never retriggers its own hold.
 */
export const stepSnap = (
  state: SnapState,
  input: {
    mode: SnapMode
    level: number
    beat: number
    division: BpmDivision
    gate: number
    holdMs: number
    nowMs: number
    locked: boolean
  },
): { held: number; trigger: boolean } => {
  const level = clamp01(input.level)
  let trigger = false
  if (input.mode === 'bpm') {
    if (!input.locked) {
      state.boundary = -1
      state.open = false
      state.held = 0
      state.at = -1e9
    } else {
      const boundary = bpmBoundary(input.beat, input.division)
      if (state.boundary < 0 || boundary < state.boundary) state.boundary = boundary
      else if (boundary > state.boundary) {
        state.boundary = boundary
        trigger = true
      }
    }
  } else {
    const gate = clamp01(input.gate)
    const open = level >= gate
    trigger = open && !state.open
    state.open = level >= gate * 0.85
  }

  if (trigger) {
    state.held = level
    state.at = input.nowMs
  }
  const hold = Number.isFinite(input.holdMs) ? Math.max(0, input.holdMs) : 250
  const held = input.nowMs - state.at <= hold ? state.held : 0
  return { held, trigger }
}
