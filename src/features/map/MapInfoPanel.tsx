import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Opacity as OpacityIcon, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import legendStyles from './MapLegend.module.css'
import styles from './MapInfoPanel.module.css'

/** Position inside `host` (the module frame); `top` is where its content starts, below the module header. */
export interface InfoPlace { host: HTMLElement; top: number; x: number; y: number }

const MARGIN = 8

/**
 * Small window with the info of a map or theme. It only closes from its X, can be dragged by its header
 * inside the module, and its background opacity is set from the header like the themes' opacity.
 */
export function MapInfoPanel({ place, onMove, title, onClose, children }: {
  place: InfoPlace; onMove: (place: InfoPlace) => void; title: string; onClose: () => void; children: ReactNode
}) {
  const [background, setBackground] = useState(100)
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; dx: number; dy: number; from: typeof place } | null>(null)
  // Keeps the whole window inside the module.
  function clamp(x: number, y: number) {
    const width = panel.current?.offsetWidth ?? 0, height = panel.current?.offsetHeight ?? 0
    return {
      x: Math.max(MARGIN, Math.min(x, place.host.clientWidth - width - MARGIN)),
      y: Math.max(place.top + MARGIN, Math.min(y, place.host.clientHeight - height - MARGIN)),
    }
  }
  // Back inside when it opens, grows or the module shrinks.
  useLayoutEffect(() => {
    const element = panel.current
    if (!element) return
    const fit = () => {
      const width = element.offsetWidth, height = element.offsetHeight, { host, top, x, y } = place
      const next = { x: Math.max(MARGIN, Math.min(x, host.clientWidth - width - MARGIN)), y: Math.max(top + MARGIN, Math.min(y, host.clientHeight - height - MARGIN)) }
      if (next.x !== x || next.y !== y) onMove({ ...place, ...next })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element); observer.observe(place.host)
    return () => observer.disconnect()
  }, [place, onMove])
  function start(event: PointerEvent<HTMLDivElement>) {
    // Only the header itself: events from its opacity popover (portalled elsewhere) also bubble here through React.
    const target = event.target as Element
    if (event.button !== 0 || !event.currentTarget.contains(target) || target.closest('button')) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const shown = clamp(place.x, place.y)
    drag.current = { pointer: event.pointerId, dx: event.clientX - shown.x, dy: event.clientY - shown.y, from: place }
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (current?.pointer !== event.pointerId) return
    onMove({ ...place, ...clamp(event.clientX - current.dx, event.clientY - current.dy) })
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null
  }
  // Interrupted: back to where it was.
  function cancel(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (current?.pointer === event.pointerId) { onMove({ ...place, x: current.from.x, y: current.from.y }); drag.current = null }
  }
  const style = { '--info-x': `${place.x}px`, '--info-y': `${place.y}px`, '--info-background': `${background}%` } as CSSProperties
  return createPortal(<div ref={panel} className={styles.base} style={style} role="dialog" aria-label={title}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation() }}>
    <div className={styles.header} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel}>
      <strong className={styles.title} title={title}>{title}</strong>
      <Popover>
        <PopoverTrigger asChild><Button aria-label="Abrir deslizador: Opacidad del fondo de la ventana" title="Opacidad del fondo"><OpacityIcon aria-hidden="true" /></Button></PopoverTrigger>
        <PopoverContent compact translucent hideWhenDetached side="left" aria-label="Opacidad del fondo de la ventana" style={{ '--overlay-opacity': background + '%' } as CSSProperties}>
          <Slider label="Opacidad del fondo de la ventana" min={0} max={100} step={1} value={background} valueText={background + ' %'} onValueChange={setBackground} />
          <PointerFeedback value={background} text={background + ' %'} />
        </PopoverContent>
      </Popover>
      <Button aria-label="Cerrar información" title="Cerrar" onClick={onClose}><X aria-hidden="true" /></Button>
    </div>
    <div className={`${styles.body} ${legendStyles.base}`} tabIndex={0} role="region" aria-label={'Contenido: ' + title}>{children}</div>
  </div>, place.host)
}
