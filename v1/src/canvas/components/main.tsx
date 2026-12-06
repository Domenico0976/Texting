// main.tsx - the variant: props -> uniforms, the cell grid (a DataTexture the pointer paints into), the stage
// and an optional HUD (off by default: the scene is the picture alone). Breathing corners and the hover
// tint are also off by default so a composition holds perfectly still and has no UI colour in it.
// The picture is in src/lib/shader.ts; the glyph presets in src/lib/glyphs.ts.
// quoin: paint cells on a grid; filled blocks round into a smooth letterform. Shift / right button erases.
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three/webgpu'
import { mountStage, type Stage } from '../lib/stage'
import { makeUniforms, buildPicture, GRID_MAX } from '../lib/shader'
import { buildFieldProbePicture } from '../lib/field-shader'
import { buildMapProbePicture } from '../lib/kinetic-shader'
import { CYCLE, rasterGlyph } from '../lib/glyphs'
import {
  amountFromForce, amountFromSize, applyCurve, autoGain, configFromPreset, createFollowerState, createGainState, glide, globalOf, mixChannels, radiusCells, rateFromSpeed, responseTau, shapeCellSignal, sizeFromSignal, easeControl,
  type AudioEngine, type CellAudioConfig, type CellAudioDebug, type CellCoord, type FollowerState, type GainState, type ReactionKey,
} from '../lib/audio'
import { DANCING_DEFAULTS, dancingOf, deltaFor, deltaForEffect, duplicateTargets, modulateDancing, modulationFromConfig, moveSign, spanFor, targetKey, type DancingDelta, type Modulation } from '../lib/modulation'
import { cellsToEdge, stepOffset } from '../lib/cell-travel'
import { gridMetrics } from '../lib/grid-map'
import { createKineticMap, emptyField, groupCenter, groupRadius, kineticPoint, updateKineticMap, type KineticField, type KineticMap } from '../lib/kinetic'
import { hitTestPackedField } from '../lib/field-hit-test'
import { contoursToSvg, marchingSquares } from '../lib/marching-squares'
import { METABALL_PRESETS, metaballCellOverride, metaballStyleForGlyph } from '../lib/metaball-presets'
import { moveGrid } from '../lib/cell-move'
import { createPackedCellFrames, packCellFrames, resolveCellFrames, type CellOverride, type GlobalCellDefaults } from '../lib/cell-field'
import { cellAudioByIdentity } from '../lib/cell-audio'
import { legacySizeDrive } from '../lib/modulation-drive'
import { createCellIdentity, moveGridWithIdentity, syncCellIdentities } from '../lib/cell-identity'
import { compilePresetRows, createPresetRuntime, type CellModulation, type RuntimeFrame } from '../lib/preset-runtime'
import type { PresetRow } from '../lib/preset-row'

export type FieldDebugSnapshot = {
  cols: number
  rows: number
  globals: GlobalCellDefaults
  kinetic: KineticField
  cells: ReturnType<typeof resolveCellFrames>
  settings: {
    outsideFill: number; wrapX: boolean; wrapY: boolean; goopHeight: number; goopDecay: number
    goopProfileMode: number; joinAttack: number; joinRelease: number; diagonalGoop: boolean
  }
}

export type GridOps = {
  fill: (v: 0 | 1) => void
  invert: () => void
}

type Look = 'custom' | 'paper' | 'night' | 'blueprint' | 'riso' | 'mint'
type Glyph = 'reference' | 'heart' | 'arrow' | 'smiley' | 'A' | 'S' | 'random' | 'clear' | 'metaball-organic' | 'metaball-tight' | 'metaball-diagonal' | 'metaball-ortho'
type Props = {
  glyph?: Glyph; columns?: number; rows?: number; presetScale?: boolean; randomDensity?: number; seed?: number; outside?: 'empty' | 'filled' | 'wrap'; fillSpeed?: number
  cornerRadius?: number; innerCorners?: boolean; innerRadius?: number; padding?: number; breathe?: number; breatheRate?: number; cycle?: boolean; cyclePeriod?: number; cycleStagger?: number
  /** shape SDF: global goop plus the per-cell junction profile and union strength */
  goop?: number; goopHeight?: number; goopProfile?: number; goopStrength?: number; goopDecay?: number
  /** T51: modular goop bridge — lateral profile and asymmetric join ramps */
  goopProfileMode?: 'linear' | 'wave' | 'steps' | 'arc'; joinAttack?: number; joinRelease?: number
  diagonalGoop?: boolean
  gridlines?: boolean; gridWidth?: number; border?: boolean; borderWidth?: number; lineFollowsInk?: boolean; lineColor?: string; lineOpacity?: number; gridOverInk?: boolean
  /** per-cell base (audio composes over it, never writes it): size 0..1.6, rotation degrees, opacity 0..1 */
  cellSize?: number; cellRotation?: number; cellOpacity?: number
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
  audioConfig?: CellAudioConfig
  presetRows?: PresetRow[]
  activeRowId?: string | null
  onRowCellsMove?: (rowId: string, cells: CellCoord[]) => void
  selectedCell?: CellCoord | null
  selectedCells?: CellCoord[]
  identitySelectedCells?: CellCoord[]
  onSelectedCellIds?: (ids: number[]) => void
  onPruneCellOverrides?: (ids: number[]) => void
  cellOverrides?: ReadonlyMap<number, CellOverride>
  fieldProbe?: boolean
  onFieldDebug?: (debug: FieldDebugSnapshot) => void
  svgExportRef?: { current: (() => Promise<string>) | null }
  selectionEpoch?: number
  shapeSelected?: boolean
  debugRing?: boolean
  onCellSelect?: (cell: CellCoord | null) => void
  onHoverCell?: (cell: CellCoord | null) => void
  /** bulk grid ops for the inspector Fill/Clear/Invert actions */
  gridRef?: { current: GridOps | null }
  onGroupMove?: (cells: CellCoord[]) => void
  onAudioDebug?: (debug: CellAudioDebug) => void
}
type RenderProps = Required<Omit<Props, 'audioEngine' | 'audioConfig' | 'presetRows' | 'activeRowId' | 'onRowCellsMove' | 'selectedCell' | 'selectedCells' | 'identitySelectedCells' | 'onSelectedCellIds' | 'onPruneCellOverrides' | 'cellOverrides' | 'fieldProbe' | 'onFieldDebug' | 'svgExportRef' | 'gridRef' | 'selectionEpoch' | 'shapeSelected' | 'debugRing' | 'onCellSelect' | 'onHoverCell' | 'onGroupMove' | 'onAudioDebug'>>
const DEFAULTS: RenderProps = {
  glyph: 'reference', columns: 5, rows: 5, presetScale: true, randomDensity: 0.45, seed: 7, outside: 'empty', fillSpeed: 10,
  cornerRadius: 1, innerCorners: true, innerRadius: 1, padding: 0, breathe: 0, breatheRate: 0.25, cycle: false, cyclePeriod: 4, cycleStagger: 0.5,
  gridlines: true, gridWidth: 1.2, border: false, borderWidth: 1.6, lineFollowsInk: true, lineColor: '#2c2c2c', lineOpacity: 0.9, gridOverInk: false,
  cellSize: 1, cellRotation: 0, cellOpacity: 1,
  circles: true, circleStroke: 1.8, circleScale: 1, circleFill: 0, circleFillColor: '#ffffff', circleInFilled: false,
  look: 'custom', inkColor: '#202020', paperColor: '#e8e5e8', invert: false, grain: 0.35, grainScale: 1.5, grainFine: 0.15, inkGrain: 0.08, grainAnimate: false,
  effect: 'none', effectColor: '#000000', effectOpacity: 0.5, effectSize: 24, shadowX: 6, shadowY: -6,
  tool: 'toggle', brushSize: 1, shiftErase: true, strokeSmooth: 0, strokeMode: 'freehand', hover: 0, hoverColor: '#ff5a3c', hoverEase: 12, paintFlash: 0.6,
  brightness: 1, contrast: 1, gamma: 1, saturation: 1, hueShift: 0,
  speed: 1, paused: false, timeOffset: 0, respectReducedMotion: true,
  exposure: 1, tone: 'neutral', vignette: 0.15, vignetteRadius: 0.4, filmGrain: 0.02, dither: 1,
  resolutionScale: 1, pixelRatioCap: 2, framePadding: 6, offsetX: 0, offsetY: 0, zoom: 1, antialias: 0.8,
  hud: false, title: 'quoin // three.js tsl', subtitle: 'modular grid glyphs | realtime, webgpu', note: 'click or drag to draw � shift or right button erases', hudColor: 'auto', hudPosition: 'bottom-left', hudScale: 1,
  showField: false, showCells: false, fps: false,
  goop: 0, goopHeight: 0.6, goopProfile: 0.65, goopStrength: 1, goopDecay: 0.35,
  goopProfileMode: 'linear', joinAttack: 1, joinRelease: 1, diagonalGoop: true,
}
const DEFAULT_AUDIO: CellAudioConfig = { ...configFromPreset('level'), enabled: false }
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

export default function Quoin(raw: Props) {
  const props = { ...DEFAULTS, ...raw }
  const host = useRef<HTMLDivElement>(null)
  const live = useRef(props)
  live.current = props
  // T135: last hovered cell reported to the host (dedupe: one call per cell change).
  const lastHover = useRef<string>('__init__')
  const selectedRef = useRef<CellCoord | null>(props.selectedCell ?? null)
  selectedRef.current = props.selectedCell ?? null
  const debugCb = useRef(props.onAudioDebug)
  debugCb.current = props.onAudioDebug
  const [failed, setFailed] = useState<string | null>(null)
  const [stats, setStats] = useState({ fps: 0, backend: 'starting', w: 0, h: 0 })

  useEffect(() => {
    const el = host.current!
    if (raw.gridRef) {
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
      }
    }

    // the cell grid: target state, eased fill, hover and flash per cell, packed into one RGBA8 texture
    const target = new Float32Array(N * N), fill = new Float32Array(N * N)
    const hov = new Float32Array(N * N), flash = new Float32Array(N * N)
    const pendAt = new Float32Array(N * N).fill(-1), pendVal = new Float32Array(N * N)
    const scratch = new Float32Array(N * N)
    const identity = createCellIdentity(N)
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

    const U = makeUniforms(tex, heightTex, primitiveTex, junctionTex, surfaceTex, kineticTex)
    const material = new THREE.MeshBasicNodeMaterial()
    material.colorNode = buildPicture(U)

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const resolved = (p: RenderProps) => ({ ...p, ...LOOKS[p.look] })
    const goal = new THREE.Color(), goalOffset = new THREE.Vector2(), goalShadow = new THREE.Vector2()
    const ease = (u: { value: number }, to: number, k: number) => { u.value += (to - u.value) * k }
    const idx = (x: number, y: number) => y * N + x            // texel index, y from the bottom
    const pruneCellOverrides = () => {
      const alive: number[] = []
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const id = identity.ids[idx(x, y)]
        if (id > 0) alive.push(id)
      }
      live.current.onPruneCellOverrides?.(alive)
    }

    let cols = 5, rows = 5, userDirty = false, current: string = props.glyph, cycleIdx = 0, cycleT = 0
    let seenGlyph = '', seenSeed = NaN, seenDensity = NaN, seenScale: boolean | null = null
    let tone = '', statAt = 0, dragAction = -1, lastCx = NaN, lastCy = NaN, eraseMod = false
    let smX = NaN, smY = NaN
    let clock = 0
    const follower = createFollowerState()
    const glideAmt = { value: 0 }
    const gainState = createGainState()
    // Pulse runs two channels: the attack envelope and the band's sustain, each with its own clamp, so
    // the hits cannot take the whole range away from the sustained part (and vice versa).
    const gainAttack = createGainState()
    const gainSustain = createGainState()
    // one state per extra modulation, keyed by id: two react-tos never share a follower
    const presetRuntime = createPresetRuntime()
    const modStates = new Map<string, { follower: FollowerState; gain: GainState; glide: { value: number }; steps: number; lastOnset: number; scopeKey: string; range: number; applied: number }>()
    const modState = (id: string) => {
      let s = modStates.get(id)
      if (!s) { s = { follower: createFollowerState(), gain: createGainState(), glide: { value: 0 }, steps: 0, lastOnset: -1, scopeKey: '', range: 0, applied: 0 }; modStates.set(id, s) }
      return s
    }
    let roamPhase = 0, shapePhase = 0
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
    // T44: the size modulation warps the grid through the kinetic map. The pointer must follow the same
    // warp or the click selects a cell next to the one under the cursor. The field is the previous
    // frame's, i.e. the frame the user actually saw; it is refreshed at the end of every frame.
    let kinetic: KineticField = emptyField()
    let hitGlobals: GlobalCellDefaults | null = null
    const pointerCell = (cx: number, cy: number): { x: number; y: number } => {
      const point = kineticPoint(cx, cy, cols, rows, kinetic, U.grainAmt.value, kineticMap)
      const fallback = { x: Math.floor(point.x), y: Math.floor(point.y) }
      if (!hitGlobals) return fallback
      // Ink selects its nearest visible primitive; empty space falls back to the warped quadrant.
      const hit = hitTestPackedField({
        x: point.x, y: point.y, cols, rows, packed: packedCells, globals: hitGlobals,
        outsideFill: live.current.outside === 'filled' ? 1 : 0,
        wrapX: live.current.outside === 'wrap', wrapY: live.current.outside === 'wrap',
        goopHeight: U.goopHeight.value, goopProfileMode: U.goopProfileMode.value,
        joinAttack: U.joinAttack.value, joinRelease: U.joinRelease.value,
        diagonalGoop: U.diagonalGoop.value >= 0.5,
        heightmap: { data: hmData, stride: HM, channels: 4 },
      })
      return hit ? { x: hit.x, y: hit.y } : fallback
    }
    const paint = (cx: number, cy: number, v: number, brush: number) => {
      const b = Math.max(1, Math.round(brush)), o = Math.floor((b - 1) / 2)
      const targetCell = pointerCell(cx, cy)
      const x0 = targetCell.x - o, y0 = targetCell.y - o
      for (let y = y0; y < y0 + b; y++) for (let x = x0; x < x0 + b; x++) {
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue
        const i = idx(x, y)
        if (target[i] !== v) { target[i] = v; flash[i] = 1; userDirty = true }
        pendAt[i] = -1
      }
    }

    // modifier keys, the right button and the exact press position are not in stage.ts's pointer: read
    // them off the same events (the press position decides the drag's action even if the pointer has
    // already moved on, or been released, by the time the next frame runs)
    const presses: { x: number; y: number; erase: boolean }[] = []
    const onDown = (e: PointerEvent) => {
      eraseMod = (e.shiftKey && (live.current.shiftErase ?? true)) || e.button === 2
      const r = el.getBoundingClientRect()
      presses.push({ x: (e.clientX - r.left) / Math.max(1, r.width), y: 1 - (e.clientY - r.top) / Math.max(1, r.height), erase: eraseMod })
    }
    const onMove = (e: PointerEvent) => { if (e.buttons) eraseMod = (e.shiftKey && (live.current.shiftErase ?? true)) || (e.buttons & 2) !== 0 }
    const onCtx = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); el.addEventListener('contextmenu', onCtx)

    let probeTarget: THREE.RenderTarget | null = null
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
        if (nc !== cols || nr !== rows) { cols = nc; rows = nr; reapply = !userDirty }
        if (p.presetScale !== seenScale) { seenScale = p.presetScale; reapply = reapply || (seenGlyph !== '' && !userDirty) }
        if (p.glyph !== seenGlyph) { seenGlyph = p.glyph; current = p.glyph; userDirty = false; reapply = true }
        if (p.seed !== seenSeed || p.randomDensity !== seenDensity) { seenSeed = p.seed; seenDensity = p.randomDensity; if (current === 'random' && !userDirty) reapply = true }
        if (p.cycle && !still) {
          cycleT += dt * p.speed
          if (cycleT >= p.cyclePeriod) { cycleT = 0; cycleIdx = (cycleIdx + 1) % CYCLE.length; current = CYCLE[cycleIdx]; userDirty = false; applyGlyph(current, p.cycleStagger * p.cyclePeriod * 0.5) }
        }
        if (reapply) applyGlyph(current, 0)
        U.cols.value = cols; U.rows.value = rows
        U.outsideFill.value = p.outside === 'filled' ? 1 : 0
        U.outsideWrap.value = p.outside === 'wrap' ? 1 : 0

        // pointer -> cell coordinates (same layout maths as the shader, in physical pixels). The pitch
        // and the origin come from gridMetrics; the kinetic warp is applied on top by kineticCell (T44).
        const { w, h, pw, ph } = stage.size()
        const short = Math.min(pw, ph), padPx = (p.framePadding / 100) * short
        const { cellPx, ox, oy } = gridMetrics(pw, ph, cols, rows, padPx, p.zoom, p.offsetX, p.offsetY)
        const pt = stage.pointer
        const cx = (pt.x * pw - ox) / cellPx, cy = (pt.y * ph - oy) / cellPx
        const inGrid = pt.inside && cx >= 0 && cy >= 0 && cx < cols && cy < rows
        const hoverCell = pointerCell(cx, cy)
        const hx = hoverCell.x, hy = hoverCell.y
        const hoverKey = inGrid ? `${hx}:${hy}` : ''
        if (hoverKey !== lastHover.current) {
          lastHover.current = hoverKey
          live.current.onHoverCell?.(inGrid ? { x: hx, y: hy } : null)
        }
        // every press since the last frame (even ones already released): decide the action from the cell
        // under the press itself, paint it, then continue from there to wherever the pointer is now
        const pressed = presses.length > 0
        if (p.tool === 'select') {
          for (const pr of presses) {
            const dx = (pr.x * pw - ox) / cellPx, dy = (pr.y * ph - oy) / cellPx
            if (dx >= 0 && dy >= 0 && dx < cols && dy < rows) {
              live.current.onCellSelect?.(pointerCell(dx, dy))
            }
          }
          presses.length = 0
          dragAction = -1
        } else {
          for (const pr of presses) {
            const dx = (pr.x * pw - ox) / cellPx, dy = (pr.y * ph - oy) / cellPx
            const onGrid = dx >= 0 && dy >= 0 && dx < cols && dy < rows
            const targetCell = pointerCell(dx, dy)
            const tx = targetCell.x, ty = targetCell.y
            const base = p.tool === 'draw' ? 1 : p.tool === 'erase' ? 0 : p.tool === 'toggle' ? (onGrid && tx >= 0 && ty >= 0 && tx < cols && ty < rows && target[idx(tx, ty)] > 0.5 ? 0 : 1) : -1
            dragAction = base < 0 ? -1 : pr.erase ? 1 - base : base
            lastCx = dx; lastCy = dy
            if (dragAction >= 0) paint(dx, dy, dragAction, p.brushSize)
          }
          presses.length = 0
        }
        if ((pt.down || pressed) && dragAction >= 0 && pt.inside) {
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
            for (let s = 1; s <= steps; s++) paint(lastCx + ((smX - lastCx) * s) / steps, lastCy + ((smY - lastCy) * s) / steps, dragAction, p.brushSize)
          }
          lastCx = smX; lastCy = smY
        }
        if (!pt.down) { dragAction = -1; smX = NaN; smY = NaN }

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
        const pick = presetPick ?? (raw.selectedCells && raw.selectedCells.length > 0
          ? raw.selectedCells
          : selectedRef.current ? [selectedRef.current] : [])
        const mark = new Set<string>(pick.map(c => c.x + ':' + c.y))
        const kf = p.fillSpeed >= 30 ? 1 : 1 - Math.exp(-real * p.fillSpeed)
        const kh = 1 - Math.exp(-real * p.hoverEase), kd = Math.exp(-real * 4)
        let changed = false
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = idx(x, y)
          if (pendAt[i] >= 0 && clock >= pendAt[i]) { target[i] = pendVal[i]; pendAt[i] = -1 }
          let f = fill[i] + (target[i] - fill[i]) * kf
          if (Math.abs(target[i] - f) < 0.003) f = target[i]
          fill[i] = f
          const ht = (() => {
            if (!inGrid) return 0
            // Brush stamp preview: the same square the paint writes, so the
            // cursor shows every cell the press will alter. Select stays
            // single-cell; erase/draw/toggle preview the whole stamp.
            if (p.tool !== 'draw' && p.tool !== 'erase' && p.tool !== 'toggle') {
              return x === hx && y === hy ? 1 : 0
            }
            const b = Math.max(1, Math.round(p.brushSize)), o = Math.floor((b - 1) / 2)
            return x >= hx - o && x < hx - o + b && y >= hy - o && y < hy - o + b ? 1 : 0
          })()
          let hv = hov[i] + (ht - hov[i]) * kh; if (hv < 0.002) hv = 0
          hov[i] = hv
          let fl = flash[i] * kd; if (fl < 0.002) fl = 0
          flash[i] = fl
          const o = i * 4, r = Math.round(f * 255), g = Math.round(hv * 255), b = Math.round(fl * 255)
          const a = mark.has(x + ':' + y) ? 255 : 0
          if (data[o] !== r || data[o + 1] !== g || data[o + 2] !== b || data[o + 3] !== a) { data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a; changed = true }
        }
        const identityChanged = syncCellIdentities(identity, target, fill, cols, rows)
        if (identityChanged) pruneCellOverrides()
        const identityCells = raw.identitySelectedCells ?? raw.selectedCells ?? (selectedRef.current ? [selectedRef.current] : [])
        const identityIds = identityCells.map((c) => c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows ? identity.ids[idx(c.x, c.y)] : 0)
        const identityKey = identityCells.map((c) => `${c.x}:${c.y}`).join(',') + '|' + identityIds.join(',')
        if (identityKey !== lastIdentitySelection) {
          lastIdentitySelection = identityKey
          raw.onSelectedCellIds?.(identityIds)
        }
        if (changed) tex.needsUpdate = true

        // selected-cell (or whole-shape) audio: the analysis runs on the existing frame loop; the
        // scale is then applied as a warp of the grid space, never as a scale of the cell body.
        const audio = raw.audioEngine
        const audioConfig = raw.audioConfig ?? DEFAULT_AUDIO
        const selected = selectedRef.current
        const presetMods = compilePresetRows(raw.presetRows ?? [])
        const hasRowMod = presetMods.some((m) => m.enabled)
        const rawMods = hasRowMod ? presetMods : (audioConfig.modulations ?? [])
        // T75/T82: any enabled whole-shape size row owns the shape target; active-row editing is irrelevant.
        const shapeOn = !!raw.shapeSelected || rawMods.some(
          (m) => m.enabled !== false && typeof m.target === 'string' && m.target === 'shape.size',
        )
        // T46: Cells size uses one centroid bump for the whole picked group. Shape keeps its own field.
        const cellGroup = shapeOn ? null : groupCenter(pick)
        const cellTarget = cellGroup ?? selected
        const selectedFilled = !!selected && selected.x >= 0 && selected.y >= 0 && selected.x < cols && selected.y < rows && fill[idx(selected.x, selected.y)] > 0.5
        // T82: a bound row is an audio target even with no manual selection.
        const audioActive = !!audio?.ready && (hasRowMod || audioConfig.enabled) && (shapeOn || !!selected || hasRowMod)
        const playing = !!audio?.isPlaying
        if (audio) audio.update(performance.now())        // paused means no signal, not a frozen one: BPM and Snap & Hold keep their last value when
        // the transport stops, and that value would hold the grid deformed.
        const filledCells: CellCoord[] = []
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (fill[idx(x, y)] > 0.5) filledCells.push({ x, y })
        const runtimeFrame: RuntimeFrame | null = hasRowMod ? presetRuntime.step({
          rows: raw.presetRows ?? [],
          reader: audio ?? { value: () => 0, onsetCount: () => 0 },
          dt: real,
          audioActive,
          playing,
          autoGain: audioConfig.autoGain !== false,
          grid: { cols, rows, filledCells },
          globalDepth: globalOf(audioConfig).depth,
          baseDancingScope: dancingOf(audioConfig.effects?.dancing).scope,
        }) : null
        if (runtimeFrame) {
          const activeKeys = new Set(Object.entries(runtimeFrame.cells).filter(([, c]) => c.active).map(([key]) => key))
          let selectionChanged = false
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const o = idx(x, y) * 4
            const a = activeKeys.has(`${x}:${y}`) ? 255 : 0
            if (data[o + 3] !== a) { data[o + 3] = a; selectionChanged = true }
          }
          if (selectionChanged) tex.needsUpdate = true
        }
        const rawSignal = audioActive && playing && audio ? audio.value(audioConfig.reactTo, { band: audioConfig.band, trigger: audioConfig.trigger, stem: audioConfig.stem }) : 0
        // Pulse: two sources, two clamps. Each channel is normalised on its own window, then mixed, so a
        // band that sits at 0.6 while the hits are at 1.0 still moves instead of being flattened by the
        // hit's range. The blend is already 0..1, so the single-channel auto-gain must not run again.
        const twoCh = audioConfig.channels
        let source = rawSignal
        if (twoCh && audio && audioActive && playing) {
          const attack = audio.value('pulse-attack')
          const sustain = audio.value('pulse-sustain')
          const on = audioConfig.autoGain !== false
          const aN = on ? autoGain(gainAttack, applyCurve(attack, audioConfig.curve), real) : attack
          const sN = on ? autoGain(gainSustain, applyCurve(sustain, audioConfig.curve), real) : sustain
          source = mixChannels(aN, sN, twoCh)
        }
        const shapedRaw = audioActive ? shapeCellSignal(source, audioConfig, real, follower) : 0
        const wv = audioConfig.wave ?? 'sine'
        // Threshold and steps live in shapeCellSignal, once. Applying the threshold again here squared
        // the gate � a 0.30 signal with threshold 0.15 came out at 0.12 instead of 0.25 � and the second
        // `steps` re-quantised onto 1/8 a value already quantised onto 1/7.
        const shaped = wv === 'saw' ? shapedRaw : wv === 'triangle' ? 1 - Math.abs(2 * shapedRaw - 1) : wv === 'quad' ? (shapedRaw < 0.5 ? 0 : 1) : shapedRaw
        // Signed range wins over any ceiling: 1 is the reference size, so the far end of the range
        // sets both the depth (normalised to full force) and the direction (end < 1 shrinks).
        const curve = applyCurve(shaped, audioConfig.curve)
        // the track's own range becomes the input range: a flat band still moves 0..1, a constant
        // signal stays at 0 instead of faking motion
        const controlled = audioConfig.autoGain === false ? curve : autoGain(gainState, curve, real)
        const range: [number, number] = audioConfig.range ?? [1, audioConfig.minScale]
        const size = sizeFromSignal(controlled, range)
        const force = Math.max(0, Math.min(1, audioConfig.force ?? audioConfig.sensitivity / 100))
        const glob = globalOf(audioConfig)
        const amount = audioActive && !hasRowMod ? amountFromSize(size, range[0]) : 0
        // ---- extra modulations (T22/T49). #0 remains cell.size; extras may target a property or a
        // numeric Dancing parameter. Effect deltas are composed before Dancing drives the frame.
        const extras = hasRowMod ? [] : (audioConfig.modulations ?? [])
        const derived = modulationFromConfig('m0', audioConfig.reactTo, {
          band: audioConfig.band,
          response: glob.response,
          range,
          force,
          curve: audioConfig.curve ?? 'linear',
          channels: audioConfig.channels,
        })
        // T77: a preset row is authoritative; the legacy #0 cell.size exists only as a fallback when
        // no row is bound. Otherwise it duplicates cell.size and blocks the very target we want.
        const allMods = hasRowMod ? presetMods : [derived, ...extras]
        const conflicts = hasRowMod ? runtimeFrame!.conflicts : duplicateTargets(allMods)
        const modulations: CellAudioDebug['modulations'] = hasRowMod ? runtimeFrame!.modulations.map((m) => ({ ...m })) : [{
          id: derived.id, target: targetKey(derived.target), source: derived.source,
          amount, delta: 0, applied: true,
        }]
        const levelKey = (id: string) => (audioConfig.devPreset ?? 'Bass') + ':' + id
        const driveMod = (m: Modulation, st: ReturnType<typeof modState>) => {
          const rk = m.source as ReactionKey
          const src = audio && audioActive && playing ? audio.value(rk, { band: m.reactivity.band }) : 0
          const shapedM = shapeCellSignal(src, audioConfig, real, st.follower)
          const curveM = applyCurve(shapedM, m.reactivity.curve)
          const ctrlM = audioConfig.autoGain === false ? curveM : autoGain(st.gain, curveM, real)
          const sizeM = sizeFromSignal(ctrlM, m.reactivity.range)
          const amountM = audioActive ? amountFromSize(sizeM, m.reactivity.range[0]) : 0
          const forceM = easeControl(m.reactivity.force)
          const modTau = audioActive && playing ? responseTau(m.reactivity.response) : Math.max(0.35, responseTau(m.reactivity.response))
          return { amountM, forceM, modTau }
        }
        const danceDeltas: DancingDelta = {}
        for (const m of extras) {
          if (typeof m.target === 'string' || m.target.effect !== 'dancing') continue
          const st = modState(levelKey(m.id))
          const key = targetKey(m.target)
          const blocked = conflicts.includes(key)
          const { amountM, forceM, modTau } = driveMod(m, st)
          let delta = 0
          let applied = false
          if (m.enabled !== false && !blocked) {
            delta = deltaForEffect(m.target, amountM, forceM, m.ceiling)
            st.glide.value = glide(st.glide.value, delta, Math.min(real, 1 / 30), modTau)
            delta = st.glide.value
            const param = m.target.param as keyof DancingDelta
            danceDeltas[param] = (danceDeltas[param] ?? 0) + delta
            applied = true
          }
          modulations.push({ id: m.id, target: key, source: m.source, amount: amountM, delta, applied })
        }
        // global power layer: eased force x depth ceiling, then the final glide. Without it a
        // control at 1 multiplied the raw signal and the grid snapped instead of modulating.
        // ---- Dancing owns four numeric parameters plus manual scope (T23/T49). Defaults equal the
        // old globals; audio deltas compose over them and clamp in the parameter's own unit.
        const dancingBase = dancingOf(audioConfig.effects?.dancing)
        const dancing = hasRowMod ? modulateDancing(dancingBase, runtimeFrame!.dancing) : modulateDancing(dancingBase, danceDeltas)
        const danceOn = hasRowMod ? runtimeFrame!.dancingEnabled || dancingBase.enabled : dancing.enabled
        const danceScope = hasRowMod ? runtimeFrame!.dancingScope : dancing.scope
        // T44: the shape size drives the kinetic grid; no uniform scales the whole grid any more, so the
        // frame and the cell pitch stay put and only the quadrants redistribute.
        // Response: the effect's own glide wins when set; glob.response stays the fallback.
        const danceResponse = audioConfig.effects?.dancing?.response != null || danceDeltas.response !== undefined ? dancing.response : glob.response
        const goalAmt = audioActive ? (hasRowMod ? runtimeFrame!.dancingDrive : amountFromForce(amount, force, glob.depth)) : 0
        // Response smooths the signal; a pause (or losing the target) uses a longer return so the
        // grid settles instead of snapping back at the envelope's release speed.
        const glideTau = audioActive && playing ? responseTau(danceResponse) : Math.max(0.35, responseTau(danceResponse))
        glideAmt.value = glide(glideAmt.value, goalAmt, Math.min(real, 1 / 30), glideTau)
        const signed = Math.max(-1, Math.min(1, glideAmt.value))
        const cellScale = hasRowMod ? 1 : (audioActive ? size : 1)
        if (!audioActive) follower.value = 0
        if (cellTarget) U.selectedCell.value.set(cellTarget.x, cellTarget.y)
        else U.selectedCell.value.set(-1, -1)
        U.selectedOn.value = cellTarget ? 1 : 0
        U.shapeOn.value = shapeOn ? 1 : 0
        U.selectedScale.value = cellScale
        // scope decides what the effect may move: the space warp (shape), the cells' grain, or both
        // T45/T46: on Cells the size amount drives the same kinetic grid. One cell is local; a group
        // uses its centroid and a derived radius that covers every pick. The pointer mirrors `level`.
        const legacyDrive = legacySizeDrive({ hasRowMod, shapeOn, audioActive, amount })
        const cellSizeAmt = cellTarget ? legacyDrive.cell : 0
        const danceAmount = !danceOn ? 0 : danceScope === 'cells' ? 0 : signed
        U.audioAmt.value = Math.max(danceAmount, cellSizeAmt)
        // grain has its own amount: the cells scope moves the per-cell grain, not the warp, so gating it
        // with the warp amount made scope=cells do nothing at all
        U.grainAmt.value = !danceOn ? 0 : audioActive && danceScope !== 'shape' ? Math.abs(signed) : 0
        U.ringOn.value = raw.debugRing ? 1 : 0
        // the shape reads the same amount with its own spatial analysis (noisy-OR in the shader)
        const shapeAmt = danceOn && audioActive && shapeOn && danceScope !== 'cells' ? Math.abs(signed) : 0
        const bandLevel = audioActive && playing && !hasRowMod ? Math.max(0, Math.min(1, audio!.value('low-freq'))) : 0
        const bandAmt = bandLevel * force
        // T44: the size amount feeds the kinetic grid (all cells in Shape mode). The noisy field makes the
        // shrink non-uniform, which is what the map needs: a uniform amount cancels out in the compensation.
        const sizeAmt = legacyDrive.shape
        U.shapeAmt.value = Math.max(shapeAmt, sizeAmt)
        U.bandAmt.value = bandAmt
        // radius: the effect's parameter scales the existing curve (default 1.5 = unchanged), then the
        // global scatter still caps it � the ceiling belongs to the power layer, not to the effect
        const radiusBase = audioActive ? radiusCells(signed, bandLevel, glob.scatter) : radiusCells(0, 0, glob.scatter)
        const effectRadius = Math.min(0.9 + 2.1 * glob.scatter, radiusBase * (dancing.radius / 1.5))
        // Group coverage is geometry, not extra power: it may exceed the scatter cap so every picked
        // cell stays inside the bump. A single pick returns exactly effectRadius.
        U.radiusCells.value = cellGroup ? groupRadius(pick, cellGroup, effectRadius) : effectRadius
        // grain: the effect owns it; the global scatter is the ceiling
        U.scatter.value = danceOn && audioActive && danceScope !== 'shape' ? Math.min(glob.scatter, dancing.grain) : 0
        U.roamSeed.value = audioConfig.roamSeed ?? 0
        // phase integration: the rate is a multiplier of dt, never of absolute time
        const roamRate = (audioConfig.roamSpeed ?? 1) * rateFromSpeed(glob.speed) * (dancing.speed / DANCING_DEFAULTS.speed) * (1 + 0.55 * bandAmt * (audioConfig.roamBand ?? 0.5))
        U.roamPhase.value = roamPhase
        U.shapePhase.value = shapePhase
        if (!still) {
          roamPhase += real * p.speed * 0.8 * roamRate
          shapePhase += real * p.speed * 0.55
        }
        // Property extras are applied on top of their base value. One binding per target: an extra
        // that duplicates #0 is dropped and reported. Effect rows were already composed above.
        let shapeSizeAmount = 0
        let shapePadDelta = 0
        let shapeRadiusDelta = 0
        let shapeInnerDelta = 0
        let padDelta = 0
        let lineDelta = 0
        let goopDelta = 0
        let goopHeightDelta = 0
        let goopProfileDelta = 0
        let goopStrengthDelta = 0
        let goopDecayDelta = 0
        let joinAttackDelta = 0
        let joinReleaseDelta = 0
        let cellOffX = 0
        let cellOffY = 0
        let cellScaleDelta = 0
        let cellRotDelta = 0
        let cellAlphaDelta = 0
        let cellRadiusDelta = 0
        let cellInnerDelta = 0
        let cellRoundnessDelta = 0
        let cellAspectDelta = 0
        let cellGoopDiameterDelta = 0
        let cellGoopForceDelta = 0
        let cellGoopDecayDelta = 0
        let cellPinchDelta = 0
        let dataDx = 0
        let dataDy = 0
        let wrapX = false
        let wrapY = false
        // T48: offset movement is data-space. Shape and `motion: whole` move every filled cell;
        // Cells moves the picked group. The destination grid becomes the SDF/goop source of truth.
        const moveWhole = shapeOn || extras.some(m => m.enabled !== false && typeof m.target === 'string' && (m.target === 'cell.offsetX' || m.target === 'cell.offsetY') && m.motion === 'whole')
        const groupCells: CellCoord[] = moveWhole
          ? (() => {
              const out: CellCoord[] = []
              for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (fill[idx(x, y)] > 0.5) out.push({ x, y })
              return out
            })()
          : pick
        const shapeMaxX = cols - 1
        const shapeMaxY = rows - 1
        const offMaxX = moveWhole ? shapeMaxX : groupCells.length > 0 ? Math.min(...groupCells.map(c => cellsToEdge(c.x, cols, 1))) : 0
        const offMaxY = moveWhole ? shapeMaxY : groupCells.length > 0 ? Math.min(...groupCells.map(c => cellsToEdge(c.y, rows, 1))) : 0
        const offMinX = moveWhole ? shapeMaxX : groupCells.length > 0 ? Math.min(...groupCells.map(c => cellsToEdge(c.x, cols, -1))) : 0
        const offMinY = moveWhole ? shapeMaxY : groupCells.length > 0 ? Math.min(...groupCells.map(c => cellsToEdge(c.y, rows, -1))) : 0
        // per-level state: the same modulation id can exist on two levels (copy/paste), and their
        // glide/steps must not be shared.
        for (const m of extras) {
          if (typeof m.target !== 'string') continue
          const st = modState(levelKey(m.id))
          const key = targetKey(m.target)
          const blocked = conflicts.includes(key)
          const { amountM, forceM, modTau } = driveMod(m, st)
          let delta = 0
          let applied = false
          if (m.enabled !== false && !blocked && typeof m.target === 'string') {
            const isMove = m.target === 'cell.offsetX' || m.target === 'cell.offsetY'
            if (isMove) {
              // T48: every onset translates the grid data. The range is frozen for this selection,
              // so stop/pingpong keep their original edge rule after the picked coordinates move.
              const onsets = audio ? audio.onsetCount(m.source as ReactionKey) : 0
              const isY = m.target === 'cell.offsetY'
              const sign = moveSign(isY ? 'y' : 'x', m.direction)
              const maxForward = isY ? offMaxY : offMaxX
              const maxBack = isY ? offMinY : offMinX
              const scopeKey = `${moveWhole ? 'shape' : 'cells'}:${raw.selectionEpoch ?? 0}:${groupCells.length}:${cols}:${rows}:${m.direction ?? 'right'}:${m.edge ?? 'stop'}`
              if (st.scopeKey !== scopeKey) {
                st.scopeKey = scopeKey
                st.steps = 0
                st.lastOnset = onsets
                st.glide.value = 0
                st.applied = 0
                st.range = sign > 0 ? maxForward : maxBack
              }
              if (onsets < st.lastOnset) { st.steps = 0; st.glide.value = 0; st.applied = 0; st.lastOnset = onsets }
              if (st.lastOnset < 0) st.lastOnset = onsets
              else if (onsets > st.lastOnset) { st.steps += Math.min(3, onsets - st.lastOnset); st.lastOnset = onsets }
              const span = spanFor(m.target, m.ceiling, st.range)
              const range = span ? span[1] : st.range
              const count = isY ? rows : cols
              const edge = m.edge ?? 'stop'
              const target = Math.round(sign * stepOffset(st.steps, range, count, edge))
              delta = target - st.applied
              st.applied = target
              if (isY) dataDy += delta
              else dataDx += delta
              if (edge === 'loop') { if (isY) wrapY = true; else wrapX = true }
              applied = true
            } else {
              const span = spanFor(m.target, m.ceiling, offMaxX)
              delta = deltaFor(m.target, amountM, forceM, span)
              st.glide.value = glide(st.glide.value, delta, Math.min(real, 1 / 30), modTau)
              delta = st.glide.value
            }
            if (m.target === 'shape.size') {
              // T75: whole-shape size rides the same kinetic grid as the manual Size control.
              const goal = amountFromForce(amountM, forceM, glob.depth)
              st.glide.value = glide(st.glide.value, goal, Math.min(real, 1 / 30), modTau)
              shapeSizeAmount = Math.max(shapeSizeAmount, st.glide.value)
              delta = st.glide.value
              applied = true
            }
            else if (m.target === 'shape.padding') { shapePadDelta += delta; applied = true }
            else if (m.target === 'shape.cornerRadius') { shapeRadiusDelta += delta; applied = true }
            else if (m.target === 'shape.innerRadius') { shapeInnerDelta += delta; applied = true }
            else if (m.target === 'shape.goopHeight') { goopHeightDelta += delta; applied = true }
            else if (m.target === 'shape.goopProfile') { goopProfileDelta += delta; applied = true }
            else if (m.target === 'shape.goopStrength') { goopStrengthDelta += delta; applied = true }
            else if (m.target === 'shape.goopDecay') { goopDecayDelta += delta; applied = true }
            else if (m.target === 'shape.joinAttack') { joinAttackDelta += delta; applied = true }
            else if (m.target === 'shape.joinRelease') { joinReleaseDelta += delta; applied = true }
            else if (m.target === 'cell.padding') { padDelta += delta; applied = true }
            else if (m.target === 'grid.lineWidth') { lineDelta += delta; applied = true }
            else if (m.target === 'shape.goop') { goopDelta += delta; applied = true }
            else if (m.target === 'cell.size') { cellScaleDelta += delta; applied = true }
            else if (m.target === 'cell.scale') { cellScaleDelta += delta; applied = true }
            else if (m.target === 'cell.rotation') { cellRotDelta += delta; applied = true }
            else if (m.target === 'cell.opacity') { cellAlphaDelta += delta; applied = true }
            else if (m.target === 'cell.cornerRadius') { cellRadiusDelta += delta; applied = true }
            else if (m.target === 'cell.roundness') { cellRoundnessDelta += delta; applied = true }
            else if (m.target === 'cell.aspect') { cellAspectDelta += delta; applied = true }
            else if (m.target === 'cell.innerRadius') { cellInnerDelta += delta; applied = true }
            else if (m.target === 'cell.goopDiameter' || m.target === 'cell.attractionRange') { cellGoopDiameterDelta += delta; applied = true }
            else if (m.target === 'cell.goopForce' || m.target === 'cell.orthoAttraction' || m.target === 'cell.diagAttraction') { cellGoopForceDelta += delta; applied = true }
            else if (m.target === 'cell.goopDecay') { cellGoopDecayDelta += delta; applied = true }
            else if (m.target === 'cell.bridgePinch') { cellPinchDelta += delta; applied = true }
          }
          modulations.push({ id: m.id, target: key, source: m.source, amount: amountM, delta, applied, steps: st.steps })
        }
        if (hasRowMod && runtimeFrame) {
          shapeSizeAmount = runtimeFrame.properties['shape.size']
          shapePadDelta = runtimeFrame.properties['shape.padding']
          shapeRadiusDelta = runtimeFrame.properties['shape.cornerRadius']
          shapeInnerDelta = runtimeFrame.properties['shape.innerRadius']
          goopDelta = runtimeFrame.properties['shape.goop']
          goopHeightDelta = runtimeFrame.properties['shape.goopHeight']
          goopProfileDelta = runtimeFrame.properties['shape.goopProfile']
          goopStrengthDelta = runtimeFrame.properties['shape.goopStrength']
          goopDecayDelta = runtimeFrame.properties['shape.goopDecay']
          joinAttackDelta = runtimeFrame.properties['shape.joinAttack']
          joinReleaseDelta = runtimeFrame.properties['shape.joinRelease']
          lineDelta = runtimeFrame.properties['grid.lineWidth']
          for (const cell of Object.values(runtimeFrame.cells)) {
            padDelta += cell.paddingDelta
            cellScaleDelta += cell.scaleDelta
            cellRotDelta += cell.rotationDelta
            cellAlphaDelta += cell.alphaDelta
            cellRadiusDelta += cell.radiusDelta
            cellInnerDelta += cell.innerRadiusDelta
          }
        }
        // T88: freeze audio deltas against stable ids before movement rewrites coordinates.
        const idAt = (key: string): number => {
          const [x, y] = key.split(':').map(Number)
          return x >= 0 && y >= 0 && x < cols && y < rows ? identity.ids[idx(x, y)] : 0
        }
        let audioByIdentity: ReturnType<typeof cellAudioByIdentity> = new Map()
        if (hasRowMod && runtimeFrame) {
          audioByIdentity = cellAudioByIdentity(runtimeFrame.cells, idAt)
        } else if (groupCells.length) {
          const fallback: Record<string, CellModulation> = {}
          const value: CellModulation = {
            scaleDelta: cellScaleDelta, rotationDelta: cellRotDelta, alphaDelta: cellAlphaDelta,
            radiusDelta: cellRadiusDelta, innerRadiusDelta: cellInnerDelta, paddingDelta: padDelta,
            roundnessDelta: cellRoundnessDelta, aspectDelta: cellAspectDelta,
            goopDiameterDelta: cellGoopDiameterDelta, goopForceDelta: cellGoopForceDelta,
            goopDecayDelta: cellGoopDecayDelta, bridgePinchDelta: cellPinchDelta,
            active: cellScaleDelta !== 0 || cellRotDelta !== 0 || cellAlphaDelta !== 0 || cellRadiusDelta !== 0 ||
              cellInnerDelta !== 0 || padDelta !== 0 || cellRoundnessDelta !== 0 || cellAspectDelta !== 0 ||
              cellGoopDiameterDelta !== 0 || cellGoopForceDelta !== 0 || cellGoopDecayDelta !== 0 || cellPinchDelta !== 0,
          }
          for (const cell of groupCells) fallback[`${cell.x}:${cell.y}`] = { ...value }
          audioByIdentity = cellAudioByIdentity(fallback, idAt)
        }

        // T75: the row's whole-shape target is authoritative for the grid warp.
        if (shapeSizeAmount !== 0 && Math.abs(shapeSizeAmount) > Math.abs(U.shapeAmt.value)) U.shapeAmt.value = shapeSizeAmount
        // Publish the exact map used by the next presented frame and by pointer hit testing.
        kinetic = {
          shapeAmt: U.shapeAmt.value,
          level: U.audioAmt.value,
          selectedOn: U.selectedOn.value,
          selected: cellTarget ? { x: cellTarget.x, y: cellTarget.y } : { x: 0, y: 0 },
          radiusCells: U.radiusCells.value,
          scatter: U.scatter.value,
          roamSeed: U.roamSeed.value,
          roamPhase: U.roamPhase.value,
          shapePhase: U.shapePhase.value,
        }
        updateKineticMap(kineticMap, cols, rows, kinetic)
        kineticTex.needsUpdate = true
        const modOrder = new Map(allMods.map((m, i) => [m.id, i]))
        modulations.sort((a, b) => (modOrder.get(a.id) ?? 99) - (modOrder.get(b.id) ?? 99))
        // T48: commit the composed integer step to the grid before the SDF reads it. Static ink at
        // the destination is preserved; the selection follows the translated cells.
        if (dataDx !== 0 || dataDy !== 0) {
          const move = { dx: dataDx, dy: dataDy, wrapX, wrapY }
          const nextTarget = moveGridWithIdentity(target, identity, cols, rows, groupCells, move)
          const nextFill = moveGrid(fill, cols, rows, groupCells, move, N)
          target.set(nextTarget.values)
          identity.ids = nextTarget.ids
          pruneCellOverrides()
          fill.set(nextFill.values)
          dataMoveX += dataDx
          dataMoveY += dataDy
          pendAt.fill(-1)
          pendVal.fill(0)
          hov.fill(0)
          flash.fill(0)
          userDirty = true
          tex.needsUpdate = true
          if (!moveWhole) live.current.onGroupMove?.(nextFill.moved)
        }
        if (hasRowMod && runtimeFrame) {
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
        }
        // composition: sums, then a clamp. The loop adds deltas from several modulations; the clamp keeps
        // every uniform inside the target's own span even if a ceiling or a level is edited mid-flight.
        // Offset uniforms stay at zero: movement now lives in the grid data, not in the ink pass.
        cellOffX = 0
        cellOffY = 0
        cellScaleDelta = Math.min(1, Math.max(-0.6, cellScaleDelta))
        cellRotDelta = Math.min(180, Math.max(-180, cellRotDelta))
        cellAlphaDelta = Math.min(1, Math.max(0, cellAlphaDelta))
        cellRadiusDelta = Math.min(0.5, Math.max(-0.5, cellRadiusDelta))
        cellInnerDelta = Math.min(0.5, Math.max(-0.5, cellInnerDelta))
        goopDelta = Math.min(1, Math.max(-1, goopDelta))
        goopHeightDelta = Math.min(1, Math.max(-1, goopHeightDelta))
        goopProfileDelta = Math.min(1, Math.max(-1, goopProfileDelta))
        goopStrengthDelta = Math.min(1, Math.max(-1, goopStrengthDelta))
        goopDecayDelta = Math.min(1, Math.max(-1, goopDecayDelta))
        joinAttackDelta = Math.min(1, Math.max(-1, joinAttackDelta))
        joinReleaseDelta = Math.min(1, Math.max(-1, joinReleaseDelta))
        shapePadDelta = Math.min(0.3, Math.max(0, shapePadDelta))
        shapeRadiusDelta = Math.min(0.5, Math.max(-0.5, shapeRadiusDelta))
        shapeInnerDelta = Math.min(0.5, Math.max(-0.5, shapeInnerDelta))
        // shape SDF comes from the inspector (Controls -> Glyph); the modulation adds to it
        U.goop.value = Math.max(0, Math.min(1, (p.goop ?? 0) + goopDelta))
        U.diagonalGoop.value = p.diagonalGoop ? 1 : 0
        U.goopHeight.value = Math.max(0, Math.min(1, (p.goopHeight ?? 0.6) + goopHeightDelta))
        U.goopProfile.value = Math.max(0, Math.min(1, (p.goopProfile ?? 0.65) + goopProfileDelta))
        U.goopStrength.value = Math.max(0, Math.min(1, (p.goopStrength ?? 1) + goopStrengthDelta))
        U.goopDecay.value = Math.max(0, Math.min(1, (p.goopDecay ?? 0.35) + goopDecayDelta))
        U.goopProfileMode.value = ({ linear: 0, wave: 1, steps: 2, arc: 3 } as const)[p.goopProfileMode] ?? 0
        U.joinAttack.value = Math.max(0, Math.min(1, (p.joinAttack ?? 1) + joinAttackDelta))
        U.joinRelease.value = Math.max(0, Math.min(1, (p.joinRelease ?? 1) + joinReleaseDelta))
        const hasActiveCellMods = hasRowMod && Object.values(runtimeFrame!.cells).some((c) => c.active)

        const audioNow = performance.now()
        if (debugCb.current && audioNow - lastAudioDebug > 100) {
          lastAudioDebug = audioNow
          debugCb.current({ selected, filled: shapeOn || selectedFilled, raw: rawSignal, shaped: controlled, scale: cellScale, amount: signed, band: bandLevel, size, curve, gainRange: Math.max(0, gainState.hi - gainState.lo), modulations, conflicts, onsets: [0, 1, 2, 3].map((i) => (audio ? audio.onsetCount(i) : 0)), group: { cells: groupCells.length, on: hasActiveCellMods ? 1 : 0, offX: cellOffX, offY: cellOffY, moveX: dataMoveX, moveY: dataMoveY, scale: 1, rot: +((cellRotDelta)).toFixed(1), alpha: 1, radius: +U.cornerRadius.value.toFixed(2), inner: +U.innerRadius.value.toFixed(2), mask: groupCells.filter(c => c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows).length, coords: pick.map(c => c.x + ':' + c.y).join(' '), rangeX: Math.max(offMaxX, offMinX), rangeY: Math.max(offMaxY, offMinY), grid: { ox: +ox.toFixed(1), oyBottom: +(ph - oy).toFixed(1), cell: +cellPx.toFixed(2), pw: +pw.toFixed(1), ph: +ph.toFixed(1) } }, enabled: audioActive, reaction: audioConfig.reactTo, engineReady: !!audio?.ready, configEnabled: audioConfig.enabled, hasSelection: shapeOn || !!selected, engineId: audio?.id ?? '', filledCells, dancing: { radius: dancing.radius, grain: dancing.grain, speed: dancing.speed, response: dancing.response, scope: danceScope }, runtime: runtimeFrame ? { properties: runtimeFrame.properties, cells: runtimeFrame.cells, dancing: runtimeFrame.dancing, dancingEnabled: runtimeFrame.dancingEnabled, dancingScope: runtimeFrame.dancingScope, dancingDrive: runtimeFrame.dancingDrive, modulations: runtimeFrame.modulations, moves: runtimeFrame.moves, selections: runtimeFrame.selections } : undefined, kinetic: { amt: U.audioAmt.value, selOn: U.selectedOn.value, selX: cellTarget?.x ?? -1, selY: cellTarget?.y ?? -1, radiusCells: U.radiusCells.value } })
        }

        // T115 ortogonalità: ogni parametro muove solo la sua funzione.
        // breathe è moto, mai forma ferma: non scala corner/inner del campo.
        // (bf resta per eventuale moto futuro via kinetic/audioAmt, non qui.)
        const bf = 1 - p.breathe * (0.5 - 0.5 * Math.cos(tAt * p.breatheRate * Math.PI * 2))
        void bf
        ease(U.cornerRadius, 0.5 * p.cornerRadius, k)
        ease(U.innerRadius, p.innerCorners ? 0.5 * p.innerRadius : 0, k)
        U.cornerRadius.value = Math.min(0.5, Math.max(0, U.cornerRadius.value - shapeRadiusDelta))
        U.innerRadius.value = Math.min(0.5, Math.max(0, U.innerRadius.value - shapeInnerDelta))
        ease(U.padding, p.padding, k)
        U.padding.value = Math.min(0.3, Math.max(0, U.padding.value + shapePadDelta))

        const metaballStyle = metaballStyleForGlyph(p.glyph)
        const globals: GlobalCellDefaults = {
          size: p.cellSize ?? 1,
          roundness: Math.min(1, Math.max(0, U.cornerRadius.value * 2)),
          aspect: 0,
          rotation: p.cellRotation ?? 0,
          opacity: p.cellOpacity ?? 1,
          padding: U.padding.value,
          innerRadius: U.innerRadius.value,
          goopForce: U.goopStrength.value,
          goopDecay: U.goopDecay.value,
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
        packCellFrames(effectiveCells, N, packedCells)
        primitiveTex.needsUpdate = true; junctionTex.needsUpdate = true; surfaceTex.needsUpdate = true
        if (raw.fieldProbe && raw.onFieldDebug && performance.now() - lastFieldDebug > 100) {
          lastFieldDebug = performance.now()
          raw.onFieldDebug({
            cols, rows, globals,
            kinetic: {
              shapeAmt: U.shapeAmt.value, level: U.audioAmt.value, selectedOn: U.selectedOn.value,
              selected: cellTarget ? { x: cellTarget.x, y: cellTarget.y } : { x: 0, y: 0 },
              radiusCells: U.radiusCells.value, scatter: U.scatter.value, roamSeed: U.roamSeed.value,
              roamPhase: U.roamPhase.value, shapePhase: U.shapePhase.value,
            },
            cells: effectiveCells,
            settings: {
              outsideFill: U.outsideFill.value,
              wrapX: p.outside === 'wrap', wrapY: p.outside === 'wrap',
              goopHeight: U.goopHeight.value, goopDecay: U.goopDecay.value, goopProfileMode: U.goopProfileMode.value,
              joinAttack: U.joinAttack.value, joinRelease: U.joinRelease.value,
              diagonalGoop: U.diagonalGoop.value >= 0.5,
            },
          })
        }

        // colours: invert swaps ink and paper; lines follow the ink unless given their own colour
        const inkHex = p.invert ? p.paperColor : p.inkColor, paperHex = p.invert ? p.inkColor : p.paperColor
        U.ink.value.lerp(goal.set(inkHex), k); U.paper.value.lerp(goal.set(paperHex), k)
        U.lineColor.value.lerp(goal.set(p.lineFollowsInk ? inkHex : p.lineColor), k)
        U.circleFillColor.value.lerp(goal.set(p.circleFillColor), k); U.hoverColor.value.lerp(goal.set(p.hoverColor), k)
        U.effectColor.value.lerp(goal.set(p.effectColor), k)
        ease(U.lineOpacity, p.lineOpacity, k); ease(U.gridOn, p.gridlines ? 1 : 0, k); ease(U.borderOn, p.border ? 1 : 0, k)
        ease(U.gridWidth, p.gridWidth + lineDelta, k); U.gridWidth.value = Math.max(0, Math.min(4, U.gridWidth.value)); ease(U.borderWidth, p.borderWidth, k); ease(U.gridOverInk, p.gridOverInk ? 1 : 0, k)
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
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('contextmenu', onCtx)
      if ((window as any).__shapeFieldProbe) delete (window as any).__shapeFieldProbe
      if ((window as any).__shapeMapProbe) delete (window as any).__shapeMapProbe
      if ((window as any).__shapeExportSvg) delete (window as any).__shapeExportSvg
      if (props.svgExportRef) props.svgExportRef.current = null
      probeTarget?.dispose(); probeGeometry?.dispose(); probeMaterial?.dispose(); probeMapMaterial?.dispose()
      stage.dispose(); material.dispose(); tex.dispose(); heightTex.dispose(); primitiveTex.dispose(); junctionTex.dispose(); surfaceTex.dispose(); kineticTex.dispose()
      if (raw.gridRef) raw.gridRef.current = null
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

