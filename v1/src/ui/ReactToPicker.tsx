// ReactToPicker.tsx — Organism/ReactToPicker, four columns (T145):
// Element | SHAPE/CELLS | SELECTION | PARAMETER. The scene is context in
// the head. Cell scope opens PickCells; groups are CellGroupCard instances
// with a Modify/Delete menu. One branch/parameter per group; a parameter
// already used by another group is disabled with the owner.
import { useEffect, useState } from 'react'
import { REACT_TREE, locateLeaf, type ReactLeaf } from '../audio/reactTo'
import {
  createGroup,
  editGroupCells,
  groupOwner,
  type CellCoord,
  type CellGroup,
  type CellNames,
} from '../canvas/lib/cell-group'
import { CellGroupCard } from './CellGroupCard'
import { CellGroupMenu } from './CellGroupMenu'
import { PickCells } from './PickCells'
import { Button, IconButton } from './Button'
import { Divider, Kbd, Text } from './atoms'
import { Icon } from './Icon'

/** Lifts cell picking onto the real canvas: initial cells, title, confirm, cancel. */
export type OpenCellPicker = (
  initial: CellCoord[],
  title: string,
  onConfirm: (cells: CellCoord[]) => void,
  onCancel: () => void,
) => void

const DEMO_CELLS: CellCoord[] = [
  { x: 2, y: 3 },
  { x: 3, y: 3 },
  { x: 2, y: 4 },
]

export function ReactToPicker({
  open,
  scene = 'Scene 1',
  initialTarget,
  initialScope,
  initialCells,
  cellCount = 0,
  cellNames,
  style,
  openCellPicker,
  onPickingChange,
  onApply,
  onClose,
}: {
  open: boolean
  scene?: string
  initialTarget: string | null
  initialScope: 'shape' | 'cells'
  initialCells?: readonly CellCoord[]
  cellCount?: number
  /** T170: coordinate -> layer name for the group cards. */
  cellNames?: CellNames
  style?: React.CSSProperties
  openCellPicker?: OpenCellPicker
  /** true while the canvas owns the pick surface (panel hidden) */
  onPickingChange?: (picking: boolean) => void
  onApply: (leaf: ReactLeaf, elementLabel: string, branchLabel: string, cells: CellCoord[]) => void
  onClose: () => void
}) {
  const seed = locateLeaf(initialTarget, initialScope)
  const seedCells = initialCells?.length
    ? initialCells
    : cellCount > 0
      ? DEMO_CELLS.slice(0, Math.max(1, Math.min(DEMO_CELLS.length, cellCount)))
      : []
  const [elementId, setElementId] = useState(seed.elementId)
  const [groups, setGroups] = useState<CellGroup[]>(() => (
    seedCells.length ? [createGroup(0, seedCells, seed.branchId, seed.leaf.id)] : []
  ))
  const [activeGroupId, setActiveGroupId] = useState<string | null>(() => groups[0]?.id ?? null)
  const [branchId, setBranchId] = useState(seed.branchId)
  const [leafId, setLeafId] = useState(seed.leaf.id)
  const [picking, setPicking] = useState<{ mode: 'new' | 'edit'; groupId?: string } | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)

  useEffect(() => {
    onPickingChange?.(Boolean(picking))
  }, [picking, onPickingChange])

  if (!open) return null
  // Picking on the canvas: the dock panel disappears, EditorScreen frames the
  // live canvas with the cell hit-grid and confirm bar.
  if (picking && openCellPicker) return null

  const element = REACT_TREE.find((item) => item.id === elementId) ?? REACT_TREE[0]
  const branch = element.branches.find((item) => item.id === branchId) ?? element.branches[0]
  const current = branch.leaves.find((item) => item.id === leafId && item.wired) ?? branch.leaves.find((item) => item.wired) ?? branch.leaves[0]
  const activeGroup = groups.find((item) => item.id === activeGroupId) ?? null
  const isCell = element.id === 'cell'
  const canApply = Boolean(current?.wired && current?.target && (!isCell || activeGroup))
  const pickingInitial = picking?.mode === 'edit'
    ? groups.find((item) => item.id === picking.groupId)?.cells ?? []
    : []

  const setActiveGroup = (group: CellGroup) => {
    setActiveGroupId(group.id)
    setBranchId(group.branchId)
    setLeafId(group.leafId)
  }

  const updateGroup = (id: string, patch: Partial<CellGroup>) => {
    setGroups((prev) => prev.map((group) => (group.id === id ? { ...group, ...patch } : group)))
    if (id === activeGroupId) {
      if (patch.branchId) setBranchId(patch.branchId)
      if (patch.leafId) setLeafId(patch.leafId)
    }
  }

  const onElement = (id: string) => {
    setElementId(id)
    setPicking(null)
    setMenuFor(null)
    if (id === 'shape') {
      setBranchId(REACT_TREE[0].branches[0].id)
      setLeafId(REACT_TREE[0].branches[0].leaves.find((leaf) => leaf.wired)?.id ?? REACT_TREE[0].branches[0].leaves[0].id)
    } else if (groups.length) {
      setActiveGroup(groups[0])
    }
  }

  const onBranch = (id: string) => {
    setBranchId(id)
    const nextBranch = element.branches.find((item) => item.id === id) ?? element.branches[0]
    const nextLeaf = nextBranch.leaves.find((leaf) => leaf.wired) ?? nextBranch.leaves[0]
    setLeafId(nextLeaf.id)
    if (isCell && activeGroup) updateGroup(activeGroup.id, { branchId: id, leafId: nextLeaf.id })
  }

  const onLeaf = (leaf: ReactLeaf) => {
    setLeafId(leaf.id)
    if (isCell && activeGroup) updateGroup(activeGroup.id, { branchId: branch.id, leafId: leaf.id })
  }

  const commitPick = (cells: CellCoord[], mode: 'new' | 'edit', groupId?: string) => {
    if (!cells.length) return
    if (mode === 'edit' && groupId) {
      const group = groups.find((item) => item.id === groupId)
      if (group) setGroups((prev) => prev.map((item) => (item.id === group.id ? editGroupCells(item, cells) : item)))
    } else {
      const group = createGroup(groups.length, cells, branch.id, current.id)
      setGroups((prev) => [...prev, group])
      setActiveGroup(group)
    }
    setPicking(null)
  }

  const beginPick = (mode: 'new' | 'edit', groupId?: string) => {
    setMenuFor(null)
    if (!openCellPicker) {
      setPicking({ mode, groupId })
      return
    }
    // The canvas becomes the pick surface: this panel hides (render null
    // below) and EditorScreen frames the real canvas until confirm/cancel.
    const initial = mode === 'edit' ? groups.find((item) => item.id === groupId)?.cells ?? [] : []
    setPicking({ mode, groupId })
    openCellPicker(
      [...initial],
      mode === 'edit' ? 'Modify cells' : 'Pick cells',
      (cells) => commitPick(cells, mode, groupId),
      () => setPicking(null),
    )
  }

  const deleteGroup = (id: string) => {
    const next = groups.filter((group) => group.id !== id)
    setGroups(next)
    if (activeGroupId === id) {
      if (next[0]) setActiveGroup(next[0])
      else setActiveGroupId(null)
    }
    setMenuFor(null)
  }

  const foot = isCell
    ? `${scene} / ${activeGroup?.label ?? 'Cell'} / ${branch.label} / ${current.label}`
    : `${scene} / ${element.label} / ${branch.label} / ${current.label}`

  let lastGroup = ''

  return (
    <div className="panel picker picker--4" role="dialog" aria-modal="false" aria-label="React to" style={style}>
      <div className="panel__head">
        <div className="picker__context">
          <Text variant="subtitle" className="panel__title">React to</Text>
          <Text variant="caption" tone="muted">
            {scene} · {isCell ? (activeGroup?.label ?? 'Cell · no group') : 'Whole shape'} · Choose a parameter
          </Text>
        </div>
        <Kbd>Esc</Kbd>
        <IconButton icon="x" label="Close picker" onClick={onClose} />
      </div>
      <Divider />
      <div className="picker__cols">
        <div className="picker__col" role="listbox" aria-label="Element">
          {REACT_TREE.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={item.id === elementId}
              className="picker__item"
              onClick={() => onElement(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="picker__col picker__scope" role="listbox" aria-label="Shape or cells">
          {isCell ? (
            <>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="picker__item picker__item--action"
                onClick={() => beginPick('new')}
              >
                <Icon name="layout-grid" size={16} />
                <span className="flex-1 text-left">Picking cells</span>
                <Icon name="chevron-right" size={16} />
              </button>
              {groups.length === 0 ? (
                <Text variant="caption" tone="muted" className="picker__note">No cell group yet</Text>
              ) : null}
              {groups.map((group) => (
                <div key={group.id} className="picker__group-wrap">
                  <CellGroupCard
                    group={group}
                    active={group.id === activeGroupId}
                    cellNames={cellNames}
                    onSelect={() => {
                      setActiveGroup(group)
                      setMenuFor(null)
                    }}
                    onMenu={() => setMenuFor(menuFor === group.id ? null : group.id)}
                  />
                  {menuFor === group.id ? (
                    <CellGroupMenu
                      groupLabel={group.label}
                      style={{ top: 76, right: 0 }}
                      onModify={() => beginPick('edit', group.id)}
                      onDelete={() => deleteGroup(group.id)}
                      onClose={() => setMenuFor(null)}
                    />
                  ) : null}
                </div>
              ))}
            </>
          ) : (
            <button type="button" role="option" aria-selected className="picker__item picker__item--selected">
              <Icon name="layout-grid" size={16} />
              <span className="flex-1 text-left">Whole shape</span>
              <Icon name="check" size={16} />
            </button>
          )}
        </div>

        <div className="picker__col" role="listbox" aria-label="Selection">
          {isCell && !activeGroup ? (
            <Text variant="caption" tone="muted" className="picker__note">Select cells first</Text>
          ) : (
            element.branches.map((item) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={item.id === branch.id}
                className="picker__item"
                onClick={() => onBranch(item.id)}
              >
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === branch.id ? <Icon name="check" size={16} /> : <Icon name="chevron-right" size={16} />}
              </button>
            ))
          )}
        </div>

        <div className="picker__col" role="listbox" aria-label="Parameter">
          {isCell && !activeGroup ? (
            <Text variant="caption" tone="muted" className="picker__note">Select cells first</Text>
          ) : (
            branch.leaves.map((item) => {
              const head = item.group !== lastGroup ? item.group : null
              lastGroup = item.group
              const owner = isCell && activeGroup
                ? groupOwner(groups, activeGroup.id, branch.id, item.id)
                : null
              const disabled = !item.wired || Boolean(owner)
              return (
                <div key={item.id}>
                  {head ? (
                    <Text variant="label" tone="muted" className="picker__group">{head}</Text>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={item.id === current.id}
                    aria-disabled={disabled || undefined}
                    className="picker__item"
                    disabled={disabled}
                    title={owner ? `In use by ${owner.label}` : item.wired ? item.target ?? '' : (item.note ?? 'Not wired')}
                    onClick={() => onLeaf(item)}
                  >
                    <span className="flex-1 text-left truncate">{item.label}</span>
                    {owner ? (
                      <Text variant="caption" tone="muted" className="truncate max-w-[80px]">in use by {owner.label}</Text>
                    ) : !item.wired ? (
                      <Text variant="caption" tone="muted">off</Text>
                    ) : item.id === current.id ? (
                      <Icon name="check" size={16} />
                    ) : null}
                  </button>
                </div>
              )
            })
          )}
        </div>
      </div>
      <div className="panel__foot" style={{ justifyContent: 'space-between' }}>
        <Text variant="caption" tone="muted" className="truncate">{foot}</Text>
        <div className="flex items-center gap-2">
          <Button appearance="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            disabled={!canApply}
            onClick={() => {
              if (!current?.target) return
              // T178: the picked cell group is part of the binding, not just a preview.
              onApply(current, element.label, branch.label, isCell ? (activeGroup?.cells ?? []) : [])
            }}
          >
            Apply
          </Button>
        </div>
      </div>

      {!openCellPicker ? (
        <PickCells
          key={picking?.mode === 'edit' ? picking.groupId : 'new'}
          open={Boolean(picking)}
          initial={pickingInitial}
          title={picking?.mode === 'edit' ? 'Modify cells' : 'Pick cells'}
          onConfirm={(cells) => {
            if (picking) commitPick(cells, picking.mode, picking.groupId)
          }}
          onCancel={() => setPicking(null)}
        />
      ) : null}
    </div>
  )
}
