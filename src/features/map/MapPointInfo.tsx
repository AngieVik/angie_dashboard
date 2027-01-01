import { useEffect, useState } from 'react'
import type { MapPoint } from './mapPointData'
import { withTimeout } from './terrainElevation'

const ACCESS: Record<string, string> = { yes: 'Público', public: 'Público', permissive: 'Permitido', customers: 'Clientes', private: 'Privado', no: 'No accesible' }
const YES_NO: Record<string, string> = { yes: 'Sí', no: 'No' }
const hours = (value?: string) => value === '24/7' ? '24 h' : value

/** Fields shown in the card next to an AED or a hospital, read from its OpenStreetMap tags. */
function fields(source: string, tags: Record<string, string>): [string, string | undefined][] {
  const phone = tags.phone ?? tags['contact:phone'] ?? tags['emergency:phone']
  if (source === 'aed') return [
    ['DEA', tags['defibrillator:location'] ?? tags.description ?? tags.name ?? 'Desfibrilador'],
    ['Acceso', ACCESS[tags.access ?? ''] ?? tags.access],
    ['Horario', hours(tags.opening_hours)],
    ['Interior', YES_NO[tags.indoor ?? ''] ?? tags.indoor],
    ['Responsable', tags.operator],
    ['Teléfono', phone],
  ]
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ')
  return [
    ['Hospital', tags.name ?? 'Hospital'],
    ['Urgencias', YES_NO[tags.emergency ?? ''] ?? tags.emergency],
    ['Teléfono', phone],
    ['Dirección', [street, tags['addr:city']].filter(Boolean).join(', ') || undefined],
    ['Gestión', tags.operator],
  ]
}

// The AED file may carry only the position: the rest of the tags come from OpenStreetMap on selection.
const DETAIL_TAGS = ['defibrillator:location', 'access', 'opening_hours', 'indoor']

export function MapPointInfo({ source, point }: { source: string; point: MapPoint }) {
  const [detail, setDetail] = useState<{ key: string; tags?: Record<string, string>; failed?: boolean } | null>(null)
  const needsDetail = source === 'aed' && point.osmId !== undefined && !DETAIL_TAGS.some(tag => point.tags[tag])
  useEffect(() => {
    if (!needsDetail) return
    const controller = new AbortController()
    withTimeout(controller.signal, 12000, async signal => {
      const response = await fetch(`https://api.openstreetmap.org/api/0.6/node/${point.osmId}.json`, { signal })
      if (!response.ok) throw new Error(String(response.status))
      return response.json() as Promise<{ elements?: { tags?: Record<string, string> }[] }>
    })
      .then(data => setDetail({ key: point.key, tags: data.elements?.[0]?.tags ?? {} }), () => { if (!controller.signal.aborted) setDetail({ key: point.key, failed: true }) })
    return () => controller.abort()
  }, [needsDetail, point.key, point.osmId])
  const current = detail?.key === point.key ? detail : null
  const tags = { ...point.tags, ...current?.tags }
  return <>
    {fields(source, tags).map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    {needsDetail && !current && <div><dt>Detalle</dt><dd>Cargando…</dd></div>}
    {current?.failed && <div><dt>Detalle</dt><dd>No disponible sin conexión</dd></div>}
  </>
}
