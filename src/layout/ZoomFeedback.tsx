import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import styles from './zoomFeedback.module.css'

/** A percentage next to the pointer for 0.9 s each time `value` changes (desktop zoom, opacity sliders). */
export function PointerFeedback({ value, text }: { value: number; text: string }) {
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const previous = useRef(value)
  const [shown, setShown] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const track = (event: PointerEvent) => { pointer.current = { x: event.clientX, y: event.clientY } }
    document.addEventListener('pointermove', track, { capture: true, passive: true })
    return () => document.removeEventListener('pointermove', track, true)
  }, [])
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    setShown(pointer.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 })
    const timer = window.setTimeout(() => setShown(null), 900)
    return () => window.clearTimeout(timer)
  }, [value])
  if (!shown) return null
  // Portalled to the body: inside a popover a transformed ancestor would move the fixed label.
  return createPortal(<output className={`${styles.base} technical-data`} aria-live="polite"
    style={{ '--zoom-feedback-x': shown.x + 'px', '--zoom-feedback-y': shown.y + 'px' } as CSSProperties}>{text}</output>, document.body)
}

// Desktop zoom percentage next to the pointer while it changes (Ctrl + wheel, pinch, slider).
export function ZoomFeedback({ scale }: { scale: number }) {
  return <PointerFeedback value={scale} text={Math.round(scale * 100) + ' %'} />
}
