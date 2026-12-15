import { useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuGroup, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import styles from './select.module.css'

/** `preview`: a drawing shown instead of the label (the label stays as its name and tooltip). */
export type SelectOption = { value: string; label: string; disabled?: boolean; preview?: ReactNode
  /** In a grid, the option takes the whole row. */
  wide?: boolean }

// DropdownMenu owns choice navigation; local styles specialize the selector list.
export function Select({ value, onValueChange, options, className = '', disabled, sizeToOptions = false, columns, style, ...props }: Omit<ComponentProps<'button'>, 'value' | 'onChange' | 'children' | 'ref'> & {
  value: string; onValueChange: (value: string) => void; options: readonly SelectOption[]; sizeToOptions?: boolean
  /** Options in a grid of this many columns (previews, as Inkscape's dash list). */
  columns?: number
}) {
  const current = options.find(option => option.value === value)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [font, setFont] = useState<CSSProperties>()
  // Reset before committing the disabled trigger, including its closed menu.
  if (disabled && open) setOpen(false)
  return <DropdownMenu open={open && !disabled} onOpenChange={next => {
    if (next && trigger.current) {
      const computed = getComputedStyle(trigger.current)
      setFont({ fontSize: computed.fontSize, fontFamily: computed.fontFamily })
    }
    setOpen(next)
  }}>
    <DropdownMenuTrigger asChild><button ref={trigger} data-slot="select" type="button" disabled={disabled} className={`${styles.base} ${sizeToOptions ? styles.sized : ''} ${className}`.trim()}
      style={{ ...(sizeToOptions ? { '--select-option-width': `${Math.max(0, ...options.map(option => option.label.length))}ch` } : {}), ...style } as CSSProperties} {...props}>
      <span className={styles.value} title={current?.preview ? current.label : undefined}>{current?.preview ?? current?.label ?? value}</span>
      <ChevronDown className={styles.arrow} aria-hidden="true" />
    </button></DropdownMenuTrigger>
    <DropdownMenuContent className={styles.options} style={font}>
      <DropdownMenuGroup>
        <DropdownMenuRadioGroup className={columns ? styles.grid : undefined} style={columns ? { '--select-columns': columns } as CSSProperties : undefined} value={value} onValueChange={onValueChange}>
          {options.map(option => <DropdownMenuRadioItem className={styles.option} key={option.value} value={option.value} textValue={option.label} disabled={option.disabled}
            aria-label={option.preview ? option.label : undefined} title={option.preview ? option.label : undefined} style={option.wide ? { gridColumn: '1 / -1' } : undefined}>
            <span className={styles.optionLabel}>{option.preview ?? option.label}</span>
          </DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
}
