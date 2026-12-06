import { useState } from 'react'
import { cn } from '../lib/cn'
import type { ToolId } from './Toolbar'
import { Text } from './atoms'

const HEART = [
  0, 1, 0, 1, 0,
  1, 1, 1, 1, 1,
  1, 1, 1, 1, 1,
  0, 1, 1, 1, 0,
  0, 0, 1, 0, 0,
]

export function GlyphGrid({
  size = 400,
  tool = 'draw',
  initial = HEART,
}: {
  size?: number
  tool?: ToolId
  initial?: number[]
}) {
  const [cells, setCells] = useState<boolean[]>(() => initial.map(Boolean))
  const [selected, setSelected] = useState<number | null>(12)
  const [hover, setHover] = useState<number | null>(null)

  const empty = cells.every((cell) => !cell)

  return (
    <div
      className="glyph"
      style={{ width: size, height: size }}
      role="grid"
      aria-label="Glyph 5 by 5"
      onMouseLeave={() => setHover(null)}
    >
      {cells.map((ink, index) => {
        const x = index % 5
        const y = Math.floor(index / 5)
        return (
          <button
            key={index}
            type="button"
            role="gridcell"
            className={cn(
              'glyph__cell',
              ink && 'glyph__cell--ink',
              selected === index && 'glyph__cell--selected',
              hover === index && 'glyph__cell--hover',
            )}
            aria-label={`Cell ${x + 1}, ${y + 1}${ink ? ' filled' : ''}`}
            aria-selected={selected === index}
            onMouseEnter={() => setHover(index)}
            onClick={() => {
              setSelected(index)
              setCells((prev) => {
                const next = [...prev]
                if (tool === 'draw') next[index] = true
                else if (tool === 'erase') next[index] = false
                else if (tool === 'toggle') next[index] = !next[index]
                return next
              })
            }}
          />
        )
      })}
      {empty ? (
        <span className="glyph__hint">
          <Text variant="subtitle" tone="muted">
            Draw on the grid to start
          </Text>
        </span>
      ) : null}
    </div>
  )
}
