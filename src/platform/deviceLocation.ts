import type { PermissionStatus as LocationPermission } from './pwaPermissions'

/** Posición del dispositivo; `accuracy` es el radio del margen de error, en metros. */
export interface DeviceFix { latitude: number; longitude: number; accuracy: number }
/** `denied`: sin permiso; `unsupported`: el navegador no la da aquí (sin HTTPS, por ejemplo); `signal`: no la encuentra ahora. */
export type LocationProblem = 'denied' | 'unsupported' | 'signal'

const supported = () => window.isSecureContext && 'geolocation' in navigator
const OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 5000 }
const problemOf = (error: GeolocationPositionError): LocationProblem => error.code === error.PERMISSION_DENIED ? 'denied' : 'signal'

/** Sigue la posición hasta llamar a lo que devuelve. Pide el permiso si hace falta. */
export function watchDeviceLocation(onFix: (fix: DeviceFix) => void, onProblem: (problem: LocationProblem) => void) {
  let stopped = false
  if (!supported()) { queueMicrotask(() => { if (!stopped) onProblem('unsupported') }); return () => { stopped = true } }
  const id = navigator.geolocation.watchPosition(({ coords }) => {
    if (!stopped) onFix({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy })
  }, error => { if (!stopped) onProblem(problemOf(error)) }, OPTIONS)
  return () => { stopped = true; navigator.geolocation.clearWatch(id) }
}

const STATES: Record<PermissionState, LocationPermission> = { granted: 'granted', prompt: 'pending', denied: 'denied' }
/** Estado del permiso, sin pedirlo. */
export async function readLocationPermission(): Promise<LocationPermission> {
  if (!supported()) return 'unavailable'
  try { return STATES[(await navigator.permissions.query({ name: 'geolocation' })).state] } catch { return 'pending' }
}
/** Avisa cuando el permiso cambia en el navegador. */
export function onLocationPermission(changed: (status: LocationPermission) => void) {
  let stopped = false, status: PermissionStatus | undefined
  const update = () => { if (status && !stopped) changed(STATES[status.state]) }
  if (supported()) navigator.permissions?.query({ name: 'geolocation' }).then(value => {
    if (stopped) return
    status = value; status.addEventListener('change', update)
  }).catch(() => { /* El navegador no informa de este permiso. */ })
  return () => { stopped = true; status?.removeEventListener('change', update) }
}
/** Pide el permiso (el navegador solo pregunta si no se ha contestado antes). */
export function requestLocationPermission(): Promise<LocationPermission> {
  if (!supported()) return Promise.resolve('unavailable')
  return new Promise(resolve => navigator.geolocation.getCurrentPosition(() => resolve('granted'),
    error => { if (error.code === error.PERMISSION_DENIED) resolve('denied'); else void readLocationPermission().then(resolve) }, { maximumAge: Infinity, timeout: 10000 }))
}
