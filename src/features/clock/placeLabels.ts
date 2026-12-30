import { timeZoneCity } from '@/platform/timeZones'

// Saved without a name, the location keeps the coordinates as written: degrees, UTM, MGRS or a Plus Code.
const isPlaceName = (name: string) => /\p{L}{2}/u.test(name) && !/\d{4}|\+/.test(name)

/**
 * The place beside the hour, from longest to shortest: «Santa Cruz de Tenerife», «Santa Cruz», «S».
 * It is the name in Configuración › Ubicación; without one (nothing saved, or coordinates only), the city of the time zone.
 */
export function placeLabels(location: { name: string; timeZone: string } | null, timeZone: string) {
  const name = location?.name.trim() ?? ''
  const place = isPlaceName(name) ? name.split(',')[0]?.trim() || name : timeZoneCity(timeZone)
  const [base = place] = place.split(/\s+(?:de |del |d'|[/(-])/i)
  return [...new Set([place, base, Array.from(place)[0] ?? place])]
}
