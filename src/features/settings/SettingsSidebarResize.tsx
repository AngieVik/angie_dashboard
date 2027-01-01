import { useRef } from 'react'
import type { RefObject } from 'react'
import styles from '@/components/ui/resizable/resizable.module.css'

const MIN = 120, MAX = 360

/** Separador entre el menú y el contenido de Configuración (Angie, 17-12): el separador común de la app, arrastrable y con flechas. */
export function SettingsSidebarResize({ width, onChange, container, controls }: { width: number; onChange: (width: number) => void; container: RefObject<HTMLDivElement | null>; controls: string }) {
  const gesture = useRef<{ id: number; x: number; width: number } | null>(null)
  // Menú entre 120 y 360 px, sin dejar el contenido por debajo del 40 % de la ventana.
  const clamp = (next: number) => Math.round(Math.max(MIN, Math.min(MAX, (container.current?.clientWidth ?? 744) * 0.6, next)))
  const end = () => { gesture.current = null }
  // Interrupted: back to the width it had.
  const cancel = () => { if (gesture.current) onChange(gesture.current.width); end() }
  return <button type="button" role="separator" aria-orientation="vertical" aria-label="Cambiar ancho del menú" title="Cambiar ancho del menú"
    aria-controls={controls} aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={width} aria-valuetext={`${width} px`}
    className={`${styles.handle} settings-sidebar-resize`}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return
      event.preventDefault(); event.stopPropagation()
      gesture.current = { id: event.pointerId, x: event.clientX, width }
      event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event => {
      const current = gesture.current
      if (!current || current.id !== event.pointerId) return
      event.preventDefault(); event.stopPropagation()
      onChange(clamp(current.width + event.clientX - current.x))
    }}
    onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onClick={event => { event.preventDefault(); event.stopPropagation() }}
    onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault(); event.stopPropagation()
      const step = event.shiftKey ? 40 : 8
      onChange(event.key === 'Home' ? MIN : event.key === 'End' ? clamp(MAX) : clamp(width + (event.key === 'ArrowLeft' ? -step : step)))
    }} />
}
