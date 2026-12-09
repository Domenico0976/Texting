// target-display.ts — T171: a React-to target reads as an effect, not as a code path.
// One icon + one human label per property path; the fallback keeps unknown targets visible.
import type { IconName } from './Icon'

export type TargetDisplay = { label: string; icon: IconName }

const DISPLAY: Record<string, TargetDisplay> = {
  'element.offsetX': { label: 'Element offset X', icon: 'move' },
  'element.offsetY': { label: 'Element offset Y', icon: 'move' },
  'element.rotation': { label: 'Element rotation', icon: 'rotate-cw' },
  'element.scale': { label: 'Element scale', icon: 'maximize' },
  'element.opacity': { label: 'Element opacity', icon: 'droplet' },
  'shape.goop': { label: 'Shape goop', icon: 'blend' },
  'shape.goopProfile': { label: 'Shape goop profile', icon: 'blend' },
  'shape.padding': { label: 'Shape padding', icon: 'grid-3x3' },
  'shape.cornerRadius': { label: 'Shape corners', icon: 'component' },
  'shape.innerRadius': { label: 'Shape inner radius', icon: 'component' },
  'grid.lineWidth': { label: 'Grid line width', icon: 'grid-3x3' },
  'cell.size': { label: 'Cell size', icon: 'maximize' },
  'cell.scale': { label: 'Cell scale', icon: 'maximize' },
  'cell.roundness': { label: 'Cell roundness', icon: 'component' },
  'cell.cornerRadius': { label: 'Cell corners', icon: 'component' },
  'cell.aspect': { label: 'Cell aspect', icon: 'maximize' },
  'cell.padding': { label: 'Cell padding', icon: 'grid-3x3' },
  'cell.innerRadius': { label: 'Cell inner radius', icon: 'component' },
  'cell.rotation': { label: 'Cell rotation', icon: 'rotate-cw' },
  'cell.opacity': { label: 'Cell opacity', icon: 'droplet' },
  'cell.goopForce': { label: 'Cell goop', icon: 'blend' },
  'cell.offsetX': { label: 'Cell offset X', icon: 'move' },
  'cell.offsetY': { label: 'Cell offset Y', icon: 'move' },
}

export const targetDisplay = (target: string): TargetDisplay =>
  DISPLAY[target] ?? { label: target, icon: 'blend' }
