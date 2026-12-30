import { useCallback } from 'react'
import type * as L from 'leaflet'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DocumentElement } from '../../domain/document/types'
import { MapPointCard, type CardBox } from '../map/MapPointCard'
import { useMapSurface } from '../map/MapSurfaceContext'

/** Distance (px) from what the pin draws (icon, name, frame and handle) to the card. */
const GAP = 6

/** Card of the pin chosen in the Plano. */
export function PlanPinCard({ element, coordinates, disabled, onCopy }: { element: DocumentElement; coordinates: string; disabled: boolean; onCopy: () => void }) {
  const { mapRef } = useMapSurface(), id = element.id
  // Measured on screen, since the pin changes size and turns; then back to the map's own px.
  const locate = useCallback((map: L.Map): CardBox | null => {
    const container = map.getContainer(), frame = container.getBoundingClientRect(), ratio = frame.width / container.offsetWidth || 1
    const parts = [...container.querySelectorAll(`[data-element-id="${CSS.escape(id)}"] .plan-pin-content > *`)].map(part => part.getBoundingClientRect()).filter(rect => rect.width)
    if (!parts.length) return null
    return {
      left: (Math.min(...parts.map(rect => rect.left)) - frame.left) / ratio - GAP, right: (Math.max(...parts.map(rect => rect.right)) - frame.left) / ratio + GAP,
      top: (Math.min(...parts.map(rect => rect.top)) - frame.top) / ratio, bottom: (Math.max(...parts.map(rect => rect.bottom)) - frame.top) / ratio + GAP,
    }
  }, [id])
  const state = element.isUnit ? element.operational.status === 'Personalizada' ? element.operational.notes || 'Personalizada' : element.operational.status ?? 'Sin estado' : null
  return <MapPointCard mapRef={mapRef} locate={locate} label="Recurso seleccionado">
    <div><dt>{element.isUnit ? 'Dotación' : 'Elemento'}</dt><dd>{element.name}</dd></div>
    <div><dt>Coordenadas</dt><dd>{coordinates}</dd>
      <Button appearance="integrated" aria-label="Copiar coordenadas del recurso" title="Copiar coordenadas" disabled={disabled} onClick={onCopy}><Copy aria-hidden="true" /></Button></div>
    {state && <div><dt>Estado</dt><dd>{state}</dd></div>}
  </MapPointCard>
}
