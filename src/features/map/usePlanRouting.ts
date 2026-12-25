import { useEffect, useRef, useState } from 'react'
import type { GpxPoint } from './gpx'
import type { TrackPlan } from './gpxPlan'
import { applyRoutedLeg, pendingLegs } from './routePlan'
import { RoutingError, routingMessage } from './routingProvider'
import type { RoutingProvider } from './routingProvider'

/** Espera tras el último cambio antes de pedir rutas: arrastrar un punto no gasta una petición por cada movimiento. */
const SETTLE_MS = 500

/**
 * Editar un track enrutado (paso 7d, 25-12): mover, insertar o borrar un punto deja sus tramos «pendiente»; este hook pide
 * la ruta de cada uno y la pone con `patch` (sin paso de deshacer). Las rutas ya pedidas se guardan en una caché mientras
 * dura la edición, así deshacer y rehacer no repiten peticiones. Un tramo que falla queda recto y pendiente, con su motivo;
 * `retry` lo vuelve a intentar. Al guardar, los pendientes se guardan así y se piden de nuevo en la siguiente edición.
 */
export function usePlanRouting({ plan, active, router, patch }: {
  plan: TrackPlan | null
  active: boolean
  router: RoutingProvider
  patch: (update: (plan: TrackPlan) => TrackPlan) => void
}) {
  const cache = useRef(new Map<string, GpxPoint[]>())
  const inFlight = useRef(new Map<string, AbortController>())
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(new Map())
  const latestPatch = useRef(patch)
  useEffect(() => { latestPatch.current = patch })
  const pending = active && plan ? pendingLegs(plan) : []
  const waiting = pending.filter(item => !failed.has(item.key))

  useEffect(() => {
    if (!active || !plan) return
    const jobs = pendingLegs(plan).filter(item => !failed.has(item.key) && !inFlight.current.has(item.key))
    if (!jobs.length) return
    const timer = setTimeout(() => {
      for (const job of jobs) {
        const hit = cache.current.get(job.key)
        if (hit) { latestPatch.current(current => applyRoutedLeg(current, job.key, hit)); continue }
        if (inFlight.current.has(job.key)) continue
        const controller = new AbortController()
        inFlight.current.set(job.key, controller)
        router.route([job.from, job.to], job.profile, controller.signal).then(result => {
          const inner = result.points.slice((result.wayPoints[0] ?? 0) + 1, result.wayPoints[1] ?? result.points.length - 1)
          cache.current.set(job.key, inner)
          latestPatch.current(current => applyRoutedLeg(current, job.key, inner))
        }, (error: unknown) => {
          if (controller.signal.aborted) return
          const reason = error instanceof RoutingError ? error.reason : 'servicio'
          setFailed(current => new Map(current).set(job.key, routingMessage(reason)))
        }).finally(() => { if (inFlight.current.get(job.key) === controller) inFlight.current.delete(job.key) })
      }
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [active, plan, failed, router])

  // Leaving the editor cancels what is still on its way; the cache and the failures are only for one edition.
  useEffect(() => {
    if (!active) return
    const requests = inFlight.current, routes = cache.current
    return () => { requests.forEach(controller => controller.abort()); requests.clear(); routes.clear() }
  }, [active])
  if (!active && failed.size) setFailed(new Map())

  return {
    /** Tramos que esperan su ruta. */
    routing: waiting.length,
    /** Un aviso por tramo que no se pudo enrutar (sigue recto). */
    problems: pending.filter(item => failed.has(item.key)).map(item => `Tramo ${item.index + 1} recto: ${failed.get(item.key)}`),
    retry: () => setFailed(new Map()),
  }
}
