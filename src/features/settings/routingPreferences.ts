/** Enrutado (25-12): la clave de openrouteservice de quien usa la app. Se queda en este navegador, nunca en el UIBoard ni en la carpeta de trabajo. */
export interface RoutingPreferences { orsKey: string }
export const ORS_KEY_MAX = 200

export function defaultRoutingPreferences(): RoutingPreferences { return { orsKey: '' } }

export function validateRoutingPreferences(value: unknown): RoutingPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('orsKey' in value) || typeof value.orsKey !== 'string'
    || value.orsKey.length > ORS_KEY_MAX || /\s/.test(value.orsKey)) throw new Error('La configuración de enrutado no es válida.')
  return { orsKey: value.orsKey }
}
