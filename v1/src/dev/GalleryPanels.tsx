// GalleryPanels.tsx — the panel/logic batch for the V1 gallery:
// CellGroupCard + CellGroupMenu, PickCells, the 4-column ReactToPicker,
// and the dock panels (Frequency, Range, Reactivity, Advanced). The gallery
// is the first place these logics run, before the editor integration.
import { useState, type ReactNode } from 'react'
import { Button } from '../ui/Button'
import { Divider, Text } from '../ui/atoms'
import { CellGroupCard } from '../ui/CellGroupCard'
import { CellGroupMenu } from '../ui/CellGroupMenu'
import { PickCells } from '../ui/PickCells'
import { ReactToPicker } from '../ui/ReactToPicker'
import { AdvancedPanel, FrequencyPanel, ReactivityPanel, type LinkKey, type LinkState } from '../ui/DockPanels'
import { AdvancedTargetPanel, DEFAULT_BASE_ADV, type BaseAdv } from '../ui/AdvancedTarget'
import { createGroup, editGroupCells, formatCells, type CellCoord, type CellGroup } from '../canvas/lib/cell-group'
import { DEFAULT_REACTIVITY, makePresetRow, type PresetRow } from '../canvas/lib/preset-row'
import { DEFAULT_ROW_ANALYSIS } from '../canvas/lib/analysis'
import { modulationFromConfig } from '../canvas/lib/modulation'

function PanelSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="g-section">
      <header className="mb-4 flex items-baseline justify-between gap-4">
        <Text variant="title">{title}</Text>
        {note ? (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        ) : null}
      </header>
      {children}
    </section>
  )
}

const PEAKS = Float32Array.from({ length: 128 }, (_, index) => {
  const x = index / 127
  return Math.max(0, Math.sin(x * Math.PI * 3) * 0.55 + Math.sin(x * Math.PI * 11) * 0.25 + 0.2)
})

const groupA: CellGroup = createGroup(0, [
  { x: 2, y: 3 },
  { x: 3, y: 3 },
  { x: 2, y: 4 },
])
const groupB: CellGroup = createGroup(1, [{ x: 0, y: 3 }])

function mockRow(): PresetRow {
  const row = makePresetRow(
    'gallery-row',
    { scene: 'Scene 1', element: 'Grid', cell: 'Cell 3x5', param: 'Offset X' },
    'Pulse',
    {
      scope: 'cells',
      cells: [{ x: 2, y: 3 }, { x: 3, y: 3 }],
      sensitivity: 72,
      depth: 1,
      band: [40, 250],
      analysis: DEFAULT_ROW_ANALYSIS,
    },
  )
  return {
    ...row,
    modulations: [
      modulationFromConfig('gallery-mod', 'kick', {
        band: [40, 250],
        response: 0.2,
        range: [1, 0.55],
        force: 0.75,
        curve: 'linear',
      }, 'cell.offsetX'),
    ],
  }
}

export function PanelsGallery() {
  const [groups, setGroups] = useState<CellGroup[]>([groupA, groupB])
  const [activeGroup, setActiveGroup] = useState(groupA.id)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [lastAction, setLastAction] = useState('')
  const [pickOpen, setPickOpen] = useState(false)
  const [pickTarget, setPickTarget] = useState<CellGroup | null>(null)
  const [picked, setPicked] = useState<CellCoord[]>(groupA.cells)
  const [pickerOpen, setPickerOpen] = useState(true)
  const [applied, setApplied] = useState('')
  const [row, setRow] = useState<PresetRow>(() => mockRow())
  const [advBase, setAdvBase] = useState<BaseAdv>({ ...DEFAULT_BASE_ADV })
  const [link, setLink] = useState<LinkState>({ band: true, motion: true, direction: true, edge: true })
  const [playing, setPlaying] = useState(false)

  const removeGroup = (id: string) => {
    const next = groups.filter((group) => group.id !== id)
    setGroups(next)
    if (activeGroup === id) {
      if (next[0]) setActiveGroup(next[0].id)
      setLastAction(`Deleted ${id}`)
    }
    setMenuFor(null)
  }

  const patchRow = (patch: Partial<PresetRow>) => setRow((prev) => ({ ...prev, ...patch }))
  const patchReactivity = (patch: Partial<PresetRow['reactivity']>) =>
    setRow((prev) => ({ ...prev, reactivity: { ...prev.reactivity, ...patch } }))
  const patchModulation = (patch: { motion?: 'fade' | 'fade+scale' | 'whole'; direction?: 'left' | 'right' | 'up' | 'down'; edge?: 'stop' | 'loop' | 'pingpong'; addPingPong?: boolean }) =>
    setRow((prev) => ({ ...prev, modulations: [{ ...prev.modulations[0], ...patch }] }))
  const resetTarget = () =>
    setRow((prev) => {
      const current = prev.modulations[0]
      if (!current) return prev
      return { ...prev, modulations: [{ ...current, motion: 'fade' as const, direction: 'right' as const, edge: 'stop' as const, addPingPong: false }] }
    })

  return (
    <div className="flex flex-col gap-4">
      <PanelSection title="Panels — CellGroupCard + CellGroupMenu" note="170×72 · state Default/Selected · more → menu">
        <div className="flex flex-wrap items-start gap-4">
          {groups.map((group) => (
            <div key={group.id} className="picker__group-wrap" style={{ width: 170 }}>
              <CellGroupCard
                group={group}
                active={group.id === activeGroup}
                onSelect={() => {
                  setActiveGroup(group.id)
                  setMenuFor(null)
                }}
                onMenu={() => setMenuFor(menuFor === group.id ? null : group.id)}
              />
              {menuFor === group.id ? (
                <CellGroupMenu
                  groupLabel={group.label}
                  style={{ top: 76, right: 0 }}
                  onModify={() => {
                    setPickTarget(group)
                    setPickOpen(true)
                    setLastAction(`Modify ${group.label}`)
                  }}
                  onDelete={() => removeGroup(group.id)}
                  onClose={() => setMenuFor(null)}
                />
              ) : null}
            </div>
          ))}
          <div className="flex max-w-[320px] flex-col gap-1 pt-2">
            <Text variant="caption" tone="muted">
              Active: {groups.find((group) => group.id === activeGroup)?.label ?? '—'}
            </Text>
            <Text variant="caption" tone="muted">
              {lastAction || 'Use the more button for Modify / Delete.'}
            </Text>
            <Text variant="caption" tone="muted">
              Group B: {formatCells(groups[1]?.cells ?? []) || 'deleted'}
            </Text>
          </div>
        </div>
      </PanelSection>

      <PanelSection title="Panels — PickCells" note="480×480 · Picking/Empty · Confirm/Enter · Esc">
        <div className="flex flex-wrap items-center gap-4">
          <Button appearance="outline" onClick={() => {
            setPickTarget(null)
            setPickOpen(true)
          }}>
            Open PickCells
          </Button>
          <Text variant="caption" tone="muted">
            Picked: {picked.length ? formatCells(picked) : 'none'}
          </Text>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Text variant="caption" tone="muted">
            Empty: open, confirm disabled, hint `Select at least one cell`.
          </Text>
        </div>
        <PickCells
          open={pickOpen}
          initial={pickTarget?.cells ?? picked}
          title={pickTarget ? 'Modify cells' : 'Pick cells'}
          onConfirm={(cells) => {
            if (pickTarget) {
              setGroups((prev) => prev.map((group) => (group.id === pickTarget.id ? editGroupCells(group, cells) : group)))
              setLastAction(`Modified ${pickTarget.label}`)
            } else {
              setPicked(cells)
            }
            setPickOpen(false)
            setPickTarget(null)
          }}
          onCancel={() => {
            setPickOpen(false)
            setPickTarget(null)
          }}
        />
      </PanelSection>

      <PanelSection title="Panels — ReactToPicker 4 columns" note="748×458 · Element / SHAPE-CELLS / SELECTION / PARAMETER">
        <div className="flex flex-wrap items-start gap-4">
          {pickerOpen ? (
            <ReactToPicker
              open
              scene="Scene 1"
              initialTarget="cell.offsetX"
              initialScope="cells"
              activeRowId={groups[0]?.id ?? ''}
              groups={groups}
              onApply={(leaf, rowId) => setApplied(`${rowId} / ${leaf.label}`)}
              onGroupCreate={(cells, leaf) => {
                const group = createGroup(groups.length, cells, 'transform', leaf.id)
                setGroups((prev) => [...prev, group])
                return group.id
              }}
              onGroupCells={(id, cells) => setGroups((prev) => prev.map((group) => (group.id === id ? editGroupCells(group, cells) : group)))}
              onGroupDelete={(id) => setGroups((prev) => prev.filter((group) => group.id !== id))}
              onClose={() => setPickerOpen(false)}
            />
          ) : (
            <Button appearance="outline" onClick={() => setPickerOpen(true)}>
              Reopen ReactToPicker
            </Button>
          )}
          <div className="flex max-w-[300px] flex-col gap-2 pt-2">
            <Text variant="caption" tone="muted">
              Picking cells opens PickCells; confirm adds a group. The more menu modifies/deletes it.
            </Text>
            <Text variant="caption" tone="muted">
              A parameter already used by another group is disabled with `in use by`.
            </Text>
            <Text variant="caption" tone="muted">
              Applied: {applied || '—'}
            </Text>
          </div>
        </div>
      </PanelSection>

      <PanelSection title="Panels — Dock (Frequency)" note="Figma structure: head, plot, divider, note, footer">
        <div className="flex flex-wrap items-start gap-4">
          <FrequencyPanel
            lo={row.band[0]}
            hi={row.band[1]}
            feeds="Scene 1 / Cell 3x5"
            peaks={PEAKS}
            sampleRate={44100}
            onChange={(band) => patchRow({ band })}
            onReset={() => patchRow({ band: [20, 20000] })}
            onClose={() => undefined}
          />
          <ReactivityPanel
            row={row}
            presetNote="Pulse · transient detector"
            enabled={row.enabled}
            manualBpm={null}
            detectedBpm={124}
            bpmConfidence={0.72}
            bpmPhase={0.18}
            playing={playing}
            status="ready"
            onPresetChange={(presetId) => patchRow({ presetId })}
            onPatchReactivity={patchReactivity}
            onPatchAnalysis={(patch) => patchRow({ analysis: { ...row.analysis, ...patch } })}
                onPatchSignal={(patch) => patchRow({ signal: { ...row.signal, ...patch } })}
                onPatchRange={(range) => patchRow({ modulations: row.modulations.map((m) => ({ ...m, reactivity: { ...m.reactivity, range } })) })}
                onSensitivity={(value) => patchRow({ sensitivity: value })}
            onDepth={(depth) => patchRow({ depth })}
            onManualBpm={() => undefined}
            onToggleEnabled={(enabled) => patchRow({ enabled })}
            onResetAudio={() => patchRow({ depth: 0, reactivity: { ...DEFAULT_REACTIVITY }, analysis: { ...DEFAULT_ROW_ANALYSIS } })}
            onClose={() => undefined}
          />
        </div>
      </PanelSection>

      <PanelSection title="Panels — Dock twin (Reactivity + Advanced target)" note="split view rail + sections; Advanced is per-target, next to Reactivity">
        <div className="dock-popover--twin">
          <ReactivityPanel
            row={row}
            presetNote="Pulse · transient detector"
            enabled={row.enabled}
            manualBpm={null}
            detectedBpm={124}
            bpmConfidence={0.72}
            bpmPhase={0.18}
            playing={playing}
            status="ready"
            onPresetChange={(presetId) => patchRow({ presetId })}
            onPatchReactivity={patchReactivity}
            onPatchAnalysis={(patch) => patchRow({ analysis: { ...row.analysis, ...patch } })}
                onPatchSignal={(patch) => patchRow({ signal: { ...row.signal, ...patch } })}
                onPatchRange={(range) => patchRow({ modulations: row.modulations.map((m) => ({ ...m, reactivity: { ...m.reactivity, range } })) })}
                onSensitivity={(value) => patchRow({ sensitivity: value })}
            onDepth={(depth) => patchRow({ depth })}
            onManualBpm={() => undefined}
            onToggleEnabled={(enabled) => patchRow({ enabled })}
            onResetAudio={() => patchRow({ depth: 0, reactivity: { ...DEFAULT_REACTIVITY }, analysis: { ...DEFAULT_ROW_ANALYSIS } })}
            onClose={() => undefined}
          />
          <AdvancedPanel
            target="cell.offsetX"
            modulation={row.modulations[0]}
            link={link}
            enabled={row.enabled}
            source={row.presetId}
            depth={row.depth}
            defaults={{ motion: 'fade', direction: 'right' }}
            onPatchModulation={patchModulation}
            onToggleLink={(key: LinkKey) => setLink((prev) => ({ ...prev, [key]: !prev[key] }))}
            onToggleEnabled={(enabled) => patchRow({ enabled })}
            onResetTarget={resetTarget}
            onClose={() => undefined}
          />
        </div>
        <Divider />
        <Text variant="caption" tone="muted">
          Row: {row.path.param} · band {Math.round(row.band[0])}–{Math.round(row.band[1])} Hz · depth {row.depth} · playing {String(playing)}
        </Text>
      </PanelSection>
      <PanelSection title="Panels — Advanced inspector vs reactivity" note="same target, shared registry; diamonds only with an effect modulation">
        <div className="flex flex-wrap items-start gap-4">
          <AdvancedTargetPanel
            target="cell.offsetX"
            context="inspector"
            base={advBase}
            link={link}
            defaults={{ motion: 'fade', direction: 'right' }}
            width={320}
            onBaseChange={(patch) => setAdvBase((prev) => ({ ...prev, ...patch }))}
            onReset={() => setAdvBase({ ...DEFAULT_BASE_ADV })}
          />
          <AdvancedPanel
            target="cell.offsetX"
            modulation={row.modulations[0]}
            link={link}
            enabled={row.enabled}
            source={row.presetId}
            depth={row.depth}
            defaults={{ motion: 'fade', direction: 'right' }}
            onPatchModulation={patchModulation}
            onToggleLink={(key: LinkKey) => setLink((prev) => ({ ...prev, [key]: !prev[key] }))}
            onToggleEnabled={(enabled) => patchRow({ enabled })}
            onResetTarget={resetTarget}
            onClose={() => undefined}
          />
        </div>
        <Divider />
        <Text variant="caption" tone="muted">
          Inspector: base values, knob stays in the row, no diamonds. Reactivity: audio link + depth readout + motion/direction/edge diamonds.
        </Text>
      </PanelSection>

      <PanelSection title="Panels — Reactivity single view" note="forced stacked: Sources panel on top, same sections">
        <div style={{ maxWidth: 420 }}>
          <ReactivityPanel
            row={row}
            presetNote="Pulse · transient detector"
            enabled={row.enabled}
            layout="stacked"
            manualBpm={null}
            detectedBpm={124}
            bpmConfidence={0.72}
            bpmPhase={0.18}
            playing={playing}
            status="ready"
            onPresetChange={(presetId) => patchRow({ presetId })}
            onPatchReactivity={patchReactivity}
            onPatchAnalysis={(patch) => patchRow({ analysis: { ...row.analysis, ...patch } })}
                onPatchSignal={(patch) => patchRow({ signal: { ...row.signal, ...patch } })}
                onPatchRange={(range) => patchRow({ modulations: row.modulations.map((m) => ({ ...m, reactivity: { ...m.reactivity, range } })) })}
                onSensitivity={(value) => patchRow({ sensitivity: value })}
            onDepth={(depth) => patchRow({ depth })}
            onManualBpm={() => undefined}
            onToggleEnabled={(enabled) => patchRow({ enabled })}
            onResetAudio={() => patchRow({ depth: 0, reactivity: { ...DEFAULT_REACTIVITY }, analysis: { ...DEFAULT_ROW_ANALYSIS } })}
            onClose={() => undefined}
          />
        </div>
      </PanelSection>
    </div>
  )
}
