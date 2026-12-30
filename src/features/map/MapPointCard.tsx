import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import type * as L from 'leaflet'

/** What the card keeps clear of, in px of the map. */
export interface CardBox { left: number; right: number; top: number; bottom: number }

/** Distance (px) from the card to the edge of the map. */
const EDGE = 8

/**
 * Card with the data of what is chosen on the map (Mapa and Plano): to its right, or to its left when it does not fit,
 * or else below or above. It moves with the map, stays inside it and hides while `locate` gives nothing in view.
 */
export function MapPointCard({ mapRef, locate, label, children }: {
  mapRef: RefObject<L.Map | null>
  locate: (map: L.Map) => CardBox | null
  label: string
  children: ReactNode
}) {
  const card = useRef<HTMLDListElement>(null)
  useLayoutEffect(() => {
    const map = mapRef.current, node = card.current
    if (!map || !node) return
    let frame = 0
    const place = () => {
      const box = locate(map), size = map.getSize()
      const inView = box && box.right >= 0 && box.bottom >= 0 && box.left <= size.x && box.top <= size.y
      node.style.visibility = inView ? '' : 'hidden'
      if (!inView) return
      const width = node.offsetWidth, height = node.offsetHeight
      let x = box.right, y = box.top
      if (x + width > size.x - EDGE) {
        x = box.left - width
        if (x < EDGE) { x = box.left; y = box.bottom + height <= size.y - EDGE ? box.bottom : box.top - height }
      }
      const within = (value: number, room: number) => Math.round(Math.max(EDGE, Math.min(room - EDGE, value)))
      node.style.transform = `translate(${within(x, size.x - width)}px, ${within(y, size.y - height)}px)`
    }
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place) }
    place()
    map.on('move zoom resize', place)
    const resized = new ResizeObserver(place)
    resized.observe(node)
    // Pins of the Plano move, turn and change size on their own while they are dragged.
    const changed = new MutationObserver(later), markers = map.getPane('markerPane')
    if (markers) changed.observe(markers, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'data-selected', 'data-enabled'] })
    return () => { cancelAnimationFrame(frame); map.off('move zoom resize', place); resized.disconnect(); changed.disconnect() }
  }, [mapRef, locate])
  return <dl ref={card} className="map-point-card" aria-label={label}>{children}</dl>
}
