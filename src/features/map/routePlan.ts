import type { GpxPoint } from './gpx'
import type { PlanControlPoint, PlanLeg, TrackPlan } from './gpxPlan'
import { isRoutingProfile, ORS_MAX_POINTS, RoutingError, routingMessage } from './routingProvider'
import type { RoutingFailure, RoutingProfile, RoutingProvider } from './routingProvider'

/**
 * Enrutar (paso 7, replanteado con Angie el 25-12): nunca automático. Al pulsar «Enrutar» se piden los tramos enrutados que
 * aún no tienen ruta, agrupados por rangos seguidos del mismo perfil y en tandas de hasta 50 puntos (límite del servicio)
 * que comparten el punto de unión; el resultado se une solo en un único track. Un trozo que falla queda recto.
 */

/** Tandas de como mucho `max` puntos; cada una empieza en el último punto de la anterior. */
export function routeBatches(count: number, max = ORS_MAX_POINTS): [number, number][] {
  if (count < 2) return []
  const batches: [number, number][] = []
  for (let start = 0; start < count - 1; start += max - 1) batches.push([start, Math.min(count - 1, start + max - 1)])
  return batches
}

/** Perfil de un rango: «recta» (Puntos de ruta) o uno del enrutador. */
export type RangeProfile = 'recta' | RoutingProfile
/** Rango de puntos (numerados desde 1) con el mismo modo; dos rangos seguidos comparten el punto de unión. */
export interface PlanRange { from: number; to: number; profile: RangeProfile }
const legProfile = (leg: PlanLeg): RangeProfile => leg.mode === 'enrutado' && isRoutingProfile(leg.profile) ? leg.profile : 'recta'

/** Rangos del plan: tramos seguidos con el mismo perfil. Siempre van del punto 1 al último. */
export function planRanges(plan: TrackPlan): PlanRange[] {
  const ranges: PlanRange[] = []
  plan.legs.forEach((leg, index) => {
    const profile = legProfile(leg), last = ranges.at(-1)
    if (last && last.profile === profile) last.to = index + 2
    else ranges.push({ from: index + 1, to: index + 2, profile })
  })
  return ranges
}

const withProfile = (leg: PlanLeg, profile: RangeProfile): PlanLeg => {
  if (legProfile(leg) === profile) return leg
  return profile === 'recta' ? { mode: 'recta', state: 'ok', points: [] } : { mode: 'enrutado', state: 'pendiente', profile, points: [] }
}

/**
 * Cambia el rango `index` a `from`–`to` con `profile`. Lo que el rango deja libre pasa a su vecino; el primero empieza siempre
 * en el punto 1 y el último acaba en el último punto.
 */
export function setPlanRange(plan: TrackPlan, index: number, range: PlanRange): TrackPlan {
  const ranges = planRanges(plan), old = ranges[index], last = plan.controlPoints.length
  if (!old || last < 2) return plan
  let from = Math.round(range.from), to = Math.round(range.to)
  if (index === 0) from = 1
  if (index === ranges.length - 1) to = last
  from = Math.max(1, Math.min(from, last - 1)); to = Math.max(from + 1, Math.min(to, last))
  const before = ranges[index - 1]?.profile, after = ranges[index + 1]?.profile
  const profiles = plan.legs.map(legProfile)
  for (let leg = old.from - 1; leg < old.to - 1; leg++) {
    if (leg < from - 1 && before) profiles[leg] = before
    else if (leg >= to - 1 && after) profiles[leg] = after
  }
  for (let leg = from - 1; leg < to - 1; leg++) profiles[leg] = range.profile
  return { ...plan, legs: plan.legs.map((leg, i) => withProfile(leg, profiles[i]!)) }
}

/** Añade un rango: la segunda mitad del último, con otro perfil (Puntos de ruta si iba enrutado, si no Senderismo). */
export function addPlanRange(plan: TrackPlan): TrackPlan {
  const last = planRanges(plan).at(-1)
  if (!last || last.to - last.from < 2) return plan
  const from = Math.floor((last.from + last.to) / 2)
  return bridgePlanRange(plan, from - 1, last.to - 1, last.profile === 'recta' ? 'foot-hiking' : 'recta')
}

/** Quita el rango `index`: sus tramos pasan al rango de antes (o al de después si es el primero). */
export function removePlanRange(plan: TrackPlan, index: number): TrackPlan {
  const ranges = planRanges(plan), range = ranges[index]
  if (!range || ranges.length < 2) return plan
  const neighbour = (ranges[index - 1] ?? ranges[index + 1])!
  return bridgePlanRange(plan, range.from - 1, range.to - 1, neighbour.profile)
}

/** Puente: del punto `a` al `b` (desde 0, en cualquier orden) pasa a ser un rango con `profile`. */
export function bridgePlanRange(plan: TrackPlan, a: number, b: number, profile: RangeProfile): TrackPlan {
  const from = Math.min(a, b), to = Math.max(a, b)
  if (from === to) return plan
  return { ...plan, legs: plan.legs.map((leg, i) => i >= from && i < to ? withProfile(leg, profile) : leg) }
}

export interface RoutingOutcome {
  /** Pone en un plan las rutas que llegaron (los tramos se buscan por sus puntos: valen aunque el plan haya cambiado). */
  apply: (plan: TrackPlan) => TrackPlan
  /** Un aviso por trozo que quedó recto. */
  problems: string[]
  requests: number
  routed: number
  remaining?: number
}

export interface RoutingProgress { done: number; total: number; /** Segundos de espera por el límite por minuto del servicio. */ waiting?: number }
const wait = (milliseconds: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason as Error); return }
  const stop = () => { clearTimeout(timer); reject(signal!.reason as Error) }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve() }, milliseconds)
  signal?.addEventListener('abort', stop, { once: true })
})

/** Pide la ruta de todos los tramos enrutados que no la tienen, esperando si hace falta por el límite por minuto del servicio. */
export async function routePendingLegs(plan: TrackPlan, router: RoutingProvider, signal?: AbortSignal, onProgress?: (progress: RoutingProgress) => void): Promise<RoutingOutcome> {
  const pending = pendingLegs(plan)
  const runs: PendingLeg[][] = []
  for (const item of pending) {
    const run = runs.at(-1), previous = run?.at(-1)
    if (run && previous && previous.index === item.index - 1 && previous.profile === item.profile) run.push(item)
    else runs.push([item])
  }
  const routes = new Map<string, { points: GpxPoint[]; from?: number; to?: number }>()
  const problems: string[] = []
  const total = runs.reduce((sum, run) => sum + routeBatches(run.length + 1).length, 0)
  let requests = 0, remaining: number | undefined, stop = false
  for (const run of runs) {
    const positions = [run[0]!.from, ...run.map(item => item.to)]
    for (const [start, end] of routeBatches(positions.length)) {
      const first = run[start]!.index + 1, lastPoint = run[end - 1]!.index + 2
      if (stop) { problems.push(`Puntos ${first}–${lastPoint} sin ruta.`); continue }
      const pause = router.pause?.() ?? 0
      if (pause > 0) { onProgress?.({ done: requests, total, waiting: Math.ceil(pause / 1000) }); await wait(pause, signal) }
      onProgress?.({ done: requests, total })
      try {
        requests++
        const result = await router.route(positions.slice(start, end + 1), run[0]!.profile, signal, plan.preference ? { preference: plan.preference } : undefined)
        if (result.remaining !== undefined) remaining = result.remaining
        if (result.wayPoints.length !== end - start + 1) throw new RoutingError('servicio', routingMessage('servicio'))
        for (let k = 0; k < end - start; k++) {
          const item = run[start + k]!, a = result.wayPoints[k]!, b = result.wayPoints[k + 1]!
          routes.set(item.key, { points: result.points.slice(a + 1, b), from: result.points[a]?.elevation, to: result.points[b]?.elevation })
        }
      } catch (error) {
        if (signal?.aborted) throw error
        const reason: RoutingFailure = error instanceof RoutingError ? error.reason : 'servicio'
        const why = reason === 'servicio' ? 'El servicio no ha podido calcularla.' : routingMessage(reason)
        problems.push(`Puntos ${first}–${lastPoint} sin ruta: ${why[0]!.toLowerCase()}${why.slice(1)}`)
        // Sin red, sin cuota o con la clave mal, las demás tandas fallarían igual: no se gastan más peticiones.
        if (reason === 'sinRed' || reason === 'cuota' || reason === 'claveInvalida' || reason === 'sinClave') stop = true
      }
    }
  }
  return {
    apply: current => [...routes].reduce((next, [key, route]) => applyRoutedLeg(next, key, route.points, route.from, route.to), current),
    problems, requests, routed: routes.size, ...(remaining !== undefined ? { remaining } : {}),
  }
}

/** Tramo enrutado que espera su ruta, con la clave que lo identifica aunque cambien los índices. */
export interface PendingLeg { key: string; index: number; from: PlanControlPoint; to: PlanControlPoint; profile: RoutingProfile }
const legKey = (profile: string, from: PlanControlPoint, to: PlanControlPoint) => `${profile}|${from.latitude},${from.longitude}|${to.latitude},${to.longitude}`

/** Tramos «enrutado» sin ruta (pendiente o error) con un perfil conocido: al mover o insertar un punto, sus tramos quedan así. */
export function pendingLegs(plan: TrackPlan): PendingLeg[] {
  return plan.legs.flatMap((leg, index) => {
    const from = plan.controlPoints[index], to = plan.controlPoints[index + 1], profile = leg.profile
    if (leg.mode !== 'enrutado' || leg.state === 'ok' || !from || !to || !isRoutingProfile(profile)) return []
    return [{ key: legKey(profile, from, to), index, from, to, profile }]
  })
}

/** Pone la ruta en el tramo que sigue esperando entre esos dos puntos con ese perfil; si ya no está, el plan no cambia. */
export function applyRoutedLeg(plan: TrackPlan, key: string, points: readonly GpxPoint[], fromElevation?: number, toElevation?: number): TrackPlan {
  const index = pendingLegs(plan).find(item => item.key === key)?.index
  if (index === undefined) return plan
  const height = (point: PlanControlPoint, elevation?: number) => elevation === undefined ? point : { ...point, elevation }
  return {
    ...plan,
    controlPoints: plan.controlPoints.map((point, i) => i === index ? height(point, fromElevation) : i === index + 1 ? height(point, toElevation) : point),
    legs: plan.legs.map((leg, i) => i === index ? { ...leg, state: 'ok', points: points.map(({ latitude, longitude, elevation }) =>
      ({ latitude, longitude, ...(elevation !== undefined ? { elevation } : {}) })) } : leg),
  }
}
