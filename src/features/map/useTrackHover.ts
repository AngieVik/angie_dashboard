import { useEffect } from 'react'
import type { RefObject } from 'react'
import L from 'leaflet'
import { hovers } from '@/platform/touchInput'
import type { LoadedGpx } from './gpx'
import { longitudeShift } from './longitudeGeometry'
import { trackPointNear, worldPoint } from './trackHover'

/** A qué distancia del track (px) un clic elige su punto. */
export const TRACK_REACH = 14
const DOT = 12
const OUTSIDE = '.leaflet-control,.leaflet-interactive,.map-marker,.map-poi,.map-selection-pin,input,textarea,select,button,a,form'

/** Un punto sobre el track, donde quedaría la selección, mientras el ratón está a su alcance (Angie, 1-1). Se pinta directamente en su capa, sin volver a componer el módulo. */
export function useTrackHover({ mapRef, canvasRef, filesRef, active }: {
  mapRef: RefObject<L.Map | null>; canvasRef: RefObject<HTMLElement | null>; filesRef: RefObject<readonly LoadedGpx[]>; active: boolean
}) {
  useEffect(() => {
    const canvas = canvasRef.current
    if (!active || !canvas) return
    let frame = 0, dot: L.Marker | null = null, last: PointerEvent | null = null
    const clear = () => { cancelAnimationFrame(frame); frame = 0; dot?.remove(); dot = null }
    function draw() {
      frame = 0
      const map = mapRef.current, event = last
      if (!map || !event) return
      const files = filesRef.current.filter(file => file.visible), center = map.getCenter().lng
      const at = map.mouseEventToLatLng(event), scale = map.getZoomScale(map.getZoom(), 0)
      const near = files.length ? trackPointNear(files.map(({ data }) => ({ data, shift: data.bounds ? longitudeShift(data.bounds[0][1], data.bounds[1][1], center) : 0 })),
        worldPoint(at.lat, at.lng), TRACK_REACH / scale) : null
      if (!near) { clear(); return }
      const point = map.unproject([near.x, near.y], 0)
      if (!dot) dot = L.marker(point, { icon: L.divIcon({ className: 'map-track-point', iconSize: [DOT, DOT] }), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(map)
      else dot.setLatLng(point)
      dot.getElement()?.style.setProperty('--track-color', files[near.file]!.color)
    }
    const move = (event: PointerEvent) => {
      if (!hovers(event) || event.buttons || (event.target as Element).closest(OUTSIDE)) { clear(); return }
      last = event
      if (!frame) frame = requestAnimationFrame(draw)
    }
    canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerdown', clear)
    canvas.addEventListener('pointerleave', clear); canvas.addEventListener('wheel', clear, { passive: true })
    return () => {
      canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerdown', clear)
      canvas.removeEventListener('pointerleave', clear); canvas.removeEventListener('wheel', clear); clear()
    }
  }, [mapRef, canvasRef, filesRef, active])
}
