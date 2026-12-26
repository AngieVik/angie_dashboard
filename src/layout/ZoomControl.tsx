import { useEffect, useId, useRef, useState } from 'react'
import { GitCommitHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import styles from './zoomControl.module.css'
import controlStyles from './controlButton.module.css'
import { VIEWPORT_ZOOM_MAX, VIEWPORT_ZOOM_MIN, ZOOM_STEP_DEFAULT } from './viewportMath'
import { useSettings } from '@/features/settings/useSettings'

export function ZoomControl({ scale, onChange, label, disabled = false, showValue = true, valueButton = false, min = VIEWPORT_ZOOM_MIN, max = VIEWPORT_ZOOM_MAX, logarithmic = false, side = 'bottom' }: {
  scale: number; onChange: (scale: number) => void; label: string; disabled?: boolean
  /** Where the slider opens (Configuración: to the right of the button). */
  side?: 'bottom' | 'right'
  /** The button itself shows the percentage (no text field); pressing it opens the slider (Pizarra canvas). */
  valueButton?: boolean
  /** Zoom limits, as factors (the desktop's by default; the Pizarra canvas reaches 1600 %). */
  min?: number; max?: number
  /** For a wide range: every stretch of the slider multiplies the zoom by the same, so the low values are not squeezed. */
  logarithmic?: boolean
  /** false leaves only the button that opens the slider (app header). */
  showValue?: boolean
}) {
  const inputId = useId()
  const { settings } = useSettings()
  const step = settings.zoomStep
  const percent = Math.round(scale * 100)
  const [draft, setDraft] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const sliderPointer = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const replaceInput = useRef(true)
  useEffect(() => {
    const node = input.current
    if (!node) return
    function prepare(event: InputEvent) {
      if (!replaceInput.current) return
      replaceInput.current = false
      if (event.inputType.startsWith('insert')) node!.value = ''
    }
    node.addEventListener('beforeinput', prepare)
    return () => node.removeEventListener('beforeinput', prepare)
  }, [])
  useEffect(() => {
    if (!open) return
    function check() {
      const node = trigger.current, rect = node?.getBoundingClientRect()
      const clip = node?.closest('[data-slot="module-controls"],[data-slot="app-header"]')?.getBoundingClientRect()
      if (disabled || !rect || rect.right <= 0 || rect.bottom <= 0 || rect.left >= window.innerWidth || rect.top >= window.innerHeight ||
        (clip && (rect.right <= clip.left || rect.left >= clip.right || rect.bottom <= clip.top || rect.top >= clip.bottom))) setOpen(false)
    }
    let frame: number
    function track() { check(); frame = requestAnimationFrame(track) }
    frame = requestAnimationFrame(track)
    document.addEventListener('scroll', check, true)
    window.addEventListener('resize', check)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('scroll', check, true); window.removeEventListener('resize', check) }
  }, [open, disabled, scale])
  function commit() {
    if (draft !== null && draft.trim() && Number.isFinite(Number(draft))) {
      onChange(Math.min(max, Math.max(min, Number(draft) / 100)))
    }
    setDraft(null)
    replaceInput.current = true
  }
  const percentage = <>
    <Input ref={input} id={inputId} data-slot="zoom-input" className={styles.input} type="number" inputMode="decimal" aria-label={label} min={min * 100} max={max * 100} step={1}
      disabled={disabled} value={draft ?? percent}
      onFocus={() => { replaceInput.current = true }} onPointerDown={() => { replaceInput.current = true }}
      onChange={event => { replaceInput.current = false; setDraft(event.target.value) }} onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          const value = draft !== null && draft.trim() && Number.isFinite(Number(draft)) ? Number(draft) : percent
          const next = value + (event.key === 'ArrowUp' ? step : -step)
          setDraft(null); replaceInput.current = true
          onChange(Math.min(max, Math.max(min, next / 100)))
        }
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape') { event.preventDefault(); setDraft(null); replaceInput.current = true }
      }} /><span aria-hidden="true">%</span>
  </>
  return <div data-slot="zoom-control" className={`${styles.base} technical-data`}>
    {showValue && !valueButton && percentage}
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{valueButton
        ? <Button ref={trigger} variant="icon" className={styles.valueButton} disabled={disabled} title={label}
          aria-label={`Abrir deslizador: ${label}, ${percent} %`}>{percent}%</Button>
        : <Button ref={trigger} className={controlStyles.base} disabled={disabled}
          aria-label={`Abrir deslizador: ${label}`}><GitCommitHorizontal aria-hidden="true" /></Button>}</PopoverTrigger>
      <PopoverContent compact side={side} aria-label={label}
        onPointerDownCapture={() => { sliderPointer.current = true }}
        onPointerUpCapture={() => { sliderPointer.current = false }}
        onPointerCancelCapture={() => { sliderPointer.current = false }}
        onKeyDownCapture={() => { sliderPointer.current = false }} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus() }}>
        <Slider label={label} value={percent} min={min * 100} max={max * 100} step={step} stepOrigin={100} midpoint={100} logarithmic={logarithmic} disabled={disabled} onValueChange={value => {
          const nearest = Math.round(value / 10) * 10
          const percent = step === ZOOM_STEP_DEFAULT && sliderPointer.current && Math.abs(value - nearest) <= 2 ? nearest : value
          setDraft(null); onChange(percent / 100)
        }} />
      </PopoverContent>
    </Popover>
  </div>
}
