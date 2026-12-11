// main.tsx - the variant: props -> uniforms, the cell grid (a DataTexture the pointer paints into), the stage
// and an optional HUD (off by default: the scene is the picture alone). Breathing corners and the hover
// tint are also off by default so a composition holds perfectly still and has no UI colour in it.
// The picture is in src/lib/shader.ts; the glyph presets in src/lib/glyphs.ts.
// quoin: paint cells on a grid; filled blocks round into a smooth letterform. Shift / right button erases.
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three/webgpu'
import { mountStage, type Stage } from '../lib/stage'
import { makeUniforms, buildPicture, GRID_MAX } from '../lib/shader'
import { buildFieldProbePicture, buildFieldProbeRectPicture } from '../lib/field-shader'
import { buildMapProbePicture } from '../lib/kinetic-shader'
import { CYCLE, rasterGlyph } from '../lib/glyphs'
import {
  DEFAULT_GLOBAL, glide, radiusCells, rateFromSpeed, responseTau,
  type AudioEngine, type CellAudioDebug, type CellCoord,
} from '../lib/audio'
import { DANCING_DEFAULTS, dancingOf, modulateDancing, type DancingParams } from '../lib/modulation'
import { gridMetrics } from '../lib/grid-map'
import { ELEMENT_IDENTITY, resolveElementTransform, type ElementTransform } from '../lib/element-transform'
import type { CornerValues } from '../lib/corner-radius.ts'
import { panRangeFor, scatterInk, type ElementRange, type ScatteredCell, type ScatterTransform } from '../lib/element-resample'
import { placeRolledCell, projectMotion, touchesWindow, type MotionView } from '../lib/cell-space'
import { mooreRotate, mooreScale, mooreScaleCap } from '../lib/moore'
import { rollCells, type RollCell } from '../lib/cell-roll'
import { ANIMATION_PRESETS, DEFAULT_ANIMATION, easeAt, relaxValue, stepPresetFade, type PresetFadeEntry } from '../lib/element-anim'
import { createKineticMap, emptyField, groupCenter, groupRadius, kineticPoint, updateKineticMap, type KineticField, type KineticMap } from '../lib/kinetic'
import { hitTestPackedField } from '../lib/field-hit-test'
import { contoursToSvg, marchingSquares } from '../lib/marching-squares'
import { METABALL_PRESETS, metaballCellOverride, metaballStyleForGlyph } from '../lib/metaball-presets'
import { moveGrid } from '../lib/cell-move'
import { brushCells } from '../lib/brush-cells'
import { cellMotionOf, createPackedCellFrames, packCellFrames, resolveCellFrames, type CellOverride, type EffectiveCell, type GlobalCellDefaults } from '../lib/cell-field'
import { canonicalCellAudio, cellAudioByIdentity } from '../lib/cell-audio'
import { createCellIdentity, moveGridWithIdentity, syncCellIdentities } from '../lib/cell-identity'
import { compilePresetRows, createPresetRuntime, type CellModulation, type RuntimeFrame } from '../lib/preset-runtime'
import { EMPTY_ANALYSIS } from '../lib/analysis'
import type { PresetRow } from '../lib/preset-row'

export type FieldDebugSnapshot = {
  cols: number
  rows: number
  globals: GlobalCellDefaults
  kinetic: KineticField
  cells: ReturnType<typeof resolveCellFrames>
  /** T182: the quadrant under the pointer, null outside the grid (hover behaviour checks) */
  hover?: { x: number; y: number } | null
  /** T215: the display-space block the hover marker draws (source cells mapped through the element) */
  hoverBlock?: { minX: number; minY: number; maxX: number; maxY: number }
  /** T193: cells highlighted by hover or by a pinned query (layers / preset rows) */
  focus?: { x: number; y: number }[]
  /** T190: display cells carrying the selection/active marker (the A channel of the cell texture) */
  marks?: string[]
  /** S2/spec 144: every live id with its origin, display cell and scene presence */
  registry?: CellIdentityEntry[]
  /** T161: the animated element transform and how many cells are mid-crossfade; S7 preset id */
  animation?: { scale: number; rotation: number; offsetX: number; offsetY: number; fading: number; preset?: string }
  settings: {
    outsideFill: number; wrapX: boolean; wrapY: boolean; goopDecay: number
    diagonalGoop: boolean
  }
}

export type GridSnapshot = { cols: number; rows: number; values: number[] }

/**
 * T168: a live cell: its stable id, its origin in the window and (S2/spec 144) the display cell
 * its ink actually occupies. `scene` is false when the ink sits in the apron: the id is still
 * alive (its overrides are kept) but the layers hide it.
 */
export type CellIdentityEntry = { id: number; x: number; y: number; displayX?: number; displayY?: number; scene?: boolean }

export type GridOps = {
  fill: (v: 0 | 1) => void
  invert: () => void
  snapshot: () => GridSnapshot
}

type Look = 'custom' | 'paper' | 'night' | 'blueprint' | 'riso' | 'mint'
type Glyph = 'reference' | 'heart' | 'arrow' | 'smiley' | 'A' | 'S' | 'random' | 'clear' | 'metaball-organic' | 'metaball-tight' | 'metaball-diagonal' | 'metaball-ortho'
type Props = {
  glyph?: Glyph; columns?: number; rows?: number; presetScale?: boolean; randomDensity?: number; seed?: number; outside?: 'empty' | 'filled' | 'wrap'; fillSpeed?: number
  cornerRadius?: number; innerCorners?: boolean; innerRadius?: number; padding?: number; breathe?: number; breatheRate?: number; cycle?: boolean; cyclePeriod?: number; cycleStagger?: number
  /** T159: shape SDF goop — `goop` is the force (reach rides on it), `goopProfile` the internal corners */
  goop?: number; goopProfile?: number
  diagonalGoop?: boolean
  gridlines?: boolean; gridWidth?: number; border?: boolean; borderWidth?: number; lineFollowsInk?: boolean; lineColor?: string; lineOpacity?: number; gridOverInk?: boolean
  /** per-cell base (audio composes over it, never writes it): size 0..1.6, rotation degrees, opacity 0..1 */
  cellSize?: number; cellRotation?: number; cellOpacity?: number
  /** T200: per-corner factors of the cell roundness (TL TR BR BL, 1 = the shared radius) */
  cornerFactors?: CornerValues
  /** T205: base trims of the dancing effect (scatter, speed) edited from the calibration menu */
  dancing?: Partial<DancingParams> | null
  /** T152: element-layer base, separate from the per-cell bases above */
  elementOffsetX?: number; elementOffsetY?: number; elementRotation?: number; elementScale?: number; elementOpacity?: number
  /** S7: animation preset id (element-anim.ts) shared by manual edits and reactivity */
  animationPreset?: string
  circles?: boolean; circleStroke?: number; circleScale?: number; circleFill?: number; circleFillColor?: string; circleInFilled?: boolean
  look?: Look; inkColor?: string; paperColor?: string; invert?: boolean; grain?: number; grainScale?: number; grainFine?: number; inkGrain?: number; grainAnimate?: boolean
  effect?: 'none' | 'shadow' | 'glow'; effectColor?: string; effectOpacity?: number; effectSize?: number; shadowX?: number; shadowY?: number
  tool?: 'toggle' | 'draw' | 'erase' | 'select' | 'off'; brushSize?: number; hover?: number; hoverColor?: string; hoverEase?: number; paintFlash?: number
  /** when false, shift-click paints instead of erasing (default true) */
  shiftErase?: boolean
  /** stroke dynamics: pointer smoothing 0..0.95 and stamp mode (dots paints on press only) */
  strokeSmooth?: number; strokeMode?: 'freehand' | 'dots'
  brightness?: number; contrast?: number; gamma?: number; saturation?: number; hueShift?: number
  speed?: number; paused?: boolean; timeOffset?: number; respectReducedMotion?: boolean
  exposure?: number; tone?: 'neutral' | 'agx' | 'aces' | 'linear'; vignette?: number; vignetteRadius?: number; filmGrain?: number; dither?: number
  resolutionScale?: number; pixelRatioCap?: number; framePadding?: number; offsetX?: number; offsetY?: number; zoom?: number; antialias?: number
  hud?: boolean; title?: string; subtitle?: string; note?: string; hudColor?: 'auto' | 'light' | 'dark'; hudPosition?: 'bottom-left' | 'top-left' | 'bottom-right' | 'top-right'; hudScale?: number
  showField?: boolean; showCells?: boolean; fps?: boolean
  audioEngine?: AudioEngine | null
  presetRows?: PresetRow[]
  activeRowId?: string | null
  onRowCellsMove?: (rowId: string, cells: CellCoord[]) => void
  selectedCell?: CellCoord | null
  selectedCells?: CellCoord[]
  identitySelectedCells?: CellCoord[]
  onSelectedCellIds?: (ids: number[]) => void
  /** T168: every live cell (id + coordinate), so the host can prune overrides and keep a registry. */
  onPruneCellOverrides?: (cells: CellIdentityEntry[]) => void
  cellOverrides?: ReadonlyMap<number, CellOverride>
  fieldProbe?: boolean
  onFieldDebug?: (debug: FieldDebugSnapshot) => void
  svgExportRef?: { current: (() => Promise<string>) | null }
  selectionEpoch?: number
  shapeSelected?: boolean
  debugRing?: boolean
  onCellSelect?: (cell: CellCoord | null) => void
  /** T162: ctrl+click toggles a cell in the selection cluster (the drag extends it) */
  onCellToggle?: (cell: CellCoord) => void
  /** T166: cell mode: the select tool only selects, the cells tool draws/erases. */
  cellMode?: boolean
  cellTool?: 'select' | 'cells'
  /** T168: cells focused from the layers panel (hover), highlighted on the grid */
  focusCells?: CellCoord[]
  /** T173: where the ink grid sits on the host, in CSS px (for overlays like the cell picker) */
  onGridLayout?: (layout: { left: number; top: number; width: number; height: number; cell: number }) => void
  onHoverCell?: (cell: CellCoord | null) => void
  /** bulk grid ops for the inspector Fill/Clear/Invert actions */
  gridRef?: { current: GridOps | null }
  onGroupMove?: (cells: CellCoord[]) => void
  onAudioDebug?: (debug: CellAudioDebug) => void
  /** T158: the live element ranges (pan per axis, scale cap), pushed only when they change */
  onElementRange?: (range: ElementRange) => void
  /** T162: a one-shot grid action from the inspector (Fill / Clear / Invert), applied in the frame */
  gridAction?: { id: number; action: 'fill' | 'clear' | 'invert' } | null
  /** seed cells for a read-only clone (preview canvas): same shape as a GridOps snapshot */
  gridSeed?: GridSnapshot | null
}
type RenderProps = Required<Omit<Props, 'audioEngine' | 'presetRows' | 'activeRowId' | 'onRowCellsMove' | 'selectedCell' | 'selectedCells' | 'identitySelectedCells' | 'onSelectedCellIds' | 'onPruneCellOverrides' | 'cellOverrides' | 'fieldProbe' | 'onFieldDebug' | 'svgExportRef' | 'gridRef' | 'gridAction' | 'selectionEpoch' | 'shapeSelected' | 'debugRing' | 'onCellSelect' | 'onCellToggle' | 'onHoverCell' | 'onGroupMove' | 'onAudioDebug' | 'onElementRange' | 'cellMode' | 'cellTool' | 'focusCells' | 'onGridLayout'>>
const DEFAULTS: RenderProps = {
  glyph: 'reference', columns: 5, rows: 5, presetScale: true, randomDensity: 0.45, seed: 7, outside: 'empty', fillSpeed: 10,
  cornerRadius: 0.5, innerCorners: true, innerRadius: 1, padding: 0, breathe: 0, breatheRate: 0.25, cycle: false, cyclePeriod: 4, cycleStagger: 0.5,
  gridlines: true, gridWidth: 1.2, border: false, borderWidth: 1.6, lineFollowsInk: true, lineColor: '#2c2c2c', lineOpacity: 0.9, gridOverInk: false,
  cellSize: 1, cellRotation: 0, cellOpacity: 1,
  cornerFactors: [1, 1, 1, 1],
  dancing: null,
  elementOffsetX: 0, elementOffsetY: 0, elementRotation: 0, elementScale: 1, elementOpacity: 1, animationPreset: 'smooth',
  circles: true, circleStroke: 1.8, circleScale: 1, circleFill: 0, circleFillColor: '#ffffff', circleInFilled: false,
  look: 'custom', inkColor: '#202020', paperColor: '#e8e5e8', invert: false, grain: 0.35, grainScale: 1.5, grainFine: 0.15, inkGrain: 0.08, grainAnimate: false,
  effect: 'none', effectColor: '#000000', effectOpacity: 0.5, effectSize: 24, shadowX: 6, shadowY: -6,
  tool: 'toggle', brushSize: 1, shiftErase: true, strokeSmooth: 0, strokeMode: 'freehand', hover: 0, hoverColor: '#ff5a3c', hoverEase: 12, paintFlash: 0.6,
  brightness: 1, contrast: 1, gamma: 1, saturation: 1, hueShift: 0,
  speed: 1, paused: false, timeOffset: 0, respectReducedMotion: true,
  exposure: 1, tone: 'neutral', vignette: 0.15, vignetteRadius: 0.4, filmGrain: 0.02, dither: 1,
  resolutionScale: 1, pixelRatioCap: 2, framePadding: 6, offsetX: 0, offsetY: 0, zoom: 1, antialias: 0.8,
  hud: false, title: 'quoin // three.js tsl', subtitle: 'modular grid glyphs | realtime, webgpu', note: 'click or drag to draw � shift or right button erases', hudColor: 'auto', hudPosition: 'bottom-left', hudScale: 1,
  showField: false, showCells: false, fps: false, gridSeed: null,
  goop: 0, goopProfile: 0.65, diagonalGoop: true,
}
// A look sets colours (and a few line / effect values) at once; `custom` leaves everything to the controls.
const LOOKS: Record<Look, Partial<Props>> = {
  custom: {},
  paper: { inkColor: '#202020', paperColor: '#e8e5e8', lineFollowsInk: false, lineColor: '#2c2c2c' },
  night: { inkColor: '#f0ece4', paperColor: '#131316', lineFollowsInk: true, effect: 'glow', effectColor: '#f0ece4', effectOpacity: 0.25, effectSize: 30 },
  blueprint: { inkColor: '#eef4ff', paperColor: '#1d3f8c', lineFollowsInk: false, lineColor: '#9ab4ea', grain: 0.2 },
  riso: { inkColor: '#e9432c', paperColor: '#f5ecd7', lineFollowsInk: false, lineColor: '#2a5cab', inkGrain: 0.3 },
  mint: { inkColor: '#0d3b2f', paperColor: '#d9f1e3', lineFollowsInk: true, circleFill: 0.35, circleFillColor: '#ffffff' },
}
const TONES: Record<string, THREE.ToneMapping> = { neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, linear: THREE.LinearToneMapping }
const D = Math.PI / 180
const N = GRID_MAX
const EMPTY_CELL_OVERRIDES: ReadonlyMap<number, CellOverride> = new Map()
// T161 animation layer: time constant (seconds) of the transform glide. The cell crossfade is
// driven by the S7 easing preset (element-anim.ts) instead of a fixed exponential.
const ELEMENT_GLIDE_TAU = 0.08

export default function Quoin(raw: Props) {
  const props = { ...DEFAULTS, ...raw }
  const host = useRef<HTMLDivElement>(null)
  const live = useRef(props)
  live.current = props
  // T135: last hovered cell reported to the host (dedupe: one call per cell change).
  const lastHover = useRef<string>('__init__')
  const selectedRef = useRef<CellCoord[]>([])
  selectedRef.current = props.selectedCells && props.selectedCells.length > 0
    ? props.selectedCells
    : props.selectedCell ? [props.selectedCell] : []
  const debugCb = useRef(props.onAudioDebug)
  debugCb.current = props.onAudioDebug
  const [failed, setFailed] = useState<string | null>(null)
  const [stats, setStats] = useState({ fps: 0, backend: 'starting', w: 0, h: 0 })

  useEffect(() => {
    const el = host.current!
    // only the interactive canvas owns the host's grid ops: a read-only preview clone must never
    // overwrite the ref (it mounts later and would leave Fill/Clear acting on the preview)
    if (raw.gridRef && props.tool !== 'off') {
      raw.gridRef.current = {
        fill: (v) => {
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const i = idx(x, y)
            if (target[i] !== v) { target[i] = v; flash[i] = 1; userDirty = true }
            pendAt[i] = -1
          }
        },
        invert: () => {
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const i = idx(x, y)
            target[i] = target[i] > 0.5 ? 0 : 1
            flash[i] = 1
            pendAt[i] = -1
          }
          userDirty = true
        },
        snapshot: () => {
          const values = new Array<number>(cols * rows).fill(0)
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) values[y * cols + x] = target[idx(x, y)]
          return { cols, rows, values }
        },
      }
    }

    // the cell grid: target state, eased fill, hover and flash per cell, packed into one RGBA8 texture
    const target = new Float32Array(N * N), fill = new Float32Array(N * N)
    const hov = new Float32Array(N * N), flash = new Float32Array(N * N)
    const pendAt = new Float32Array(N * N).fill(-1), pendVal = new Float32Array(N * N)
    const scratch = new Float32Array(N * N)
    const identity = createCellIdentity(N)
    // 222/spec 144: the data-space roll. `apron` holds the cells outside the window in extended
    // coordinates; `appliedWholeX/Y` is the whole-cell offset already committed to the data (the
    // shader pan only carries the fraction between two steps).
    let apron = new Map<string, RollCell>()
    let appliedWholeX = 0, appliedWholeY = 0
    // home-space range/cap measured at offset 0 (see the frame loop)
    let homeMetrics: { cap: number; x: [number, number]; y: [number, number] } | null = null
    let lastIdentitySelection = ''
    const data = new Uint8Array(N * N * 4)
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType)
    tex.needsUpdate = true

    // T88: one reusable RGBA32F set carries every effective cell into the single field evaluator.
    const packedCells = createPackedCellFrames(N)
    const floatTexture = (data: Float32Array) => {
      const value = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType)
      value.minFilter = THREE.NearestFilter; value.magFilter = THREE.NearestFilter
      value.generateMipmaps = false; value.needsUpdate = true
      return value
    }
    const primitiveTex = floatTexture(packedCells.primitive)
    const junctionTex = floatTexture(packedCells.junction)
    const surfaceTex = floatTexture(packedCells.surface)
    const motionTex = floatTexture(packedCells.motion)
    const kineticMap: KineticMap = createKineticMap(N)
    updateKineticMap(kineticMap, 5, 5, emptyField())
    const kineticTex = new THREE.DataTexture(kineticMap.data, N, 1, THREE.RGBAFormat, THREE.FloatType)
    kineticTex.minFilter = THREE.LinearFilter; kineticTex.magFilter = THREE.LinearFilter
    kineticTex.generateMipmaps = false; kineticTex.needsUpdate = true

    // heightmap for the shape SDF: a fixed, deterministic smooth field over the grid. The goop reads it
    // to vary the joint width per pixel (raised seams), never the audio.
    const HM = 64
    const hmData = new Uint8Array(HM * HM * 4)
    {
      const G = 8
      let seed = 20261128 >>> 0
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
      const lattice = Array.from({ length: G * G }, rnd)
      const smooth = (t: number) => t * t * (3 - 2 * t)
      const gv = (i: number, j: number) => lattice[(((j % G) + G) % G) * G + (((i % G) + G) % G)]
      const noise2 = (x: number, y: number) => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
        const a = gv(xi, yi), b = gv(xi + 1, yi), c = gv(xi, yi + 1), d = gv(xi + 1, yi + 1)
        const u = smooth(xf), v = smooth(yf)
        return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
      }
      for (let y = 0; y < HM; y++) for (let x = 0; x < HM; x++) {
        const u = (x / HM) * 3.2, v = (y / HM) * 3.2
        const val = 0.62 * noise2(u, v) + 0.38 * noise2(u * 2.3 + 5.1, v * 2.3 + 9.7)
        const b = Math.round(Math.max(0, Math.min(1, val)) * 255)
        const o = (y * HM + x) * 4
        hmData[o] = b; hmData[o + 1] = b; hmData[o + 2] = b; hmData[o + 3] = 255
      }
    }
    const heightTex = new THREE.DataTexture(hmData, HM, HM, THREE.RGBAFormat, THREE.UnsignedByteType)
    heightTex.needsUpdate = true

    const U = makeUniforms(tex, heightTex, primitiveTex, junctionTex, surfaceTex, kineticTex, motionTex)
    const material = new THREE.MeshBasicNodeMaterial()
    material.colorNode = buildPicture(U)

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const resolved = (p: RenderProps) => ({ ...p, ...LOOKS[p.look] })
    const goal = new THREE.Color(), goalOffset = new THREE.Vector2(), goalShadow = new THREE.Vector2()
    const ease = (u: { value: number }, to: number, k: number) => { u.value += (to - u.value) * k }
    const idx = (x: number, y: number) => y * N + x            // texel index, y from the bottom
    // S2/spec 144: last registry published and when it was last rebuilt (10 Hz is plenty for the
    // layers; the key dedupes, so React only hears about a real change).
    let lastRegistryKey = ''
    let lastRegistryAt = 0
    let registryCells: CellIdentityEntry[] = []

    let cols = 5, rows = 5, userDirty = false, current: string = props.glyph, cycleIdx = 0, cycleT = 0
    let seenGlyph = '', seenSeed = NaN, seenDensity = NaN, seenScale: boolean | null = null
    let seenGridSeed: GridSnapshot | null = null
    let tone = '', statAt = 0, dragAction = -1, lastCx = NaN, lastCy = NaN
    let lastGridAction = 0
    // T162: what a held press keeps doing while dragging: paint a fixed value, toggle per cell, or
    // extend the selection. `toggleSeen` stops a slow drag from flipping the same cell twice.
    let dragMode: 'none' | 'paint' | 'toggle' | 'select' = 'none'
    const toggleSeen = new Set<number>()
    let smX = NaN, smY = NaN
    let clock = 0
    const glideAmt = { value: 0 }
    const presetRuntime = createPresetRuntime()
    let roamPhase = 0, shapePhase = 0
    // The transform the user actually saw this frame; the pointer uses it so painting/selection maps
    // back through the same element transform. It is the previous frame by design, like the kinetic map.
    let elementState: ElementTransform = { ...ELEMENT_IDENTITY }
    // S3: the cell movement of the previous frame (the pointer, like elementState, reads the frame
    // the user actually saw). Filled after the runtime step.
    let frameCells: Record<string, CellModulation> = {}
    // T157: the element works on displayed cells (the scatter is baked into the packed textures).
    // The pointer edits the SOURCE cell: this map (display index -> source index, -1 = empty) and
    // the anchor are one frame stale, exactly like elementState and the packed arrays.

    let sourceMap = new Int32Array(0)
    let displayTexel = new Uint8Array(0)
    // T161: animation layer. `elementSmooth` glides the element transform; `displayFade` keeps the
    // displayed cells with their fade so a re-landed cell crossfades instead of popping.
    let elementSmooth = { offsetX: 0, offsetY: 0, rotation: 0, scale: 1, opacity: 1 }
    let displayFade = new Map<number, PresetFadeEntry<ScatteredCell<EffectiveCell>>>()
    let lastElementRangeKey = ''
    let lastLayoutKey = ''
    let elementWrap = { x: false, y: false }
    let dataMoveX = 0, dataMoveY = 0
    let lastAudioDebug = 0
    let lastFieldDebug = 0

    // write a preset (row 0 at the top) into the pending or the target grid, centred, scaled
    const applyGlyph = (name: string, stagger: number) => {
      const p = live.current
      const k = p.presetScale ? Math.max(1, Math.floor(Math.min(cols, rows) / 5)) : 1
      rasterGlyph(scratch, cols, rows, name, k, p.randomDensity, Math.round(p.seed))
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const v = scratch[(rows - 1 - y) * cols + x]           // flip: texel y grows upward
        const i = idx(x, y)
        if (stagger > 0) { pendVal[i] = v; pendAt[i] = clock + stagger * ((x + (rows - 1 - y)) / Math.max(1, cols + rows - 2)) }
        else { target[i] = v; pendAt[i] = -1 }
      }
    }
    // 222/spec 144: relocate the ink by whole grid steps over the 3x3 extended lattice. Cells that
    // leave the window are kept in the apron with their identity, target and fill; cells that come
    // back re-enter the window. The window is the write authority (a painted cell wins a collision).
    const commitRoll = (dx: number, dy: number) => {
      if (!dx && !dy) return
      const cells: RollCell[] = []
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const i = idx(x, y)
        const id = identity.ids[i], t = target[i], f = fill[i]
        if (id > 0 || t > 0.001 || f > 0.001) cells.push({ id, x, y, target: t, fill: f })
      }
      for (const cell of apron.values()) cells.push(cell)
      const rolled = rollCells(cells, dx, dy, cols, rows)
      target.fill(0); fill.fill(0); identity.ids.fill(0)
      for (const cell of rolled.window) {
        const i = idx(cell.x, cell.y)
        target[i] = cell.target; fill[i] = cell.fill; identity.ids[i] = cell.id
      }
      apron = new Map(rolled.apron.map((cell) => [`${cell.x}:${cell.y}`, cell]))
      pendAt.fill(-1); pendVal.fill(0); hov.fill(0); flash.fill(0)
      userDirty = true; tex.needsUpdate = true
    }
    // Back to the default frame (grid resize, glyph change): undo the committed offset first.
    const resetRoll = () => {
      if (appliedWholeX || appliedWholeY) commitRoll(-appliedWholeX, -appliedWholeY)
      apron.clear()
      appliedWholeX = 0; appliedWholeY = 0
      homeMetrics = null
    }
    // T44: the size modulation warps the grid through the kinetic map. The pointer must follow the same
    // warp or the click selects a cell next to the one under the cursor. The field is the previous
    // frame's, i.e. the frame the user actually saw; it is refreshed at the end of every frame.
    let kinetic: KineticField = emptyField()
    let hitGlobals: GlobalCellDefaults | null = null
    const pointerCell = (cx: number, cy: number): { x: number; y: number } => {
      const point = kineticPoint(cx, cy, cols, rows, kinetic, U.grainAmt.value, kineticMap)
      // T157: the packed field holds DISPLAYED cells; the pointer edits the source they carry.
      const displayToSource = (dx: number, dy: number): { x: number; y: number } => {
        const gx = Math.floor(dx), gy = Math.floor(dy)
        if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return { x: dx, y: dy }
        const v = sourceMap[gy * cols + gx]
        if (v >= 0) return { x: v % cols, y: Math.floor(v / cols) }
        // empty display cell: the ring resamples are a permutation (rotation) or many-to-one
        // (scale reduction), so the honest answer is the cell under the pointer - a new cell is
        // created where the user paints.
        return {
          x: Math.min(cols - 1, Math.max(0, Math.floor(gx))),
          y: Math.min(rows - 1, Math.max(0, Math.floor(gy))),
        }
      }
      const fallback = displayToSource(point.x, point.y)
      if (!hitGlobals) return fallback
      // Ink selects its nearest visible primitive; empty space falls back to the inverse quadrant.
      const hit = hitTestPackedField({
        x: point.x, y: point.y, cols, rows, packed: packedCells, globals: hitGlobals,
        outsideFill: live.current.outside === 'filled' ? 1 : 0,
        wrapX: live.current.outside === 'wrap', wrapY: live.current.outside === 'wrap',
        diagonalGoop: U.diagonalGoop.value >= 0.5,
        heightmap: { data: hmData, stride: HM, channels: 4 },
      })
      return hit ? displayToSource(hit.x, hit.y) : fallback
    }
    const paint = (cx: number, cy: number, v: number, brush: number) => {
      // T184: size counts cells; the pointer position in the quadrant picks axis and side.
      const targetCell = pointerCell(cx, cy)
      const cells = brushCells({ x: targetCell.x, y: targetCell.y, fx: cx - Math.floor(cx), fy: cy - Math.floor(cy), size: brush, cols, rows })
      for (const cell of cells) {
        const i = idx(cell.x, cell.y)
        if (target[i] !== v) { target[i] = v; flash[i] = 1; userDirty = true }
        pendAt[i] = -1
      }
    }
    // T162: shift+drag flips each hovered cell once per stroke (draw empty, erase filled).
    const paintToggle = (cx: number, cy: number, brush: number) => {
      const targetCell = pointerCell(cx, cy)
      const cells = brushCells({ x: targetCell.x, y: targetCell.y, fx: cx - Math.floor(cx), fy: cy - Math.floor(cy), size: brush, cols, rows })
      for (const cell of cells) {
        const i = idx(cell.x, cell.y)
        if (toggleSeen.has(i)) continue
        toggleSeen.add(i)
        const v = target[i] > 0.5 ? 0 : 1
        if (target[i] !== v) { target[i] = v; flash[i] = 1; userDirty = true }
        pendAt[i] = -1
      }
    }
    // T162: the selection is owned by the host (a cluster of cells); the drag only extends it.
    // T190: the cell a toggle press just flipped is blocked for the rest of the stroke - the drag
    // extension must not add back the cell the press removed.
    const selectBlocked = new Set<number>()
    const selectCells = (cx: number, cy: number, toggle: boolean): { x: number; y: number } | null => {
      const targetCell = pointerCell(cx, cy)
      if (targetCell.x < 0 || targetCell.y < 0 || targetCell.x >= cols || targetCell.y >= rows) return null
      if (toggle) live.current.onCellToggle?.(targetCell)
      else live.current.onCellSelect?.(targetCell)
      return targetCell
    }

    // modifier keys, the right button and the exact press position are not in stage.ts's pointer: read
    // them off the same events (the press position decides the drag's action even if the pointer has
    // already moved on, or been released, by the time the next frame runs).
    // T162: Select is the only tool and it is a brush too: ctrl+left selects cells, right erases,
    // shift+left toggles per cell, plain left draws on empty and erases on filled.
    // T166: in cell mode the tool decides: select only selects, cells toggles per cell (right erases).
    // T190: in cell-select every press is a toggle (add/remove), matching the multi-cell workflow;
    // a drag extends the cluster and a press outside the grid clears it.
    // Painting is disabled while the selection is blocking.
    const presses: { x: number; y: number; erase: boolean; toggle: boolean; select: boolean }[] = []
    const onDown = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / Math.max(1, r.width), y = 1 - (e.clientY - r.top) / Math.max(1, r.height)
      const cellMode = !!live.current.cellMode
      const cellTool = live.current.cellTool ?? 'select'
      if (cellMode && cellTool === 'select') {
        if (e.button !== 0) return
        presses.push({ x, y, erase: false, toggle: false, select: true })
      } else if (cellMode && cellTool === 'cells') {
        if (e.button === 2) presses.push({ x, y, erase: true, toggle: false, select: false })
        else if (e.button === 0) presses.push({ x, y, erase: false, toggle: true, select: false })
      } else if (e.button === 0 && (e.ctrlKey || e.metaKey)) presses.push({ x, y, erase: false, toggle: false, select: true })
      else if (e.button === 2) presses.push({ x, y, erase: true, toggle: false, select: false })
      else if (e.button === 0) presses.push({ x, y, erase: false, toggle: e.shiftKey, select: false })
    }
    const onCtx = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', onDown); el.addEventListener('contextmenu', onCtx)

    let probeTarget: THREE.RenderTarget | null = null
    // T154: while the rect probe renders + reads, the frame loop must not rewrite the wrap uniforms.
    // WebGPU uniform writes are immediate; a frame between render and readback changed the sampled wrap.
    let probeHold = false
    let probeGeometry: THREE.PlaneGeometry | null = null
    let probeMaterial: THREE.MeshBasicNodeMaterial | null = null
    let probeMapMaterial: THREE.MeshBasicNodeMaterial | null = null
    const stage: Stage = mountStage({
      host: el, material,
      onError: err => setFailed(String((err as any)?.message ?? err)),
      onReady: (renderer) => {
        const renderSvg = async (): Promise<string> => {
          const size = 512
          const target = new THREE.RenderTarget(size, size, {
            type: THREE.FloatType, format: THREE.RGBAFormat,
            minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
            depthBuffer: false, stencilBuffer: false,
          })
          const exportMaterial = new THREE.MeshBasicNodeMaterial()
          exportMaterial.colorNode = buildFieldProbePicture(U)
          exportMaterial.toneMapped = false
          const geometry = new THREE.PlaneGeometry(2, 2)
          const quad = new THREE.Mesh(geometry, exportMaterial)
          quad.frustumCulled = false
          const scene = new THREE.Scene(); scene.add(quad)
          const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
          camera.position.z = 1
          renderer.setRenderTarget(target)
          renderer.render(scene, camera)
          renderer.setRenderTarget(null)
          const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size) as Float32Array
          const distances = new Float32Array(size * size)
          for (let i = 0; i < distances.length; i++) distances[i] = (pixels[i * 4] - 0.5) * 20
          const contours = marchingSquares({ width: size, height: size, data: distances })
          const svg = contoursToSvg(contours, {
            width: U.cols.value, height: U.rows.value,
            scaleX: U.cols.value / size, scaleY: -U.rows.value / size, offsetY: U.rows.value,
            color: `#${U.ink.value.getHexString()}`,
          })
          target.dispose(); geometry.dispose(); exportMaterial.dispose()
          return svg
        }
        if (props.svgExportRef) props.svgExportRef.current = renderSvg
        if (props.fieldProbe) (window as any).__shapeExportSvg = renderSvg
        if (!props.fieldProbe) return
        probeTarget = new THREE.RenderTarget(64, 64, {
          type: THREE.FloatType, format: THREE.RGBAFormat,
          minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
          depthBuffer: false, stencilBuffer: false,
        })
        probeMaterial = new THREE.MeshBasicNodeMaterial()
        probeMaterial.colorNode = buildFieldProbePicture(U)
        probeMaterial.toneMapped = false
        probeGeometry = new THREE.PlaneGeometry(2, 2)
        const quad = new THREE.Mesh(probeGeometry, probeMaterial)
        quad.frustumCulled = false
        const scene = new THREE.Scene(); scene.add(quad)
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
        camera.position.z = 1
        ;(window as any).__shapeFieldProbe = async (points: [number, number][]) => {
          renderer.setRenderTarget(probeTarget)
          renderer.render(scene, camera)
          renderer.setRenderTarget(null)
          const pixels = await renderer.readRenderTargetPixelsAsync(probeTarget!, 0, 0, 64, 64) as Float32Array
          return points.map(([x, y]) => {
            const px = Math.max(0, Math.min(63, Math.floor(x / U.cols.value * 64)))
            const py = 63 - Math.max(0, Math.min(63, Math.floor(y / U.rows.value * 64)))
            const o = (py * 64 + px) * 4
            return { x, y, distance: (pixels[o] - 0.5) * 20, opacity: pixels[o + 1], fillet: pixels[o + 2] }
          })
        }
        probeMapMaterial = new THREE.MeshBasicNodeMaterial()
        probeMapMaterial.colorNode = buildMapProbePicture(U)
        probeMapMaterial.toneMapped = false
        const mapQuad = new THREE.Mesh(probeGeometry, probeMapMaterial)
        mapQuad.frustumCulled = false
        const mapScene = new THREE.Scene(); mapScene.add(mapQuad)
        ;(window as any).__shapeMapProbe = async (points: [number, number][]) => {
          const kinetic = {
            shapeAmt: U.shapeAmt.value, level: U.audioAmt.value, selectedOn: U.selectedOn.value,
            selected: { x: U.selectedCell.value.x, y: U.selectedCell.value.y },
            radiusCells: U.radiusCells.value, scatter: U.scatter.value, roamSeed: U.roamSeed.value,
            roamPhase: U.roamPhase.value, shapePhase: U.shapePhase.value,
          }
          renderer.setRenderTarget(probeTarget)
          renderer.render(mapScene, camera)
          renderer.setRenderTarget(null)
          const pixels = await renderer.readRenderTargetPixelsAsync(probeTarget!, 0, 0, 64, 64) as Float32Array
          return {
            kinetic,
            map: Array.from(kineticMap.data),
            samples: points.map(([x, y]) => {
              const px = Math.max(0, Math.min(63, Math.floor(x / U.cols.value * 64)))
              const py = 63 - Math.max(0, Math.min(63, Math.floor(y / U.rows.value * 64)))
              const o = (py * 64 + px) * 4
              return { x, y, warpedX: pixels[o] * U.cols.value, warpedY: pixels[o + 1] * U.rows.value }
            }),
          }
        }
        // T151 parity probe: the field over an explicit cell-space rect, with the wrap it asks for.
        // Returns the raw RGBA float buffer; texel (px, py) is the field at
        // x0 + (px + .5) / size * (x1 - x0), y0 + (1 - (py + .5) / size) * (y1 - y0).
        const probeRectMaterial = new THREE.MeshBasicNodeMaterial()
        probeRectMaterial.toneMapped = false
        ;(window as any).__shapeFieldProbeRect = async (rect: {
          x0: number; y0: number; x1: number; y1: number; size?: number; wrapX?: boolean; wrapY?: boolean
        }) => {
          const size = Math.max(8, Math.min(128, Math.round(rect.size ?? 64)))
          const target = new THREE.RenderTarget(size, size, {
            type: THREE.FloatType, format: THREE.RGBAFormat,
            minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
            depthBuffer: false, stencilBuffer: false,
          })
          probeRectMaterial.colorNode = buildFieldProbeRectPicture(U, rect)
          probeRectMaterial.needsUpdate = true
          const scene = new THREE.Scene()
          const quad = new THREE.Mesh(probeGeometry!, probeRectMaterial)
          quad.frustumCulled = false
          scene.add(quad)
          const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
          camera.position.z = 1
          const wrapX = rect.wrapX ? 1 : 0, wrapY = rect.wrapY ? 1 : 0
          const previous = { x: U.wrapX.value, y: U.wrapY.value }
          probeHold = true
          U.wrapX.value = wrapX; U.wrapY.value = wrapY
          try {
            renderer.setRenderTarget(target)
            renderer.render(scene, camera)
            renderer.setRenderTarget(null)
            // The readback awaits the GPU; keep the wrap frozen until it resolves.
            const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size) as Float32Array
            return {
              size,
              rect: { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1 },
              wrapX: Math.max(U.outsideWrap.value, wrapX),
              wrapY: Math.max(U.outsideWrap.value, wrapY),
              pixels: Array.from(pixels),
            }
          } finally {
            U.wrapX.value = previous.x; U.wrapY.value = previous.y
            probeHold = false
            target.dispose()
          }
        }
        // Where the grid sits on the CSS page: the harness needs it to click cells and to crop shots.
        ;(window as any).__shapeStageInfo = () => {
          const r = el.getBoundingClientRect()
          const p = resolved(live.current)
          const s = stage.size()
          const dpr = r.height > 0 ? s.ph / r.height : 1
          const spill = p.effect !== 'none' ? p.effectSize * dpr + 8 : 0
          const padPx = Math.max((p.framePadding / 100) * Math.min(s.pw, s.ph), spill)
          const m = gridMetrics(s.pw, s.ph, cols, rows, padPx, p.zoom, p.offsetX, p.offsetY)
          return { left: r.left, top: r.top, cssW: r.width, cssH: r.height, pw: s.pw, ph: s.ph, cols, rows, ...m, padPx, zoom: p.zoom }
        }
      },
      onFrame: (dt, real) => {
        const raw = live.current
        const p = resolved(raw)
        const k = 1 - Math.exp(-real * 9)

        const still = p.paused || (p.respectReducedMotion && reduced)
        if (!still) { U.time.value += dt * p.speed; clock += dt * p.speed }
        const tAt = U.time.value + p.timeOffset

        // grid size and presets (edge-triggered so a drawing survives until the next change)
        const nc = Math.min(N, Math.max(2, Math.round(p.columns))), nr = Math.min(N, Math.max(2, Math.round(p.rows)))
        let reapply = false
        if (nc !== cols || nr !== rows) { resetRoll(); cols = nc; rows = nr; reapply = !userDirty }
        if (p.presetScale !== seenScale) { seenScale = p.presetScale; reapply = reapply || (seenGlyph !== '' && !userDirty) }
        if (p.glyph !== seenGlyph) { seenGlyph = p.glyph; current = p.glyph; userDirty = false; reapply = true }
        if (p.seed !== seenSeed || p.randomDensity !== seenDensity) { seenSeed = p.seed; seenDensity = p.randomDensity; if (current === 'random' && !userDirty) reapply = true }
        if (p.cycle && !still) {
          cycleT += dt * p.speed
          if (cycleT >= p.cyclePeriod) { cycleT = 0; resetRoll(); cycleIdx = (cycleIdx + 1) % CYCLE.length; current = CYCLE[cycleIdx]; userDirty = false; applyGlyph(current, p.cycleStagger * p.cyclePeriod * 0.5) }
        }
        if (reapply) { resetRoll(); applyGlyph(current, 0) }
        if (p.gridSeed && p.gridSeed !== seenGridSeed) {
          seenGridSeed = p.gridSeed
          const seed = p.gridSeed
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const i = idx(x, y)
            const v = seed.values[y * seed.cols + x] ?? 0
            target[i] = v
            fill[i] = v
            pendAt[i] = -1
          }
          userDirty = true
        }
        U.cols.value = cols; U.rows.value = rows
        U.outsideFill.value = p.outside === 'filled' ? 1 : 0
        U.outsideWrap.value = p.outside === 'wrap' ? 1 : 0
        // T162: one-shot grid actions from the inspector, applied here where the arrays live.
        if (p.gridAction && p.gridAction.id !== lastGridAction) {
          lastGridAction = p.gridAction.id
          // 222: Clear is the whole canvas, apron included; Fill/Invert only touch the visible
          // window (they are drawing tools). The element offset is left where it is.
          if (p.gridAction.action === 'clear') apron.clear()
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const i = idx(x, y)
            const next = p.gridAction.action === 'fill' ? 1 : p.gridAction.action === 'clear' ? 0 : target[i] > 0.5 ? 0 : 1
            if (target[i] !== next) { target[i] = next; flash[i] = 1; userDirty = true }
            pendAt[i] = -1
          }
        }

        // pointer -> cell coordinates (same layout maths as the shader, in physical pixels). The pitch
        // and the origin come from gridMetrics; the kinetic warp is applied on top by kineticCell (T44).
        const { w, h, pw, ph } = stage.size()
        // T180: same padding rule as the shader (frame margin, or the effect spill when bigger).
        const dpr = h > 0 ? ph / h : 1
        const spillPad = p.effect !== 'none' ? p.effectSize * dpr + 8 : 0
        const padPx = Math.max((p.framePadding / 100) * Math.min(pw, ph), spillPad)
        const { cellPx, ox, oy } = gridMetrics(pw, ph, cols, rows, padPx, p.zoom, p.offsetX, p.offsetY)
        // T179: in cell mode the quadrant is exact (like the picker): one cell, no brush square.
        const brush = live.current.cellMode ? 1 : p.brushSize
        // T173: the ink grid rectangle in CSS pixels, for overlays (the cell picker) that must line
        // up with the drawn cells. oy counts from the bottom (the shader's y-up space).
        const layoutKey = `${w}|${h}|${pw}|${ph}|${cellPx.toFixed(2)}|${ox.toFixed(2)}|${oy.toFixed(2)}|${cols}|${rows}`
        if (layoutKey !== lastLayoutKey) {
          lastLayoutKey = layoutKey
          const sx = w / pw, sy = h / ph
          live.current.onGridLayout?.({
            left: ox * sx,
            top: h - (oy + rows * cellPx) * sy,
            width: cols * cellPx * sx,
            height: rows * cellPx * sy,
            cell: cellPx * sx,
          })
        }
        const pt = stage.pointer
        const pointToCell = (x: number, y: number) => {
          // T157: the screen shows display cells (the scatter is baked into the packed textures);
          // the element pan is the only live warp left. pointerCell resolves display -> source.
          let gx = (x * pw - ox) / cellPx - elementState.offsetX
          let gy = (y * ph - oy) / cellPx - elementState.offsetY
          if (elementWrap.x) gx = ((gx % cols) + cols) % cols
          if (elementWrap.y) gy = ((gy % rows) + rows) % rows
          return { x: gx, y: gy }
        }
        const pointerPoint = pointToCell(pt.x, pt.y)
        const cx = pointerPoint.x, cy = pointerPoint.y
        const inGrid = pt.inside && cx >= 0 && cy >= 0 && cx < cols && cy < rows
        // T215: the hover reference follows the DISPLAY cell the shader draws; editing still targets
        // the source identity (pointerCell). Same pipeline as the packed field: scatter -> wrap -> kinetic.
        // S3/spec 144: the movement a cell carries, from the same sources the field packs
        // (Inspector base override + audio row). One projection for hover, marker and registry.
        const motionAt = (x: number, y: number): MotionView => {
          const id = identity.ids[idx(x, y)]
          const base = id > 0 ? raw.cellOverrides?.get(id) : undefined
          const mod = frameCells[`${x}:${y}`]
          return cellMotionOf(base, mod ? canonicalCellAudio(mod) : undefined)
        }
        const toDisplay = (x: number, y: number): { x: number; y: number } => {
          const fwd = mooreForward(x, y)
          const view = projectMotion(fwd, motionAt(x, y), { x: elementState.offsetX, y: elementState.offsetY }, elementWrap, cols, rows)
          return kineticPoint(view.x, view.y, cols, rows, kinetic, U.grainAmt.value, kineticMap)
        }
        const viewPoint = kineticPoint(cx, cy, cols, rows, kinetic, U.grainAmt.value, kineticMap)
        const vx = Math.floor(viewPoint.x), vy = Math.floor(viewPoint.y)
        const hoverKey = inGrid ? `${vx}:${vy}` : ''
        if (hoverKey !== lastHover.current) {
          lastHover.current = hoverKey
          live.current.onHoverCell?.(inGrid ? { x: vx, y: vy } : null)
        }
        // T183: the pointer quadrant is drawn analytically in the shader, so an empty cell
        // (no packed texel) hovers exactly like a filled one.
        // T184/T186/T187: the marker is the brush block - a 2D square, concentric on the origin,
        // the pointer side carrying the extra cell on even sides. Its bounding box goes to the shader.
        const hoverCell = pointerCell(cx, cy)
        const hoverBrush = brushCells({ x: hoverCell.x, y: hoverCell.y, fx: cx - Math.floor(cx), fy: cy - Math.floor(cy), size: brush, cols, rows })
        // T215: a single cell is exactly the display quadrant under the pointer; a larger block
        // previews the SOURCE cells a press writes, mapped to their display position (bbox).
        const shown = brush > 1
          ? (hoverBrush.length ? hoverBrush : [hoverCell]).map((c) => toDisplay(c.x, c.y))
          : [viewPoint]
        const brushXs = shown.map((c) => Math.floor(c.x))
        const brushYs = shown.map((c) => Math.floor(c.y))
        const hoverBox = { minX: Math.min(...brushXs), minY: Math.min(...brushYs), maxX: Math.max(...brushXs), maxY: Math.max(...brushYs) }
        U.hoverMin.value.set(hoverBox.minX, hoverBox.minY)
        U.hoverMax.value.set(hoverBox.maxX, hoverBox.maxY)
        U.hoverOn.value = inGrid ? 1 : 0
        // every press since the last frame (even ones already released): decide the action from the cell
        // under the press itself, paint it, then continue from there to wherever the pointer is now
        const pressed = presses.length > 0
        for (const pr of presses) {
          const local = pointToCell(pr.x, pr.y)
          const dx = local.x, dy = local.y
          // T172: a selection press outside the grid drops the cluster (click outside to deselect).
          if (pr.select && !(dx >= 0 && dy >= 0 && dx < cols && dy < rows)) {
            dragMode = 'none'
            live.current.onCellSelect?.(null)
            continue
          }
          lastCx = dx; lastCy = dy
          if (pr.select) {
            // T190: every select press toggles the pressed cell in the cluster; the drag extends it
            dragMode = 'select'
            dragAction = -1
            toggleSeen.clear()
            selectBlocked.clear()
            const at = selectCells(dx, dy, true)
            if (at) selectBlocked.add(at.y * cols + at.x)
          } else if (pr.toggle) {
            // shift+left: flip each hovered cell once per stroke
            dragMode = 'toggle'
            dragAction = -1
            toggleSeen.clear()
            paintToggle(dx, dy, brush)
          } else {
            // plain left: draw on empty / erase on filled, decided at the press; right: erase
            const onGrid = dx >= 0 && dy >= 0 && dx < cols && dy < rows
            const targetCell = pointerCell(dx, dy)
            const filled = onGrid && targetCell.x >= 0 && targetCell.y >= 0 && targetCell.x < cols && targetCell.y < rows && target[idx(targetCell.x, targetCell.y)] > 0.5
            dragMode = 'paint'
            dragAction = pr.erase || filled ? 0 : 1
            toggleSeen.clear()
            paint(dx, dy, dragAction, brush)
          }
        }
        presses.length = 0
        if ((pt.down || pressed) && dragMode !== 'none' && pt.inside) {
          // Stroke dynamics: smooth eases the stamp toward the pointer
          // (stabiliser), dots skips the drag interpolation entirely.
          if (!Number.isFinite(smX) || !Number.isFinite(smY)) { smX = lastCx; smY = lastCy }
          const sk = Math.max(0, Math.min(0.95, p.strokeSmooth ?? 0))
          if (Number.isFinite(smX) && Number.isFinite(smY)) {
            smX += (cx - smX) * (1 - sk)
            smY += (cy - smY) * (1 - sk)
          } else { smX = cx; smY = cy }
          if ((p.strokeMode ?? 'freehand') === 'freehand') {
            // paint along the segment since the last frame so a fast drag leaves no gaps
            const steps = Math.max(1, Math.ceil(Math.hypot(smX - lastCx, smY - lastCy) * 2))
            for (let s = 1; s <= steps; s++) {
              const sx = lastCx + ((smX - lastCx) * s) / steps
              const sy = lastCy + ((smY - lastCy) * s) / steps
              if (dragMode === 'paint') paint(sx, sy, dragAction, brush)
              else if (dragMode === 'toggle') paintToggle(sx, sy, brush)
              else {
                const targetCell = pointerCell(sx, sy)
                if (!selectBlocked.has(targetCell.y * cols + targetCell.x)) selectCells(sx, sy, false)
              }
            }
          }
          lastCx = smX; lastCy = smY
        }
        if (!pt.down) { dragAction = -1; dragMode = 'none'; smX = NaN; smY = NaN }

        // ease every cell: pending preset cells, fill toward target, hover toward the pointer, flash decay
        // ---- the modulated group (T27): the picked cells. The A channel of the cell texture marks the
        // same set, and the shader reads it as "this cell moves". One source of truth: no second
        // texture to keep in sync. A lone selected cell is a group of one.
        const hasEnabledRowBinding = (raw.presetRows ?? []).some((r) => r.enabled && r.modulations.some((m) => m.enabled !== false))
        const presetPick = hasEnabledRowBinding
          ? [...new Map((raw.presetRows ?? [])
            .filter((r) => r.enabled && r.scope === 'cells')
            .flatMap((r) => r.cells)
            .map((c) => [`${c.x}:${c.y}`, c])).values()]
          : null
        const pick = presetPick ?? selectedRef.current
        const kf = p.fillSpeed >= 30 ? 1 : 1 - Math.exp(-real * p.fillSpeed)
        const kh = 1 - Math.exp(-real * p.hoverEase), kd = Math.exp(-real * 4)
        // T168: cells focused from the layers panel read as hovered, without a pointer over the grid.
        const focus = new Set((live.current.focusCells ?? []).map((c) => `${c.x}:${c.y}`))
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = idx(x, y)
          if (pendAt[i] >= 0 && clock >= pendAt[i]) { target[i] = pendVal[i]; pendAt[i] = -1 }
          let f = fill[i] + (target[i] - fill[i]) * kf
          if (Math.abs(target[i] - f) < 0.003) f = target[i]
          fill[i] = f
          const ht = focus.has(`${x}:${y}`) ? 1 : 0
          let hv = hov[i] + (ht - hov[i]) * kh; if (hv < 0.002) hv = 0
          hov[i] = hv
          let fl = flash[i] * kd; if (fl < 0.002) fl = 0
          flash[i] = fl
        }
        const identityChanged = syncCellIdentities(identity, target, fill, cols, rows)
        const identityCells = raw.identitySelectedCells ?? raw.selectedCells ?? selectedRef.current
        const identityIds = identityCells.map((c) => c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows ? identity.ids[idx(c.x, c.y)] : 0)
        const identityKey = identityCells.map((c) => `${c.x}:${c.y}`).join(',') + '|' + identityIds.join(',')
        if (identityKey !== lastIdentitySelection) {
          lastIdentitySelection = identityKey
          raw.onSelectedCellIds?.(identityIds)
        }

        // T157: the element anchor is the live centre of the base ink bbox; the growth cap stops
        // the scatter at the grid border. Both come from the fill and identity, recomputed per frame.
        const elementInkSeeds: { id: number; x: number; y: number; fill: number }[] = []
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = idx(x, y), id = identity.ids[i]
          if (id > 0 && fill[i] > 0.001) elementInkSeeds.push({ id, x, y, fill: fill[i] })
        }
        // S4: the growth cap follows the Moore rings (outermost ink ring vs the grid border).
        // T158: the pan ranges follow the shape's own exit; pushed to the panel only on change.
        // 222: the ink physically leaves the window now, so its bbox would collapse while it exits
        // and the range would chase it. The home metrics are measured at offset 0 and frozen while
        // the shape is rolled away.
        if (appliedWholeX === 0 && appliedWholeY === 0) {
          homeMetrics = {
            cap: mooreScaleCap(elementInkSeeds, cols, rows),
            x: panRangeFor(elementInkSeeds, 'x', cols, rows),
            y: panRangeFor(elementInkSeeds, 'y', cols, rows),
          }
        }
        const elementScaleCap = homeMetrics?.cap ?? mooreScaleCap(elementInkSeeds, cols, rows)
        const panRangeX = homeMetrics?.x ?? panRangeFor(elementInkSeeds, 'x', cols, rows)
        const panRangeY = homeMetrics?.y ?? panRangeFor(elementInkSeeds, 'y', cols, rows)
        const elementRangeKey = `${panRangeX[0]},${panRangeX[1]}|${panRangeY[0]},${panRangeY[1]}|${elementScaleCap.toFixed(4)}`
        if (elementRangeKey !== lastElementRangeKey) {
          lastElementRangeKey = elementRangeKey
          live.current.onElementRange?.({ offsetX: panRangeX, offsetY: panRangeY, scaleCap: elementScaleCap })
        }

        // selected-cell (or whole-shape) audio: the analysis runs on the existing frame loop; the
        // scale is then applied as a warp of the grid space, never as a scale of the cell body.
        const audio = raw.audioEngine
        const selected = selectedRef.current[selectedRef.current.length - 1] ?? null
        const presetMods = compilePresetRows(raw.presetRows ?? [])
        const hasRowMod = presetMods.some((m) => m.enabled)
        // AS-11: the row runtime is the only audio path. The legacy #0 chain (audioConfig →
        // selectedScale/kinetic) is retired here, so there is no second set of modulations and no
        // fallback that can silently reactivate an old binding.
        // AS-11: `shape.size` is retired; whole-shape scale is `element.scale`.
        const shapeOn = !!raw.shapeSelected
        // T46: Cells size uses one centroid bump for the whole picked group. Shape keeps its own field.
        const cellGroup = shapeOn ? null : groupCenter(pick)
        const cellTarget = cellGroup ?? selected
        const selectedFilled = !!selected && selected.x >= 0 && selected.y >= 0 && selected.x < cols && selected.y < rows && fill[idx(selected.x, selected.y)] > 0.5
        // T82: a bound row is an audio target even with no manual selection.
        const audioActive = !!audio?.ready && hasRowMod
        const playing = !!audio?.isPlaying
        if (audio) audio.update(performance.now())        // paused means no signal, not a frozen one: BPM and Snap & Hold keep their last value when
        // the transport stops, and that value would hold the grid deformed.
        const filledCells: CellCoord[] = []
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (fill[idx(x, y)] > 0.5) filledCells.push({ x, y })
        const runtimeFrame: RuntimeFrame = presetRuntime.step({
          rows: raw.presetRows ?? [],
          reader: audio ?? { value: () => 0, onsetCount: () => 0, analysis: () => EMPTY_ANALYSIS },
          dt: real,
          audioActive,
          playing,
          autoGain: true,
          grid: { cols, rows, filledCells },
          baseDancingScope: DANCING_DEFAULTS.scope,
        })
        frameCells = runtimeFrame.cells
        const modulations: CellAudioDebug['modulations'] = runtimeFrame.modulations.map((m) => ({ ...m }))
        const conflicts = runtimeFrame.conflicts
        // T157: the element frame resolves before the ring, so the selection follows the scatter.
        // Scale is clamped to the live growth cap: the pattern never grows past the grid border.
        const elementDelta = runtimeFrame.element
        const elementResolved = resolveElementTransform({
          offsetX: p.elementOffsetX ?? 0,
          offsetY: p.elementOffsetY ?? 0,
          rotation: p.elementRotation ?? 0,
          scale: p.elementScale ?? 1,
          opacity: p.elementOpacity ?? 1,
        }, elementDelta)
        // T208: a range modulation pins the element value (rotation degrees, scale ratio, opacity 0..1)
        const absoluteElement = runtimeFrame.elementAbsolute ?? {}
        if (absoluteElement['element.rotation'] !== undefined) elementResolved.rotation = absoluteElement['element.rotation']
        if (absoluteElement['element.scale'] !== undefined) elementResolved.scale = absoluteElement['element.scale']
        if (absoluteElement['element.opacity'] !== undefined) elementResolved.opacity = absoluteElement['element.opacity']
        elementResolved.scale = Math.min(elementResolved.scale, elementScaleCap)
        // T158: outside the loop wrap the pan lives inside the shape's own exit range
        const wrapsNext = { x: (elementDelta.wrapX ?? 0) > 0.5, y: (elementDelta.wrapY ?? 0) > 0.5 }
        if (!wrapsNext.x) elementResolved.offsetX = Math.min(panRangeX[1], Math.max(panRangeX[0], elementResolved.offsetX))
        if (!wrapsNext.y) elementResolved.offsetY = Math.min(panRangeY[1], Math.max(panRangeY[0], elementResolved.offsetY))
        // T161: one animation layer over the element transform. The resolved values glide toward
        // their target with a short exponential (knob jumps, stepped loop rows and audio steps stop
        // snapping); a wrapping axis glides the short way around. At rest the value lands exactly.
        const animPreset = ANIMATION_PRESETS.find((preset) => preset.id === p.animationPreset) ?? DEFAULT_ANIMATION
        // S7: the preset's enter easing shapes the glide (clamped: a spring may overshoot but the
        // step factor must stay a contraction). Same layer for manual edits and audio.
        const kAnim = Math.min(1, Math.max(0, easeAt(animPreset.enter, 1 - Math.exp(-Math.min(real, 0.1) / ELEMENT_GLIDE_TAU))))
        elementSmooth = {
          offsetX: relaxValue(elementSmooth.offsetX, elementResolved.offsetX, kAnim, wrapsNext.x ? cols : 0),
          offsetY: relaxValue(elementSmooth.offsetY, elementResolved.offsetY, kAnim, wrapsNext.y ? rows : 0),
          rotation: relaxValue(elementSmooth.rotation, elementResolved.rotation, kAnim, 360),
          scale: relaxValue(elementSmooth.scale, elementResolved.scale, kAnim),
          opacity: elementResolved.opacity,
        }
        // 222/spec 144: whole-cell movement relocates the ink (stop/pingpong); loop keeps the shader
        // wrap. The pan carries only the fraction between two steps, so the visual position is
        // exactly `whole + fraction` and the ink never sits half a cell off the lattice.
        if (wrapsNext.x && appliedWholeX !== 0) { commitRoll(-appliedWholeX, 0); appliedWholeX = 0 }
        if (wrapsNext.y && appliedWholeY !== 0) { commitRoll(0, -appliedWholeY); appliedWholeY = 0 }
        const wholeX = Math.floor(elementSmooth.offsetX + 0.5)
        const wholeY = Math.floor(elementSmooth.offsetY + 0.5)
        if (!wrapsNext.x && wholeX !== appliedWholeX) { commitRoll(wholeX - appliedWholeX, 0); appliedWholeX = wholeX }
        if (!wrapsNext.y && wholeY !== appliedWholeY) { commitRoll(0, wholeY - appliedWholeY); appliedWholeY = wholeY }
        const panX = wrapsNext.x ? elementSmooth.offsetX : elementSmooth.offsetX - appliedWholeX
        const panY = wrapsNext.y ? elementSmooth.offsetY : elementSmooth.offsetY - appliedWholeY
        // T190: source -> display index under the LIVE element transform. The scatter is baked into
        // the texture, the pan is a shader uniform, so the index the shader reads must include it
        // (wrapped like the pointer). Shared by the selection marker and the audio ring.
        // S4/S5: the Moore forward of one cell, for the marker and the registry (the ring
        // resamples are defined on sets, one cell is enough here).
        const mooreForward = (x: number, y: number): { x: number; y: number } => {
          const scaled = mooreScale([{ x, y, id: 0 }], elementSmooth.scale, cols, rows)[0] ?? { x, y }
          return mooreRotate([scaled], elementSmooth.rotation, cols, rows)[0] ?? scaled
        }
        const displayIndexOf = (sourceX: number, sourceY: number): { x: number; y: number } | null => {
          const at = mooreForward(sourceX, sourceY)
          const view = projectMotion(at, motionAt(sourceX, sourceY), { x: panX, y: panY }, wrapsNext, cols, rows)
          const x = Math.floor(view.x), y = Math.floor(view.y)
          return x < 0 || y < 0 || x >= cols || y >= rows ? null : { x, y }
        }
        const ringCell = cellTarget ? displayIndexOf(cellTarget.x, cellTarget.y) : null        // Dancing owns four numeric parameters plus manual scope. Its base is the effect default; the
        // rows only contribute deltas. There is no second (legacy) modulation set to merge here.
        const dancingBase = dancingOf(p.dancing ?? null)
        const dancing = modulateDancing(dancingBase, runtimeFrame.dancing)
        const danceOn = runtimeFrame.dancingEnabled || dancingBase.enabled
        const danceScope = runtimeFrame.dancingScope
        const goalAmt = audioActive && playing ? runtimeFrame.dancingDrive : 0
        // Response smooths the signal; a pause (or losing the target) uses a longer return so the
        // grid settles instead of snapping back at the envelope's release speed.
        const glideTau = audioActive && playing ? responseTau(dancing.response) : Math.max(0.35, responseTau(dancing.response))
        glideAmt.value = glide(glideAmt.value, goalAmt, Math.min(real, 1 / 30), glideTau)
        const signed = Math.max(-1, Math.min(1, glideAmt.value))
        if (ringCell) U.selectedCell.value.set(ringCell.x, ringCell.y)
        else U.selectedCell.value.set(-1, -1)
        U.selectedOn.value = cellTarget ? 1 : 0
        U.shapeOn.value = shapeOn ? 1 : 0
        // scope decides what the effect may move: the space warp (shape), the cells' grain, or both
        const danceAmount = !danceOn ? 0 : danceScope === 'cells' ? 0 : signed
        U.audioAmt.value = danceAmount
        // grain has its own amount: the cells scope moves the per-cell grain, not the warp
        U.grainAmt.value = !danceOn ? 0 : audioActive && playing && danceScope !== 'shape' ? Math.abs(signed) : 0
        U.ringOn.value = raw.debugRing ? 1 : 0
        // the shape reads the same amount with its own spatial analysis (noisy-OR in the shader)
        const shapeAmt = danceOn && audioActive && playing && shapeOn && danceScope !== 'cells' ? Math.abs(signed) : 0
        U.shapeAmt.value = shapeAmt
        U.bandAmt.value = 0
        // radius: the effect's parameter scales the existing curve, then the global scatter caps it
        const radiusBase = audioActive ? radiusCells(signed, 0, DEFAULT_GLOBAL.scatter) : radiusCells(0, 0, DEFAULT_GLOBAL.scatter)
        const effectRadius = Math.min(0.9 + 2.1 * DEFAULT_GLOBAL.scatter, radiusBase * (dancing.radius / 1.5))
        // Group coverage is geometry, not extra power: it may exceed the scatter cap so every picked
        // cell stays inside the bump. A single pick returns exactly effectRadius.
        U.radiusCells.value = cellGroup ? groupRadius(pick, cellGroup, effectRadius) : effectRadius
        // grain: the effect owns it; the global scatter is the ceiling
        U.scatter.value = danceOn && audioActive && playing && danceScope !== 'shape' ? Math.min(DEFAULT_GLOBAL.scatter, dancing.grain) : 0
        U.roamSeed.value = 0
        // phase integration: the rate is a multiplier of dt, never of absolute time
        const roamRate = rateFromSpeed(DEFAULT_GLOBAL.speed) * (dancing.speed / DANCING_DEFAULTS.speed)
        U.roamPhase.value = roamPhase
        U.shapePhase.value = shapePhase
        if (!still) {
          roamPhase += real * p.speed * 0.8 * roamRate
          shapePhase += real * p.speed * 0.55
        }
        // Property deltas come from the row runtime only. Cell deltas are packed per identity; shape
        // and dancing deltas are composed here. There is no legacy #0 term to merge.
        let shapePadDelta = runtimeFrame.properties['shape.padding']
        let shapeRadiusDelta = runtimeFrame.properties['shape.cornerRadius']
        let shapeInnerDelta = runtimeFrame.properties['shape.innerRadius']
        let lineDelta = runtimeFrame.properties['grid.lineWidth']
        let goopDelta = runtimeFrame.properties['shape.goop']
        let goopProfileDelta = runtimeFrame.properties['shape.goopProfile']
        // T208: a range modulation defines the value itself: it replaces base + delta when present.
        const absolute = runtimeFrame.absolute ?? {}
        const cellOffX = 0
        const cellOffY = 0
        // HUD aggregate only: the real per-cell values travel in the runtime frame.
        let cellRotDelta = 0
        const groupCells: CellCoord[] = pick
        for (const cell of Object.values(runtimeFrame.cells)) cellRotDelta += cell.rotationDelta
        // T157: the element frame was resolved above; the scatter bakes scale/rotation into the
        // packed display cells and the shader only takes the pan. Never written into fill/target.
        U.elementOffset.value.set(panX, panY)
        U.elementOpacity.value = elementResolved.opacity
        U.elementGridOffset.value.set(elementDelta.gridOffsetX ?? 0, elementDelta.gridOffsetY ?? 0)
        const nextWrap = { x: (elementDelta.wrapX ?? 0) > 0.5, y: (elementDelta.wrapY ?? 0) > 0.5 }
        U.elementWrap.value.set(nextWrap.x ? 1 : 0, nextWrap.y ? 1 : 0)
        // T151: the field samples and clips per axis; the loop edge is the per-axis part, the canvas
        // mode stays in `outsideWrap`. No wrap keeps the old rounded-box clip untouched.
        if (!probeHold) {
          U.wrapX.value = nextWrap.x ? 1 : 0
          U.wrapY.value = nextWrap.y ? 1 : 0
        }
        U.elementGridWrap.value.set((elementDelta.gridWrapX ?? 0) > 0.5 ? 1 : 0, (elementDelta.gridWrapY ?? 0) > 0.5 ? 1 : 0)
        elementWrap = nextWrap
        // T88: freeze audio deltas against stable ids before movement rewrites coordinates.
        const idAt = (key: string): number => {
          const [x, y] = key.split(':').map(Number)
          return x >= 0 && y >= 0 && x < cols && y < rows ? identity.ids[idx(x, y)] : 0
        }
        const audioByIdentity = cellAudioByIdentity(runtimeFrame.cells, idAt)

        // Publish the exact map used by the next presented frame and by pointer hit testing.
        kinetic = {
          shapeAmt: U.shapeAmt.value,
          level: U.audioAmt.value,
          selectedOn: U.selectedOn.value,
          selected: cellTarget && ringCell ? { x: ringCell.x, y: ringCell.y } : { x: 0, y: 0 },
          radiusCells: U.radiusCells.value,
          scatter: U.scatter.value,
          roamSeed: U.roamSeed.value,
          roamPhase: U.roamPhase.value,
          shapePhase: U.shapePhase.value,
        }
        updateKineticMap(kineticMap, cols, rows, kinetic)
        kineticTex.needsUpdate = true
        // Grid moves are emitted only by legacy-free movement rows. Element offsets never write the grid.
        for (const move of runtimeFrame.moves) {
          const nextTarget = moveGridWithIdentity(target, identity, cols, rows, move.cells, { dx: move.dx, dy: move.dy, wrapX: move.wrapX, wrapY: move.wrapY })
          const nextFill = moveGrid(fill, cols, rows, move.cells, { dx: move.dx, dy: move.dy, wrapX: move.wrapX, wrapY: move.wrapY }, N)
          target.set(nextTarget.values)
          identity.ids = nextTarget.ids
          fill.set(nextFill.values)
          dataMoveX += move.dx; dataMoveY += move.dy
          pendAt.fill(-1); pendVal.fill(0); hov.fill(0); flash.fill(0)
          userDirty = true; tex.needsUpdate = true
        }
        for (const [rowId, selection] of Object.entries(runtimeFrame.selections)) {
          live.current.onRowCellsMove?.(rowId, selection)
        }
        // Composition clamp: every shape delta stays inside the target's own span even if the row
        // value is edited mid-flight. Cell deltas are clamped by the packed cell resolver.
        cellRotDelta = Math.min(180, Math.max(-180, cellRotDelta))
        goopDelta = Math.min(1, Math.max(-1, goopDelta))
        goopProfileDelta = Math.min(1, Math.max(-1, goopProfileDelta))
        shapePadDelta = Math.min(0.3, Math.max(0, shapePadDelta))
        shapeRadiusDelta = Math.min(0.5, Math.max(-0.5, shapeRadiusDelta))
        shapeInnerDelta = Math.min(0.5, Math.max(-0.5, shapeInnerDelta))
        // shape SDF comes from the inspector (Controls -> Glyph); the modulation adds to it
        const absGoop = absolute['shape.goop']
        const absGoopProfile = absolute['shape.goopProfile']
        U.goop.value = absGoop !== undefined ? Math.max(0, Math.min(1, absGoop)) : Math.max(0, Math.min(1, (p.goop ?? 0) + goopDelta))
        U.diagonalGoop.value = p.diagonalGoop ? 1 : 0
        U.goopProfile.value = absGoopProfile !== undefined ? Math.max(0, Math.min(1, absGoopProfile)) : Math.max(0, Math.min(1, (p.goopProfile ?? 0.65) + goopProfileDelta))
        const hasActiveCellMods = Object.values(runtimeFrame.cells).some((c) => c.active)

        const audioNow = performance.now()
        if (debugCb.current && audioNow - lastAudioDebug > 100) {
          lastAudioDebug = audioNow
          debugCb.current({ selected, filled: shapeOn || selectedFilled, raw: 0, shaped: 0, scale: 1, amount: signed, band: 0, size: 1, curve: 0, gainRange: 0, modulations, conflicts, onsets: [0, 1, 2, 3].map((i) => (audio ? audio.onsetCount(i) : 0)), group: { cells: groupCells.length, on: hasActiveCellMods ? 1 : 0, offX: cellOffX, offY: cellOffY, moveX: dataMoveX, moveY: dataMoveY, scale: 1, rot: +(cellRotDelta).toFixed(1), alpha: 1, radius: +U.cornerRadius.value.toFixed(2), inner: +U.innerRadius.value.toFixed(2), mask: groupCells.filter(c => c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows).length, coords: pick.map(c => c.x + ':' + c.y).join(' '), rangeX: 0, rangeY: 0, grid: { ox: +ox.toFixed(1), oyBottom: +(ph - oy).toFixed(1), cell: +cellPx.toFixed(2), pw: +pw.toFixed(1), ph: +ph.toFixed(1) } }, enabled: audioActive, reaction: 'db', engineReady: !!audio?.ready, configEnabled: hasRowMod, hasSelection: shapeOn || !!selected, engineId: audio?.id ?? '', filledCells, dancing: { radius: dancing.radius, grain: dancing.grain, speed: dancing.speed, response: dancing.response, scope: danceScope }, runtime: { properties: runtimeFrame.properties, element: runtimeFrame.element, cells: runtimeFrame.cells, dancing: runtimeFrame.dancing, dancingEnabled: runtimeFrame.dancingEnabled, dancingScope: runtimeFrame.dancingScope, dancingDrive: runtimeFrame.dancingDrive, modulations: runtimeFrame.modulations, moves: runtimeFrame.moves, selections: runtimeFrame.selections }, kinetic: { amt: U.audioAmt.value, selOn: U.selectedOn.value, selX: cellTarget?.x ?? -1, selY: cellTarget?.y ?? -1, radiusCells: U.radiusCells.value } })
        }

        // T115 ortogonalità: ogni parametro muove solo la sua funzione.
        // breathe è moto, mai forma ferma: non scala corner/inner del campo.
        // (bf resta per eventuale moto futuro via kinetic/audioAmt, non qui.)
        const bf = 1 - p.breathe * (0.5 - 0.5 * Math.cos(tAt * p.breatheRate * Math.PI * 2))
        void bf
        // T208: a range pins the value; without one the inspector base is eased and the delta
        // composed on top, exactly as before. cornerRadius is halved for the shader unit.
        const absRadius = absolute['shape.cornerRadius'] !== undefined ? absolute['shape.cornerRadius'] * 0.5 : undefined
        const absInner = absolute['shape.innerRadius']
        const absPad = absolute['shape.padding']
        ease(U.cornerRadius, absRadius ?? 0.5 * p.cornerRadius, k)
        ease(U.innerRadius, absInner ?? (p.innerCorners ? 0.5 * p.innerRadius : 0), k)
        if (absRadius === undefined) U.cornerRadius.value = Math.min(0.5, Math.max(0, U.cornerRadius.value - shapeRadiusDelta))
        if (absInner === undefined) U.innerRadius.value = Math.min(0.5, Math.max(0, U.innerRadius.value - shapeInnerDelta))
        ease(U.padding, absPad ?? p.padding, k)
        if (absPad === undefined) U.padding.value = Math.min(0.3, Math.max(0, U.padding.value + shapePadDelta))
        // T176: an empty cell has no packed primitive; the guide falls back to this base body.
        U.guideBase.value.set(
          Math.max(0.03, p.cellSize / 2 - Math.min(0.3, p.padding)),
          Math.max(0, Math.min(1, p.cornerRadius)),
        )

        const metaballStyle = metaballStyleForGlyph(p.glyph)
        const globals: GlobalCellDefaults = {
          size: p.cellSize ?? 1,
          roundness: Math.min(1, Math.max(0, U.cornerRadius.value * 2)),
          // T200: per-corner factors of the roundness (1 = the shared radius)
          cornerFactors: p.cornerFactors ?? [1, 1, 1, 1],
          aspect: 0,
          rotation: p.cellRotation ?? 0,
          opacity: p.cellOpacity ?? 1,
          padding: U.padding.value,
          innerRadius: U.innerRadius.value,
          // T159: goop force = reach (the knob), per-cell force stays the opt-out; decay is internal
          goopForce: 1,
          goopDecay: 0.35,
          bridgePinch: U.goopProfile.value,
          goopDiameter: U.goop.value,
        }
        if (metaballStyle) Object.assign(globals, METABALL_PRESETS[metaballStyle].globals)
        hitGlobals = globals
        const seeds: { id: number; x: number; y: number; fill: number }[] = []
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = idx(x, y), id = identity.ids[i]
          if (id > 0 && fill[i] > 0.001) seeds.push({ id, x, y, fill: fill[i] })
        }
        const overrides = new Map(raw.cellOverrides ?? EMPTY_CELL_OVERRIDES)
        if (metaballStyle) for (const seed of seeds) {
          const studyOverride = metaballCellOverride(metaballStyle, seed.x, seed.y)
          if (!studyOverride) continue
          const merged = { ...studyOverride, ...overrides.get(seed.id) }
          if (Object.keys(merged).length) overrides.set(seed.id, merged)
          else overrides.delete(seed.id)
        }
        const effectiveCells = resolveCellFrames({
          globals,
          overrides,
          audio: audioByIdentity,
          cells: seeds,
        })
        // S2/spec 144: the extended-domain registry. Every live id is reported with its origin and
        // the display cell its ink actually occupies: the element scatter + pan, or the cell's own
        // absolute offset on the axes a Cells row owns (AS-09 cancels the element pan there).
        // `scene` false = the ink sits in the apron: the id stays alive, the layers hide it.
        const registryNow = performance.now()
        if (identityChanged || registryNow - lastRegistryAt > 100) {
          lastRegistryAt = registryNow
          const nextRegistry: CellIdentityEntry[] = []
          for (const cell of effectiveCells) {
            if (cell.id <= 0) continue
            const point = mooreForward(cell.x, cell.y)
            const shown = projectMotion(point, {
              dx: cell.offsetX ?? 0, dy: cell.offsetY ?? 0,
              maskX: !!cell.offsetMaskX, maskY: !!cell.offsetMaskY,
              wrapX: !!cell.offsetWrapX, wrapY: !!cell.offsetWrapY,
            }, { x: panX, y: panY }, wrapsNext, cols, rows)
            nextRegistry.push({
              id: cell.id, x: cell.x, y: cell.y,
              displayX: Math.floor(shown.x), displayY: Math.floor(shown.y),
              scene: touchesWindow(shown, cols, rows),
            })
          }
          // 222: the cells rolled out of the window keep their id (and their overrides) in the
          // registry; they are just not in scene until the roll brings them back.
          for (const cell of apron.values()) {
            if (cell.id <= 0) continue
            nextRegistry.push({ id: cell.id, x: cell.x, y: cell.y, displayX: cell.x, displayY: cell.y, scene: false })
          }
          const key = nextRegistry.map((c) => `${c.id}:${c.displayX},${c.displayY}:${c.scene ? 1 : 0}`).join('|')
          if (key !== lastRegistryKey) {
            lastRegistryKey = key
            registryCells = nextRegistry
            live.current.onPruneCellOverrides?.(nextRegistry)
          }
        }
        // T157: the packed textures hold the DISPLAYED cells. The scatter maps every filled source
        // around the ink anchor; the fill/target/identity data is never rewritten. The pan (offset)
        // stays live in the shader; scale/rotation are baked here, capped at the grid border.
        // S4/S5/spec 144: scale and rotation are Moore-ring resamples around the centre core.
        // The scatter stays as the annotator of the source each cell carries (identity at 1/0).
        const elementTransform: ScatterTransform = {
          anchorX: cols / 2, anchorY: rows / 2,
          scale: 1, rotation: 0,
        }
        const displayCells = mooreRotate(
          mooreScale(scatterInk(effectiveCells, elementTransform, cols, rows), elementSmooth.scale, cols, rows),
          elementSmooth.rotation, cols, rows,
        )
        // T161: crossfade the displayed cells. A source that re-lands on another cell leaves its
        // old dot fading out while the new one fades in, so a scale/rotation step never pops. The
        // fade rides on the cell opacity; at rest every displayed cell is exactly 1 (no change).
        // S7: enter/exit easing preset over a fixed duration (the default reproduces the T161 feel).
        displayFade = stepPresetFade(displayFade, new Map(displayCells.map((d) => [d.y * cols + d.x, d])), Math.min(real, 0.1) * 1000, animPreset)
        const packCells: EffectiveCell[] = []
        // S3/spec 144: a Cells row in loop rolls in the extended domain. The packed cell moves to
        // the wrapped index and only the fraction stays a sample shift, so the ink re-enters from
        // the other side instead of being clipped at the border. Identity stays with the origin,
        // and the rolled display index maps back to it for the pointer.
        const rolledOrigin = new Map<number, number>()
        for (const { cell, fade } of displayFade.values()) {
          const faded = fade >= 0.999 ? cell : { ...cell, opacity: cell.opacity * fade }
          const { cell: placed, rolledX, rolledY } = placeRolledCell(faded, cols, rows)
          if (rolledX || rolledY) rolledOrigin.set(placed.y * cols + placed.x, cell.fromY * cols + cell.fromX)
          packCells.push(placed)
        }
        packCellFrames(packCells, N, packedCells, elementState)
        // display -> source map for the pointer (one frame stale, like elementState and the arrays)
        if (sourceMap.length !== cols * rows) sourceMap = new Int32Array(cols * rows)
        sourceMap.fill(-1)
        for (const d of displayCells) sourceMap[d.y * cols + d.x] = d.fromY * cols + d.fromX
        // S3: a rolled cell is packed away from its origin, so the pointer must find the origin at
        // the rolled index too (the last writer wins on overlap).
        for (const [at, origin] of rolledOrigin) sourceMap[at] = origin
        // the pointer reads the shader pan (the data already carries the whole steps)
        elementState = { ...elementSmooth, offsetX: panX, offsetY: panY }
        // T160: the grid texture is the DISPLAY state, the same cells the packed field draws:
        // fill/hover/flash/active of each source written at its display position. Scale/rotation
        // resample the ink, so the cell lattice, the hover preview and the active frame all read
        // this texture instead of the source grid (which stays the edit model).
        // T161: the fill is weighted by the same fade the ink uses, so the lattice ring crossfades
        // with the dot instead of switching at the halfway point.
        if (displayTexel.length !== data.length) displayTexel = new Uint8Array(data.length)
        displayTexel.fill(0)
        const displayed = new Set(displayCells.map((d) => d.y * cols + d.x))
        for (const [key, { cell, fade }] of displayFade) {
          const s = idx(cell.fromX, cell.fromY)
          // the cell texture is N x N (GRID_MAX), not cols wide: the key is in grid space, the
          // texel is at idx(x, y). Writing at key*4 put every row > 0 in the wrong texel.
          const o = idx(key % cols, Math.floor(key / cols)) * 4
          displayTexel[o] = Math.round(fill[s] * fade * 255)
          if (displayed.has(key)) {
            displayTexel[o + 1] = Math.round(hov[s] * 255)
            displayTexel[o + 2] = Math.round(flash[s] * 255)
          }
        }
        // T190: the selection marker lives in the A channel, written for EVERY selected cell
        // (an empty cell has no packed texel, so the old per-display-cell loop could never mark it)
        // at the same displayIndexOf the shader reads.
        // T193: only the user's selection marks a cell. An audio binding no longer paints a
        // persistent frame: its cells show when the row is queried (hover) or picked.
        const markAt = (sourceX: number, sourceY: number) => {
          const at = displayIndexOf(sourceX, sourceY)
          if (!at) return
          displayTexel[idx(at.x, at.y) * 4 + 3] = 255
        }
        for (const sel of selectedRef.current) markAt(sel.x, sel.y)
        let texChanged = false
        for (let i = 0; i < data.length; i++) if (data[i] !== displayTexel[i]) { data[i] = displayTexel[i]; texChanged = true }
        if (texChanged) tex.needsUpdate = true
        // readback of the uploaded texture (same idx the shader samples), so a probe checks what
        // the GPU reads, not what the writer intended
        const marks = new Set<string>()
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (data[idx(x, y) * 4 + 3] > 0) marks.add(`${x}:${y}`)
        primitiveTex.needsUpdate = true; junctionTex.needsUpdate = true; surfaceTex.needsUpdate = true; motionTex.needsUpdate = true
        if (raw.fieldProbe && performance.now() - lastFieldDebug > 100) {
          lastFieldDebug = performance.now()
          const snapshot: FieldDebugSnapshot = {
            cols, rows, globals,
            kinetic: {
              shapeAmt: U.shapeAmt.value, level: U.audioAmt.value, selectedOn: U.selectedOn.value,
              selected: cellTarget && ringCell ? { x: ringCell.x, y: ringCell.y } : { x: 0, y: 0 },
              radiusCells: U.radiusCells.value, scatter: U.scatter.value, roamSeed: U.roamSeed.value,
              roamPhase: U.roamPhase.value, shapePhase: U.shapePhase.value,
            },
            cells: displayCells,
            hover: inGrid ? { x: vx, y: vy } : null,
            hoverBlock: inGrid ? hoverBox : undefined,
            focus: (live.current.focusCells ?? []).map((c) => ({ x: c.x, y: c.y })),
            marks: [...marks],
            registry: registryCells,
            animation: {
              scale: elementSmooth.scale, rotation: elementSmooth.rotation,
              offsetX: elementSmooth.offsetX, offsetY: elementSmooth.offsetY,
              fading: [...displayFade.values()].filter((v) => v.fade < 0.999).length,
              preset: animPreset.id,
            },
            settings: {
              outsideFill: U.outsideFill.value,
              // T151: the probe must report the wrap the frame actually uses. `p.outside` alone hides
              // the element loop, so the CPU debug and the renderer disagreed before the parity run.
              wrapX: p.outside === 'wrap' || nextWrap.x, wrapY: p.outside === 'wrap' || nextWrap.y,
              goopDecay: 0.35,
              diagonalGoop: U.diagonalGoop.value >= 0.5,
            },
          }
          // The parity harness reads this on window; the callback stays optional.
          ;(window as any).__shapeFieldDebug = snapshot
          raw.onFieldDebug?.(snapshot)
        }

        // colours: invert swaps ink and paper; lines follow the ink unless given their own colour
        const inkHex = p.invert ? p.paperColor : p.inkColor, paperHex = p.invert ? p.inkColor : p.paperColor
        U.ink.value.lerp(goal.set(inkHex), k); U.paper.value.lerp(goal.set(paperHex), k)
        U.lineColor.value.lerp(goal.set(p.lineFollowsInk ? inkHex : p.lineColor), k)
        U.circleFillColor.value.lerp(goal.set(p.circleFillColor), k); U.hoverColor.value.lerp(goal.set(p.hoverColor), k)
        U.effectColor.value.lerp(goal.set(p.effectColor), k)
        ease(U.lineOpacity, p.lineOpacity, k); ease(U.gridOn, p.gridlines ? 1 : 0, k); ease(U.borderOn, p.border ? 1 : 0, k)
        ease(U.gridWidth, absolute['grid.lineWidth'] ?? (p.gridWidth + lineDelta), k); U.gridWidth.value = Math.max(0, Math.min(4, U.gridWidth.value)); ease(U.borderWidth, p.borderWidth, k); ease(U.gridOverInk, p.gridOverInk ? 1 : 0, k)
        ease(U.circles, p.circles ? 1 : 0, k); ease(U.circleStroke, p.circleStroke, k); ease(U.circleScale, p.circleScale, k)
        ease(U.circleFill, p.circleFill, k); ease(U.circleInFilled, p.circleInFilled ? 1 : 0, k)
        ease(U.grain, p.grain, k); ease(U.grainScale, p.grainScale, k); ease(U.grainFine, p.grainFine, k); ease(U.inkGrain, p.inkGrain, k)
        U.grainTime.value = p.grainAnimate ? tAt : 0
        ease(U.shadowAmt, p.effect === 'shadow' ? p.effectOpacity : 0, k); ease(U.glowAmt, p.effect === 'glow' ? p.effectOpacity : 0, k)
        ease(U.effectSize, Math.max(1, p.effectSize), k); U.shadowOffset.value.lerp(goalShadow.set(p.shadowX, p.shadowY), k)
        ease(U.hover, p.hover, k); ease(U.flash, p.paintFlash, k)
        ease(U.brightness, p.brightness, k); ease(U.contrast, p.contrast, k); ease(U.gamma, Math.max(0.2, p.gamma), k); ease(U.saturation, p.saturation, k); ease(U.hueShift, p.hueShift * D, k)
        ease(U.vignette, p.vignette, k); ease(U.vignetteRadius, p.vignetteRadius, k); ease(U.filmGrain, p.filmGrain, k); ease(U.dither, p.dither, k)
        ease(U.framePadding, p.framePadding / 100, k); U.offset.value.lerp(goalOffset.set(p.offsetX, p.offsetY), k); ease(U.zoom, Math.max(0.1, p.zoom), k)
        U.aa.value = Math.max(0.2, p.antialias); U.px.value = h > 0 ? ph / h : 1
        ease(U.showField, p.showField ? 1 : 0, k); ease(U.showCells, p.showCells ? 1 : 0, k)

        // renderer-level params
        stage.renderer.toneMappingExposure = p.exposure
        if (p.tone !== tone) { tone = p.tone; stage.renderer.toneMapping = TONES[p.tone] ?? THREE.NeutralToneMapping; material.needsUpdate = true }
        stage.setResolution(Math.min(1, Math.max(0.1, p.resolutionScale)), Math.max(0.5, p.pixelRatioCap))

        const now = performance.now()
        if (raw.fps && now - statAt > 500) { statAt = now; const s = stage.size(); setStats({ fps: stage.fps(), backend: stage.backend(), w: s.pw, h: s.ph }) }
        void w
      },
    })
    return () => {
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('contextmenu', onCtx)
      if ((window as any).__shapeFieldProbe) delete (window as any).__shapeFieldProbe
      if ((window as any).__shapeFieldProbeRect) delete (window as any).__shapeFieldProbeRect
      if ((window as any).__shapeFieldDebug) delete (window as any).__shapeFieldDebug
      if ((window as any).__shapeStageInfo) delete (window as any).__shapeStageInfo
      if ((window as any).__shapeMapProbe) delete (window as any).__shapeMapProbe
      if ((window as any).__shapeExportSvg) delete (window as any).__shapeExportSvg
      if (props.svgExportRef) props.svgExportRef.current = null
      probeTarget?.dispose(); probeGeometry?.dispose(); probeMaterial?.dispose(); probeMapMaterial?.dispose()
      stage.dispose(); material.dispose(); tex.dispose(); heightTex.dispose(); primitiveTex.dispose(); junctionTex.dispose(); surfaceTex.dispose(); motionTex.dispose(); kineticTex.dispose()
      if (raw.gridRef && props.tool !== 'off') raw.gridRef.current = null
    }
  }, [])

  // HUD colour follows the paper unless forced (light text on the void when the background is off)
  const p = { ...props, ...LOOKS[props.look] }
  const paperHex = p.invert ? p.inkColor : p.paperColor
  const bg = new THREE.Color(paperHex)
  const lum = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b
  const dark = props.hudColor === 'dark' || (props.hudColor === 'auto' && lum > 0.4)
  const fg = dark ? 'rgba(10,10,14,0.85)' : 'rgba(255,255,255,0.88)'
  const hudScale = props.hudScale
  const pos: Record<string, string> = {
    'bottom-left': 'left-5 bottom-5 items-start text-left', 'top-left': 'left-5 top-5 items-start text-left',
    'bottom-right': 'right-5 bottom-5 items-end text-right', 'top-right': 'right-5 top-5 items-end text-right',
  }

  return (
    <div className="relative h-full w-full overflow-hidden select-none" style={{ background: paperHex }}>
      <div ref={host} className="absolute inset-0" style={{ cursor: props.tool === 'off' ? 'default' : props.tool === 'select' ? 'pointer' : 'crosshair' }} />
      {props.hud && (
        <div className={`pointer-events-none absolute flex flex-col gap-1 font-mono ${pos[props.hudPosition] ?? pos['bottom-left']}`}
             style={{ color: fg, transform: 'scale(' + hudScale + ')', transformOrigin: props.hudPosition.replace('-', ' ') }}>
          <div className="text-[13px] font-semibold tracking-wide">{props.title}</div>
          <div className="text-[11px] opacity-80">{props.subtitle}</div>
          <div className="text-[11px] opacity-60">{props.note}</div>
          {props.fps && <div className="text-[11px] opacity-60">{stats.fps} fps � {stats.backend} � {stats.w}�{stats.h}</div>}
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6 text-center font-mono text-xs text-red-300">
          shader failed to start: {failed}
        </div>
      )}
    </div>
  )
}

