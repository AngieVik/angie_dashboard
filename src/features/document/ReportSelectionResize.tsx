import { useCallback, useEffect, useRef } from 'react'
import type { PointerEvent, RefObject } from 'react'
import { useViewportInteraction } from '@/layout/ViewportContext'
import styles from '@/components/ui/resizable/resizable.module.css'

const MIN_WIDTH = 25
const MAX_WIDTH = 75

export function ReportSelectionResize({ value, onChange, container, controls, disabled, label = 'Cambiar ancho del contenido del informe', className = '', keep, pixels = false }: {
  value: number; onChange: (value: number) => void; container: RefObject<HTMLDivElement | null>; controls: string; disabled: boolean; className?: string; label?: string
  /** Pixels the side after the separator keeps at least; without it that side keeps 25 %. */
  keep?: number
  /** `value` is the width in unzoomed pixels of the side after the separator, which keeps it when the container resizes. */
  pixels?: boolean
}) {
  // Module zoom of the container: pixel widths are stored unzoomed.
  function zoom() {
    const node = container.current
    return node ? parseFloat(getComputedStyle(node).getPropertyValue('--module-zoom')) || 1 : 1
  }
  function pixelLimits() {
    const width = (container.current?.offsetWidth ?? 0) / zoom()
    return { min: keep ?? 0, max: Math.max(keep ?? 0, Math.floor(width * MAX_WIDTH / 100)) }
  }
  function clamp(next: number) {
    if (pixels) { const { min, max } = pixelLimits(); return Math.round(Math.max(min, Math.min(max, next))) }
    const width = container.current?.getBoundingClientRect().width
    const max = keep && width ? Math.max(MIN_WIDTH, 100 - keep / width * 100) : MAX_WIDTH
    return Math.max(MIN_WIDTH, Math.min(max, next))
  }
  const { blocked, blockedRef } = useViewportInteraction()
  const gesture = useRef<{ id: number; node: HTMLButtonElement; x: number; width: number; value: number } | null>(null)
  const cancel = useCallback(() => {
    const current = gesture.current
    gesture.current = null
    if (!current) return
    onChange(current.value)
    if (current.node.hasPointerCapture(current.id)) current.node.releasePointerCapture(current.id)
  }, [onChange])
  useEffect(() => { if (disabled || blocked) cancel() }, [disabled, blocked, cancel])
  useEffect(() => {
    function interrupt(event: globalThis.PointerEvent) {
      if (gesture.current && gesture.current.id !== event.pointerId) cancel()
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || !gesture.current) return
      event.preventDefault(); event.stopPropagation(); cancel()
    }
    window.addEventListener('pointerdown', interrupt, true)
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('pointerdown', interrupt, true)
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      const current = gesture.current
      gesture.current = null
      if (current?.node.hasPointerCapture(current.id)) current.node.releasePointerCapture(current.id)
    }
  }, [cancel])
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (!current || current.id !== event.pointerId) return
    event.preventDefault(); event.stopPropagation()
    if (disabled || blockedRef.current) { cancel(); return }
    gesture.current = null
    if (current.node.hasPointerCapture(current.id)) current.node.releasePointerCapture(current.id)
  }
  return <button type="button" role="separator" aria-orientation="vertical" aria-label={label} title={label}
    aria-controls={controls} aria-valuemin={pixels ? keep ?? 0 : MIN_WIDTH} aria-valuemax={pixels ? undefined : MAX_WIDTH} aria-valuenow={Math.round(value)}
    aria-valuetext={`${Math.round(value)} ${pixels ? 'px' : '%'}`} disabled={disabled || blocked} aria-disabled={disabled || blocked}
    className={`${styles.handle} ${className}`} onPointerDown={event => {
      const rect = container.current?.getBoundingClientRect()
      if (disabled || blockedRef.current || !event.isPrimary || event.button !== 0 || !rect?.width) return
      event.preventDefault(); event.stopPropagation()
      // In pixel mode `width` holds screen pixels per stored pixel instead.
      gesture.current = { id: event.pointerId, node: event.currentTarget, x: event.clientX,
        width: pixels ? rect.width / container.current!.offsetWidth * zoom() : rect.width, value }
      event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId)
    }} onPointerMove={event => {
      const current = gesture.current
      if (!current || current.id !== event.pointerId) return
      event.preventDefault(); event.stopPropagation()
      if (disabled || blockedRef.current) { cancel(); return }
      // Both the pointer delta and the container rect include the desktop's scale.
      onChange(clamp(pixels ? current.value - (event.clientX - current.x) / current.width
        : current.value + (event.clientX - current.x) / current.width * 100))
    }} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onClick={event => { event.preventDefault(); event.stopPropagation() }} onKeyDown={event => {
      if (disabled || blockedRef.current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault(); event.stopPropagation()
      if (pixels) {
        // Arrows move the separator: left widens the side after it.
        const step = event.shiftKey ? 40 : 8, { min, max } = pixelLimits()
        onChange(event.key === 'Home' ? max : event.key === 'End' ? min : clamp(value + (event.key === 'ArrowLeft' ? step : -step)))
        return
      }
      const step = event.shiftKey ? 10 : 2
      onChange(event.key === 'Home' ? MIN_WIDTH : event.key === 'End' ? clamp(100) : clamp(value + (event.key === 'ArrowLeft' ? -step : step)))
    }} />
}
