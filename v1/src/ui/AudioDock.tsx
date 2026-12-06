// AudioDock.tsx — Organism/AudioDock, presets-only view.
// Spec: LOGIC-PAGES 01-editor §2.6 + §10, 04-animation-timeline §43,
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
// anchored above its button and clamped inside it — never a centered
// overlay, never clipped, never page overflow.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PRESET_COPY, presetCopy } from '../canvas/lib/preset-copy'
import { DEFAULT_RANGE, DEFAULT_REACTIVITY, pathLabel, rowTargetKey, targetTaken, type PresetRow } from '../canvas/lib/preset-row'
import { modulationFromConfig } from '../canvas/lib/modulation'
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
import { FrequencyPanel, RangePanel, ReactivityPanel, AdvancedPanel, type LinkKey, type LinkState } from './DockPanels'
import { ReactToPicker } from './ReactToPicker'

const SNAP_HEIGHTS = [240, 320, 400, 480, 560, 640]
const MIN_HEIGHT = 240
const MAX_HEIGHT = 640
const DEFAULT_HEIGHT = 360

const PANEL_WIDTHS = { picker: 748, frequency: 320, range: 300, twin: 920 } as const

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const isMovementTarget = (target: string | null) => target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset'
const isXTarget = (target: string | null) => target === 'cell.offsetX' || target === 'cell.offset'
const defaultMotion = (row: PresetRow, target: string | null) =>
  isMovementTarget(target) && row.path.element === 'Whole Shape' ? 'whole' : 'fade'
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
        title="Manual BPM — empty means automatic"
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
      <Text variant="caption" tone="muted">BPM{manual != null ? ' · manual' : ''}</Text>
    </div>
  )
}

type PanelState = { kind: 'picker' | 'frequency' | 'range' | 'reactivity'; rowId: string } | null
type FloatPos = { left: number; top?: number; bottom?: number; maxHeight: number; width: number } | null

/**
 * DockBar — the single dock header, identical collapsed and expanded
 * (Figma expanded bar is the reference: status, view switch, transport,
 * actions). One component, rendered in both states, so the two can never
 * drift apart. Order follows Figma: file, switch, spacer, time, BPM,
 * pause, play, upload, volume, MIDI, chevron.
 */
function DockBar({ audio, expanded, onToggle }: { audio: V0Audio; expanded: boolean; onToggle: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const openFile = () => file.current?.click()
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
          ref={file}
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
        <IconButton icon="volume-2" label="Volume" />
        <IconButton icon="music" label="MIDI, not wired" title="MIDI is not wired in V1" disabled />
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
  onAdd,
  zoom,
  onZoom,
}: {
  expanded: boolean
  onToggle: () => void
  audio: V0Audio
  rows: PresetRow[]
  onRows: (rows: PresetRow[]) => void
  onAdd: () => void
  zoom: number
  onZoom: (zoom: number) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const floatRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const btnRefs = useRef(new Map<string, HTMLElement>())
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const [panel, setPanel] = useState<PanelState>(null)
  const [float, setFloat] = useState<FloatPos>(null)
  const openFile = () => file.current?.click()

  const closePanel = (focusOpener = true) => {
    setPanel(null)
    setFloat(null)
    if (focusOpener) openerRef.current?.focus()
  }

  const patch = (id: string, change: Partial<PresetRow>) => {
    onRows(rows.map((row) => (row.id === id ? { ...row, ...change } : row)))
  }
  const patchReactivity = (id: string, change: Partial<PresetRow['reactivity']>) => {
    onRows(rows.map((row) => (row.id === id ? { ...row, reactivity: { ...row.reactivity, ...change } } : row)))
  }
  const patchModulation = (id: string, change: { ceiling?: number; motion?: 'fade' | 'fade+scale' | 'whole'; direction?: 'left' | 'right' | 'up' | 'down'; edge?: 'stop' | 'loop' | 'pingpong' }) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      const current = row.modulations[0]
      if (!current) return row
      return { ...row, modulations: [{ ...current, ...change }] }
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
      return { ...row, modulations: [{ ...rest, motion: defaultMotion(row, target) as 'fade' | 'fade+scale' | 'whole', direction: defaultDirection(target) as 'left' | 'right' | 'up' | 'down', edge: 'stop' as const }] }
    }))
  }
  const toggleLink = (id: string, key: LinkKey) => {
    onRows(rows.map((row) => {
      if (row.id !== id) return row
      const target = rowTargetKey(row)
      const saved = row.savedAdvanced ?? {}
      if (key === 'range') {
        if (saved.range) {
          const { range: _parked, ...rest } = saved
          void _parked
          return { ...row, range: saved.range, savedAdvanced: rest }
        }
        return { ...row, savedAdvanced: { ...saved, range: [...row.range] as [number, number] }, range: [1, 1] as [number, number] }
      }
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
        const { edge: _d, ...rest } = saved
        void _d
        return { ...row, modulations: [{ ...current, edge: saved.edge as 'stop' | 'loop' | 'pingpong' }], savedAdvanced: rest }
      }
      return { ...row, modulations: [{ ...current, edge: 'stop' as const }], savedAdvanced: { ...saved, edge: current.edge ?? 'stop' } }
    }))
  }
  const linkState = (row: PresetRow): LinkState => ({
    range: row.savedAdvanced?.range === undefined,
    band: row.savedAdvanced?.band === undefined,
    motion: row.savedAdvanced?.motion === undefined,
    direction: row.savedAdvanced?.direction === undefined,
    edge: row.savedAdvanced?.edge === undefined,
  })

  const applyTarget = (leaf: ReactLeaf, elementLabel: string, branchLabel: string, rowId: string) => {
    const target = leaf.target
    if (!target) return
    onRows(rows.map((row) => {
      if (row.id !== rowId) return row
      if (targetTaken(rows, rowId, target)) return row
      const source = row.modulations[0]?.source ?? 'db'
      const reactivity = row.modulations[0]?.reactivity ?? {
        band: [...row.band] as [number, number],
        response: row.reactivity.response,
        range: [...row.range] as [number, number],
        force: row.reactivity.force,
        curve: row.reactivity.curve,
      }
      const cell = leaf.scope === 'cells' ? row.cells.map((c) => ({ ...c })) : []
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
        modulations: [{
          ...modulationFromConfig(`${row.id}:${target}`, source, reactivity, target),
          enabled: true,
          ...(leaf.motion ? { motion: leaf.motion } : {}),
          ...(leaf.direction ? { direction: leaf.direction } : {}),
        }],
      }
    }))
  }

  const openPanel = (kind: 'picker' | 'frequency' | 'range' | 'reactivity', rowId: string, el: HTMLElement | null) => {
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
  useEffect(() => {
    if (!panel) return
    floatRef.current?.focus()
    const onDown = (event: PointerEvent) => {
      if (!floatRef.current?.contains(event.target as Node)) closePanel(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePanel(true)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [panel])


  if (!expanded) {
    return (
      <div className="dock" aria-label="Audio dock, collapsed">
        <DockBar audio={audio} expanded={expanded} onToggle={onToggle} />
      </div>
    )
  }

  const activeRow = panel ? rows.find((row) => row.id === panel.rowId) ?? null : null
  const activeTarget = activeRow ? rowTargetKey(activeRow) : null

  return (
    <div ref={dockRef} className="dock dock--expanded" aria-label="Audio dock, presets" style={{ height }}>
      <div
        className="dock__resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize audio dock"
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={MAX_HEIGHT}
        aria-valuenow={Math.round(height)}
        tabIndex={0}
        onPointerDown={(event) => {
          const el = dockRef.current
          if (!el) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const startY = event.clientY
          const startH = el.getBoundingClientRect().height
          const move = (e: PointerEvent) => {
            const next = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, startH + (startY - e.clientY)))
            el.style.height = `${next}px`
          }
          const up = (e: PointerEvent) => {
            const raw = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, startH + (startY - e.clientY)))
            const snapped = SNAP_HEIGHTS.reduce((best, snap) => (Math.abs(snap - raw) <= 14 && Math.abs(snap - raw) < Math.abs(best - raw) ? snap : best), raw)
            el.style.height = ''
            setHeight(snapped)
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height + (event.key === 'ArrowUp' ? 24 : -24))))
          }
        }}
      />
      <DockBar audio={audio} expanded={expanded} onToggle={onToggle} />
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

        <div className="dock__table" role="table" aria-label="Audio presets" onScroll={() => closePanel(false)}>
          {rows.length === 0 ? (
            <div className="mod-row mod-head" role="row">
              <button type="button" className="dock-headadd" onClick={onAdd} aria-label="Add new preset">
                <Icon name="plus" size={16} />
                <span>Presets</span>
              </button>
            </div>
          ) : (
          <>
          <div className="mod-row mod-head" role="row">
            <button type="button" className="dock-headadd" onClick={onAdd} aria-label="Add new preset">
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
              const taken = targetTaken(rows, row.id, target)
              return (
                <div key={row.id} className="mod-row" role="row" aria-label={pathLabel(row.path)}>
                  <div className="mod-cell">
                    <Switch
                      checked={row.enabled}
                      onChange={(enabled) => patch(row.id, { enabled })}
                      label={row.enabled ? `Disable ${pathLabel(row.path)}` : `Enable ${pathLabel(row.path)}`}
                    />
                    <Text variant="value" className="truncate">
                      {pathLabel(row.path)}
                    </Text>
                  </div>
                  <div className="mod-cell">
                    <Button
                      appearance="ghost"
                      size="sm"
                      ref={(el) => {
                        if (el) btnRefs.current.set(`${row.id}:picker`, el)
                      }}
                      onClick={(event) => openPanel('picker', row.id, event.currentTarget)}
                      title={taken ? 'Duplicate target: pick another parameter' : `Change target, now ${target}`}
                    >
                      {target}
                    </Button>
                    {taken ? (
                      <Text variant="caption" tone="muted">
                        Duplicate target
                      </Text>
                    ) : null}
                  </div>
                  <div className="mod-cell">
                    <Select
                      value={presetLabel}
                      options={PRESET_COPY.map((p) => p.id)}
                      width={120}
                      label={`Source preset for ${pathLabel(row.path)}`}
                      onChange={(value) => patch(row.id, { presetId: value })}
                    />
                    <IconButton
                      icon="settings"
                      label={`Reactivity and advanced for ${pathLabel(row.path)}`}
                      ref={(el) => {
                        if (el) btnRefs.current.set(`${row.id}:reactivity`, el)
                      }}
                      onClick={(event) => openPanel('reactivity', row.id, event.currentTarget)}
                    />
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
                    onClick={(event) => openPanel('range', row.id, event.currentTarget)}
                    aria-label={`Range for ${pathLabel(row.path)}: ${row.range[0]} to ${row.range[1]}. Open Range panel.`}
                  >
                    <span className="dock-cell__dot" aria-hidden="true" />
                    <Text variant="value">{row.range[0]} - {row.range[1]}</Text>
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
          style={{ left: float.left, top: float.top, bottom: float.bottom, maxHeight: float.maxHeight, width: float.width }}
        >
          {panel.kind === 'picker' ? (
            <ReactToPicker
              open
              scene="Scene 1"
              initialTarget={rowTargetKey(activeRow)}
              initialScope={activeRow.scope}
              initialCells={activeRow.cells}
              cellCount={activeRow.cells.length}
              style={{ maxHeight: float.maxHeight }}
              onClose={() => closePanel(true)}
              onApply={(leaf, elementLabel, branchLabel) => {
                applyTarget(leaf, elementLabel, branchLabel, activeRow.id)
                closePanel(false)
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
          ) : panel.kind === 'range' ? (
            <RangePanel
              silent={activeRow.range[0]}
              peak={activeRow.range[1]}
              feeds={pathLabel(activeRow.path)}
              playing={audio.playing}
              canPlay={audio.status === 'ready'}
              style={{ maxHeight: float.maxHeight }}
              onTogglePlay={audio.toggle}
              onChange={(range) => patch(activeRow.id, { range })}
              onReset={() => patch(activeRow.id, { range: [...DEFAULT_RANGE] as [number, number] })}
              onClose={() => closePanel(true)}
            />
          ) : (
            <div className="dock-popover--twin" style={{ maxHeight: float.maxHeight }}>
              <ReactivityPanel
                row={activeRow}
                presetNote={presetCopy(activeRow.presetId).bandNote}
                enabled={activeRow.enabled}
                style={{ maxHeight: float.maxHeight }}
                onPresetChange={(presetId) => patch(activeRow.id, { presetId })}
                onPatchReactivity={(change) => patchReactivity(activeRow.id, change)}
                onToggleEnabled={(enabled) => patch(activeRow.id, { enabled })}
                onResetAudio={() => patchReactivity(activeRow.id, { ...DEFAULT_REACTIVITY })}
                onClose={() => closePanel(true)}
              />
              <AdvancedPanel
                target={activeTarget}
                modulation={activeRow.modulations[0]}
                link={linkState(activeRow)}
                style={{ maxHeight: float.maxHeight }}
                defaults={{ motion: defaultMotion(activeRow, activeTarget), direction: defaultDirection(activeTarget) }}
                onPatchModulation={(change) => patchModulation(activeRow.id, change)}
                onToggleLink={(key) => toggleLink(activeRow.id, key)}
                onResetTarget={() => resetTarget(activeRow.id)}
                onClose={() => closePanel(true)}
              />
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}

export type { ReactLeaf }
