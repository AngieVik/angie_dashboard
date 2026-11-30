import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import styles from './zoomFeedback.module.css'

// Desktop zoom percentage next to the pointer while it changes (Ctrl + wheel, pinch, slider).
export function ZoomFeedback({ scale }: { scale: number }) {
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const previous = useRef(scale)
  const [shown, setShown] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const track = (event: PointerEvent) => { pointer.current = { x: event.clientX, y: event.clientY } }
    document.addEventListener('pointermove', track, { capture: true, passive: true })
    return () => document.removeEventListener('pointermove', track, true)
  }, [])
  useEffect(() => {
    if (previous.current === scale) return
    previous.current = scale
    setShown(pointer.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 })
    const timer = window.setTimeout(() => setShown(null), 900)
    return () => window.clearTimeout(timer)
  }, [scale])
  if (!shown) return null
  return <output className={`${styles.base} technical-data`} aria-live="polite"
    style={{ '--zoom-feedback-x': shown.x + 'px', '--zoom-feedback-y': shown.y + 'px' } as CSSProperties}>{Math.round(scale * 100)} %</output>
}
