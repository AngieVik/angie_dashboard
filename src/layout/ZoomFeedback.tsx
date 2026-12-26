import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import styles from './zoomFeedback.module.css'

/** Gap between the fingers and the percentage, which goes above them (Angie, 25-12: next to the pointer the hand covered it). */
const FINGER_GAP = 72

/** A percentage next to the pointer for 0.9 s each time `value` changes (desktop zoom, opacity sliders). */
export function PointerFeedback({ value, text }: { value: number; text: string }) {
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const previous = useRef(value)
  const [shown, setShown] = useState<{ x: number; y: number; touch?: boolean } | null>(null)
  useEffect(() => {
    const touches = fingers.current
    const track = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY }
      if (event.pointerType === 'touch') touches.set(event.pointerId, pointer.current); else touches.clear()
    }
    const lift = (event: PointerEvent) => { touches.delete(event.pointerId) }
    window.addEventListener('pointerdown', track, { capture: true, passive: true })
    window.addEventListener('pointermove', track, { capture: true, passive: true })
    window.addEventListener('pointerup', lift, true)
    window.addEventListener('pointercancel', lift, true)
    return () => {
      window.removeEventListener('pointerdown', track, true); window.removeEventListener('pointermove', track, true)
      window.removeEventListener('pointerup', lift, true); window.removeEventListener('pointercancel', lift, true)
    }
  }, [])
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    const touches = [...fingers.current.values()]
    // Above the highest finger, or under the lowest one when there is no room.
    if (touches.length) {
      const top = Math.min(...touches.map(p => p.y)) - FINGER_GAP, x = touches.reduce((sum, p) => sum + p.x, 0) / touches.length
      setShown({ x: Math.max(32, Math.min(window.innerWidth - 32, x)), y: top >= 0 ? top : Math.max(...touches.map(p => p.y)) + FINGER_GAP, touch: true })
    } else setShown(pointer.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 })
    const timer = window.setTimeout(() => setShown(null), 900)
    return () => window.clearTimeout(timer)
  }, [value])
  if (!shown) return null
  // Portalled to the body: inside a popover a transformed ancestor would move the fixed label.
  return createPortal(<output className={`${styles.base} technical-data`} data-touch={shown.touch} aria-live="polite"
    style={{ '--zoom-feedback-x': shown.x + 'px', '--zoom-feedback-y': shown.y + 'px' } as CSSProperties}>{text}</output>, document.body)
}

// Desktop zoom percentage next to the pointer while it changes (Ctrl + wheel, pinch, slider).
export function ZoomFeedback({ scale }: { scale: number }) {
  return <PointerFeedback value={scale} text={Math.round(scale * 100) + ' %'} />
}
