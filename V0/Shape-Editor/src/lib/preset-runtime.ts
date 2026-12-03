// preset-runtime.ts — one pure runtime for every enabled dock row.
// The active row is UI state only. This module owns per-row signal state and composes one frame.
import {
  amountFromSize, applyCurve, autoGain, configFromPreset, createFollowerState, createGainState,
  glide, mixChannels, responseTau, shapeCellSignal, sizeFromSignal,
  type CellAudioConfig, type CellCoord, type FollowerState, type GainState, type ReactionKey,
  type SnapTrigger, type Stem,
} from './audio.ts'
import { PRESET_COPY } from './preset-copy.ts'
import { CELL_TARGET_CONTRACTS, type CellTargetPath } from './modulation-catalog.ts'
import { cellsToEdge, stepOffset } from './cell-travel.ts'
import {
  PROPERTY_PATHS, deltaFor, deltaForEffect, duplicateTargets, moveSign, spanFor, targetKey,
  type DancingDelta, type DancingScope, type Modulation, type PropertyPath,
} from './modulation.ts'

export type RuntimeSampleReader = {
  value(key: ReactionKey, opts?: { band?: [number, number]; trigger?: SnapTrigger; stem?: Stem }): number
  onsetCount(key: ReactionKey | number): number
}

export type RuntimeModulation = Modulation & {
  rowId: string
  scope: 'shape' | 'cells'
  cells: CellCoord[]
  effectScope?: DancingScope
  signal: CellAudioConfig
}

export type CellModulation = {
  scaleDelta: number
  rotationDelta: number
  alphaDelta: number
  radiusDelta: number
  innerRadiusDelta: number
  paddingDelta: number
  roundnessDelta: number
  aspectDelta: number
  goopDiameterDelta: number
  goopForceDelta: number
  goopDecayDelta: number
  bridgePinchDelta: number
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
}

const state = (): DriveState => ({
  follower: createFollowerState(), gain: createGainState(), gainAttack: createGainState(), gainSustain: createGainState(),
  glide: { value: 0 }, steps: 0, lastOnset: -1, scopeKey: '', range: 0, applied: 0, originCells: [],
})

const emptyProperties = (): Record<PropertyPath, number> =>
  Object.fromEntries(PROPERTY_PATHS.map((path) => [path, 0])) as Record<PropertyPath, number>

const emptyCell = (): CellModulation => ({
  scaleDelta: 0, rotationDelta: 0, alphaDelta: 0, radiusDelta: 0, innerRadiusDelta: 0, paddingDelta: 0,
  roundnessDelta: 0, aspectDelta: 0, goopDiameterDelta: 0, goopForceDelta: 0,
  goopDecayDelta: 0, bridgePinchDelta: 0, active: false,
})

const copyCells = (cells: readonly CellCoord[]): CellCoord[] => cells.map((c) => ({ x: c.x, y: c.y }))

/** Compile every bound row. No active-row id is accepted, so execution cannot depend on editing state. */
export const compilePresetRows = (rows: readonly PresetRowLike[]): RuntimeModulation[] => {
  const out: RuntimeModulation[] = []
  for (const row of rows) {
    const preset = PRESET_COPY.find((p) => p.id === row.presetId)
    const base = configFromPreset(preset?.engine ?? 'level')
    for (const m of row.modulations) {
      const signal: CellAudioConfig = {
        ...base,
        devPreset: preset?.id,
        reactTo: preset?.reactTo ?? (m.source as ReactionKey),
        enabled: row.enabled && m.enabled !== false,
        sensitivity: row.sensitivity,
        threshold: row.reactivity.threshold,
        attack: row.reactivity.attack,
        release: row.reactivity.release,
        band: [...row.band],
        range: [...row.range],
        force: row.reactivity.force,
        curve: row.reactivity.curve,
      }
      out.push({
        ...m,
        id: `row:${row.id}:${m.id}`,
        source: preset?.reactTo ?? m.source,
        enabled: row.enabled && m.enabled !== false,
        reactivity: {
          ...m.reactivity,
          band: [...row.band],
          range: [...row.range],
          response: row.reactivity.response ?? m.reactivity.response,
          force: row.reactivity.force,
          curve: row.reactivity.curve,
          channels: base.channels,
        },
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
  range: [number, number]
  band: [number, number]
  enabled: boolean
  reactivity: {
    threshold: number
    attack: number
    release: number
    force: number
    curve: 'linear' | 'exp' | 'spring'
    response?: number
  }
  modulations: Modulation[]
  effectScope?: DancingScope
}

const readSample = (reader: RuntimeSampleReader, mod: RuntimeModulation, active: boolean) => {
  if (!active) return { raw: 0, attack: 0, sustain: 0 }
  const raw = reader.value(mod.source as ReactionKey, { band: mod.reactivity.band })
  if (!mod.signal.channels) return { raw, attack: 0, sustain: 0 }
  return {
    raw,
    attack: reader.value('pulse-attack'),
    sustain: reader.value('pulse-sustain'),
  }
}

const drive = (sample: { raw: number; attack: number; sustain: number }, mod: RuntimeModulation, st: DriveState, input: {
  dt: number; active: boolean; playing: boolean; autoGain: boolean
}) => {
  if (!input.active) {
    st.follower.value = 0
    st.glide.value = glide(st.glide.value, 0, Math.min(input.dt, 1 / 30), Math.max(0.35, responseTau(mod.reactivity.response)))
    return { amount: 0, force: 0, tau: Math.max(0.35, responseTau(mod.reactivity.response)) }
  }
  const cfg = { ...mod.signal, autoGain: input.autoGain }
  let source = sample.raw
  if (cfg.channels) {
    const on = cfg.autoGain !== false
    const a = on ? autoGain(st.gainAttack, applyCurve(sample.attack, cfg.curve), input.dt) : applyCurve(sample.attack, cfg.curve)
    const s = on ? autoGain(st.gainSustain, applyCurve(sample.sustain, cfg.curve), input.dt) : applyCurve(sample.sustain, cfg.curve)
    source = mixChannels(a, s, cfg.channels)
  }
  const shaped = shapeCellSignal(source, cfg, input.dt, st.follower)
  const curved = applyCurve(shaped, mod.reactivity.curve)
  const controlled = cfg.autoGain === false ? curved : autoGain(st.gain, curved, input.dt)
  const size = sizeFromSignal(controlled, mod.reactivity.range)
  return {
    amount: amountFromSize(size, mod.reactivity.range[0]),
    force: Math.pow(Math.max(0, Math.min(1, mod.reactivity.force)), 1.7),
    tau: input.playing ? responseTau(mod.reactivity.response) : Math.max(0.35, responseTau(mod.reactivity.response)),
  }
}

const addCellDelta = (cells: Record<string, CellModulation>, coord: CellCoord, target: PropertyPath, delta: number) => {
  const key = `${coord.x}:${coord.y}`
  const cell = cells[key] ?? emptyCell()
  if (target === 'cell.size' || target === 'cell.scale') cell.scaleDelta += delta
  else if (target === 'cell.rotation') cell.rotationDelta += delta
  else if (target === 'cell.opacity') cell.alphaDelta += delta
  else if (target === 'cell.cornerRadius') cell.radiusDelta += delta
  else if (target === 'cell.roundness') cell.roundnessDelta += delta
  else if (target === 'cell.aspect') cell.aspectDelta += delta
  else if (target === 'cell.innerRadius') cell.innerRadiusDelta += delta
  else if (target === 'cell.padding') cell.paddingDelta += delta
  else if (target === 'cell.goopDiameter' || target === 'cell.attractionRange') cell.goopDiameterDelta += delta
  else if (target === 'cell.goopForce' || target === 'cell.orthoAttraction' || target === 'cell.diagAttraction') cell.goopForceDelta += delta
  else if (target === 'cell.goopDecay') cell.goopDecayDelta += delta
  else if (target === 'cell.bridgePinch') cell.bridgePinchDelta += delta
  if (Math.abs(delta) > 1e-7) cell.active = true
  cells[key] = cell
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
      const conflicts = duplicateTargets(mods)
      const properties = emptyProperties()
      const cells: Record<string, CellModulation> = {}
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

      for (const mod of mods) {
        const st = getState(mod.id)
        const blocked = conflicts.includes(targetKey(mod.target))
        const driven = drive(readSample(input.reader, mod, active && mod.enabled && input.playing), mod, st, {
          dt: input.dt, active: active && mod.enabled, playing: input.playing, autoGain: input.autoGain,
        })
        let delta = 0
        let applied = false
        let reason: RuntimeModulationReading['reason']
        if (!mod.enabled) reason = 'disabled'
        else if (blocked) reason = 'conflict'
        if (typeof mod.target === 'string') {
          if (mod.target === 'cell.offsetX' || mod.target === 'cell.offsetY' || mod.target === 'cell.offset') {
            const axis = mod.target === 'cell.offsetY' ? 'y' : 'x'
            const target: 'cell.offsetX' | 'cell.offsetY' = axis === 'y' ? 'cell.offsetY' : 'cell.offsetX'
            const whole = mod.motion === 'whole'
            const group = (whole ? input.grid.filledCells : mod.cells.filter((c) => filledSet.has(cellKey(c))))
              .filter((c) => c.x >= 0 && c.y >= 0 && c.x < input.grid.cols && c.y < input.grid.rows)
              .map((c) => ({ x: c.x, y: c.y }))
            applied = mod.enabled && !blocked && mod.scope === 'cells' && group.length > 0
            if (!applied && mod.enabled && !blocked) reason = mod.cells.length ? 'no-ink' : 'no-cells'
            if (applied) {
              const direction = mod.direction ?? (axis === 'x' ? 'right' : 'down')
              const edge = mod.edge ?? 'stop'
              const scopeKey = `${mod.rowId}:${axis}:${input.grid.cols}:${input.grid.rows}:${direction}:${edge}:${whole ? 'whole' : 'cells'}`
              const onsets = input.reader.onsetCount(mod.source as ReactionKey)
              const expectedAfterMove = st.originCells.map((origin) => {
                const off = previousCellFrame.get(cellKey(origin)) ?? zeroOffset()
                return movedCells([origin], off.dx, off.dy, input.grid.cols, input.grid.rows, off.wrapX, off.wrapY)[0]
              })
              const selectionChanged = !whole && st.originCells.length > 0
                && !sameCells(group, st.originCells) && !sameCells(group, expectedAfterMove)
              if (st.scopeKey !== scopeKey || selectionChanged) {
                st.scopeKey = scopeKey
                st.steps = 0
                st.lastOnset = onsets
                st.glide.value = 0
                st.applied = 0
                st.originCells = copyCells(group)
                const sign = moveSign(axis, mod.direction)
                st.range = sign > 0
                  ? Math.min(...st.originCells.map((c) => cellsToEdge(axis === 'x' ? c.x : c.y, axis === 'x' ? input.grid.cols : input.grid.rows, 1)))
                  : Math.min(...st.originCells.map((c) => cellsToEdge(axis === 'x' ? c.x : c.y, axis === 'x' ? input.grid.cols : input.grid.rows, -1)))
              }
              if (onsets < st.lastOnset) { st.steps = 0; st.glide.value = 0; st.applied = 0; st.lastOnset = onsets }
              if (st.lastOnset < 0) st.lastOnset = onsets
              else if (onsets > st.lastOnset) { st.steps += Math.min(3, onsets - st.lastOnset); st.lastOnset = onsets }
              const span = spanFor(target, mod.ceiling, st.range)
              const range = span ? span[1] : st.range
              const count = axis === 'x' ? input.grid.cols : input.grid.rows
              const sign = moveSign(axis, mod.direction)
              const next = Math.round(sign * stepOffset(st.steps, range, count, edge))
              delta = next - st.applied
              st.applied = next
              if (delta !== 0) {
                const currentOrigins = originMap(st.originCells, previousCellFrame, input.grid.cols, input.grid.rows)
                const origins = group.map((c) => currentOrigins.get(cellKey(c)) ?? c)
                const sourceGroup = group.map((c, i) => {
                  const off = cellFrame.get(cellKey(origins[i])) ?? zeroOffset()
                  return movedCells([c], off.dx, off.dy, input.grid.cols, input.grid.rows, off.wrapX, off.wrapY)[0]
                })
                const dx = axis === 'x' ? delta : 0
                const dy = axis === 'y' ? delta : 0
                const wrapX = axis === 'x' && edge === 'loop'
                const wrapY = axis === 'y' && edge === 'loop'
                for (const origin of origins) addOffset(cellFrame, cellKey(origin), dx, dy, wrapX, wrapY)
                const selection = mod.cells.map((c) => {
                  const origin = currentOrigins.get(cellKey(c)) ?? c
                  const off = totalOffset(previousCellFrame, cellFrame, cellKey(origin))
                  return movedCells([origin], off.dx, off.dy, input.grid.cols, input.grid.rows, off.wrapX, off.wrapY)[0]
                })
                moves.push({ rowId: mod.rowId, target, cells: sourceGroup, selection, dx, dy, wrapX, wrapY })
              }
            }
          } else {
            const span = spanFor(mod.target, mod.ceiling)
            const goal = mod.target === 'shape.size'
              ? driven.amount * driven.force * Math.max(0, Math.min(1, input.globalDepth ?? 1))
              : Math.sign(driven.amount) * deltaFor(mod.target, Math.abs(driven.amount), driven.force, span)
            st.glide.value = glide(st.glide.value, goal, Math.min(input.dt, 1 / 30), driven.tau)
            delta = st.glide.value
            let inkCells = mod.scope === 'cells' ? mod.cells.filter((c) => filledSet.has(cellKey(c))) : []
            const contract = CELL_TARGET_CONTRACTS[mod.target as CellTargetPath]
            if (contract?.geometry && inkCells.length) {
              inkCells = inkCells.filter((c) => cellHasGeometry(c, contract.geometry!, filledSet, input.grid.cols, input.grid.rows))
              if (!inkCells.length) reason = 'no-geometry'
            }
            applied = mod.enabled && !blocked && (mod.scope === 'shape' || inkCells.length > 0)
            if (!applied && mod.enabled && !blocked && mod.scope === 'cells' && !reason) reason = mod.cells.length ? 'no-ink' : 'no-cells'
            if (applied && mod.scope === 'shape') properties[mod.target] += delta
            if (applied && mod.scope === 'cells') {
              for (const coord of inkCells) addCellDelta(cells, coord, mod.target, delta)
            }
          }
        } else if (mod.target.effect === 'dancing') {
          const goal = Math.sign(driven.amount) * deltaForEffect(mod.target, Math.abs(driven.amount), driven.force, mod.ceiling)
          st.glide.value = glide(st.glide.value, goal, Math.min(input.dt, 1 / 30), driven.tau)
          delta = st.glide.value
          applied = mod.enabled && !blocked
          if (applied) {
            dancing[mod.target.param as keyof DancingDelta] = (dancing[mod.target.param as keyof DancingDelta] ?? 0) + delta
            dancingEnabled = true
            if (Math.abs(driven.amount * driven.force) > Math.abs(dancingDrive)) dancingDrive = driven.amount * driven.force
          }
        }
        modulations.push({
          id: mod.id, rowId: mod.rowId, target: targetKey(mod.target), source: mod.source, scope: mod.scope,
          cellCount: mod.scope === 'cells' ? mod.cells.length : 0, cells: mod.scope === 'cells' ? copyCells(mod.cells) : [], amount: driven.amount, delta, applied, reason,
          steps: typeof mod.target === 'string' && (mod.target === 'cell.offsetX' || mod.target === 'cell.offsetY' || mod.target === 'cell.offset') ? st.steps : undefined,
        })
      }
      const effectScopes = mods
        .filter((m) => m.enabled && typeof m.target !== 'string' && m.target.effect === 'dancing')
        .map((m) => m.effectScope ?? 'both')
      const dancingScope = effectScopes.length ? unionScope(effectScopes) : (input.baseDancingScope ?? 'both')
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
      return { properties, cells, dancing, dancingEnabled, dancingScope, dancingDrive, modulations, moves, selections, conflicts }
    },
  }
}
