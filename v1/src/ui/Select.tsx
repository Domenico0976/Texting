import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn'
import { Icon } from './Icon'

type Option = string

export function Select({
  value,
  options,
  onChange,
  width = 140,
  disabled,
  className,
  label,
}: {
  value: string
  options: Option[]
  onChange?: (value: string) => void
  width?: number
  disabled?: boolean
  className?: string
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0, width: 0 })
  const root = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  const measure = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const menuHeight = Math.min(280, options.length * 32 + 8)
    const below = window.innerHeight - rect.bottom - 8
    const top = below >= menuHeight ? rect.bottom + 4 : Math.max(8, rect.top - menuHeight - 4)
    setMenuPos({ top, left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 120) - 8)), width: Math.max(rect.width, 120) })
  }

  useEffect(() => {
    if (!open) return
    measure()
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !(event.target as HTMLElement).closest?.('[data-select-menu]')) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onScroll = () => setOpen(false)
    window.addEventListener('resize', onScroll)
    window.addEventListener('scroll', onScroll, true)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <div ref={root} className={cn('relative', className)} style={{ width }}>
      <button
        ref={buttonRef}
        type="button"
        className="select w-full"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span className="truncate">{value}</span>
        <Icon name="chevron-down" size={16} className="select__chevron" />
      </button>
      {open
        ? createPortal(
            <div
              id={listId}
              role="listbox"
              data-select-menu
              className="select__menu select__menu--overlay"
              aria-label={label}
              style={{ top: menuPos.top, left: menuPos.left, minWidth: menuPos.width }}
            >
              {options.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="option"
                  aria-selected={option === value}
                  className="select__option"
                  onClick={() => {
                    onChange?.(option)
                    setOpen(false)
                  }}
                >
                  <span className="truncate">{option}</span>
                  {option === value ? <Icon name="check" size={16} /> : null}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
