// reactTo.ts — React-to subdivision for Organism/ReactToPicker, from
// V0 `controls/React-to-opt.json` v2.8.0 + T129. Depth 3 strictly:
// lv1 Element (Shape | Cell, Group removed) | lv2 Branch | lv3 Parameter.
// The scene is context in the head, never a column. Only leaves that map
// to a real V0 PropertyPath are wired; the rest are shown disabled with
// the reason (membershipRule: no invented targets). Cell scope is picked
// on canvas (A2); the picker keeps the row's cells and reports the count.
import type { PropertyPath } from '../canvas/lib/modulation'
import { CONTROLLED_PATHS } from '../canvas/lib/modulation-catalog.ts'

export type ReactScope = 'shape' | 'cells'

export type ReactLeaf = {
  id: string
  label: string
  group: string
  target: PropertyPath | null
  scope: ReactScope
  motion?: 'fade' | 'fade+scale' | 'whole'
  direction?: 'left' | 'right' | 'up' | 'down'
  wired: boolean
  note?: string
}

export type ReactBranch = { id: string; label: string; desc: string; leaves: ReactLeaf[] }
export type ReactElement = { id: string; label: string; pathElement: string; branches: ReactBranch[] }

const movement = (
  motion: 'fade' | 'fade+scale' | 'whole',
  direction: 'left' | 'right' | 'up' | 'down',
): Pick<ReactLeaf, 'motion' | 'direction'> => ({ motion, direction })

export const REACT_TREE_UNGUARDED: ReactElement[] = [
  {
    id: 'shape',
    label: 'Shape',
    pathElement: 'Whole Shape',
    branches: [
      {
        id: 'parameters',
        label: 'Parameters',
        desc: 'Numeric properties of the shape.',
        leaves: [
          { id: 'offsetX', label: 'Offset X', group: 'Transform', target: 'element.offsetX', scope: 'shape', ...movement('whole', 'right'), wired: true },
          { id: 'offsetY', label: 'Offset Y', group: 'Transform', target: 'element.offsetY', scope: 'shape', ...movement('whole', 'down'), wired: true },
          { id: 'scale', label: 'Scale', group: 'Transform', target: 'element.scale', scope: 'shape', wired: true },
          { id: 'rotation', label: 'Rotation', group: 'Transform', target: 'element.rotation', scope: 'shape', wired: true },
          { id: 'opacity', label: 'Opacity', group: 'Transform', target: 'element.opacity', scope: 'shape', wired: true },
        ],
      },
      {
        id: 'appearance',
        label: 'Appearance',
        desc: 'Look of the whole shape.',
        leaves: [
          { id: 'invertColor', label: 'Invert Color', group: 'Color', target: null, scope: 'shape', wired: false, note: 'Boolean toggle, no audio slot in V1' },
          { id: 'hueShiftR', label: 'Hue Shift R', group: 'Color', target: null, scope: 'shape', wired: false, note: 'No hue target in the runtime' },
          { id: 'hueShiftG', label: 'Hue Shift G', group: 'Color', target: null, scope: 'shape', wired: false, note: 'No hue target in the runtime' },
          { id: 'hueShiftB', label: 'Hue Shift B', group: 'Color', target: null, scope: 'shape', wired: false, note: 'No hue target in the runtime' },
          { id: 'goopForce', label: 'Goop Force', group: 'Effects', target: 'shape.goop', scope: 'shape', wired: true },
          { id: 'cornerRadius', label: 'Corner Radius', group: 'Geometry', target: 'shape.cornerRadius', scope: 'shape', wired: true },
          { id: 'resolutionScale', label: 'Resolution Scale', group: 'Rendering', target: null, scope: 'shape', wired: false, note: 'No resolution target in the runtime' },
        ],
      },
      {
        id: 'effects',
        label: 'Effects',
        desc: 'Shape-level effects. Only Noise in this version.',
        leaves: [
          { id: 'noise', label: 'Noise', group: 'Effects', target: null, scope: 'shape', wired: false, note: 'Effect panel, not a preset target in V1' },
        ],
      },
    ],
  },
  {
    id: 'cell',
    label: 'Cell',
    pathElement: 'Grid',
    branches: [
      {
        id: 'transform',
        label: 'Transform',
        desc: 'Motion of the picked cells inside their quadrants.',
        leaves: [
          { id: 'offsetX', label: 'Offset X', group: 'Transform', target: 'cell.offsetX', scope: 'cells', ...movement('fade', 'right'), wired: true },
          { id: 'offsetY', label: 'Offset Y', group: 'Transform', target: 'cell.offsetY', scope: 'cells', ...movement('fade', 'down'), wired: true },
          { id: 'scale', label: 'Scale', group: 'Transform', target: 'cell.scale', scope: 'cells', wired: true },
          { id: 'rotation', label: 'Rotation', group: 'Transform', target: 'cell.rotation', scope: 'cells', wired: true },
        ],
      },
      {
        id: 'appearance',
        label: 'Appearance',
        desc: 'Look of the picked cells.',
        leaves: [
          { id: 'opacity', label: 'Opacity', group: 'Appearance', target: 'cell.opacity', scope: 'cells', wired: true },
          { id: 'cornerRadius', label: 'Corner radius', group: 'Appearance', target: 'cell.cornerRadius', scope: 'cells', wired: true },
          { id: 'padding', label: 'Cell padding', group: 'Appearance', target: 'cell.padding', scope: 'cells', wired: true },
        ],
      },
      {
        id: 'cells',
        label: 'Cells',
        desc: 'Layout of the cells inside the shape.',
        leaves: [
          { id: 'cellGap', label: 'Cell gap', group: 'Cells', target: null, scope: 'cells', wired: false, note: 'No gap target in the runtime' },
          { id: 'cellDensity', label: 'Cell density', group: 'Cells', target: null, scope: 'cells', wired: false, note: 'No density target in the runtime' },
        ],
      },
    ],
  },
]

/**
 * T148 guard: a leaf is offered only when the runtime is wired AND this build has a knob for that
 * exact path. T149 mounted the per-cell rows; the Cells movement offsets still have no knob.
 */
const CONTROLLED = new Set<string>(CONTROLLED_PATHS)
const offered = (leaf: ReactLeaf): ReactLeaf =>
  leaf.target && leaf.wired && !CONTROLLED.has(leaf.target)
    ? { ...leaf, wired: false, note: 'Runtime target, but this build has no knob for it' }
    : leaf

const withGuard = (tree: ReactElement[]): ReactElement[] =>
  tree.map((element) => ({
    ...element,
    branches: element.branches.map((branch) => ({ ...branch, leaves: branch.leaves.map(offered) })),
  }))

/** The guarded view the picker reads. The literal above stays intact for editing. */
export const REACT_TREE: ReactElement[] = withGuard(REACT_TREE_UNGUARDED)

export type ReactSelection = {
  elementId: string
  elementLabel: string
  branchId: string
  branchLabel: string
  leaf: ReactLeaf
}

/** Find the tree position of a runtime target + scope (for opening the picker on the current row). */
export function locateLeaf(target: string | null, scope: ReactScope): ReactSelection {
  // the row registry uses the canonical cell names, the tree keeps the older aliases
  const TREE_ALIAS: Record<string, string> = { 'cell.size': 'cell.scale', 'cell.roundness': 'cell.cornerRadius' }
  const wanted = target === null ? null : TREE_ALIAS[target] ?? target
  for (const element of REACT_TREE) {
    for (const branch of element.branches) {
      const leaf = branch.leaves.find((item) => item.target === wanted && item.scope === scope && item.wired)
      if (leaf) {
        return { elementId: element.id, elementLabel: element.label, branchId: branch.id, branchLabel: branch.label, leaf }
      }
    }
  }
  const fallback = REACT_TREE[0].branches[0].leaves[2]
  return { elementId: 'shape', elementLabel: 'Shape', branchId: 'parameters', branchLabel: 'Parameters', leaf: fallback }
}
