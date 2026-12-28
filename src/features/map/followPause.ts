import type { DeviceFix } from '@/platform/deviceLocation'
import { geographicDistance } from './gpxMetrics'

/** Por debajo de esta distancia, en metros, no cuenta como moverse. */
const MOVED = 15

/**
 * Pausa del autocentrado (Angie, 28-12): empieza al mover el mapa a mano y dura hasta que el dispositivo se mueve de verdad. La posición
 * baila aunque esté quieto: solo cuentan dos seguidas cuyos márgenes de error ya no se solapan con el de partida.
 */
export function createFollowPause() {
  let from: DeviceFix | null = null, away = false
  return {
    start(fix: DeviceFix | null) { from = fix; away = false },
    end() { from = null; away = false },
    /** `true` si la pausa sigue con esta posición nueva. */
    holds(fix: DeviceFix) {
      if (!from) return false
      if (fix === from) return true
      if (geographicDistance(from, fix) <= Math.max(MOVED, from.accuracy + fix.accuracy)) {
        away = false
        // Una lectura más precisa del mismo sitio deja notar antes el movimiento.
        if (fix.accuracy < from.accuracy) from = fix
        return true
      }
      if (!away) { away = true; return true }
      from = null; away = false
      return false
    },
  }
}
