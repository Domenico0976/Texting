// AudioDock.tsx � Organism/AudioDock, presets-only view.
// Spec: LOGIC-PAGES 01-editor �2.6 + �10, 04-animation-timeline �43,
// T132 (Frequency/Range popovers), T134 (Range out of Reactivity).
// The bar is identical collapsed/expanded: status, Presets/Scenes tabs,
// BPM, transport, actions. The expanded dock is resizable by its top
// edge (free drag, magnetic snap on release); resizing mutates the DOM
// directly and commits once, so the canvas never flashes mid-drag. The
// dock is bottom-anchored flex:none inside a 100dvh shell: expanding it
// never creates page overflow. Rows are V0 PresetRows in a fixed-column
// table (horizontal scroll instead of overlap). The head's first cell is
// the Add preset button; preset labels are 14px. Frequency and Range are
// ValueCells opening their own popover each; the gear on SOURCE opens
// Reactivity + Advanced side by side (audio calibration of the source
// preset + target advanced params with violet-diamond audio links); the
// REACT TO cell opens ReactToPicker. Every panel is part of the dock,
// anchored above its button and clamped inside it � never a centered
// overlay, never clipped, never page overflow.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { PRESET_COPY, presetCopy } from '../canvas/lib/preset-copy'
import { DEFAULT_REACTIVITY, pathLabel, rangeFor, rowTargetKey, targetTaken, type PresetRow } from '../canvas/lib/preset-row'
import { DEFAULT_ROW_ANALYSIS } from '../canvas/lib/analysis'
import { modulationFromConfig } from '../canvas/lib/modulation'
import { PROPERTY_SPAN, type PropertyPath } from '../canvas/lib/modulation'
import { dancingOf, type DancingParams } from '../canvas/lib/modulation'
import type { ElementRange } from '../canvas/lib/element-resample'
import { clampSpan } from '../canvas/lib/param-range.ts'
import type { V0Audio } from '../audio/v0audio'
import type { ReactLeaf } from '../audio/reactTo'
import { Badge, Text } from './atoms'
import { Button, IconButton } from './Button'
import { Switch } from './Controls'
import { Icon } from './Icon'
import { Select } from './Select'
import { Slider } from './Controls'
import { ValueInput } from './ValueInput'
import { Waveform } from './Waveform'
import { FrequencyPanel, ReactivityPanel, AdvancedPanel, type LinkKey, type LinkState } from './DockPanels'
import { ReactToPicker, type OpenCellPicker } from './ReactToPicker'
import { formatCells, type CellCoord, type CellGroup, type CellNames } from '../canvas/lib/cell-group'
import { makeReactivityRow, freeCellsFor } from '../canvas/lib/reactivity-assign'
import { makeShapePresetRow } from '../audio/presetRows'
import { cn } from '../lib/cn'
import { locateLeaf } from '../audio/reactTo'
import { targetDisplay } from './target-display'
import { PreviewCanvas, type PreviewConfig } from './PreviewCanvas'
import type { GridOps } from '../canvas/components/main'

const MIN_HEIGHT = 240
const MAX_HEIGHT = 640
const DEFAULT_HEIGHT = 360
/** Where a drag from the collapsed bar commits to expanding: the point the waveform would show. */
const EXPAND_PULL = 40
/** Release within this of the ceiling snaps to it; anything between stays where the user left it. */
const SNAP_RADIUS = 16
/** Extra pull past the one-row block that closes the dock: the floor literally stops the drag. */
const CLOSE_FORCE = 32

const PANEL_WIDTHS = { picker: 748, frequency: 320, range: 300, twin: 920 } as const

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const isMovementTarget = (target: string | null) =>
  target === 'element.offsetX' || target === 'element.offsetY' ||
  target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset'
const isXTarget = (target: string | null) =>
  target === 'element.offsetX' || target === 'cell.offsetX' || target === 'cell.offset' ||
  target === 'element.rotation' || target === 'cell.rotation'
const defaultMotion = (row: PresetRow, target: string | null) =>
  isMovementTarget(target) && (row.path.element === 'Whole Shape' || target?.startsWith('element.')) ? 'whole' : 'fade'
const defaultDirection = (target: string | null) => (isXTarget(target) ? 'right' : 'down')

function BpmField({ manual, detected, onChange }: { manual: number | null; detected: number | null; onChange: (bpm: number | null) => void }) {
  const [text, setText] = useState(manual != null ? String(manual) : '')
  const [editing, setEditing] = useState(false)
  const shown = editing ? text : (manual != null ? String(manual) : (detected != null ? String(Math.round(detected)) : '--'))
  const commit = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) {
      onChange(null)
      setText('')
      return
    }
    const parsed = Number(trimmed.replace(',', '.'))
    if (!Number.isFinite(parsed)) {
      setText(manual != null ? String(manual) : '')
      return
    }
    onChange(Math.round(Math.min(400, Math.max(20, parsed))))
    setText(String(Math.round(Math.min(400, Math.max(20, parsed)))))
  }
  return (
    <div className="dock__bpm" aria-label="Tempo">
      <input
        className="value-input dock__bpmvalue"
        inputMode="numeric"
        aria-label="Manual BPM, empty means automatic"
        title="Manual BPM � empty means automatic"
        value={shown}
        placeholder={detected != null ? String(Math.round(detected)) : '--'}
        onFocus={(event) => {
          setEditing(true)
          setText(manual != null ? String(manual) : '')
          event.currentTarget.select()
        }}
        onChange={(event) => setText(event.target.value)}
        onBlur={(event) => {
          setEditing(false)
          commit(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit(event.currentTarget.value)
            event.currentTarget.blur()
          } else if (event.key === 'Escape') {
            setText(manual != null ? String(manual) : '')
            setEditing(false)
            event.currentTarget.blur()
          }
        }}
      />
      <Text variant="caption" tone="muted">BPM{manual != null ? ' � manual' : ''}</Text>
    </div>
  )
}

type PanelState = { kind: 'picker' | 'frequency' | 'range' | 'reactivity'; rowId: string } | null
type FloatPos = { left: number; top?: number; bottom?: number; maxHeight: number; width: number } | null

function DockVolume({ audio }: { audio: V0Audio }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const value = Math.round(audio.volume * 100)
  return (
    <div className="dock-volume" ref={ref}>
      <IconButton
        icon="volume-2"
        label={`Volume ${value}%`}
        active={open}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      />
      {open ? (
        <div className="dock-volume__pop" role="dialog" aria-label="Volume">
          <div className="dock-volume__row">
            <Text variant="label">Volume</Text>
            <Text variant="caption" tone="muted">{value}%</Text>
          </div>
          <Slider
            value={value}
            min={0}
            max={100}
            step={1}
            showValue={false}
            label="Volume"
            width="fill"
            onChange={(next) => audio.setVolume(next / 100)}
          />
        </div>
      ) : null}
    </div>
  )
}

/**
 * DockBar � the single dock header, identical collapsed and expanded
 * (Figma expanded bar is the reference: status, view switch, transport,
 * actions). One component, rendered in both states, so the two can never
 * drift apart. Order follows Figma: file, switch, spacer, time, BPM,
 * pause, play, upload, volume, MIDI, chevron.
 */
function DockBar({ audio, expanded, onToggle, fileRef }: { audio: V0Audio; expanded: boolean; onToggle: () => void; fileRef: RefObject<HTMLInputElement> }) {
  const openFile = () => fileRef.current?.click()
  const badge =
    audio.status === 'error' ? (
      <Badge tone="destructive">Error</Badge>
    ) : audio.playing ? (
      <Badge tone="accent">Reactive</Badge>
    ) : null
  const fileLabel =
    audio.status === 'error'
      ? (audio.error ?? 'Could not decode this file')
      : audio.status === 'loading'
        ? 'Decoding audio...'
        : audio.name
          ? audio.name
          : 'No audio loaded'

  return (
    <div className="dock__bar">
      <div className="dock__group" aria-label="Audio status">
        <Icon name="volume-2" size={20} />
        <Text variant="subtitle">Audio</Text>
        {badge}
        <Text variant="caption" tone="muted" className="dock__filename">
          {fileLabel}
        </Text>
      </div>
      <div className="dock__tablist" role="tablist" aria-label="Dock view">
        <button type="button" role="tab" aria-selected="true" className="dock__tab dock__tab--active">
          Presets
        </button>
        <button type="button" role="tab" aria-selected={false} className="dock__tab" disabled title="Scenes live in Animate">
          Scenes
        </button>
      </div>
      <div className="dock__group" aria-label="Transport position">
        <Text variant="mono" tone="muted">
          {clock(audio.time)} / {clock(audio.duration)}
        </Text>
      </div>
      <BpmField manual={audio.manualBpm} detected={audio.bpm} onChange={audio.setManualBpm} />
      <div className="dock__actions">
        <IconButton icon="stop" label="Stop" onClick={audio.stop} disabled={audio.status !== 'ready'} />
        <IconButton
          icon={audio.playing ? 'pause' : 'play'}
          label={audio.playing ? 'Pause' : 'Play'}
          solid
          disabled={audio.status !== 'ready'}
          onClick={audio.toggle}
        />
        <input
          ref={fileRef}
          type="file"
          accept="audio/*"
          className="sr-only"
          aria-label="Upload audio file"
          onChange={(event) => {
            const chosen = event.target.files?.[0]
            if (chosen) void audio.load(chosen)
            event.target.value = ''
          }}
        />
        <Button appearance="outline" size="sm" iconLeft={<Icon name="upload" size={16} />} onClick={openFile}>
          {audio.status === 'error' ? 'Retry upload' : 'Upload audio'}
        </Button>
        <DockVolume audio={audio} />
        <IconButton
          icon={expanded ? 'chevron-down' : 'chevron-up'}
          label={expanded ? 'Collapse audio dock' : 'Expand audio dock'}
          onClick={onToggle}
          aria-expanded={expanded}
        />
      </div>
    </div>
  )
}

export function AudioDock({
  expanded,
  onToggle,
  audio,
  rows,
  onRows,
  zoom,
  onZoom,
  onPickCanvas,
  previewConfig,
  previewGridRef,
  focusBinding,
  cellNames,
  onHoverCells,
  dancing,
  onDancing,
  elementRange,
}: {
  expanded: boolean
  onToggle: () => void
  audio: V0Audio
  rows: PresetRow[]
  onRows: (rows: PresetRow[]) => void
  zoom: number
  onZoom: (zoom: number) => void
  /** cell picking runs on the real canvas (EditorScreen frames it) */
  onPickCanvas?: OpenCellPicker
  previewConfig?: PreviewConfig
  previewGridRef?: { current: GridOps | null }
  /** T143: open the source panel of this binding (diamond click in the inspector). */
  focusBinding?: { rowId: string; nonce: number } | null
  /** T170: coordinate -> layer name, shown in the cell presets and their rows. */
  cellNames?: CellNames
  /** T177: cells of the hovered preset row, highlighted on the canvas. */
  onHoverCells?: (cells: CellCoord[] | null) => void
  /** T205: base trims of the dancing effect (the calibration menu edits them). */
  dancing?: Partial<DancingParams>
  onDancing?: (change: Partial<DancingParams>) => void
  /** T210: the live element ranges, so the range card never offers values the shape cannot reach. */
  elementRange?: ElementRange | null
}) {
  const file = useRef<HTMLInputElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const floatRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const btnRefs = useRef(new Map<string, HTMLElement>())
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  // true while a resize drag runs: no height transition, the pointer owns the size
  const [dragging, setDragging] = useState(false)
  const closeTimer = useRef<number | null>(null)
  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
  }, [])
  const [panel, setPanel] = useState<PanelState>(null)
  // T213: a new preset is a pending row - the ReactTo opens first, nothing lands until the target is chosen
  const [pending, setPending] = useState<PresetRow | null>(null)
  const [float, setFloat] = useState<FloatPos>(null)
  const [pickerPicking, setPickerPicking] = useState(false)
  const [preview, setPreview] = useState<{ rowId: string; left: number; bottom: number } | null>(null)
  const previewTimer = useRef<number | null>(null)
  const openFile = () => file.current?.click()

  const clearPreviewTimer = () => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current)
    previewTimer.current = null
  }
  const closePreview = (delay = 140) => {
    clearPreviewTimer()
    if (delay <= 0) {
      setPreview(null)
      return
    }
    previewTimer.current = window.setTimeout(() => setPreview(null), delay)
  }
  const schedulePreview = (row: PresetRow, el: HTMLElement) => {
    if (!previewConfig || pickerPicking || panel) return
    clearPreviewTimer()
    const width = 300
    const rect = el.getBoundingClientRect()
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    const bottom = window.innerHeight - rect.top + 10
    previewTimer.current = window.setTimeout(() => setPreview({ rowId: row.id, left, bottom }), 260)
  }
  const onPickingChange = (active: boolean) => {
    setPickerPicking(active)
    if (active) closePreview(0)
  }
  useEffect(() => () => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current)
  }, [])

  const closePanel = (focusOpener = true) => {
    setPanel(null)
    setFloat(null)
    // a pending row that closes without an apply is dropped: cancel really cancels
    setPending(null)
    if (focusOpener) openerRef.current?.focus()
  }

  const patch = (id: string, change: Partial<PresetRow>) => {
    onRows(rows.map((row) => (row.id === id ? { ...row, ...change } : row)))
  }
  const patchReactivity = (id: string, change: Partial<PresetRow['reactivity']>) => {
    onRows(rows.map((row) => (row.id === id ? { ...row, reactivity: { ...row.reactivity, ...change } } : row)))
  }
  const patchModulation = (id: string, change: { motion?: 'fade' | 'fade+scale' | 'whole'; direction?: 'left' | 'right' | 'up' | 'down'; edge?: 'stop' | 'loop' | 'pingpong'; addPingPong?: boolean }) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      const current = row.modulations[0]
      if (!current) return row
      return { ...row, modulations: [{ ...current, ...change }] }
    }))
  }
  /** T204: the range window of the modulation; the depth stays its signed width. T207: the window
   *  never leaves the values the target actually has (its property span). */
  const patchRange = (id: string, range: [number, number]) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      const current = row.modulations[0]
      if (!current) return row
      const span = PROPERTY_SPAN[rowTargetKey(row) as PropertyPath] ?? [0, 1]
      const [lo, hi] = clampSpan(range[0], range[1], span[0], span[1])
      return { ...row, depth: hi - lo, modulations: [{ ...current, reactivity: { ...current.reactivity, range: [lo, hi] as [number, number] } }] }
    }))
  }
  /** T210: the dock reads the modulation window; depth stays its width. */
  const modRange = (row: PresetRow): [number, number] => {
    const range = row.modulations[0]?.reactivity.range
    if (!range) return [0, row.depth]
    return [Math.min(range[0], range[1]), Math.max(range[0], range[1])]
  }
  /** T210: editing the depth keeps the window consistent (depth = width). */
  const patchDepth = (id: string, depth: number) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      return {
        ...row,
        depth,
        modulations: row.modulations.map((m) => ({
          ...m,
          reactivity: { ...m.reactivity, range: [m.reactivity.range[0], m.reactivity.range[0] + depth] as [number, number] },
        })),
      }
    }))
  }
  const resetTarget = (id: string) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      const current = row.modulations[0]
      if (!current) return row
      const { ceiling: _c, ...rest } = current
      void _c
      const target = rowTargetKey(row)
      return { ...row, modulations: [{ ...rest, motion: defaultMotion(row, target) as 'fade' | 'fade+scale' | 'whole', direction: defaultDirection(target) as 'left' | 'right' | 'up' | 'down', edge: 'stop' as const, addPingPong: false }] }
    }))
  }
  const toggleLink = (id: string, key: LinkKey) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      const target = rowTargetKey(row)
      const saved = row.savedAdvanced ?? {}
      if (key === 'band') {
        if (saved.band) {
          const { band: _parked, ...rest } = saved
          void _parked
          return { ...row, band: saved.band, savedAdvanced: rest }
        }
        return { ...row, savedAdvanced: { ...saved, band: [...row.band] as [number, number] }, band: [20, 20000] as [number, number] }
      }
      const current = row.modulations[0]
      if (!current) return row
      if (key === 'motion') {
        if (saved.motion !== undefined) {
          const { motion: _d, ...rest } = saved
          void _d
          return { ...row, modulations: [{ ...current, motion: saved.motion as 'fade' | 'fade+scale' | 'whole' }], savedAdvanced: rest }
        }
        return { ...row, modulations: [{ ...current, motion: defaultMotion(row, target) as 'fade' | 'fade+scale' | 'whole' }], savedAdvanced: { ...saved, motion: current.motion ?? defaultMotion(row, target) } }
      }
      if (key === 'direction') {
        if (saved.direction !== undefined) {
          const { direction: _d, ...rest } = saved
          void _d
          return { ...row, modulations: [{ ...current, direction: saved.direction as 'left' | 'right' | 'up' | 'down' }], savedAdvanced: rest }
        }
        return { ...row, modulations: [{ ...current, direction: defaultDirection(target) as 'left' | 'right' | 'up' | 'down' }], savedAdvanced: { ...saved, direction: current.direction ?? defaultDirection(target) } }
      }
      if (saved.edge !== undefined) {
        const { edge: _d, addPingPong: _p, ...rest } = saved
        void _d
        void _p
        return { ...row, modulations: [{ ...current, edge: saved.edge as 'stop' | 'loop' | 'pingpong', addPingPong: saved.addPingPong ?? false }], savedAdvanced: rest }
      }
      return {
        ...row,
        modulations: [{ ...current, edge: 'stop' as const, addPingPong: false }],
        savedAdvanced: { ...saved, edge: current.edge ?? 'stop', addPingPong: current.addPingPong ?? false },
      }
    }))
  }
  const linkState = (row: PresetRow): LinkState => ({
    band: row.savedAdvanced?.band === undefined,
    motion: row.savedAdvanced?.motion === undefined,
    direction: row.savedAdvanced?.direction === undefined,
    edge: row.savedAdvanced?.edge === undefined,
  })

  /** The row a target choice produces: path, scope, cells and the window of the new type. */
  const targetPatch = (row: PresetRow, leaf: ReactLeaf, elementLabel: string, pickedCells: CellCoord[] = []): PresetRow => {
    const target = leaf.target
    if (!target) return row
    const source = row.modulations[0]?.source ?? 'db'
    // The Modulation shape still carries range/force for picker compatibility; the row runtime
    // uses `depth` and the per-source `analysis` block instead.
    const reactivity = {
      ...(row.modulations[0]?.reactivity ?? {
        band: [...row.band] as [number, number],
        response: row.reactivity.response,
        range: [0, row.depth] as [number, number],
        force: 0.75,
        curve: row.reactivity.curve,
      }),
      // T211: a new target gets its own window - a scale range never survives on a rotation
      range: rangeFor(target),
    }
    // T178: the cells picked in the canvas picker are the binding's cells.
    const cell = leaf.scope === 'cells' ? pickedCells.map((c) => ({ ...c })) : []
    return {
      ...row,
      path: {
        scene: 'Scene 1',
        element: elementLabel === 'Cell' ? 'Grid' : elementLabel,
        ...(leaf.scope === 'cells' ? { cell: row.path.cell ?? 'Cell 3x5' } : {}),
        param: leaf.label,
      },
      scope: leaf.scope,
      cells: cell,
      // the depth is the signed width of the new window
      depth: reactivity.range[1] - reactivity.range[0],
      modulations: [{
        ...modulationFromConfig(`${row.id}:${target}`, source, reactivity, target),
        enabled: true,
        ...(leaf.motion ? { motion: leaf.motion } : {}),
        ...(leaf.direction ? { direction: leaf.direction } : {}),
      }],
    }
  }
  const applyTarget = (leaf: ReactLeaf, elementLabel: string, branchLabel: string, rowId: string, pickedCells: CellCoord[] = []) => {
    void branchLabel
    const target = leaf.target
    if (!target) return
    onRows(rows.map((row) => {
      if (row.id !== rowId) return row
      if (targetTaken(rows, rowId, target, leaf.scope, pickedCells)) return row
      return targetPatch(row, leaf, elementLabel, pickedCells)
    }))
  }

  // T192: every cell-scope binding is a persistent group. The ReactTo panel edits these real
  // groups, so a group lives while its modulation does and stays visible across assignments.
  // T213: the pending row is a group too, so picking cells before the row exists still works.
  const cellGroups: CellGroup[] = (pending ? [pending, ...rows] : rows)
    .filter((row) => row.scope === 'cells' && row.cells.length)
    .map((row) => {
      const seed = locateLeaf(rowTargetKey(row), 'cells')
      return {
        id: row.id,
        label: row.path.cell ?? row.path.param,
        cells: row.cells.map((c) => ({ ...c })),
        branchId: seed.branchId,
        leafId: seed.leaf.id,
      }
    })

  const openPanel = (kind: 'picker' | 'frequency' | 'reactivity', rowId: string, el: HTMLElement | null) => {
    if (el) {
      btnRefs.current.set(`${rowId}:${kind}`, el)
      openerRef.current = el
    }
    setPanel((prev) => {
      if (prev?.kind === kind && prev?.rowId === rowId) {
        openerRef.current = null
        return null
      }
      return { kind, rowId }
    })
  }

  /** T213: Add opens the ReactTo for a pending row. Cancel drops it; Apply creates it (no source). */
  const addPreset = (anchor: HTMLElement) => {
    const draft: PresetRow = { ...makeShapePresetRow(), presetId: '', modulations: [] }
    setPending(draft)
    openPanel('picker', draft.id, anchor)
  }

  // T143: a diamond click in the inspector opens the source panel of that exact binding.
  const focusNonce = focusBinding?.nonce ?? 0
  useEffect(() => {
    if (!focusBinding) return
    const rowId = focusBinding.rowId
    if (!rows.some((row) => row.id === rowId)) return
    const el = btnRefs.current.get(`${rowId}:reactivity`) ?? null
    if (el) openerRef.current = el
    // No scrollIntoView here: the dock table closes its float on scroll, so scrolling would close
    // the panel we are opening. The float clamps itself to the viewport instead.
    setPanel({ kind: 'reactivity', rowId })
    // Only a new request re-opens; the panel itself stays under the user's control afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce])

  // Floating panels own their space: positioned from the invoking button,
  // clamped to the viewport, never clipped by the dock, never overflowing
  // the page. Height is responsive (viewport-capped) with internal scroll.
  useLayoutEffect(() => {
    const compute = () => {
      if (!panel) {
        setFloat(null)
        return
      }
      const width = PANEL_WIDTHS[panel.kind === 'reactivity' ? 'twin' : panel.kind]
      const vw = window.innerWidth
      const vh = window.innerHeight
      const w = Math.min(width, vw - 16)
      const btn = btnRefs.current.get(`${panel.rowId}:${panel.kind}`)
      if (!btn) {
        setFloat({ left: Math.max(8, vw - w - 8), bottom: 16, maxHeight: Math.min(560, vh - 32), width: w })
        return
      }
      const rect = btn.getBoundingClientRect()
      const left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, vw - w - 8))
      const spaceAbove = rect.top - 16
      const spaceBelow = vh - rect.bottom - 16
      if (spaceAbove >= 280 || spaceAbove >= spaceBelow) {
        setFloat({ left, bottom: Math.max(8, vh - rect.top + 8), maxHeight: Math.min(600, Math.max(220, spaceAbove - 8)), width: w })
      } else {
        setFloat({ left, top: Math.min(rect.bottom + 8, vh - 16), maxHeight: Math.min(600, Math.max(220, spaceBelow - 8)), width: w })
      }
    }
    compute()
    window.addEventListener('resize', compute)
    return () => window.removeEventListener('resize', compute)
  }, [panel, height, expanded, rows.length])

  // Dismiss: outside click, Escape. Apply/Cancel buttons close directly.
  // While the canvas owns cell picking the panel is hidden, so it must not
  // dismiss itself: the overlay (Enter/Esc) closes the pick and records it.
  useEffect(() => {
    if (!panel) return
    floatRef.current?.focus()
    const onDown = (event: PointerEvent) => {
      if (pickerPicking) return
      if (!floatRef.current?.contains(event.target as Node)) closePanel(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pickerPicking) closePanel(true)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [panel, pickerPicking])


  // T214: the expanded floor keeps the presets section visible, whatever the row height is; the
  // 1.5-row line is only a snap stop, and the ceiling is the max height.
  const dockMetrics = (): { rowH: number; chrome: number } => {
    const el = dockRef.current
    if (!el) return { rowH: 56, chrome: MIN_HEIGHT - 56 }
    // the row height comes from a real row; without rows the table still keeps its head
    const rowH = (el.querySelector('.dock__rows .mod-row') as HTMLElement | null)?.getBoundingClientRect().height || 56
    const table = el.querySelector('.dock__table') as HTMLElement | null
    if (!table) return { rowH, chrome: MIN_HEIGHT - 56 }
    const head = table.querySelector('.mod-head') as HTMLElement | null
    const dockRect = el.getBoundingClientRect(), tableRect = table.getBoundingClientRect()
    // everything that is not the rows area: above the table + table head + the panel's own bottom
    // padding (the table is content-sized, so its distance to the bottom is not a fixed cost).
    // Independent of how many rows there are, so full and empty presets give the same chrome.
    const panel = el.querySelector('.dock__panel') as HTMLElement | null
    const padBottom = panel ? parseFloat(getComputedStyle(panel).paddingBottom) || 0 : 0
    const above = tableRect.top - dockRect.top
    return { rowH, chrome: Math.max(56, Math.round(above + (head?.getBoundingClientRect().height ?? 0) + padBottom)) }
  }
  /** Below this the presets would show less than one row: the dock goes compact. */
  const minDockHeight = (): number => {
    const { rowH, chrome } = dockMetrics()
    return Math.min(MAX_HEIGHT, Math.round(chrome + rowH))
  }
  /** The presets section at most its content: the dock never grows past what the rows need. */
  const rowsContentHeight = (): number => {
    const el = dockRef.current
    const rowsEl = el?.querySelector('.dock__rows') as HTMLElement | null
    const head = el?.querySelector('.dock__table .mod-head') as HTMLElement | null
    if (!rowsEl || !head) return 0
    return head.getBoundingClientRect().height + rowsEl.scrollHeight
  }
  const maxDockHeight = (): number => {
    const { chrome } = dockMetrics()
    const viewportCap = Math.round(window.innerHeight * 0.7)
    return Math.max(minDockHeight(), Math.min(MAX_HEIGHT, viewportCap, chrome + rowsContentHeight()))
  }

  if (!expanded) {
    return (
      <div className="dock" aria-label="Audio dock, collapsed">
        <div
          className="dock__resize dock__resize--compact"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Expand audio dock"
          tabIndex={0}
          onPointerDown={(event) => {
            event.preventDefault()
            const startY = event.clientY
            let opened = false
            const move = (e: PointerEvent) => {
              const pulled = startY - e.clientY
              if (pulled <= EXPAND_PULL) return
              if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null }
              if (!opened) {
                opened = true
                setDragging(true)
                // mount at the bar height, then grow: the transition carries the pull instead of a jump
                setHeight(56)
                onToggle()
                return
              }
              // the bar is the origin of the pull, and the expanded dock never goes under its floor
              const minH = minDockHeight()
              const maxH = maxDockHeight()
              setHeight(Math.min(maxH, Math.max(minH, 56 + pulled)))
            }
            const up = () => {
              window.removeEventListener('pointermove', move)
              window.removeEventListener('pointerup', up)
              setDragging(false)
            }
            window.addEventListener('pointermove', move)
            window.addEventListener('pointerup', up)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'Enter') { event.preventDefault(); onToggle() }
          }}
        />
        <DockBar audio={audio} expanded={expanded} onToggle={onToggle} fileRef={file} />
      </div>
    )
  }

  const activeRow = panel
    ? (pending && panel.rowId === pending.id ? pending : rows.find((row) => row.id === panel.rowId) ?? null)
    : null
  const activeTarget = activeRow ? rowTargetKey(activeRow) : null
  const previewRow = preview ? rows.find((row) => row.id === preview.rowId) ?? null : null
  // never render taller than the content allows (the rows may have shrunk since the last drag)
  const shownHeight = Math.min(height, maxDockHeight())

  return (
    <div ref={dockRef} className={cn('dock dock--expanded', dragging && 'dock--dragging')} aria-label="Audio dock, presets" style={{ height: shownHeight }}>
      <div
        className="dock__resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize audio dock"
        aria-valuemin={Math.round(minDockHeight())}
        aria-valuemax={Math.round(maxDockHeight())}
        aria-valuenow={Math.round(shownHeight)}
        tabIndex={0}
        onPointerDown={(event) => {
          const el = dockRef.current
          if (!el) return
          // a drag must resize, never start a text selection in the content behind
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null }
          // smooth: the drag follows the pointer with no transition, the release settles with one
          setDragging(true)
          const startY = event.clientY
          const startH = el.getBoundingClientRect().height
          const minH = minDockHeight()
          const maxH = maxDockHeight()
          let closing = false
          const closeNow = () => {
            if (closing) return
            closing = true
            el.style.height = '56px'
            closeTimer.current = window.setTimeout(() => {
              closeTimer.current = null
              el.style.height = ''
              onToggle()
            }, 180)
          }
          const move = (e: PointerEvent) => {
            if (closing) return
            const raw = startH + (startY - e.clientY)
            if (raw < minH) {
              // the dock literally blocks on the one-row line; only a deliberate extra pull closes it
              el.style.height = `${minH}px`
              if (minH - raw > CLOSE_FORCE) closeNow()
              return
            }
            el.style.height = `${Math.min(maxH, raw)}px`
          }
          const up = (e: PointerEvent) => {
            const raw = startH + (startY - e.clientY)
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            setDragging(false)
            if (closing) return
            // free between the one-row block and the ceiling; the ceiling snaps
            let snapped = Math.min(maxH, Math.max(minH, raw))
            if (Math.abs(raw - maxH) <= SNAP_RADIUS) snapped = maxH
            el.style.height = ''
            setHeight(snapped)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            const minH = minDockHeight(), maxH = maxDockHeight()
            setHeight(Math.min(maxH, Math.max(minH, height + (event.key === 'ArrowUp' ? 24 : -24))))
          }
        }}
      />
      <DockBar audio={audio} expanded={expanded} onToggle={onToggle} fileRef={file} />
      <div className="dock__panel">
        <Waveform
          engine={audio.engine}
          status={audio.status}
          error={audio.error}
          name={audio.name}
          time={audio.time}
          duration={audio.duration}
          zoom={zoom}
          onZoom={onZoom}
          onSeek={audio.seek}
          onUpload={openFile}
        />

        <div className="dock__table" role="table" aria-label="Audio presets" onScroll={() => { closePreview(0); if (!pickerPicking) closePanel(false) }}>
          {rows.length === 0 ? (
            <div className="mod-row mod-head" role="row">
              <button type="button" className="dock-headadd" onClick={(event) => addPreset(event.currentTarget)} aria-label="Add new preset">
                <Icon name="plus" size={16} />
                <span>Presets</span>
              </button>
            </div>
          ) : (
          <>
          <div className="mod-row mod-head" role="row">
            <button type="button" className="dock-headadd" onClick={(event) => addPreset(event.currentTarget)} aria-label="Add new preset">
              <Icon name="plus" size={16} />
              <span>Presets</span>
            </button>
            <Text variant="caption" tone="muted">React to</Text>
            <Text variant="caption" tone="muted">Source</Text>
            <Text variant="caption" tone="muted">Sensitivity</Text>
            <Text variant="caption" tone="muted">Range</Text>
            <Text variant="caption" tone="muted">Frequency</Text>
            <span aria-hidden="true" />
          </div>
          <div className="dock__rows">
            {rows.map((row) => {
              const target = rowTargetKey(row) ?? 'cell.size'
              const presetLabel = PRESET_COPY.find((p) => p.id === row.presetId)?.id ?? row.presetId
              const taken = targetTaken(rows, row.id, target, row.scope)
              const display = targetDisplay(target)
              // T170: a cells binding shows the layer names of the cells it covers.
              const cellsLabel = row.scope === 'cells' && row.cells.length ? formatCells(row.cells, cellNames) : null
              return (
                <div
                  key={row.id}
                  className="mod-row"
                  role="row"
                  aria-label={pathLabel(row.path)}
                  onPointerEnter={() => onHoverCells?.(row.scope === 'cells' && row.cells.length ? row.cells.map((c) => ({ ...c })) : null)}
                  onPointerLeave={() => onHoverCells?.(null)}
                >
                  <div className="mod-cell">
                    <Switch
                      checked={row.enabled}
                      onChange={(enabled) => patch(row.id, { enabled })}
                      label={row.enabled ? `Disable ${pathLabel(row.path)}` : `Enable ${pathLabel(row.path)}`}
                    />
                    <div className="flex min-w-0 flex-col">
                      <Text variant="value" className="truncate">
                        {pathLabel(row.path)}
                      </Text>
                      {cellsLabel ? (
                        <Text variant="caption" tone="muted" className="truncate">
                          {cellsLabel}
                        </Text>
                      ) : null}
                    </div>
                  </div>
                  <div className="mod-cell">
                    <Button
                      appearance="ghost"
                      size="sm"
                      ref={(el) => {
                        if (el) btnRefs.current.set(`${row.id}:picker`, el)
                      }}
                      onPointerEnter={(event) => schedulePreview(row, event.currentTarget)}
                      onPointerLeave={() => closePreview()}
                      onClick={(event) => {
                        closePreview(0)
                        openPanel('picker', row.id, event.currentTarget)
                      }}
                      title={taken ? 'Duplicate target: pick another parameter' : `Change target, now ${target}`}
                    >
                      <Icon name={display.icon} size={14} />
                      <span className="truncate">{display.label}</span>
                    </Button>
                    {taken ? (
                      <Text variant="caption" tone="muted">
                        Duplicate target
                      </Text>
                    ) : null}
                  </div>
                  <div className="mod-cell">
                    <button
                      type="button"
                      className={cn('dock-source', !presetLabel && 'dock-source--empty')}
                      ref={(el) => {
                        if (el) btnRefs.current.set(`${row.id}:reactivity`, el)
                      }}
                      onClick={(event) => openPanel('reactivity', row.id, event.currentTarget)}
                      aria-label={presetLabel
                        ? `Source for ${pathLabel(row.path)}: ${presetLabel}. Open Reactivity panel.`
                        : `No source for ${pathLabel(row.path)}. Open Reactivity panel.`}
                      title={presetLabel ? `Source ${presetLabel} - open Reactivity` : 'No source yet: pick one in Reactivity'}
                    >
                      {presetLabel ? null : <Icon name="alert-circle" size={14} />}
                      <span className="truncate">{presetLabel || 'No source'}</span>
                    </button>
                  </div>
                  <div className="mod-cell">
                    <Slider
                      value={Math.round(row.sensitivity)}
                      min={0}
                      max={100}
                      step={1}
                      showValue={false}
                      onChange={(value) => patch(row.id, { sensitivity: value })}
                      label={`Sensitivity for ${pathLabel(row.path)}`}
                      width={90}
                    />
                    <ValueInput
                      value={Math.round(row.sensitivity)}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(value) => patch(row.id, { sensitivity: value })}
                      label={`Sensitivity value for ${pathLabel(row.path)}`}
                    />
                  </div>
                  <button
                    type="button"
                    className="dock-cell"
                    ref={(el) => {
                      if (el) btnRefs.current.set(`${row.id}:range`, el)
                    }}
                    onClick={(event) => openPanel('reactivity', row.id, event.currentTarget)}
                    aria-label={`Range for ${pathLabel(row.path)}: ${modRange(row)[0].toFixed(2)} to ${modRange(row)[1].toFixed(2)}. Open Reactivity panel.`}
                  >
                    <span className="dock-cell__dot" aria-hidden="true" />
                    <Text variant="value">{modRange(row)[0].toFixed(2)}-{modRange(row)[1].toFixed(2)}</Text>
                  </button>
                  <button
                    type="button"
                    className="dock-cell"
                    ref={(el) => {
                      if (el) btnRefs.current.set(`${row.id}:frequency`, el)
                    }}
                    onClick={(event) => openPanel('frequency', row.id, event.currentTarget)}
                    aria-label={`Frequency band for ${pathLabel(row.path)}: ${Math.round(row.band[0])} to ${Math.round(row.band[1])} hertz. Open Frequency panel.`}
                  >
                    <span className="dock-cell__dot" aria-hidden="true" />
                    <Text variant="value">{Math.round(row.band[0])} - {Math.round(row.band[1])}</Text>
                  </button>
                  <IconButton
                    icon="x"
                    label={`Remove ${pathLabel(row.path)}`}
                    onClick={() => onRows(rows.filter((item) => item.id !== row.id))}
                  />
                </div>
              )
            })}
          </div>
          </>
          )}
        </div>
      </div>

      {panel && activeRow && float ? (
        <div
          ref={floatRef}
          className="dock-float"
          tabIndex={-1}
          style={{
            left: float.left,
            top: float.top,
            bottom: float.bottom,
            maxHeight: float.maxHeight,
            width: float.width,
            display: pickerPicking && panel.kind === 'picker' ? 'none' : undefined,
          }}
        >
          {panel.kind === 'picker' ? (
            <ReactToPicker
              open
              scene="Scene 1"
              initialTarget={rowTargetKey(activeRow)}
              initialScope={activeRow.scope}
              activeRowId={activeRow.id}
              groups={cellGroups}
              cellNames={cellNames}
              style={{ maxHeight: float.maxHeight }}
              openCellPicker={onPickCanvas}
              onPickingChange={onPickingChange}
              onClose={() => closePanel(true)}
              onApply={(leaf, rowId) => {
                if (pending && rowId === pending.id) {
                  // the target is chosen: the row is created now, with no source (the source cell warns)
                  const created = { ...targetPatch(pending, leaf, leaf.scope === 'cells' ? 'Cell' : 'Shape', pending.cells), presetId: '' }
                  onRows([created, ...rows])
                  closePanel(false)
                  return
                }
                const row = rows.find((item) => item.id === rowId)
                applyTarget(leaf, leaf.scope === 'cells' ? 'Cell' : 'Shape', '', rowId, row && row.scope === 'cells' ? row.cells : [])
                closePanel(false)
              }}
              onGroupCreate={(cells, leaf) => {
                if (pending) {
                  setPending({ ...pending, scope: 'cells', cells: cells.map((c) => ({ ...c })) })
                  return pending.id
                }
                if (!leaf.target) return
                const free = freeCellsFor(rows, leaf.target, cells)
                if (!free.length) return
                const created = makeReactivityRow({ target: leaf.target, base: 0, max: 1, scope: 'cells', cells: free, label: leaf.label })
                onRows([created, ...rows])
                return created.id
              }}
              onGroupCells={(id, cells) => {
                if (pending && id === pending.id) {
                  setPending({ ...pending, cells: cells.map((c) => ({ ...c })) })
                  return
                }
                const row = rows.find((item) => item.id === id)
                const target = row ? rowTargetKey(row) : null
                const free = target ? freeCellsFor(rows.filter((item) => item.id !== id), target, cells) : cells
                onRows(rows.map((item) => (item.id === id ? { ...item, cells: free } : item)))
              }}
              onGroupDelete={(id) => {
                if (pending && id === pending.id) {
                  setPending({ ...pending, cells: [] })
                  return
                }
                onRows(rows.filter((row) => row.id !== id))
              }}
            />
          ) : panel.kind === 'frequency' ? (
            <FrequencyPanel
              lo={activeRow.band[0]}
              hi={activeRow.band[1]}
              feeds={pathLabel(activeRow.path)}
              peaks={audio.engine.peaks}
              sampleRate={audio.engine.sampleRate}
              style={{ maxHeight: float.maxHeight }}
              onChange={(band) => patch(activeRow.id, { band })}
              onReset={() => patch(activeRow.id, { band: [20, 20000] })}
              onClose={() => closePanel(true)}
            />
          ) : (
            <div className="dock-popover--twin" style={{ maxHeight: float.maxHeight }}>
              <ReactivityPanel
                row={activeRow}
                presetNote={presetCopy(activeRow.presetId).bandNote}
                enabled={activeRow.enabled}
                style={{ maxHeight: float.maxHeight }}
                manualBpm={audio.manualBpm}
                detectedBpm={audio.bpm}
                bpmConfidence={audio.bpmConfidence}
                bpmPhase={audio.bpmPhase}
                bpmLocked={audio.bpmLocked}
                playing={audio.playing}
                status={audio.status}
                onPresetChange={(presetId) => patch(activeRow.id, { presetId, analysis: { ...DEFAULT_ROW_ANALYSIS } })}
                onPatchReactivity={(change) => patchReactivity(activeRow.id, change)}
                onPatchAnalysis={(change) => patch(activeRow.id, { analysis: { ...activeRow.analysis, ...change } })}
                onPatchSignal={(change) => patch(activeRow.id, { signal: { ...activeRow.signal, ...change } })}
                onPatchRange={(range) => patchRange(activeRow.id, range)}
                onSensitivity={(value) => patch(activeRow.id, { sensitivity: value })}
                onDepth={(depth) => patchDepth(activeRow.id, depth)}
                onManualBpm={audio.setManualBpm}
                onToggleEnabled={(enabled) => patch(activeRow.id, { enabled })}
                onResetAudio={() => patch(activeRow.id, { depth: 0, reactivity: { ...DEFAULT_REACTIVITY }, analysis: { ...DEFAULT_ROW_ANALYSIS } })}
                elementRange={elementRange}
                sample={() => {
                  const preset = PRESET_COPY.find((item) => item.id === activeRow.presetId)
                  const engine = audio.engine
                  if (!engine) return 0
                  return Math.max(0, Math.min(1, engine.value(preset?.reactTo ?? 'db')))
                }}
                scatter={dancingOf(dancing ?? null).grain}
                speed={dancingOf(dancing ?? null).speed}
                onScatter={(grain) => onDancing?.({ grain })}
                onSpeed={(speed) => onDancing?.({ speed })}
                autoGain={activeRow.signal?.autoGain}
                onAutoGain={(autoGain) => patch(activeRow.id, { signal: { ...activeRow.signal, autoGain } })}
                onClose={() => closePanel(true)}
              />
              <AdvancedPanel
                target={activeTarget}
                modulation={activeRow.modulations[0]}
                link={linkState(activeRow)}
                enabled={activeRow.enabled}
                source={activeRow.presetId}
                depth={activeRow.depth}
                style={{ maxHeight: float.maxHeight }}
                defaults={{ motion: defaultMotion(activeRow, activeTarget), direction: defaultDirection(activeTarget) }}
                onPatchModulation={(change) => patchModulation(activeRow.id, change)}
                onToggleLink={(key) => toggleLink(activeRow.id, key)}
                onToggleEnabled={(enabled) => patch(activeRow.id, { enabled })}
                onResetTarget={() => resetTarget(activeRow.id)}
                onClose={() => closePanel(true)}
              />
            </div>
          )}
        </div>
      ) : null}

      {/* Hover preview: the real canvas (seeded from the editor grid) with
          the linked cells in orange, autoplay on open. Builds only the
          canvas surface � ProjectCard consumes this same component. */}
      {preview && previewRow && previewConfig ? (
        <div
          className="dock-hover-preview"
          style={{ left: preview.left, bottom: preview.bottom }}
          role="dialog"
          aria-label={`Canvas preview for ${pathLabel(previewRow.path)}`}
          onPointerEnter={clearPreviewTimer}
          onPointerLeave={() => closePreview()}
        >
          <div className="dock-hover-preview__head">
            <Text variant="caption" tone="muted" className="truncate">{pathLabel(previewRow.path)}</Text>
            <Text variant="caption" className="truncate">{rowTargetKey(previewRow) ?? 'whole shape'}</Text>
          </div>
          <PreviewCanvas
            config={previewConfig}
            audioEngine={audio.engine}
            presetRows={rows}
            cells={previewRow.scope === 'cells' ? previewRow.cells : []}
            gridRef={previewGridRef}
            height={190}
            autoplay
            playControl={false}
            title={`Canvas preview for ${pathLabel(previewRow.path)}`}
          />
          <div className="dock-hover-preview__foot">
            <Icon name="layout-grid" size={12} />
            <Text variant="caption" tone="muted">
              {previewRow.scope === 'cells' ? `${previewRow.cells.length} cells linked` : 'Whole shape'}
            </Text>
            <span className="dock-hover-preview__spacer" />
            <Text variant="caption" tone="muted">Live canvas</Text>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export type { ReactLeaf }
