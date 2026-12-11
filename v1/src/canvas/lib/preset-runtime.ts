// preset-runtime.ts — one pure runtime for every enabled dock row.
// The active row is UI state only. This module owns per-row signal state and composes one frame.
import {
  applyCurve, autoGain, configFromPreset, createFollowerState, createGainState,
  glide, responseTau, shapeCellSignal,
  type CellAudioConfig, type CellCoord, type FollowerState, type GainState, type ReactionKey,
  type SnapTrigger, type Stem,
} from './audio.ts'
import {
  DEFAULT_ROW_ANALYSIS, PULSE_PRESETS, bpmBoundary, clampRowAnalysis, createSnapState, pulseGateTrigger, pulseMix, stepSnap,
  frameBandOf, frameOnsetOf, isFullBand,
  type AnalysisFrame, type RowAnalysis, type SnapState,
} from './analysis.ts'
import { PRESET_COPY } from './preset-copy.ts'
import { CELL_TARGET_CONTRACTS, type CellTargetPath } from './modulation-catalog.ts'
import { canonicalCellProperty, CELL_PROPERTIES, type CellValues } from './cell-field.ts'
import { cellsToEdge, stepOffset } from './cell-travel.ts'
import type { ElementFrame } from './element-transform.ts'
import {
  PROPERTY_PATHS, PROPERTY_SPAN, deltaFor, deltaForEffect, moveSign, targetKey,
  type DancingDelta, type DancingScope, type Modulation, type PropertyPath,
} from './modulation.ts'

export type RuntimeSampleReader = {
  value(key: ReactionKey, opts?: { band?: [number, number]; trigger?: SnapTrigger; stem?: Stem }): number
  onsetCount(key: ReactionKey | number): number
  analysis(): AnalysisFrame
}

export type RuntimeModulation = Modulation & {
  rowId: string
  scope: 'shape' | 'cells'
  cells: CellCoord[]
  effectScope?: DancingScope
  /** AS-06: the row's single signed depth, in the target's own unit. */
  depth: number
  /** AS-05: source-owned analysis settings. */
  analysis: RowAnalysis
  signal: CellAudioConfig
}

export type CellModulation = {
  scaleDelta: number
  rotationDelta: number
  alphaDelta: number
  /** AS-09 absolute cell override; mask 1 means the axis is owned by a Cells row */
  offsetX: number
  offsetY: number
  offsetMaskX: number
  offsetMaskY: number
  /** S3/spec 144: the axis rolls in the extended domain (loop) instead of exiting */
  offsetWrapX: number
  offsetWrapY: number
  radiusDelta: number
  innerRadiusDelta: number
  paddingDelta: number
  roundnessDelta: number
  aspectDelta: number
  goopForceDelta: number
  /** T208: absolute values from a range modulation, per canonical property name */
  absolute?: Partial<CellValues>
  active: boolean
}

export type RuntimeModulationReading = {
  id: string
  rowId: string
  target: string
  source: string
  scope: 'shape' | 'cells'
  cellCount: number
  cells: CellCoord[]
  amount: number
  delta: number
  applied: boolean
  reason?: 'disabled' | 'conflict' | 'no-cells' | 'no-ink' | 'no-geometry'
  steps?: number
  /** T208: the pinned value when the row has a range (the Inspector reads it as the live value) */
  absolute?: number
}

export type RuntimeMove = {
  rowId: string
  target: 'cell.offsetX' | 'cell.offsetY'
  cells: CellCoord[]
  selection: CellCoord[]
  dx: number
  dy: number
  wrapX: boolean
  wrapY: boolean
}

export type RuntimeFrame = {
  properties: Record<PropertyPath, number>
  /** T208: absolute shape values from a range modulation - they replace the base + delta. */
  absolute: Record<string, number>
  /** Element-layer deltas, composed over the element base by the renderer. */
  element: ElementFrame
  /** T208: absolute element values from a range modulation (same keys as the element deltas). */
  elementAbsolute: Record<string, number>
  cells: Record<string, CellModulation>
  dancing: DancingDelta
  dancingEnabled: boolean
  dancingScope: DancingScope
  dancingDrive: number
  modulations: RuntimeModulationReading[]
  moves: RuntimeMove[]
  selections: Record<string, CellCoord[]>
  conflicts: string[]
}

type DriveState = {
  follower: FollowerState
  gain: GainState
  gainAttack: GainState
  gainSustain: GainState
  glide: { value: number }
  steps: number
  lastOnset: number
  scopeKey: string
  range: number
  applied: number
  originCells: CellCoord[]
  /** BPM division boundary already consumed by this row. */
  boundary: number
  /** Pulse gate state for the rising-edge trigger. */
  gateOpen: boolean
  /** dB gate state for the rising-edge trigger. */
  dbOpen: boolean
  /** Continuous pingpong phase for element offsets (cells travelled; resets on trigger). */
  pingPhase: number
  /** Pingpong has received its first trigger and is animating. */
  pingActive: boolean
  /** Snap & Hold latch, sampled level and value for the current frame. */
  snap: SnapState
  snapValue: number
  snapTriggered: boolean
}

const state = (): DriveState => ({
  follower: createFollowerState(), gain: createGainState(), gainAttack: createGainState(), gainSustain: createGainState(),
  glide: { value: 0 }, steps: 0, lastOnset: -1, scopeKey: '', range: 0, applied: 0, originCells: [],
  boundary: -1, gateOpen: false, dbOpen: false, pingPhase: 0, pingActive: false,
  snap: createSnapState(), snapValue: 0, snapTriggered: false,
})

const emptyProperties = (): Record<PropertyPath, number> =>
  Object.fromEntries(PROPERTY_PATHS.map((path) => [path, 0])) as Record<PropertyPath, number>

const emptyElement = (): ElementFrame => ({
  offsetX: 0, offsetY: 0, rotation: 0, scale: 0, opacity: 0, wrapX: 0, wrapY: 0,
  gridOffsetX: 0, gridOffsetY: 0, gridWrapX: 0, gridWrapY: 0,
})

const isElementTarget = (target: PropertyPath): target is 'element.offsetX' | 'element.offsetY' | 'element.rotation' | 'element.scale' | 'element.opacity' =>
  target.startsWith('element.')

/** AS-03: the conflict key is layer/target/scope. Element and cell targets are already namespaced;
 *  the canonical alias and the scope prevent a false duplicate between a global and a group row. */
const conflictKey = (target: Modulation['target'], scope: 'shape' | 'cells'): string => {
  const key = targetKey(target)
  if (!key.startsWith('cell.')) return key
  const alias = key === 'cell.offset' ? 'cell.offsetX' : key
  const property = canonicalCellProperty(alias)
  const canonical = property ? CELL_PROPERTIES[property].target : alias
  return `${canonical}:${scope}`
}

const windowOf = (mod: RuntimeModulation): [number, number] | null => {
  const range = mod.reactivity?.range
  if (!range || !Number.isFinite(range[0]) || !Number.isFinite(range[1]) || range[0] === range[1]) return null
  // the window never leaves the values the target actually has
  const span = typeof mod.target === 'string' ? PROPERTY_SPAN[mod.target as PropertyPath] : undefined
  const from = span ? Math.max(span[0], Math.min(span[1], range[0])) : range[0]
  const to = span ? Math.max(span[0], Math.min(span[1], range[1])) : range[1]
  return [from, to]
}

/**
 * T202/T208: the range is the modulation window of the parameter; its width is the travel the
 * signal covers. `depth` stays the derived signed width (dock cell, old data), so a row without a
 * range keeps behaving exactly as before.
 */
const travelOf = (mod: RuntimeModulation): number => {
  const win = windowOf(mod)
  return win ? win[1] - win[0] : mod.depth
}

const duplicateScopedTargets = (mods: readonly RuntimeModulation[]): string[] => {
  const byKey = new Map<string, RuntimeModulation[]>()
  for (const mod of mods) {
    if (!mod.enabled) continue
    const key = conflictKey(mod.target, mod.scope)
    const list = byKey.get(key)
    if (list) list.push(mod)
    else byKey.set(key, [mod])
  }
  const out: string[] = []
  for (const [key, list] of byKey) {
    if (list.length < 2) continue
    // T191: a shape row owns the whole path. Two cells rows clash only where they share a
    // cell: disjoint groups on the same parameter are legitimate.
    if (list[0].scope === 'shape') { out.push(key); continue }
    const owner = new Map<string, string>()
    let clash = false
    for (const mod of list) {
      for (const c of mod.cells) {
        const k = cellKey(c)
        const prev = owner.get(k)
        if (prev !== undefined && prev !== mod.id) { clash = true; break }
        owner.set(k, mod.id)
      }
      if (clash) break
    }
    if (clash) out.push(key)
  }
  return out.sort()
}

const emptyCell = (): CellModulation => ({
  scaleDelta: 0, rotationDelta: 0, alphaDelta: 0, offsetX: 0, offsetY: 0, offsetMaskX: 0, offsetMaskY: 0, offsetWrapX: 0, offsetWrapY: 0,
  radiusDelta: 0, innerRadiusDelta: 0, paddingDelta: 0,
  roundnessDelta: 0, aspectDelta: 0, goopForceDelta: 0, active: false,
})

const copyCells = (cells: readonly CellCoord[]): CellCoord[] => cells.map((c) => ({ x: c.x, y: c.y }))

/** Compile every bound row. No active-row id is accepted, so execution cannot depend on editing state. */
export const compilePresetRows = (rows: readonly PresetRowLike[]): RuntimeModulation[] => {
  const out: RuntimeModulation[] = []
  for (const row of rows) {
    const preset = PRESET_COPY.find((p) => p.id === row.presetId)
    const base = configFromPreset(preset?.engine ?? 'level')
    const analysis = clampRowAnalysis(row.analysis ?? DEFAULT_ROW_ANALYSIS)
    const depth = Number.isFinite(row.depth) ? Number(row.depth) : 0
    for (const m of row.modulations) {
      const pulse = PULSE_PRESETS[analysis.pulsePreset] ?? PULSE_PRESETS.default
      const signal: CellAudioConfig = {
        ...base,
        // T203: the Response block trims the source's own config (sparse: missing keys inherit)
        ...(row.signal ?? {}),
        devPreset: preset?.id,
        reactTo: preset?.reactTo ?? (m.source as ReactionKey),
        // T213: a row without a source drives nothing - the dock's source cell warns
        enabled: row.enabled && m.enabled !== false && row.presetId.length > 0,
        sensitivity: row.sensitivity,
        band: [...row.band],
        curve: row.reactivity.curve,
        // Pulse weights are analysis-owned; the row only picks the preset and trims the gate.
        ...(base.channels ? { channels: { attack: pulse.attack, sustain: pulse.sustain } } : {}),
      }
      out.push({
        ...m,
        id: `row:${row.id}:${m.id}`,
        source: preset?.reactTo ?? m.source,
        enabled: row.enabled && m.enabled !== false,
        reactivity: {
          ...m.reactivity,
          band: [...row.band],
          response: row.reactivity.response ?? m.reactivity.response,
          curve: row.reactivity.curve,
          channels: base.channels,
        },
        depth,
        analysis,
        rowId: row.id,
        scope: row.scope,
        cells: copyCells(row.cells),
        effectScope: row.effectScope,
        signal,
      })
    }
  }
  return out
}

// Structural row type keeps the runtime independent from React while still accepting PresetRow.
export type PresetRowLike = {
  id: string
  scope: 'shape' | 'cells'
  cells: CellCoord[]
  presetId: string
  sensitivity: number
  /** AS-06: signed depth; absent means 0 (no modulation). */
  depth?: number
  band: [number, number]
  enabled: boolean
  reactivity: {
    curve: 'linear' | 'exp' | 'spring'
    response?: number
  }
  /** AS-10: source-owned settings; absent means the defaults. */
  analysis?: RowAnalysis
  /** T203: Response trims over the source config (threshold, attack, release). */
  signal?: { threshold?: number; attack?: number; release?: number; autoGain?: boolean }
  modulations: Modulation[]
  effectScope?: DancingScope
}

const readSample = (
  reader: RuntimeSampleReader,
  mod: RuntimeModulation,
  active: boolean,
  frame: AnalysisFrame,
) => {
  if (!active) return { raw: 0, attack: 0, sustain: 0, frame }
  if (mod.signal.channels) {
    return {
      raw: 0,
      attack: frame.pulse.attack[mod.analysis.pulsePreset] ?? 0,
      sustain: frame.pulse.sustain,
      frame,
    }
  }
  // T144: a dB binding with its own band reads the frame's band, not the whole-track level. The
  // default wide band keeps the old behaviour; every other source stays on the engine reader.
  if (mod.source.toLowerCase() === 'db') {
    const raw = isFullBand(mod.reactivity.band)
      ? frame.level
      : frameBandOf(frame.bands, mod.reactivity.band)
    return { raw, attack: 0, sustain: 0, frame }
  }
  return {
    raw: reader.value(mod.source as ReactionKey, { band: mod.reactivity.band }),
    attack: 0,
    sustain: 0,
    frame,
  }
}

// AS-02/AS-11: pausa e disable devono arrivare al base in ~200 ms, non restare a metà.
const RETURN_TAU = 0.05

const drive = (sample: ReturnType<typeof readSample>, mod: RuntimeModulation, st: DriveState, input: {
  dt: number; active: boolean; playing: boolean; autoGain: boolean
}) => {
  if (!input.active || !input.playing) {
    // Paused means no signal, not a frozen envelope: zero the follower too, otherwise its release
    // keeps the value alive past the 200 ms return window.
    st.follower.value = 0
    st.glide.value = glide(st.glide.value, 0, Math.min(input.dt, 1 / 30), RETURN_TAU)
    return { signal: 0, tau: RETURN_TAU }
  }
  const cfg = { ...mod.signal, autoGain: mod.signal.autoGain ?? input.autoGain }
  let source = sample.raw
  if (mod.signal.devPreset === 'Snap & Hold') source = st.snapValue
  else if (cfg.channels) {
    const on = cfg.autoGain !== false
    const a = on ? autoGain(st.gainAttack, applyCurve(sample.attack, cfg.curve), input.dt) : applyCurve(sample.attack, cfg.curve)
    const s = on ? autoGain(st.gainSustain, applyCurve(sample.sustain, cfg.curve), input.dt) : applyCurve(sample.sustain, cfg.curve)
    source = pulseMix(a, s, mod.analysis.pulsePreset)
  }
  // Pulse and Snap already arrive shaped: the engine owns their envelope and hold. Running the
  // generic threshold/follower again would duplicate the analysis and stretch the preset release.
  const bypassEnvelope = !!cfg.channels || mod.signal.devPreset === 'Snap & Hold'
  const shaper = bypassEnvelope ? { ...cfg, threshold: 0, attack: 0, release: 0 } : cfg
  const shaped = shapeCellSignal(source, shaper, input.dt, st.follower)
  const curved = applyCurve(shaped, mod.reactivity.curve)
  // A held level is already normalized: a constant window would otherwise be auto-gained to zero.
  const useGain = cfg.autoGain !== false && mod.signal.devPreset !== 'Snap & Hold'
  const signal = useGain ? autoGain(st.gain, curved, input.dt) : curved
  return {
    signal,
    tau: input.playing ? responseTau(mod.reactivity.response) : RETURN_TAU,
  }
}

/**
 * One step trigger per source: onsets, BPM division, Pulse gate, Snap mode or the dB gate.
 * BPM and Snap only fire when the tempo is locked (or manual); a silent source is inactive,
 * not a synthetic clock. The state is per row, so two rows can use different divisions.
 */
const stepTriggers = (
  mod: RuntimeModulation,
  st: DriveState,
  reader: RuntimeSampleReader,
  frame: AnalysisFrame,
): number => {
  const preset = mod.signal.devPreset
  if (preset === 'BPM') {
    if (!frame.bpm.locked || frame.bpm.value == null) { st.boundary = -1; return 0 }
    const boundary = bpmBoundary(frame.bpm.beat, mod.analysis.bpmDivision)
    if (st.boundary < 0 || boundary < st.boundary) { st.boundary = boundary; return 0 }
    const count = boundary - st.boundary
    st.boundary = boundary
    return Math.min(3, Math.max(0, count))
  }
  if (preset === 'Pulse') {
    const attack = frame.pulse.attack[mod.analysis.pulsePreset] ?? 0
    const next = pulseGateTrigger(attack, mod.analysis.pulseGate, st.gateOpen)
    st.gateOpen = next.open
    return next.trigger ? 1 : 0
  }
  if (preset === 'Snap & Hold') {
    const trigger = st.snapTriggered
    st.snapTriggered = false
    return trigger ? 1 : 0
  }
  if (preset === 'dB') {
    const open = frame.level >= 0.5
    const trigger = open && !st.dbOpen
    st.dbOpen = frame.level >= 0.45
    return trigger ? 1 : 0
  }
  const onsets = frameOnsetOf(frame.onsets, mod.source)
  if (st.lastOnset < 0) { st.lastOnset = onsets; return 0 }
  const count = onsets - st.lastOnset
  st.lastOnset = onsets
  return Math.min(3, Math.max(0, count))
}

// AS-06: positive depth is user-facing (bigger size, more opacity, rounder corner). The packed
// cell adapter still stores the legacy "shrink/reduction" magnitude, so these targets invert once.
const userFacingCellDelta = (target: PropertyPath, delta: number): number =>
  target === 'cell.size' || target === 'cell.scale' || target === 'cell.opacity'
    || target === 'cell.cornerRadius' || target === 'cell.innerRadius'
    ? -delta
    : delta

const applyCellTarget = (cell: CellModulation, target: PropertyPath, delta: number) => {
  if (target === 'cell.size' || target === 'cell.scale') cell.scaleDelta += delta
  else if (target === 'cell.rotation') cell.rotationDelta += delta
  else if (target === 'cell.opacity') cell.alphaDelta += delta
  else if (target === 'cell.offsetX' || target === 'cell.offset') { cell.offsetX = delta; cell.offsetMaskX = 1 }
  else if (target === 'cell.offsetY') { cell.offsetY = delta; cell.offsetMaskY = 1 }
  else if (target === 'cell.cornerRadius') cell.radiusDelta += delta
  else if (target === 'cell.roundness') cell.roundnessDelta += delta
  else if (target === 'cell.aspect') cell.aspectDelta += delta
  else if (target === 'cell.innerRadius') cell.innerRadiusDelta += delta
  else if (target === 'cell.padding') cell.paddingDelta += delta
  else if (target === 'cell.goopForce' || target === 'cell.orthoAttraction' || target === 'cell.diagAttraction') cell.goopForceDelta += delta
}

/** A group Cells row replaces the global Cells row on its selected cells; other targets compose. */
type CellTargetValue = { global?: number; group?: number; absolute?: number }
const recordCellTarget = (
  targets: Map<string, Map<PropertyPath, CellTargetValue>>,
  coord: CellCoord,
  target: PropertyPath,
  delta: number,
  scope: 'shape' | 'cells',
) => {
  const key = `${coord.x}:${coord.y}`
  const byTarget = targets.get(key) ?? new Map<PropertyPath, CellTargetValue>()
  const value = byTarget.get(target) ?? {}
  if (scope === 'cells') value.group = delta
  else value.global = (value.global ?? 0) + delta
  byTarget.set(target, value)
  targets.set(key, byTarget)
}

/** T208: the range defines the value itself; it replaces any base + delta on that cell. */
const recordCellAbsolute = (
  targets: Map<string, Map<PropertyPath, CellTargetValue>>,
  coord: CellCoord,
  target: PropertyPath,
  value: number,
) => {
  const key = `${coord.x}:${coord.y}`
  const byTarget = targets.get(key) ?? new Map<PropertyPath, CellTargetValue>()
  byTarget.set(target, { ...(byTarget.get(target) ?? {}), absolute: value })
  targets.set(key, byTarget)
}

const composeCellTargets = (
  cells: Record<string, CellModulation>,
  targets: Map<string, Map<PropertyPath, CellTargetValue>>,
) => {
  for (const [key, byTarget] of targets) {
    const cell = cells[key] ?? emptyCell()
    for (const [target, value] of byTarget) {
      if (value.absolute !== undefined) {
        const name = canonicalCellProperty(target)
        if (name) {
          cell.absolute = { ...(cell.absolute ?? {}), [name]: value.absolute }
          cell.active = true
        }
        continue
      }
      const delta = value.group !== undefined ? value.group : (value.global ?? 0)
      applyCellTarget(cell, target, delta)
      if (Math.abs(delta) > 1e-7) cell.active = true
    }
    cells[key] = cell
  }
}

const cellKey = (c: CellCoord) => `${c.x}:${c.y}`
const sameCells = (a: readonly CellCoord[], b: readonly CellCoord[]) => {
  if (a.length !== b.length) return false
  const ak = a.map(cellKey).sort()
  const bk = b.map(cellKey).sort()
  return ak.every((key, i) => key === bk[i])
}

const concaveFillets = (coord: CellCoord, filled: Set<string>, cols: number, rows: number): CellCoord[] => {
  const out: CellCoord[] = []
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = coord.x + sx, y = coord.y + sy
    if (filled.has(`${coord.x + sx}:${coord.y}`) && filled.has(`${coord.x}:${coord.y + sy}`)
      && x >= 0 && y >= 0 && x < cols && y < rows && !filled.has(`${x}:${y}`)) out.push({ x, y })
  }
  return out
}

const cellHasGeometry = (coord: CellCoord, geometry: 'free-convex-corner' | 'concave-fillet', filled: Set<string>, cols: number, rows: number): boolean => {
  if (geometry === 'concave-fillet') return concaveFillets(coord, filled, cols, rows).length > 0
  const isFilled = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && filled.has(`${x}:${y}`)
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    if (!isFilled(coord.x + sx, coord.y) || !isFilled(coord.x, coord.y + sy)) return true
  }
  return false
}

const wrapMod = (v: number, size: number) => ((v % size) + size) % size

/** Triangle 0 → range → 0, periodic. The pingpong pulse and the loop overlay both use it. */
const pingPongValue = (phase: number, range: number): number => {
  const r = Math.max(0, Number.isFinite(range) ? range : 0)
  if (r <= 0) return 0
  const period = 2 * r
  const p = ((phase % period) + period) % period
  return p <= r ? p : period - p
}

/** T158: the travel that takes the ink FULLY out of the grid in `sign` direction (spec 141). */
const elementTravelLimit = (
  cells: readonly CellCoord[],
  axis: 'x' | 'y',
  sign: 1 | -1,
  cols: number,
  rows: number,
): number => {
  if (!cells.length) return 0
  let min = Infinity
  let max = -Infinity
  for (const cell of cells) {
    const value = axis === 'x' ? cell.x : cell.y
    if (value < min) min = value
    if (value > max) max = value
  }
  const count = axis === 'x' ? cols : rows
  // right/down: the leftmost ink must pass the far edge; left/up: the rightmost must pass 0
  return sign > 0 ? Math.max(0, count - min) : Math.max(0, max + 1)
}

const movedCells = (origin: readonly CellCoord[], dx: number, dy: number, cols: number, rows: number, wrapX: boolean, wrapY: boolean) =>
  origin.map((c) => ({
    x: wrapX ? wrapMod(c.x + dx, cols) : c.x + dx,
    y: wrapY ? wrapMod(c.y + dy, rows) : c.y + dy,
  }))

const isMovementTarget = (target: Modulation['target']) => target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset'

type CellOffset = { dx: number; dy: number; wrapX: boolean; wrapY: boolean }
const zeroOffset = (): CellOffset => ({ dx: 0, dy: 0, wrapX: false, wrapY: false })
const addOffset = (offsets: Map<string, CellOffset>, key: string, dx: number, dy: number, wrapX: boolean, wrapY: boolean) => {
  const prior = offsets.get(key) ?? zeroOffset()
  offsets.set(key, { dx: prior.dx + dx, dy: prior.dy + dy, wrapX: prior.wrapX || wrapX, wrapY: prior.wrapY || wrapY })
}
const totalOffset = (previous: Map<string, CellOffset>, current: Map<string, CellOffset>, key: string): CellOffset => {
  const a = previous.get(key) ?? zeroOffset()
  const b = current.get(key) ?? zeroOffset()
  return { dx: a.dx + b.dx, dy: a.dy + b.dy, wrapX: a.wrapX || b.wrapX, wrapY: a.wrapY || b.wrapY }
}

const originMap = (origins: readonly CellCoord[], offsets: Map<string, CellOffset>, cols: number, rows: number) => {
  const out = new Map<string, CellCoord>()
  for (const origin of origins) {
    const off = offsets.get(cellKey(origin)) ?? zeroOffset()
    const current = movedCells([origin], off.dx, off.dy, cols, rows, off.wrapX, off.wrapY)[0]
    out.set(cellKey(current), origin)
  }
  return out
}

const unionScope = (scopes: DancingScope[]): DancingScope => {
  if (scopes.includes('both')) return 'both'
  if (scopes.includes('cells') && scopes.includes('shape')) return 'both'
  return scopes[0] ?? 'both'
}

export const createPresetRuntime = () => {
  const states = new Map<string, DriveState>()
  const getState = (id: string) => {
    let st = states.get(id)
    if (!st) { st = state(); states.set(id, st) }
    return st
  }

  return {
    step(input: {
      rows: readonly PresetRowLike[]
      reader: RuntimeSampleReader
      dt: number
      audioActive: boolean
      playing: boolean
      autoGain: boolean
      grid: { cols: number; rows: number; filledCells: CellCoord[] }
      globalDepth?: number
      baseDancingScope?: DancingScope
    }): RuntimeFrame {
      const mods = compilePresetRows(input.rows)
      const conflicts = duplicateScopedTargets(mods)
      const properties = emptyProperties()
      const absolute: Record<string, number> = {}
      const elementAbsolute: Record<string, number> = {}
      const element = emptyElement()
      const cells: Record<string, CellModulation> = {}
      const cellTargets = new Map<string, Map<PropertyPath, CellTargetValue>>()
      const modulations: RuntimeModulationReading[] = []
      const moves: RuntimeMove[] = []
      const dancing: DancingDelta = {}
      let dancingEnabled = false
      let dancingDrive = 0
      const active = input.audioActive && mods.some((m) => m.enabled)
      const filledSet = new Set(input.grid.filledCells.map(cellKey))
      const movementStart = new Map(mods.map((m) => [m.id, getState(m.id).applied]))
      const previousCellFrame = new Map<string, CellOffset>()
      for (const mod of mods) {
        if (!mod.enabled || !isMovementTarget(mod.target)) continue
        const st = getState(mod.id)
        const axis = mod.target === 'cell.offsetY' ? 'y' : 'x'
        const applied = movementStart.get(mod.id) ?? 0
        const edge = mod.edge ?? 'stop'
        for (const origin of st.originCells) addOffset(previousCellFrame, cellKey(origin),
          axis === 'x' ? applied : 0, axis === 'y' ? applied : 0,
          axis === 'x' && edge === 'loop', axis === 'y' && edge === 'loop')
      }
      const cellFrame = new Map<string, CellOffset>()
      const frame = input.reader.analysis()
      // T191: one owner per (parameter, cell) in this frame. A cell cannot carry two bindings
      // for the same parameter; the first row in row order wins and the others skip that cell
      // only, so the rest of their group keeps working.
      const cellOwners = new Map<string, string>()
      const claimCell = (target: Modulation['target'], coord: CellCoord, rowId: string): boolean => {
        const key = `${conflictKey(target, 'cells')}|${cellKey(coord)}`
        const owner = cellOwners.get(key)
        if (owner !== undefined && owner !== rowId) return false
        cellOwners.set(key, rowId)
        return true
      }

      for (const mod of mods) {
        const st = getState(mod.id)
        // T208: the pinned value of this row (range in the target's own unit), for the Inspector
        let absoluteValue: number | undefined
        // shape rows still block a duplicated path whole; cells rows resolve per cell below
        const blocked = mod.scope === 'shape' && conflicts.includes(conflictKey(mod.target, mod.scope))
        if (mod.signal.devPreset === 'Snap & Hold') {
          if (active && mod.enabled && input.playing) {
            const snap = stepSnap(st.snap, {
              mode: mod.analysis.snapMode,
              level: frame.level,
              beat: frame.bpm.beat,
              division: mod.analysis.snapDivision,
              gate: mod.analysis.snapGate,
              holdMs: mod.analysis.snapHoldMs,
              nowMs: performance.now(),
              locked: frame.bpm.locked && frame.bpm.value != null,
            })
            st.snapValue = snap.held
            st.snapTriggered = snap.trigger
          } else {
            st.snap = createSnapState()
            st.snapValue = 0
            st.snapTriggered = false
          }
        }
        const driven = drive(readSample(input.reader, mod, active && mod.enabled && input.playing, frame), mod, st, {
          dt: input.dt, active: active && mod.enabled, playing: input.playing, autoGain: input.autoGain,
        })
        let delta = 0
        let applied = false
        let reason: RuntimeModulationReading['reason']
        if (!mod.enabled) reason = 'disabled'
        else if (blocked) reason = 'conflict'
        if (typeof mod.target === 'string') {
          if (isElementTarget(mod.target)) {
            const isOffset = mod.target === 'element.offsetX' || mod.target === 'element.offsetY'
            if (isOffset) {
              const axis = mod.target === 'element.offsetY' ? 'y' : 'x'
              const count = axis === 'x' ? input.grid.cols : input.grid.rows
              const edge = mod.edge ?? 'stop'
              const direction = mod.direction ?? (axis === 'x' ? 'right' : 'down')
              const scopeKey = `${mod.id}:${axis}:${input.grid.cols}:${input.grid.rows}:${direction}:${edge}`
              const live = mod.enabled && !blocked && active && input.playing && mod.scope === 'shape'
              const resetMotion = () => {
                st.scopeKey = scopeKey
                st.steps = 0
                st.lastOnset = -1
                st.boundary = -1
                st.gateOpen = false
                st.dbOpen = false
                st.glide.value = 0
                st.applied = 0
                st.pingPhase = 0
                st.pingActive = false
              }
              if (!live) {
                // AS-02/AS-11: pause, unload and source loss rewind to base. Disable gates the
                // output but keeps the internal state, so re-enabling resumes where it stopped.
                if (mod.enabled && !blocked) resetMotion()
              } else {
                if (st.scopeKey !== scopeKey) resetMotion()
                const depth = Math.max(0, Math.abs(mod.depth))
                const sign = moveSign(axis, direction)
                const limit = elementTravelLimit(input.grid.filledCells, axis, sign, input.grid.cols, input.grid.rows)
                const setOffset = (next: number, wrap: boolean) => {
                  if (axis === 'x') {
                    element.offsetX = next
                    if (wrap) element.wrapX = 1
                  } else {
                    element.offsetY = next
                    if (wrap) element.wrapY = 1
                  }
                }
                const setGrid = (next: number, wrap: boolean) => {
                  if (axis === 'x') {
                    element.gridOffsetX = next
                    if (wrap) element.gridWrapX = 1
                  } else {
                    element.gridOffsetY = next
                    if (wrap) element.gridWrapY = 1
                  }
                }
                if (depth <= 0) {
                  applied = false
                } else if (edge === 'stop') {
                  // Default: continuous drift of the INK only, clamped where the shape is fully
                  // out (spec 141). No gridOffset, no wrap: the grid stays intact, the pan stops.
                  const speed = Math.max(0.75, depth) * (0.35 + 0.65 * driven.signal)
                  st.applied = Math.min(limit, Math.max(0, st.applied + speed * input.dt))
                  setOffset(sign * st.applied, false)
                  setGrid(0, false)
                  applied = true
                } else if (edge === 'loop') {
                  // Loop: the INK keeps going and wraps on the axis; the grid never moves (spec 141:
                  // the ink travels between the cells, it does not move its grid). Add Ping Pong
                  // adds a continuous bounce on top of the stepped wrap.
                  st.steps += stepTriggers(mod, st, input.reader, frame)
                  const stepped = sign * stepOffset(st.steps, depth, count, 'loop')
                  let next = stepped
                  if (mod.addPingPong && limit > 0) {
                    const range = Math.min(depth, limit)
                    st.pingPhase += input.dt * Math.max(1, depth)
                    next += sign * pingPongValue(st.pingPhase, range)
                  }
                  delta = next - st.applied
                  st.applied = next
                  setOffset(next, true)
                  setGrid(0, false)
                  applied = true
                } else {
                  // Ping Pong: one continuous pulse of the INK per modulation trigger. The grid is
                  // untouched (no offset, no wrap): it bounces at depth or the grid edge and restarts
                  // from base on the next trigger.
                  const triggers = stepTriggers(mod, st, input.reader, frame)
                  if (triggers > 0) {
                    st.pingPhase = 0
                    st.pingActive = true
                  }
                  if (st.pingActive) {
                    const range = Math.min(depth, limit)
                    st.pingPhase += input.dt * Math.max(2, depth * 2)
                    const next = sign * pingPongValue(st.pingPhase, range)
                    delta = next - st.applied
                    st.applied = next
                    setOffset(next, false)
                    setGrid(0, false)
                  } else {
                    delta = 0
                    st.applied = 0
                  }
                  applied = true
                }
              }
            } else {
              const goal = travelOf(mod) * driven.signal
              st.glide.value = glide(st.glide.value, goal, Math.min(input.dt, 1 / 30), driven.tau)
              delta = st.glide.value
              applied = mod.enabled && !blocked && mod.scope === 'shape'
              if (applied) {
                if (mod.target === 'element.rotation') element.rotation = (element.rotation ?? 0) + delta
                else if (mod.target === 'element.scale') element.scale = (element.scale ?? 0) + delta
                else if (mod.target === 'element.opacity') element.opacity = (element.opacity ?? 0) + delta
                // T208: the range is the value itself, so the renderer can pin it absolutely
                const win = windowOf(mod)
                if (win) {
                  elementAbsolute[mod.target] = win[0] + st.glide.value
                  absoluteValue = elementAbsolute[mod.target]
                }
              }
            }
          } else if (mod.target === 'cell.offsetX' || mod.target === 'cell.offsetY' || mod.target === 'cell.offset') {
            const axis = mod.target === 'cell.offsetY' ? 'y' : 'x'
            const target: 'cell.offsetX' | 'cell.offsetY' = axis === 'y' ? 'cell.offsetY' : 'cell.offsetX'
            const whole = mod.motion === 'whole'
            const group = (whole ? input.grid.filledCells : mod.cells.filter((c) => filledSet.has(cellKey(c))))
              .filter((c) => c.x >= 0 && c.y >= 0 && c.x < input.grid.cols && c.y < input.grid.rows)
              .map((c) => ({ x: c.x, y: c.y }))
            // AS-09: a Cells offset is an override, not a grid write. The cell keeps its identity
            // and base coordinate; the packed field cancels the element translation on this axis.
            const live = mod.enabled && !blocked && mod.scope === 'cells' && group.length > 0 && active && input.playing
            applied = live
            if (!applied && mod.enabled && !blocked && !input.playing && group.length) reason = undefined
            else if (!applied && mod.enabled && !blocked && !group.length) reason = mod.cells.length ? 'no-ink' : 'no-cells'
            if (live) {
              const direction = mod.direction ?? (axis === 'x' ? 'right' : 'down')
              const edge = mod.edge ?? 'stop'
              const scopeKey = `${mod.rowId}:${axis}:${input.grid.cols}:${input.grid.rows}:${direction}:${edge}:${whole ? 'whole' : 'cells'}`
              if (st.scopeKey !== scopeKey) {
                st.scopeKey = scopeKey
                st.steps = 0
                st.lastOnset = -1
                st.boundary = -1
                st.gateOpen = false
                st.dbOpen = false
                st.glide.value = 0
                st.applied = 0
                st.originCells = copyCells(group)
                const sign = moveSign(axis, mod.direction)
                st.range = sign > 0
                  ? Math.min(...st.originCells.map((c) => cellsToEdge(axis === 'x' ? c.x : c.y, axis === 'x' ? input.grid.cols : input.grid.rows, 1)))
                  : Math.min(...st.originCells.map((c) => cellsToEdge(axis === 'x' ? c.x : c.y, axis === 'x' ? input.grid.cols : input.grid.rows, -1)))
              }
              st.steps += stepTriggers(mod, st, input.reader, frame)
              const range = Math.max(0, Math.abs(mod.depth))
              const count = axis === 'x' ? input.grid.cols : input.grid.rows
              const sign = moveSign(axis, mod.direction)
              const next = Math.round(sign * stepOffset(st.steps, range, count, edge))
              delta = next - st.applied
              st.applied = next
              // Keep the mask even when next is 0: an amount-0 row still owns the axis and keeps
              // the cell at its base while the element moves. No fill/target write happens here.
              let claimed = 0
              for (const coord of group) {
                if (!claimCell(target, coord, mod.rowId)) continue
                claimed++
                const key = cellKey(coord)
                const cell = cells[key] ?? emptyCell()
                // S3/spec 144: loop rolls in the extended domain; stop/pingpong keep exiting.
                if (axis === 'x') { cell.offsetX = next; cell.offsetMaskX = 1; cell.offsetWrapX = edge === 'loop' ? 1 : 0 }
                else { cell.offsetY = next; cell.offsetMaskY = 1; cell.offsetWrapY = edge === 'loop' ? 1 : 0 }
                cell.active = true
                cells[key] = cell
              }
              if (!claimed) applied = false
            } else if (mod.enabled && !blocked) {
              // Pause/remove returns the cell to base; disable only gates output and keeps its step.
              st.steps = 0
              st.lastOnset = -1
              st.boundary = -1
              st.gateOpen = false
              st.dbOpen = false
              st.glide.value = 0
              st.applied = 0
            }
          } else {
            const goal = travelOf(mod) * driven.signal
            st.glide.value = glide(st.glide.value, goal, Math.min(input.dt, 1 / 30), driven.tau)
            delta = st.glide.value
            let inkCells = mod.scope === 'cells' ? mod.cells.filter((c) => filledSet.has(cellKey(c))) : []
            const contract = CELL_TARGET_CONTRACTS[mod.target as CellTargetPath]
            if (contract?.geometry && inkCells.length) {
              inkCells = inkCells.filter((c) => cellHasGeometry(c, contract.geometry!, filledSet, input.grid.cols, input.grid.rows))
              if (!inkCells.length) reason = 'no-geometry'
            }
            const cellTarget = mod.target.startsWith('cell.')
            // Cell targets are consumed by the packed cell resolver, not by the shape properties.
            // A shape-scope Cells row is global across every filled cell; a cells row stays local.
            if (cellTarget && mod.scope === 'shape') inkCells = copyCells(input.grid.filledCells)
            // T191: claim each cell once; a cell already owned by another row on this parameter is
            // skipped, the rest of the group still applies.
            const claimed = mod.enabled && !blocked ? inkCells.filter((coord) => claimCell(mod.target, coord, mod.rowId)) : []
            const appliesToInk = (mod.scope === 'shape' && !cellTarget) || claimed.length > 0
            applied = mod.enabled && !blocked && appliesToInk
            if (!applied && mod.enabled && !blocked && !reason) {
              if (mod.scope === 'cells') reason = inkCells.length ? 'conflict' : (mod.cells.length ? 'no-ink' : 'no-cells')
              else if (cellTarget && inkCells.length) reason = 'conflict'
            }
            const win = windowOf(mod)
            if (applied && !cellTarget && mod.scope === 'shape') {
              properties[mod.target] += delta
              if (win) {
                absolute[mod.target] = win[0] + st.glide.value
                absoluteValue = absolute[mod.target]
              }
            }
            if (applied && (cellTarget || mod.scope === 'cells')) {
              const packedDelta = userFacingCellDelta(mod.target, delta)
              if (win) absoluteValue = win[0] + st.glide.value
              for (const coord of claimed) {
                if (win && cellTarget) recordCellAbsolute(cellTargets, coord, mod.target as PropertyPath, win[0] + st.glide.value)
                else recordCellTarget(cellTargets, coord, mod.target, packedDelta, mod.scope)
              }
            }
          }
        } else if (mod.target.effect === 'dancing') {
          const goal = mod.depth * driven.signal
          st.glide.value = glide(st.glide.value, goal, Math.min(input.dt, 1 / 30), driven.tau)
          delta = st.glide.value
          applied = mod.enabled && !blocked
          if (applied) {
            dancing[mod.target.param as keyof DancingDelta] = (dancing[mod.target.param as keyof DancingDelta] ?? 0) + delta
            dancingEnabled = true
            dancingDrive = Math.max(dancingDrive, Math.abs(driven.signal))
          }
        }
        modulations.push({
          id: mod.id, rowId: mod.rowId, target: targetKey(mod.target), source: mod.source, scope: mod.scope,
          cellCount: mod.scope === 'cells' ? mod.cells.length : 0, cells: mod.scope === 'cells' ? copyCells(mod.cells) : [], amount: driven.signal, delta, applied, reason,
          ...(absoluteValue !== undefined ? { absolute: absoluteValue } : {}),
          steps: typeof mod.target === 'string' && (mod.target === 'cell.offsetX' || mod.target === 'cell.offsetY' || mod.target === 'cell.offset' || mod.target === 'element.offsetX' || mod.target === 'element.offsetY') ? st.steps : undefined,
        })
      }
      const effectScopes = mods
        .filter((m) => m.enabled && typeof m.target !== 'string' && m.target.effect === 'dancing')
        .map((m) => m.effectScope ?? 'both')
      const dancingScope = effectScopes.length ? unionScope(effectScopes) : (input.baseDancingScope ?? 'both')
      composeCellTargets(cells, cellTargets)
      const selections: Record<string, CellCoord[]> = {}
      for (const mod of mods) {
        if (!mod.enabled || !isMovementTarget(mod.target)) continue
        const st = getState(mod.id)
        const currentOrigins = originMap(st.originCells, previousCellFrame, input.grid.cols, input.grid.rows)
        selections[mod.rowId] = mod.cells.map((c) => {
          const origin = currentOrigins.get(cellKey(c)) ?? c
          const off = totalOffset(previousCellFrame, cellFrame, cellKey(origin))
          return movedCells([origin], off.dx, off.dy, input.grid.cols, input.grid.rows, off.wrapX, off.wrapY)[0]
        })
      }
      return { properties, absolute, element, elementAbsolute, cells, dancing, dancingEnabled, dancingScope, dancingDrive, modulations, moves, selections, conflicts }
    },
  }
}
