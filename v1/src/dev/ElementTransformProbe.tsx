// AS-08 probe — the real Quoin renderer with a mock onset clock. Gallery only.
// It exercises the element layer without touching the editor: shape offsetX (stepped, whole element)
// plus a local cell rotation. The grid snapshot readout is there to prove the transform does not write
// fill/target: only the element frame changes.
import { useEffect, useMemo, useRef, useState } from 'react'
import Quoin, { type GridOps, type GridSnapshot } from '../canvas/components/main'
import { modulationFromConfig } from '../canvas/lib/modulation'
import { makePresetRow, type PresetRow } from '../canvas/lib/preset-row'
import { EMPTY_ANALYSIS } from '../canvas/lib/analysis'
import type { AudioEngine, CellAudioDebug } from '../canvas/lib/audio'
import { Button, IconButton } from '../ui/Button'
import { Badge, Text } from '../ui/atoms'
import { Icon } from '../ui/Icon'

const COLS = 5
const ROWS = 5
const FILLED: GridSnapshot = {
  cols: COLS,
  rows: ROWS,
  values: Array.from({ length: COLS * ROWS }, () => 1),
}

const REACT = {
  band: [40, 250] as [number, number],
  response: 0.2,
  range: [1, 0.55] as [number, number],
  force: 0.75,
  curve: 'linear' as const,
}

const gridDigest = (snapshot: GridSnapshot | null): string => {
  if (!snapshot) return 'waiting'
  let hash = 0
  for (const value of snapshot.values) hash = ((hash * 31) + value) >>> 0
  return `${snapshot.values.length} cells · ${hash.toString(16)}`
}

export function ElementTransformProbe() {
  const gridRef = useRef<GridOps | null>(null)
  const frozen = useRef(false)
  const [grid, setGrid] = useState<string>('waiting')
  const [onsets, setOnsets] = useState(0)
  const [liveFrame, setLiveFrame] = useState({ offset: 0, rotation: 0 })

  const engine = useMemo<AudioEngine>(() => {
    let count = 0
    let last = -1
    return {
      ready: true,
      isPlaying: true,
      id: 'as08-mock',
      update: (now: number) => {
        if (frozen.current) return
        if (last < 0) last = now
        if (now - last >= 650) {
          last = now
          count += 1
          setOnsets(count)
        }
      },
      // A varying level, not a constant: auto-gain (the real default) maps a constant signal to
      // zero, which would hide the local cell rotation we are probing.
      value: () => 0.52 + 0.26 * Math.sin(performance.now() / 420),
      onsetCount: () => count,
      analysis: () => EMPTY_ANALYSIS,
    } as unknown as AudioEngine
  }, [])

  const rows = useMemo<PresetRow[]>(() => {
    const offset = modulationFromConfig('as08-offset', 'low-freq', REACT, 'element.offsetX')
    const rotation = modulationFromConfig('as08-cell-rotation', 'low-freq', REACT, 'cell.rotation')
    return [
      makePresetRow(
        'as08-shape-offset',
        { scene: 'AS-08', element: 'Whole Shape', param: 'Offset X' },
        'Bass',
        {
          scope: 'shape',
          depth: 2,
          modulations: [{ ...offset, motion: 'whole', direction: 'right', edge: 'pingpong' }],
        },
      ),
      makePresetRow(
        'as08-cell-rotation',
        { scene: 'AS-08', element: 'Grid', cell: 'Cell 3x3', param: 'Rotation' },
        'Bass',
        {
          scope: 'cells',
          cells: [{ x: 2, y: 2 }],
          depth: 90,
          modulations: [rotation],
        },
      ),
    ]
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setGrid(gridDigest(gridRef.current?.snapshot() ?? null)), 500)
    return () => window.clearInterval(timer)
  }, [])

  const onAudioDebug = (debug: CellAudioDebug) => {
    const element = debug.runtime?.element
    const cell = debug.runtime?.cells['2:2']
    const next = {
      offset: Number(element?.offsetX ?? 0),
      rotation: Number(cell?.rotationDelta ?? 0),
    }
    setLiveFrame((prev) => Math.abs(prev.offset - next.offset) > 0.01 || Math.abs(prev.rotation - next.rotation) > 0.5 ? next : prev)
  }

  useEffect(() => {
    const debugWindow = window as unknown as {
      __as08Grid?: () => GridSnapshot | null
      __as08Freeze?: (value: boolean) => void
    }
    debugWindow.__as08Grid = () => gridRef.current?.snapshot() ?? null
    debugWindow.__as08Freeze = (value: boolean) => { frozen.current = value }
    return () => {
      delete debugWindow.__as08Grid
      delete debugWindow.__as08Freeze
    }
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Badge tone="accent">AS-08</Badge>
        <Text variant="caption" tone="muted">
          real renderer · mock onsets every 650 ms · shape offsetX + cell rotation
        </Text>
        <span style={{ flex: 1 }} />
        <IconButton icon="repeat" label="Reset grid" onClick={() => gridRef.current?.fill(1)} />
      </div>
      <div
        style={{
          position: 'relative',
          height: 380,
          overflow: 'hidden',
          borderRadius: 10,
          background: '#E8E5E8',
          border: '1px solid var(--border)',
        }}
      >
        <Quoin
          glyph="reference"
          columns={COLS}
          rows={ROWS}
          look="paper"
          inkColor="#202020"
          paperColor="#E8E5E8"
          lineFollowsInk={false}
          gridSeed={FILLED}
          cellSize={0.82}
          cornerRadius={0.4}
          gridRef={gridRef}
          audioEngine={engine}
          presetRows={rows}
          onAudioDebug={onAudioDebug}
          hud
          title="AS-08 element transform"
          subtitle="shape offsetX (stepped) + cell rotation"
          note={`onsets ${onsets} · offset ${liveFrame.offset.toFixed(1)} · cell rot ${liveFrame.rotation.toFixed(0)}° · grid ${grid}`}
          hudPosition="bottom-left"
          hudScale={0.9}
          fps
          goop={0.35}
          gridlines
          padding={0}
          framePadding={0}
          hover={0}
          hoverColor="#8B5CF6"
          paintFlash={0}
          showField={false}
          showCells={false}
        />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button size="sm" appearance="outline" onClick={() => setGrid(gridDigest(gridRef.current?.snapshot() ?? null))}>
          <Icon name="grid-3x3" size={14} /> Snapshot grid
        </Button>
        <span style={{ alignSelf: 'center', color: 'var(--muted-fg)', fontSize: 10, lineHeight: '14px' }}>
          Grid digest: {grid}. The transform must not mutate it; only the element uniforms move.
        </span>
      </div>
      <Text variant="caption" tone="muted">
        Probe: `window.__as08Grid()` returns the live snapshot. Pause the mock by unmounting; the
        runtime resets offset to zero and the element returns to base.
      </Text>
    </div>
  )
}
