// AS-09 probe — real Quoin renderer, gallery only.
// The element moves one cell every 650 ms; the centre cell has a Cells offsetX row with ceiling 0.
// Its absolute offset is therefore zero: it stays at its base while the other cells follow the
// element. The grid digest must not change, and the HUD exposes the offset mask.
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
// A vertical line makes the stationary centre cell visible: the four neighbours move one column
// right, while the selected 2:2 cell must remain on the original column.
const FILLED: GridSnapshot = {
  cols: COLS,
  rows: ROWS,
  values: Array.from({ length: COLS * ROWS }, (_, i) => (i % COLS === 2 ? 1 : 0)),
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

export function CellOverrideProbe() {
  const gridRef = useRef<GridOps | null>(null)
  const frozen = useRef(false)
  const [grid, setGrid] = useState<string>('waiting')
  const [onsets, setOnsets] = useState(0)
  const [live, setLive] = useState({ offset: 0, cell: 0, mask: 0 })

  const engine = useMemo<AudioEngine>(() => {
    let count = 0
    let last = -1
    return {
      ready: true,
      isPlaying: true,
      id: 'as09-mock',
      update: (now: number) => {
        if (frozen.current) return
        if (last < 0) last = now
        if (now - last >= 650) {
          last = now
          count += 1
          setOnsets(count)
        }
      },
      value: () => 0.52 + 0.26 * Math.sin(performance.now() / 420),
      onsetCount: () => count,
      analysis: () => EMPTY_ANALYSIS,
    } as unknown as AudioEngine
  }, [])

  const rows = useMemo<PresetRow[]>(() => {
    const offset = modulationFromConfig('as09-element-offset', 'low-freq', REACT, 'element.offsetX')
    const cell = modulationFromConfig('as09-cell-offset', 'low-freq', REACT, 'cell.offsetX', 0)
    return [
      makePresetRow(
        'as09-shape-offset',
        { scene: 'AS-09', element: 'Whole Shape', param: 'Offset X' },
        'Bass',
        {
          scope: 'shape',
          depth: 1,
          modulations: [{ ...offset, motion: 'whole', direction: 'right', edge: 'pingpong' }],
        },
      ),
      makePresetRow(
        'as09-cell-offset',
        { scene: 'AS-09', element: 'Grid', cell: 'Cell 3x3', param: 'Offset X' },
        'Bass',
        {
          scope: 'cells',
          cells: [{ x: 2, y: 2 }],
          depth: 0,
          modulations: [{ ...cell, motion: 'fade', direction: 'right', edge: 'stop' }],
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
      cell: Number(cell?.offsetX ?? 0),
      mask: Number(cell?.offsetMaskX ?? 0),
    }
    setLive((prev) => Math.abs(prev.offset - next.offset) > 0.01 || Math.abs(prev.cell - next.cell) > 0.01 || prev.mask !== next.mask ? next : prev)
  }

  useEffect(() => {
    const debugWindow = window as unknown as {
      __as09Grid?: () => GridSnapshot | null
      __as09Freeze?: (value: boolean) => void
    }
    debugWindow.__as09Grid = () => gridRef.current?.snapshot() ?? null
    debugWindow.__as09Freeze = (value: boolean) => { frozen.current = value }
    return () => {
      delete debugWindow.__as09Grid
      delete debugWindow.__as09Freeze
    }
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Badge tone="accent">AS-09</Badge>
        <Text variant="caption" tone="muted">
          real renderer · element moves every 650 ms · centre cell offsetX is absolute 0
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
          cellSize={0.55}
          cornerRadius={0.45}
          gridRef={gridRef}
          audioEngine={engine}
          presetRows={rows}
          onAudioDebug={onAudioDebug}
          hud
          title="AS-09 cell override"
          subtitle="element offsetX + Cell 3x3 absolute offset 0"
          note={`onsets ${onsets} · element ${live.offset.toFixed(1)} · cell 3x3 ${live.cell.toFixed(1)} · mask ${live.mask} · grid ${grid}`}
          hudPosition="bottom-left"
          hudScale={0.9}
          fps
          goop={0}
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
          Grid digest: {grid}. The cell override is a sampling shift; fill/target must remain untouched.
        </span>
      </div>
      <Text variant="caption" tone="muted">
        Probe: `window.__as09Freeze(true)` holds the onset clock. `window.__as09Grid()` returns the
        live snapshot. The centre cell stays at base while its neighbours move with the element.
      </Text>
    </div>
  )
}
