// LevelMeter.tsx - T201/T205: the segmented dB meter shared by the audio target card and the
// reactivity calibration live row. One horizontal bar, green below -12 dB, yellow to -3, red above.
import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'

const SEGMENTS = 28
const MIN_DB = -48
const MAX_DB = 0
const TICKS = [-48, -24, -12, -6, 0]

const ratioOf = (db: number): number => Math.max(0, Math.min(1, (db - MIN_DB) / (MAX_DB - MIN_DB)))
const dbAt = (index: number): number => MIN_DB + ((index + 0.5) / SEGMENTS) * (MAX_DB - MIN_DB)
const zoneOf = (index: number): 'low' | 'mid' | 'high' => {
  const db = dbAt(index)
  if (db > -3) return 'high'
  if (db > -12) return 'mid'
  return 'low'
}

/** Live 0..1 sample: rAF loop, re-rendering only when the rounded value moves. */
export function useLiveSample(sample?: () => number): number {
  const sampleRef = useRef(sample)
  sampleRef.current = sample
  const [level, setLevel] = useState(0)
  useEffect(() => {
    let raf = 0
    let last = -1
    const tick = () => {
      const next = Math.max(0, Math.min(1, sampleRef.current?.() ?? 0))
      if (Math.abs(next - last) >= 0.01) {
        last = next
        setLevel(next)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return level
}

export function LevelMeter({
  level,
  label,
  showTicks = true,
  className,
}: {
  /** normalized 0..1 */
  level: number
  label: string
  showTicks?: boolean
  className?: string
}) {
  const lit = Math.round(Math.max(0, Math.min(1, level)) * SEGMENTS)
  const db = MIN_DB + Math.max(0, Math.min(1, level)) * (MAX_DB - MIN_DB)
  return (
    <div
      className={cn('level-meter', className)}
      role="meter"
      aria-label={label}
      aria-valuemin={MIN_DB}
      aria-valuemax={MAX_DB}
      aria-valuenow={Math.round(db)}
    >
      <div className="level-meter__segments" aria-hidden="true">
        {Array.from({ length: SEGMENTS }, (_, index) => (
          <span
            key={index}
            className={cn('level-meter__seg', `level-meter__seg--${zoneOf(index)}`, index < lit && 'level-meter__seg--on')}
          />
        ))}
      </div>
      {showTicks ? (
        <div className="level-meter__ticks" aria-hidden="true">
          {TICKS.map((tick, index) => (
            <span
              key={tick}
              className={cn('level-meter__tick', index === 0 && 'level-meter__tick--first', index === TICKS.length - 1 && 'level-meter__tick--last')}
              style={{ left: `${ratioOf(tick) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}
