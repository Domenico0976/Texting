// Inspector.tsx — panels follow the Figma rail (RailV2: Tool / Pattern /
// divider / Look / Grid / Export; the Tool icon mirrors the canvas tool).
// Select comes in Source=Shape and Source=Cells variants (Target row
// switches); sections are named exactly like Figma: SELECTION, TRANSFORM,
// APPEARANCE, CELLS (+ Actions + hint). Look owns STYLE/COLOR/BACKGROUND/
// GRID LOOK/PIXEL RESOLUTION; Grid owns Columns/Rows/Padding/Goop plus the
// glyph-references note; Export owns Format/Scale/Transparent (+FPS/Range
// for video). Every row control fills its row (slider grows, value fixed
// right); row labels read 14px. Omitted with cause (no engine support):
// Hue R/G/B, Texture, Line select, Cell gap, Cell density, Per-cell
// override, grid undo/redo. Numbers next to restored rows cite Figma.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Badge, Divider, Dot, ModulationDiamond, Text } from './atoms'
import { Button, IconButton } from './Button'
import { DegreeInput, NumberInput, Segmented, Slider, Switch } from './Controls'
import { Knob } from './Knob'
import { Select } from './Select'
import { ValueInput } from './ValueInput'
import { Icon, type IconName } from './Icon'
import { InspectorRow, MiniThumb, SliderRow } from './Rows'
import { RadiusControl } from './RadiusControl'
import type { CornerIndex, CornerValues } from '../canvas/lib/corner-radius.ts'
import { CellInfoBar } from './CellInfoBar'
import { Tooltip } from './Tooltip'
import { AdvancedTargetPanel, DEFAULT_BASE_ADV, type BaseAdv } from './AdvancedTarget'
import { baseFromLive, liveValue } from '../canvas/lib/modulated-row'
import { EMPTY_INSPECTOR_LIVE, type InspectorLive, type KnobReading, type ModEntry } from '../canvas/lib/modulated-feed'
import type { ElementRange } from '../canvas/lib/element-resample'
import { ANIMATION_PRESETS, DEFAULT_ANIMATION, type AnimationPreset, type EasingName } from '../canvas/lib/element-anim'
import { bindingRow, canAssignBinding } from '../canvas/lib/reactivity-assign'
import {
  REACTIVITY_ACTION_LABEL, reactivityActions, selectionOwnership,
  type ReactivityAction,
} from '../canvas/lib/cell-reactivity'
import { formatCells } from '../canvas/lib/cell-group'
import { isControlled } from '../canvas/lib/modulation-catalog'
import type { PresetRow } from '../canvas/lib/preset-row'
import type { PropertyPath } from '../canvas/lib/modulation'
import {
  CELL_PROPERTIES, defaultCellGlobals,
  type CellOverride, type CellPropertyName, type GlobalCellDefaults,
} from '../canvas/lib/cell-field'
import {
  CELL_PROPERTY_GROUPS, cellInspectorRows, cellMotionRows,
  type CellInspectorRow, type CellMotionProperty, type CellMotionRow, type CellPropertyGroup,
} from '../canvas/lib/cell-inspector'
import type { ToolId as CanvasToolId } from './Toolbar'

type Tool = 'Tool' | 'Pattern' | 'Look' | 'Grid' | 'Export'

const TAB_ICON: Record<Tool, IconName> = {
  Tool: 'pencil',
  Pattern: 'layout-grid',
  Look: 'image',
  Grid: 'grid-3x3',
  Export: 'download',
}

const TOOL_ICON: Record<CanvasToolId, IconName> = {
  select: 'mouse-pointer-2',
  draw: 'pencil',
  erase: 'eraser',
  toggle: 'grid-3x3',
}

const TOOL_LABEL: Record<CanvasToolId, string> = {
  select: 'Select',
  draw: 'Draw',
  erase: 'Erase',
  toggle: 'Toggle',
}

const BADGE: Record<Tool, string> = {
  Tool: 'Tool',
  Pattern: 'Library',
  Look: 'Canvas',
  Grid: 'Grid',
  Export: 'Canvas',
}

const RAIL_ORDER: Tool[] = ['Tool', 'Pattern', 'Look', 'Grid', 'Export']

const INKS = [
  { name: 'Ink', value: '#202020' },
  { name: 'Paper', value: '#E8E5E8' },
  { name: 'White', value: '#FFFFFF' },
  { name: 'Violet', value: '#8B5CF6' },
]

const PAPERS = [
  { name: 'Paper', value: '#E8E5E8' },
  { name: 'Dark', value: '#0A0A0A' },
  { name: 'White', value: '#FFFFFF' },
]

const LOOK_PRESETS: Record<string, { ink: string; paper: string }> = {
  Paper: { ink: '#202020', paper: '#E8E5E8' },
  Night: { ink: '#f0ece4', paper: '#131316' },
  Blueprint: { ink: '#eef4ff', paper: '#1d3f8c' },
  Riso: { ink: '#e9432c', paper: '#f5ecd7' },
  Mint: { ink: '#0d3b2f', paper: '#d9f1e3' },
}

const LOOKS = ['Paper', 'Night', 'Blueprint', 'Riso', 'Mint', 'Custom']
const FORMATS = ['PNG', 'SVG', 'MP4', 'GIF']

const ADV_TARGETS: Record<string, string> = {
  'Offset X': 'cell.offsetX',
  'Offset Y': 'cell.offsetY',
  'Scale': 'cell.scale',
  'Rotation': 'cell.rotation',
}

/** Rows that own an advanced panel (spec has rows in inspector context). */
const ROW_ADV_TARGET: Record<string, string> = {
  'Offset X': 'cell.offsetX',
  'Offset Y': 'cell.offsetY',
  'Rotation': 'cell.rotation',
}

const LINK_ALL = { range: true, band: true, motion: true, direction: true, edge: true }

// S7: CSS timing functions mirroring the easing catalogue, for the preview strip.
const EASING_CSS: Record<EasingName, string> = {
  linear: 'linear',
  'ease-in': 'ease-in',
  'ease-out': 'ease-out',
  'ease-in-out': 'ease-in-out',
  'expo-out': 'cubic-bezier(0.16, 1, 0.3, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
}

/** S7: the enter curve made visible - the cells light up in sequence with the preset's easing. */
function AnimationPreview({ preset }: { preset: AnimationPreset }) {
  return (
    <div className="anim-preview" aria-hidden="true" key={preset.id}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="anim-preview__cell"
          style={{
            animationDuration: `${preset.durationMs * 2}ms`,
            animationDelay: `${i * preset.durationMs * 0.2}ms`,
            animationTimingFunction: EASING_CSS[preset.enter],
          }}
        />
      ))}
    </div>
  )
}

const GLYPHS = [
  { id: 'reference', name: 'Reference', seed: 3 },
  { id: 'heart', name: 'Heart', seed: 2 },
  { id: 'arrow', name: 'Arrow', seed: 1 },
  { id: 'smiley', name: 'Smiley', seed: 0 },
  { id: 'A', name: 'A', seed: 4 },
  { id: 'S', name: 'S', seed: 5 },
] as const

const DEFAULTS = {
  // 1 = the full cell (the canonical default of cell.size), 0 = no ink
  scale: 1,
  rotation: 0,
  opacity: 100,
  animationPreset: 'smooth',
  padding: 0,
  ink: '#202020',
  paper: '#E8E5E8',
  offsetX: 0,
  offsetY: 0,
  cornerRadius: 0.5,
  innerRadius: 1,
  elementOffsetX: 0,
  elementOffsetY: 0,
  elementRotation: 0,
  elementScale: 1,
  elementOpacity: 100,
  goop: 0.35,
  goopProfile: 0.65,
  invert: false,
  look: 'Paper',
  gridlines: true,
  vignette: 15,
  lineOpacity: 90,
  resolutionScale: 100,
  format: 'PNG',
  exportScale: '2x',
  exportFps: 30,
  transparent: false,
  brushSize: 1,
}

export type InspectorValues = {
  scale: number
  rotation: number
  opacity: number
  /** S7: id of the animation preset shared by manual edits and reactivity */
  animationPreset: string
  padding: number
  ink: string
  paper: string
  offsetX: number
  offsetY: number
  cornerRadius: number
  /** T200: per-corner factors of the cell roundness (TL TR BR BL), 1 = the shared radius */
  cornerFactors?: CornerValues
  innerRadius: number
  /** T152: element-layer base (offset cells, rotation degrees, scale ratio, opacity percent) */
  elementOffsetX: number
  elementOffsetY: number
  elementRotation: number
  elementScale: number
  elementOpacity: number
  goop: number
  /** T159: the goop surface is Force (`goop`) + Profile (`goopProfile`); the panel owns their base. */
  goopProfile: number
  invert: boolean
  look: string
  gridlines: boolean
  vignette: number
  lineOpacity: number
  resolutionScale: number
}

export type InspectorSettings = {
  tool: Tool
  canvasTool: CanvasToolId
  format: string
  exportScale: string
  exportFps: number
  transparent: boolean
  brushSize: number
  advanced: BaseAdv
  advancedTarget: string
} & InspectorValues

/** T195: the cell work session shown at the top of the Inspector, over every panel. */
export type CellSelectionInfo = {
  mode: 'pick' | 'edit'
  title: string
  /** S6/spec 144: the origin cell plus, when the registry knows it, where its ink is now. */
  cells: { x: number; y: number; displayX?: number; displayY?: number; scene?: boolean }[]
  /** T170: coordinate -> layer name for the chips. */
  cellNames?: Record<string, string>
  tool?: 'select' | 'cells'
  onTool?: (tool: 'select' | 'cells') => void
  onConfirm: () => void
  onCancel: () => void
}

const EMPTY_IDS: readonly number[] = []
const EMPTY_CELLS: readonly { x: number; y: number }[] = []
const EMPTY_ROWS: readonly PresetRow[] = []
const EMPTY_CELL_OVERRIDES: ReadonlyMap<number, CellOverride> = new Map()
const DEFAULT_CELL_GLOBALS = defaultCellGlobals()
const CELL_GROUP_TITLE: Record<CellPropertyGroup, string> = {
  geometry: 'Geometry',
  junction: 'Junction',
  kinetic: 'Kinetic',
}

export function Inspector({
  height = 640,
  columns = 5,
  rows = 5,
  tool: controlledTool,
  onTool,
  canvasTool = 'select',
  brushSize: controlledBrushSize,
  onBrushSize,
  live = EMPTY_INSPECTOR_LIVE,
  feed,
  elementRange,
  values,
  onValues,
  glyph: controlledGlyph,
  onGlyph,
  cellGlobals = DEFAULT_CELL_GLOBALS,
  cellOverrides = EMPTY_CELL_OVERRIDES,
  selectedIds = EMPTY_IDS,
  selectedCells = EMPTY_CELLS,
  cellLive,
  cellAssigned,
  onCellPatch,
  onCellReset,
  onCellMotion,
  bindings = EMPTY_ROWS,
  onAssignReactivity,
  onRemoveReactivity,
  onCellReactivity,
  onOpenReactivity,
  onFill,
  onClear,
  onInvert,
  onExportSvg,
  onColumns,
  onRows,
  onApply,
  onClose,
  cellSelection,
}: {
  height?: number | string
  columns?: number
  rows?: number
  tool?: Tool
  onTool?: (tool: Tool) => void
  canvasTool?: CanvasToolId
  brushSize?: number
  onBrushSize?: (value: number) => void
  live?: InspectorLive
  /** T142: per-path resolved values (base + audio field). Absent = legacy live deltas only. */
  feed?: Record<string, KnobReading>
  values?: InspectorValues
  onValues?: (patch: Partial<InspectorValues>) => void
  glyph?: string
  onGlyph?: (glyph: string) => void
  /** T149: the Cells rows read globals + the sparse per-id overrides of the current selection. */
  cellGlobals?: GlobalCellDefaults
  cellOverrides?: ReadonlyMap<number, CellOverride>
  selectedIds?: readonly number[]
  selectedCells?: readonly { x: number; y: number }[]
  cellLive?: ReadonlyMap<string, ModEntry>
  cellAssigned?: Record<string, boolean>
  onCellPatch?: (property: CellPropertyName, value: number) => void
  onCellReset?: (group: CellPropertyGroup) => void
  /** T152: per-cell movement base (offsetX/offsetY), same override store as the appearance rows. */
  onCellMotion?: (axis: CellMotionProperty, value: number) => void
  /** T143: the dock rows, so a knob knows whether its path already has a binding. */
  bindings?: readonly PresetRow[]
  onAssignReactivity?: (target: PropertyPath, base: number, max: number, scope: 'shape' | 'cells', label: string) => void
  onRemoveReactivity?: (target: PropertyPath, scope: 'shape' | 'cells') => void
  /** T192: the cell-group actions on the current selection (assign/add/ignore/merge/delete) */
  onCellReactivity?: (action: ReactivityAction, target: PropertyPath, base: number, max: number, label: string) => void
  onOpenReactivity?: (rowId: string) => void
  /** T158: the live element ranges (pan per axis from the shape's exit, scale cap) */
  elementRange?: ElementRange | null
  onFill?: () => void
  onClear?: () => void
  onInvert?: () => void
  onExportSvg?: () => Promise<string | null>
  onColumns?: (value: number) => void
  onRows?: (value: number) => void
  onApply?: (settings: InspectorSettings) => void
  onClose?: () => void
  /** T195: the cell session (picking or selection) pinned over every panel */
  cellSelection?: CellSelectionInfo | null
}) {
  const [innerTool, setInnerTool] = useState<Tool>('Tool')
  const tool = controlledTool ?? innerTool
  const setTool = (next: Tool) => {
    setInnerTool(next)
    onTool?.(next)
  }
  const [innerValues, setInnerValues] = useState<InspectorValues>({
    scale: DEFAULTS.scale,
    rotation: DEFAULTS.rotation,
    opacity: DEFAULTS.opacity,
    animationPreset: DEFAULTS.animationPreset,
    padding: DEFAULTS.padding,
    ink: DEFAULTS.ink,
    paper: DEFAULTS.paper,
    offsetX: DEFAULTS.offsetX,
    offsetY: DEFAULTS.offsetY,
    cornerRadius: 0.5,
    innerRadius: 1,
    elementOffsetX: DEFAULTS.elementOffsetX,
    elementOffsetY: DEFAULTS.elementOffsetY,
    elementRotation: DEFAULTS.elementRotation,
    elementScale: DEFAULTS.elementScale,
    elementOpacity: DEFAULTS.elementOpacity,
    goop: DEFAULTS.goop,
    goopProfile: DEFAULTS.goopProfile,
    invert: DEFAULTS.invert,
    look: DEFAULTS.look,
    gridlines: DEFAULTS.gridlines,
    vignette: DEFAULTS.vignette,
    lineOpacity: DEFAULTS.lineOpacity,
    resolutionScale: DEFAULTS.resolutionScale,
  })
  const vv = values ?? innerValues
  const patchValues = (patch: Partial<InspectorValues>) => {
    if (!values) setInnerValues((prev) => ({ ...prev, ...patch }))
    onValues?.(patch)
  }
  const {
    scale, rotation, opacity, animationPreset, padding, ink, paper,
    offsetX, offsetY, cornerRadius, goop, invert, look,
    gridlines, vignette, lineOpacity, resolutionScale,
    goopProfile,
    elementOffsetX, elementOffsetY, elementRotation, elementScale, elementOpacity,
  } = vv
  // S7: the preset is shared by the whole animation layer; the preview samples its enter curve.
  const animation = ANIMATION_PRESETS.find((preset) => preset.id === animationPreset) ?? DEFAULT_ANIMATION
  const setAnimationPreset = (label: string) => {
    const found = ANIMATION_PRESETS.find((preset) => preset.label === label)
    if (found) patchValues({ animationPreset: found.id })
  }
  const setScale = (value: number) => patchValues({ scale: value })
  const setRotation = (value: number) => patchValues({ rotation: value })
  const setOpacity = (value: number) => patchValues({ opacity: value })
  const setElementOffsetX = (value: number) => patchValues({ elementOffsetX: value })
  const setElementOffsetY = (value: number) => patchValues({ elementOffsetY: value })
  const setElementRotation = (value: number) => patchValues({ elementRotation: value })
  const setElementScale = (value: number) => patchValues({ elementScale: value })
  const setElementOpacity = (value: number) => patchValues({ elementOpacity: value })
  const setPadding = (value: number) => patchValues({ padding: value })
  const setCornerRadius = (value: number) => patchValues({ cornerRadius: value })
  const setGoop = (value: number) => patchValues({ goop: value })
  const setGoopProfile = (value: number) => patchValues({ goopProfile: value })
  const setInvert = (value: boolean) => patchValues({ invert: value })
  const setLookPreset = (name: string) => {
    if (name === 'Custom') {
      patchValues({ look: 'Custom' })
      return
    }
    const preset = LOOK_PRESETS[name]
    if (preset) patchValues({ look: name, ink: preset.ink, paper: preset.paper })
  }
  const setInkName = (name: string) => {
    const found = INKS.find((i) => i.name === name)
    if (found) patchValues(look === 'Custom' ? { ink: found.value } : { ink: found.value, look: 'Custom' })
  }
  const setPaperName = (name: string) => {
    const found = PAPERS.find((p) => p.name === name)
    if (found) patchValues(look === 'Custom' ? { paper: found.value } : { paper: found.value, look: 'Custom' })
  }
  const setOffsetX = (value: number) => patchValues({ offsetX: value })
  const setOffsetY = (value: number) => patchValues({ offsetY: value })
  const setGridlines = (value: boolean) => patchValues({ gridlines: value })
  const setVignette = (value: number) => patchValues({ vignette: value })
  const setLineOpacity = (value: number) => patchValues({ lineOpacity: value })
  const setResolutionScale = (value: number) => patchValues({ resolutionScale: value })
  const [format, setFormat] = useState(DEFAULTS.format)
  const [exportScale, setExportScale] = useState(DEFAULTS.exportScale)
  const [exportFps, setExportFps] = useState(DEFAULTS.exportFps)
  const [transparent, setTransparent] = useState(DEFAULTS.transparent)
  const [innerBrushSize, setInnerBrushSize] = useState(DEFAULTS.brushSize)
  const brushSize = controlledBrushSize ?? innerBrushSize
  const setBrushSize = (value: number) => {
    setInnerBrushSize(value)
    onBrushSize?.(value)
  }
  const [patternView, setPatternView] = useState<'List' | 'Grid'>('Grid')
  const [patternSel, setPatternSel] = useState<string>('heart')
  const [innerGlyph, setInnerGlyph] = useState('heart')
  const canvasGlyph = controlledGlyph ?? innerGlyph
  const applyGlyph = (id: string) => {
    setInnerGlyph(id)
    onGlyph?.(id)
  }
  const [advOpen, setAdvOpen] = useState(false)
  const [advTarget, setAdvTarget] = useState('cell.offsetX')
  const [advBase, setAdvBase] = useState<BaseAdv>({ ...DEFAULT_BASE_ADV })

  // Live audio deltas (engine-owned): knobs/sliders track live = base +
  // delta, value fields print the exact base. Dragging writes the base back
  // preserving the offset (modulated-row math). The engine never writes base.
  const liveActive = {
    scale: Math.abs(live.scale) > 1e-4,
    rotation: Math.abs(live.rotation) > 1e-4,
    opacity: Math.abs(live.opacity) > 1e-4,
    offsetX: Math.abs(live.offsetX) > 1e-4,
    offsetY: Math.abs(live.offsetY) > 1e-4,
    padding: Math.abs(live.padding) > 1e-4,
    cornerRadius: Math.abs(live.cornerRadius) > 1e-4,
  }

  // T149: rows exist only while a cell with a stable id is selected. No selection = no rows, not
  // disabled rows, so the picker and the panel never advertise a control the user cannot reach.
  const cellRows = useMemo(
    () => (selectedIds.length ? cellInspectorRows(selectedIds, cellGlobals, cellOverrides) : []),
    [selectedIds, cellGlobals, cellOverrides],
  )
  const cellMotion = useMemo(
    () => (selectedIds.length ? cellMotionRows(selectedIds, cellOverrides) : []),
    [selectedIds, cellOverrides],
  )
  const cellDelta = (property: CellPropertyName): number => {
    const first = selectedCells[0]
    if (!first) return 0
    return cellLive?.get(`${first.x}:${first.y}|${CELL_PROPERTIES[property].target}`)?.delta ?? 0
  }

  // T143: the row menu writes a binding for that knob. The row that owns the path decides which
  // actions the menu offers; the store stays in EditorScreen.
  // T191/T192: for cells the owner is the binding that overlaps the current selection, and the
  // menu lists the actions the selection admits (assign / add / ignore / merge / delete).
  const [reactMenu, setReactMenu] = useState<{
    x: number; y: number; target: PropertyPath; base: number; max: number
    scope: 'shape' | 'cells'; label: string
    actions: ReactivityAction[]
    cells: { x: number; y: number }[]
  } | null>(null)
  const openReactMenu = (
    target: PropertyPath,
    base: number,
    max: number,
    scope: 'shape' | 'cells',
    label: string,
    pos: { x: number; y: number },
  ) => {
    if (!isControlled(target)) return
    const cells = scope === 'cells' ? selectedCells : []
    const actions: ReactivityAction[] = scope === 'cells'
      ? reactivityActions(selectionOwnership(bindings, target, cells))
      : canAssignBinding(bindings, target, scope) ? ['assign'] : ['delete']
    setReactMenu({
      x: Math.max(8, Math.min(pos.x, window.innerWidth - 244)),
      y: Math.max(8, Math.min(pos.y, window.innerHeight - 112)),
      target, base, max, scope, label, actions, cells: [...cells],
    })
  }
  const openReactivityOf = (target: PropertyPath, scope: 'shape' | 'cells') => {
    const owner = bindingRow(bindings, target, scope, scope === 'cells' ? selectedCells : undefined)
    if (owner) onOpenReactivity?.(owner.id)
  }

  useEffect(() => {
    if (!reactMenu) return
    const onDown = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest?.('.react-menu')) setReactMenu(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setReactMenu(null)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [reactMenu])

  // T142: the feed is the single source for a bound row. `base + field` is the resolved value;
  // the marker is `assigned` (persistent) and glows when `active`. Cells rows keep the per-cell
  // live path: a group value is not the global knob.
  const knob = (path: string) => feed?.[path]
  const knobValue = (path: string, base: number, legacyDelta: number, min: number, max: number, cells: boolean) =>
    cells || !knob(path) ? liveValue(base, legacyDelta, min, max) : (knob(path) as KnobReading).value
  const knobDelta = (path: string, legacyDelta: number, cells: boolean) =>
    cells || !knob(path) ? legacyDelta : (knob(path) as KnobReading).value - (knob(path) as KnobReading).base
  const knobAssigned = (path: string, fallback: boolean, cells: boolean) =>
    cells ? fallback : (knob(path)?.assigned ?? fallback)
  const knobIsActive = (path: string, fallback: boolean, cells: boolean) =>
    cells ? fallback : knob(path) ? (knob(path) as KnobReading).active : fallback

  // Advanced panels float under the row that opened them (fixed overlay:
  // no layout shift, no extra inspector overflow). The float fits the
  // viewport — below the row, or above it when space is short — and its
  // body scrolls instead of clipping. Dismissed on outside click, scroll
  // outside the float, resize or Escape.
  const floatRef = useRef<HTMLDivElement>(null)
  const [advBox, setAdvBox] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)

  const openAdvAt = (target: string, anchor: HTMLElement | null) => {
    const body = anchor?.closest('.inspector__panel')?.querySelector('.panel__body') as HTMLElement | null
    const row = anchor?.closest('.row') as HTMLElement | null
    if (body && row) {
      const bodyRect = body.getBoundingClientRect()
      const rowRect = row.getBoundingClientRect()
      const vh = window.innerHeight
      const below = vh - rowRect.bottom - 12
      const above = rowRect.top - 12
      const placeAbove = below < 300 && above > below
      const maxHeight = Math.max(220, (placeAbove ? above : below) - 8)
      const top = placeAbove
        ? Math.max(8, rowRect.top - 8 - maxHeight)
        : Math.min(rowRect.bottom + 4, vh - Math.min(maxHeight, 320) - 8)
      setAdvBox({
        top: Math.max(8, top),
        left: bodyRect.left + 8,
        width: Math.max(200, bodyRect.width - 16),
        maxHeight,
      })
    } else {
      setAdvBox(null)
    }
    setAdvTarget(target)
    setAdvOpen(true)
  }

  const gear = (rowLabel: string): ReactNode => {
    const target = ROW_ADV_TARGET[rowLabel]
    if (!target) return null
    const open = advOpen && advTarget === target
    return (
      <button
        type="button"
        className="gear-btn"
        aria-label={`Advanced settings for ${rowLabel}`}
        aria-expanded={open}
        title={`Advanced settings for ${rowLabel}`}
        onClick={(event) => {
          if (open) {
            setAdvOpen(false)
            return
          }
          openAdvAt(target, event.currentTarget)
        }}
      >
        <Icon name="settings" size={16} />
      </button>
    )
  }

  useEffect(() => {
    if (!advOpen) return
    const onDown = (event: PointerEvent) => {
      const el = floatRef.current
      if (el && !el.contains(event.target as Node) && !(event.target as HTMLElement).closest?.('.gear-btn')) {
        setAdvOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAdvOpen(false)
    }
    const onScroll = (event: Event) => {
      if (floatRef.current?.contains(event.target as Node)) return
      setAdvOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onScroll)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [advOpen])

  const settings = (): InspectorSettings => ({
    tool, canvasTool, scale, rotation, opacity, animationPreset, padding, ink, paper,
    offsetX, offsetY, cornerRadius: vv.cornerRadius, innerRadius: vv.innerRadius,
    elementOffsetX, elementOffsetY, elementRotation, elementScale, elementOpacity,
    goop, goopProfile,
    invert, look, gridlines, vignette, lineOpacity, resolutionScale,
    format, exportScale, exportFps, transparent, brushSize,
    advanced: { ...advBase }, advancedTarget: advTarget,
  })

  const applyAll = async () => {
    const current = settings()
    if (tool === 'Export' && format === 'SVG') {
      const svg = await onExportSvg?.()
      if (svg) {
        const blob = new Blob([svg], { type: 'image/svg+xml' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'grid.svg'
        link.click()
        URL.revokeObjectURL(url)
        return
      }
    }
    onApply?.(current)
  }

  const inkName = INKS.find((i) => i.value === ink)?.name ?? 'Custom'
  const paperName = PAPERS.find((p) => p.value === paper)?.name ?? 'Custom'
  // T200: one engine radius, four editable corners. Linked keeps every corner equal (the factor is
  // 1); unlinked stores the factors around the largest corner, so the audio keeps scaling them all.
  const [cornersLinked, setCornersLinked] = useState(true)
  const [activeCorner, setActiveCorner] = useState<CornerIndex>(0)
  const cornerLive = liveValue(cornerRadius, live.cornerRadius, 0, 1)
  const cornerFactors = vv.cornerFactors ?? [1, 1, 1, 1]
  const cornerValues = cornerFactors.map((factor) => Math.min(1, cornerLive * factor)) as unknown as CornerValues
  const inkOptions = inkName === 'Custom' ? [...INKS.map((i) => i.name), 'Custom'] : INKS.map((i) => i.name)
  const paperOptions = paperName === 'Custom' ? [...PAPERS.map((p) => p.name), 'Custom'] : PAPERS.map((p) => p.name)

  // Advanced float content: target switcher + shared panel. Rendered in a
  // fixed overlay under the row that opened it (see the body end).
  const advancedSection = (
    <div className="flex flex-col gap-2">
      <Segmented
        value={Object.keys(ADV_TARGETS).find((label) => ADV_TARGETS[label] === advTarget) ?? 'Offset X'}
        options={Object.keys(ADV_TARGETS)}
        label="Advanced target"
        onChange={(label) => setAdvTarget(ADV_TARGETS[label] ?? 'cell.offsetX')}
      />
      <AdvancedTargetPanel
        target={advTarget}
        context="inspector"
        base={advBase}
        link={LINK_ALL}
        defaults={{ motion: 'whole', direction: 'right' }}
        width="100%"
        onBaseChange={(patch) => setAdvBase((prev) => ({ ...prev, ...patch }))}
        onReset={() => setAdvBase({ ...DEFAULT_BASE_ADV })}
        onClose={() => setAdvOpen(false)}
      />
    </div>
  )

  // T162: cell mode is a consequence of the selection, not a dropdown.
  const cells = selectedCells.length > 0
  // T196: the cell bar is the only place that counts the selection - no mirrored row here.
  const selectionSection = (
    <>
      <Text variant="label" tone="muted">
        Selection
      </Text>
      <InspectorRow label="Ink">
        <Select value={inkName} options={inkOptions} width={120} label="Ink color" onChange={setInkName} />
      </InspectorRow>
    </>
  )

  // T152: the element layer owns its own base. These rows write elementOffset*/elementRotation/
  // elementScale/elementOpacity (canvas props), never the per-cell bases below.
  // T158: the pan sliders span the shape's own exit range; the scale slider reaches the growth cap.
  const panX = elementRange?.offsetX ?? ([-6, 6] as [number, number])
  const panY = elementRange?.offsetY ?? ([-6, 6] as [number, number])
  const scaleCap = elementRange?.scaleCap ?? 1
  const elementSection = (
    <>
      <Text variant="label" tone="muted">
        Element
      </Text>
      <InspectorRow
        label="Offset X"
        modulated={knobAssigned('element.offsetX', false, false)}
        active={knobIsActive('element.offsetX', false, false)}
        onMenu={(pos) => openReactMenu('element.offsetX', elementOffsetX, panX[1], 'shape', 'Element offset X', pos)}
        onDiamond={() => openReactivityOf('element.offsetX', 'shape')}
      >
        <Knob value={knobValue('element.offsetX', elementOffsetX, 0, panX[0], panX[1], false)} min={panX[0]} max={panX[1]} onChange={setElementOffsetX} label="Element offset X" />
        <ValueInput value={elementOffsetX} min={panX[0]} max={panX[1]} step={0.1} onChange={setElementOffsetX} label="Element offset X value" width="fill" />
      </InspectorRow>
      <InspectorRow
        label="Offset Y"
        modulated={knobAssigned('element.offsetY', false, false)}
        active={knobIsActive('element.offsetY', false, false)}
        onMenu={(pos) => openReactMenu('element.offsetY', elementOffsetY, panY[1], 'shape', 'Element offset Y', pos)}
        onDiamond={() => openReactivityOf('element.offsetY', 'shape')}
      >
        <Knob value={knobValue('element.offsetY', elementOffsetY, 0, panY[0], panY[1], false)} min={panY[0]} max={panY[1]} onChange={setElementOffsetY} label="Element offset Y" />
        <ValueInput value={elementOffsetY} min={panY[0]} max={panY[1]} step={0.1} onChange={setElementOffsetY} label="Element offset Y value" width="fill" />
      </InspectorRow>
      <InspectorRow
        label="Rotation"
        modulated={knobAssigned('element.rotation', false, false)}
        active={knobIsActive('element.rotation', false, false)}
        onMenu={(pos) => openReactMenu('element.rotation', elementRotation, 360, 'shape', 'Element rotation', pos)}
        onDiamond={() => openReactivityOf('element.rotation', 'shape')}
      >
        <DegreeInput
          value={knobValue('element.rotation', elementRotation, 0, 0, 360, false)}
          min={0}
          max={360}
          step={1}
          onChange={setElementRotation}
          label="Element rotation"
        />
      </InspectorRow>
      <SliderRow
        label="Scale"
        value={knobValue('element.scale', elementScale, 0, 0, scaleCap, false)}
        min={0}
        max={scaleCap}
        step={0.01}
        onChange={setElementScale}
        modulated={knobAssigned('element.scale', false, false)}
        active={knobIsActive('element.scale', false, false)}
        onMenu={(pos) => openReactMenu('element.scale', elementScale, scaleCap, 'shape', 'Element scale', pos)}
        onDiamond={() => openReactivityOf('element.scale', 'shape')}
      />
      <SliderRow
        label="Opacity"
        // the knob feed for element.opacity is a 0..1 weight; the slider is percent
        value={knobValue('element.opacity', elementOpacity / 100, 0, 0, 1, false) * 100}
        min={0}
        max={100}
        unit="%"
        onChange={setElementOpacity}
        modulated={knobAssigned('element.opacity', false, false)}
        active={knobIsActive('element.opacity', false, false)}
        onMenu={(pos) => openReactMenu('element.opacity', elementOpacity / 100, 1, 'shape', 'Element opacity', pos)}
        onDiamond={() => openReactivityOf('element.opacity', 'shape')}
      />
      <InspectorRow label="Motion">
        <Select
          value={animation.label}
          options={ANIMATION_PRESETS.map((preset) => preset.label)}
          width={120}
          label="Motion preset"
          onChange={setAnimationPreset}
        />
      </InspectorRow>
      <AnimationPreview preset={animation} />
    </>
  )

  // The per-cell global bases. They are the values the canvas uses for every cell before audio and
  // overrides; their modulation targets are the Cells rows, not element.*.
  const cellsBaseSection = (
    <>
      <Text variant="label" tone="muted">
        Cells · base
      </Text>
      <SliderRow label="Cell scale" value={scale} min={0} max={1} step={0.01} onChange={setScale} />
      <InspectorRow label="Cell rotation">
        <DegreeInput value={rotation} min={-180} max={180} step={1} onChange={setRotation} label="Cell rotation" />
      </InspectorRow>
      <SliderRow label="Cell opacity" value={opacity} min={0} max={100} unit="%" onChange={setOpacity} />
    </>
  )

  const cellRowView = (row: CellInspectorRow) => {
    const delta = cellDelta(row.property)
    const active = Math.abs(delta) > 1e-4
    // `value` is already the resolved per-cell value (override included); the delta is the live audio.
    const value = Math.min(row.max, Math.max(row.min, row.value + delta))
    const hint = row.mixed ? 'Mix of settings in this cells selection' : undefined
    const onMenu = (pos: { x: number; y: number }) =>
      openReactMenu(CELL_PROPERTIES[row.property].target as PropertyPath, row.value, row.max, 'cells', row.label, pos)
    const onDiamond = () => openReactivityOf(CELL_PROPERTIES[row.property].target as PropertyPath, 'cells')
    // T198: an angle or a 0..1 weight reads better as the compact degree control.
    if (row.property === 'rotation' || row.property === 'opacity') {
      return (
        <InspectorRow
          key={row.property}
          label={row.label}
          modulated={cellAssigned?.[CELL_PROPERTIES[row.property].target] ?? false}
          active={active}
          overridden={row.overridden}
          hint={hint}
          onMenu={onMenu}
          onDiamond={onDiamond}
        >
          <DegreeInput
            value={value}
            min={row.min}
            max={row.max}
            step={row.step}
            unit={row.property === 'rotation' ? '°' : ''}
            mixed={row.mixed}
            onChange={(v) => onCellPatch?.(row.property, v - delta)}
            label={row.label}
          />
        </InspectorRow>
      )
    }
    return (
      <SliderRow
        key={row.property}
        label={row.label}
        value={value}
        min={row.min}
        max={row.max}
        step={row.step}
        mixed={row.mixed}
        onChange={(v) => onCellPatch?.(row.property, v - delta)}
        modulated={cellAssigned?.[CELL_PROPERTIES[row.property].target] ?? false}
        active={active}
        overridden={row.overridden}
        hint={hint}
        onMenu={onMenu}
        onDiamond={onDiamond}
      />
    )
  }

  // T149: one row per canonical Cells property, grouped like CELL_PROPERTY_GROUPS. Without a stable
  // id there are no rows at all: an empty cell has no parameters to edit.
  const cellMotionView = (row: CellMotionRow) => {
    const first = selectedCells[0]
    const target = `cell.${row.property}` as PropertyPath
    const delta = first ? cellLive?.get(`${first.x}:${first.y}|${target}`)?.delta ?? 0 : 0
    const value = Math.min(row.max, Math.max(row.min, row.value + delta))
    return (
      <SliderRow
        key={row.property}
        label={row.label}
        value={value}
        min={row.min}
        max={row.max}
        step={row.step}
        mixed={row.mixed}
        onChange={(v) => onCellMotion?.(row.property, v - delta)}
        modulated={cellAssigned?.[target] ?? false}
        active={Math.abs(delta) > 1e-4}
        overridden={row.overridden}
        hint={row.mixed ? 'Mix of settings in this cells selection' : undefined}
        onMenu={(pos) => openReactMenu(target, row.value, 1, 'cells', row.label, pos)}
        onDiamond={() => openReactivityOf(target, 'cells')}
      />
    )
  }

  const cellSections = () => (
    <>
      {selectedIds.length ? null : (
        <Text variant="caption" tone="muted">
          Pick a filled cell to edit its parameters.
        </Text>
      )}
      {(['geometry', 'junction', 'kinetic'] as const).map((group) => {
        const groupRows = cellRows.filter((row) => CELL_PROPERTY_GROUPS[group].includes(row.property))
        if (!groupRows.length) return null
        return (
          <section key={group} className="flex flex-col gap-1" aria-label={`Cells ${CELL_GROUP_TITLE[group]}`}>
            <div className="flex items-center justify-between gap-2">
              <Text variant="label" tone="muted">
                {CELL_GROUP_TITLE[group]}
              </Text>
              <Button appearance="ghost" size="sm" onClick={() => onCellReset?.(group)}>
                Reset
              </Button>
            </div>
            {groupRows.map(cellRowView)}
            {group === 'kinetic' ? cellMotion.map(cellMotionView) : null}
          </section>
        )
      })}
    </>
  )

  const actionsRow = (
    <>
      <div className="flex items-center gap-2" role="group" aria-label="Cell actions">
        <Button size="sm" className="flex-1" onClick={onFill}>
          Fill
        </Button>
        <Button size="sm" className="flex-1" onClick={onClear}>
          Clear
        </Button>
        <Button size="sm" className="flex-1" onClick={onInvert}>
          Invert
        </Button>
      </div>
      <Text variant="caption" tone="muted">
        {cells
          ? 'Cell mode: select or draw cells, then confirm (Enter) or cancel (Esc) in the cell bar.'
          : 'Ctrl+click selects cells. Left paints, right erases, shift toggles.'}
      </Text>
    </>
  )

  const toolPanel = () => (
    <>
      <section className="flex flex-col gap-1" aria-label="Selection">
        {selectionSection}
      </section>

      <Divider />

      <section className="flex flex-col gap-1" aria-label="Brush">
        <Text variant="label" tone="muted">
          Brush
        </Text>
        <SliderRow label="Brush size" value={brushSize} min={1} max={12} step={1} onChange={setBrushSize} />
      </section>

      <Divider />

      {!cells ? (
        <>
          <section className="flex flex-col gap-1" aria-label="Element">
            {elementSection}
          </section>

          <Divider />
        </>
      ) : null}

      <section className="flex flex-col gap-1" aria-label="Cells base">
        {cellsBaseSection}
      </section>

      <Divider />

      {cells ? (
        <>
          {cellSections()}

          <Divider />
        </>
      ) : null}

      <section className="flex flex-col gap-1" aria-label="Cell actions">
        {actionsRow}
      </section>
    </>
  )

  const badgeLabel = tool === 'Look' || tool === 'Export' ? 'Canvas' : `${columns}×${rows}`
  const headTitle = tool === 'Tool' ? TOOL_LABEL[canvasTool] : tool

  return (
    <div className="inspector" style={{ height }}>
      <div className="panel inspector__panel">
        {cellSelection ? (
          <CellInfoBar
            title={cellSelection.title}
            cells={cellSelection.cells}
            cellNames={cellSelection.cellNames}
            confirmLabel={cellSelection.mode === 'pick' ? 'Create modulation' : 'Confirm edits'}
            onConfirm={cellSelection.onConfirm}
            onCancel={cellSelection.onCancel}
          >
            {cellSelection.mode === 'edit' && cellSelection.onTool ? (
              <Segmented
                value={cellSelection.tool === 'cells' ? 'Cells' : 'Select'}
                options={['Select', 'Cells']}
                label="Cell tool"
                onChange={(value) => cellSelection.onTool?.(value === 'Cells' ? 'cells' : 'select')}
              />
            ) : null}
          </CellInfoBar>
        ) : (
          <>
            <div className="panel__head">
              <Text variant="subtitle" className="panel__title">
                {headTitle}
              </Text>
              <Badge tone="accent">{badgeLabel}</Badge>
              <IconButton icon="x" label={`Close ${headTitle}`} onClick={onClose} />
            </div>
            <Divider />
          </>
        )}
        <div className="panel__body" role="tabpanel" aria-label={`${headTitle} panel`}>
          <div className="flex flex-col gap-4">
            {tool === 'Look' ? (
              <>
                <section className="flex flex-col gap-2" aria-label="Style">
                  <Text variant="label" tone="muted">
                    Style
                  </Text>
                  <InspectorRow label="Style">
                    <Select value={look} options={LOOKS} width={120} label="Style" onChange={setLookPreset} />
                  </InspectorRow>
                  <InspectorRow label="Ink">
                    <Select value={inkName} options={inkOptions} width={120} label="Ink color" onChange={setInkName} />
                  </InspectorRow>
                  <InspectorRow label="Paper">
                    <Select value={paperName} options={paperOptions} width={120} label="Paper color" onChange={setPaperName} />
                  </InspectorRow>
                </section>

                <Divider />

                <section className="flex flex-col gap-1" aria-label="Color">
                  <Text variant="label" tone="muted">
                    Color
                  </Text>
                  <InspectorRow label="Invert color">
                    <Switch checked={invert} onChange={setInvert} label="Invert color" />
                  </InspectorRow>
                </section>

                <Divider />

                <section className="flex flex-col gap-1" aria-label="Background">
                  <Text variant="label" tone="muted">
                    Background
                  </Text>
                  <InspectorRow label="Grid lines">
                    <Switch checked={gridlines} onChange={setGridlines} label="Grid lines" />
                  </InspectorRow>
                  <SliderRow label="Vignette" value={vignette} min={0} max={100} onChange={setVignette} />
                </section>

                <Divider />

                <section className="flex flex-col gap-2" aria-label="Pixel resolution">
                  <Text variant="label" tone="muted">
                    Pixel resolution
                  </Text>
                  <StackedRow
                    label="Pixel resolution"
                    base={`${resolutionScale}%`}
                    value={resolutionScale}
                    min={25}
                    max={100}
                    step={1}
                    onChange={setResolutionScale}
                  />
                  <Text variant="caption" tone="muted">
                    Lower values give an 8-bit / pixelated canvas. 100% = sharp.
                  </Text>
                </section>
              </>
            ) : null}

            {tool === 'Grid' ? (
              <section className="flex flex-col gap-1" aria-label="Grid">
                <Text variant="label" tone="muted">
                  Grid
                </Text>
                <InspectorRow label="Columns">
                  <NumberInput value={columns} min={2} max={24} step={1} onChange={(next) => onColumns?.(next)} label="Columns" width="fill" />
                </InspectorRow>
                <InspectorRow label="Rows">
                  <NumberInput value={rows} min={2} max={24} step={1} onChange={(next) => onRows?.(next)} label="Rows" width="fill" />
                </InspectorRow>
                <SliderRow label="Pan X" value={offsetX} min={-12} max={12} step={0.1} onChange={setOffsetX} />
                <SliderRow label="Pan Y" value={offsetY} min={-12} max={12} step={0.1} onChange={setOffsetY} />
                <SliderRow
                  label="Padding"
                  value={liveValue(padding, live.padding, 0, 40)}
                  min={0}
                  max={40}
                  onChange={(v) => setPadding(baseFromLive(v, live.padding, 0, 40))}
                  modulated={knobAssigned('shape.padding', liveActive.padding, false)}
                  active={knobIsActive('shape.padding', liveActive.padding, false)}
                  onMenu={(pos) => openReactMenu('shape.padding', padding / 100, 0.3, 'shape', 'Padding', pos)}
                  onDiamond={() => openReactivityOf('shape.padding', 'shape')}
                />
                <SliderRow
                  label="Goop force"
                  value={knobValue('shape.goop', goop, 0, 0, 1, false)}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => setGoop(baseFromLive(v, knobDelta('shape.goop', 0, false), 0, 1))}
                  modulated={knobAssigned('shape.goop', false, false)}
                  active={knobIsActive('shape.goop', false, false)}
                  onMenu={(pos) => openReactMenu('shape.goop', goop, 1, 'shape', 'Goop force', pos)}
                  onDiamond={() => openReactivityOf('shape.goop', 'shape')}
                />
                {([
                  ['Goop profile', 'shape.goopProfile', goopProfile, setGoopProfile],
                ] as const).map(([label, path, value, setValue]) => (
                  <SliderRow
                    key={path}
                    label={label}
                    value={knobValue(path, value, 0, 0, 1, false)}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(v) => setValue(baseFromLive(v, knobDelta(path, 0, false), 0, 1))}
                    modulated={knobAssigned(path, false, false)}
                    active={knobIsActive(path, false, false)}
                    onMenu={(pos) => openReactMenu(path, value, 1, 'shape', label, pos)}
                    onDiamond={() => openReactivityOf(path, 'shape')}
                  />
                ))}
                <Divider />
                {/* T174: Grid look lives with the Grid it describes, not under Look. */}
                <div className="flex items-center justify-between gap-2">
                  <Text variant="label" tone="muted">
                    Grid look
                  </Text>
                </div>
                <SliderRow label="Opacity" value={liveValue(opacity, live.opacity * 100, 0, 100)} min={0} max={100} unit="%" onChange={(v) => setOpacity(baseFromLive(v, live.opacity * 100, 0, 100))} active={liveActive.opacity} />
                <InspectorRow label="Corners" active={liveActive.cornerRadius}>
                  <RadiusControl
                    value={cornerValues}
                    min={0}
                    max={1}
                    step={0.01}
                    anchored={cornersLinked}
                    onAnchoredChange={setCornersLinked}
                    active={activeCorner}
                    onActiveChange={setActiveCorner}
                    showLabel={false}
                    label="Corners"
                    onChange={(values) => {
                      if (cornersLinked) {
                        patchValues({ cornerRadius: values[0], cornerFactors: [1, 1, 1, 1] })
                        return
                      }
                      const top = Math.max(...values)
                      patchValues({
                        cornerRadius: top,
                        cornerFactors: top > 0
                          ? values.map((v) => v / top) as unknown as CornerValues
                          : [1, 1, 1, 1],
                      })
                    }}
                  />
                </InspectorRow>
                <Divider />
                <Text variant="caption" tone="muted">
                  Preset = cell mapping only.
                </Text>
                <Button size="sm" className="w-full" onClick={() => setTool('Pattern')}>
                  Open Patterns
                </Button>
              </section>
            ) : null}

            {tool === 'Export' ? (
              <section className="flex flex-col gap-2" aria-label="Export">
                <Text variant="label" tone="muted">
                  Format
                </Text>
                <InspectorRow label="Format">
                  <Select value={format} options={FORMATS} width={120} label="Export format" onChange={setFormat} />
                </InspectorRow>
                <InspectorRow label="Scale">
                  <Segmented value={exportScale} options={['1x', '2x', '4x']} label="Export scale" onChange={setExportScale} />
                </InspectorRow>
                <InspectorRow label="Transparent">
                  <Switch checked={transparent} onChange={setTransparent} label="Transparent background" />
                </InspectorRow>
                {(format === 'MP4' || format === 'GIF') && (
                  <>
                    <InspectorRow label="FPS">
                      <ValueInput value={exportFps} min={1} max={60} step={1} onChange={setExportFps} label="Frames per second" width="fill" />
                    </InspectorRow>
                    <InspectorRow label="Range">
                      <Text variant="value">Timeline</Text>
                    </InspectorRow>
                  </>
                )}
                <Text variant="caption" tone="muted">
                  Formats: PNG, SVG, MP4, GIF. Video and GIF export the timeline range.
                </Text>
                <Button size="sm" className="w-full" onClick={applyAll}>
                  Export
                </Button>
              </section>
            ) : null}

            {tool === 'Pattern' ? (
              <>
                <section className="flex flex-col gap-2" aria-label="Pattern library">
                  <div className="flex items-center justify-between gap-2">
                    <Text variant="label" tone="muted">
                      Library
                    </Text>
                    <Segmented value={patternView} options={['List', 'Grid']} label="Library view" onChange={(v) => setPatternView(v as 'List' | 'Grid')} />
                  </div>
                  {patternView === 'Grid' ? (
                    <div className="grid grid-cols-2 gap-2" role="listbox" aria-label="Glyph presets">
                      {GLYPHS.map((g) => {
                        const selected = g.id === patternSel
                        const onCanvas = g.id === canvasGlyph
                        return (
                          <button
                            key={g.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            aria-label={`${g.name}${onCanvas ? ' (on canvas)' : ''}`}
                            className={cn('pattern-card', selected && 'pattern-card--active')}
                            onClick={() => setPatternSel(g.id)}
                          >
                            <MiniThumb seed={g.seed} size={40} />
                            <Text variant="caption" tone={selected ? undefined : 'muted'} className="truncate">
                              {g.name}
                            </Text>
                            {onCanvas ? <Dot /> : null}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1" role="listbox" aria-label="Glyph presets">
                      {GLYPHS.map((g) => {
                        const selected = g.id === patternSel
                        const onCanvas = g.id === canvasGlyph
                        return (
                          <button
                            key={g.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className={cn('pattern-row', selected && 'pattern-row--active')}
                            onClick={() => setPatternSel(g.id)}
                          >
                            <MiniThumb seed={g.seed} size={20} />
                            <Text className="flex-1 truncate text-left">{g.name}</Text>
                            {onCanvas ? <Dot /> : null}
                            {selected ? <Icon name="check" size={16} /> : null}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>

                <Divider />

                <section className="flex flex-col gap-2" aria-label="Pattern references">
                  <Text variant="label" tone="muted">
                    References
                  </Text>
                  <div className="grid grid-cols-2 gap-2">
                    {GLYPHS.slice(0, 4).map((g) => (
                      <div key={g.id} className="pattern-ref">
                        <MiniThumb seed={g.seed} size={48} />
                        <Text variant="caption" tone="muted" className="truncate">
                          {g.name}
                        </Text>
                      </div>
                    ))}
                  </div>
                </section>

                <Divider />

                <section className="flex flex-col gap-2" aria-label="Pattern mapping">
                  <Text variant="label" tone="muted">
                    Mapping
                  </Text>
                  <Text variant="caption" tone="muted">
                    {GLYPHS.find((g) => g.id === patternSel)?.name} → {TOOL_LABEL[canvasTool]} on this canvas{canvasGlyph === patternSel ? ' (live)' : ''}.
                  </Text>
                  <Button size="sm" className="w-full" onClick={() => applyGlyph(patternSel)}>
                    Use for {TOOL_LABEL[canvasTool]}
                  </Button>
                </section>
              </>
            ) : null}

            {tool === 'Tool' ? toolPanel() : null}
          </div>
          {advOpen ? (
            <div
              ref={floatRef}
              className="inspector-adv-float"
              role="dialog"
              aria-label={`Advanced settings for ${advTarget}`}
              style={advBox
                ? { top: advBox.top, left: advBox.left, width: advBox.width, maxHeight: advBox.maxHeight }
                : { bottom: 8, left: 8, right: 8, maxHeight: '60vh' }}
            >
              {advancedSection}
            </div>
          ) : null}
        </div>
        {reactMenu ? (
          <div
            className="react-menu"
            role="menu"
            aria-label={`Reactivity for ${reactMenu.label}`}
            style={{ left: reactMenu.x, top: reactMenu.y }}
          >
            {reactMenu.cells.length ? (
              <div className="react-menu__note" role="presentation">{formatCells(reactMenu.cells)}</div>
            ) : null}
            {reactMenu.actions.map((action) => (
              <button
                key={action}
                type="button"
                role="menuitem"
                className="react-menu__item"
                onClick={() => {
                  if (reactMenu.scope === 'cells') {
                    onCellReactivity?.(action, reactMenu.target, reactMenu.base, reactMenu.max, reactMenu.label)
                  } else if (action === 'assign') {
                    onAssignReactivity?.(reactMenu.target, reactMenu.base, reactMenu.max, reactMenu.scope, reactMenu.label)
                  } else {
                    onRemoveReactivity?.(reactMenu.target, reactMenu.scope)
                  }
                  setReactMenu(null)
                }}
              >
                {REACTIVITY_ACTION_LABEL[action]}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="inspector__rail" role="tablist" aria-label="Inspector tools" aria-orientation="vertical">
        {RAIL_ORDER.map((item, index) => {
          const active = item === tool
          const icon: IconName = item === 'Tool' ? TOOL_ICON[canvasTool] : TAB_ICON[item]
          const label = item === 'Tool' ? `Tool settings (${TOOL_LABEL[canvasTool]})` : item
          const divider = item === 'Pattern'
          return (
            <div key={item} className="flex flex-col items-center gap-1">
              <Tooltip label={active ? `${label} (active panel)` : label}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={active ? `${label} (active panel)` : label}
                  className={cn('inspector__rail-btn', active && 'inspector__rail-btn--active')}
                  onClick={() => setTool(item)}
                >
                  <Icon name={icon} size={20} />
                </button>
              </Tooltip>
              {divider ? <span className="inspector__rail-div" aria-hidden="true" /> : null}
              {index === 0 ? <span className="inspector__rail-gap" aria-hidden="true" /> : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function StackedRow({ label, base, value, min, max, step, modulated, onChange }: {
  label: string
  /** exact stored base, printed in the chip */
  base: string
  /** live value tracked by the slider */
  value: number
  min: number
  max: number
  step?: number
  modulated?: boolean
  onChange: (value: number) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <Text variant="label" tone="muted" className="flex items-center gap-1.5">
          {label}
          {modulated ? <ModulationDiamond /> : null}
        </Text>
        <span className="value-chip" aria-label={`${label} ${base}`}>{base}</span>
      </div>
      <div className="param-control">
        <Slider value={value} min={min} max={max} step={step ?? 0.01} showValue={false} label={label} width="fill" onChange={onChange} />
      </div>
    </div>
  )
}
