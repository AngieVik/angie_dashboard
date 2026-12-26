import { mergeItems } from '../../platform/files/dashboardData'
import type { TimerRecord } from './timerTypes'

/**
 * Junta los temporizadores de esta pestaña (`mine`) con los guardados (`stored`) a partir de lo último común (`base`).
 * Llegar a cero no es un cambio de nadie: cada pestaña lo calcula sola. Si en la otra ya se silenció, se puso a cero o
 * se cerró, eso manda, y una pestaña en segundo plano no vuelve a encender la alarma.
 */
export function mergeTimers(base: readonly TimerRecord[], mine: readonly TimerRecord[], stored: readonly TimerRecord[]): TimerRecord[] {
  const bases = new Map(base.map(timer => [timer.id, timer])), finished = new Map<string, TimerRecord>()
  const withoutFinish = (timers: readonly TimerRecord[]) => timers.map(timer => {
    const common = bases.get(timer.id)
    if (common?.status !== 'running' || !timer.alertActive) return timer
    finished.set(timer.id, timer)
    return { ...common, note: timer.note }
  })
  return mergeItems(base, withoutFinish(mine), withoutFinish(stored)).map(timer => {
    const end = finished.get(timer.id)
    return end && timer.status === 'running' && timer.startedAt === bases.get(timer.id)?.startedAt ? { ...end, note: timer.note } : timer
  })
}
