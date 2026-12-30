import { field, isObject } from './drawingPreferences'

/** Tablas que se ocultan de Sol y crepúsculos; se cambia en Configuración y con el clic derecho del módulo. */
export interface SolarPreferences { hideTwilights: boolean; hideLight: boolean; hidePosition: boolean; hideGolden: boolean; hideEquinoctial: boolean }

export function defaultSolarPreferences(): SolarPreferences { return { hideTwilights: false, hideLight: false, hidePosition: false, hideGolden: false, hideEquinoctial: false } }

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

/** Lo que falta (ajustes anteriores) toma su valor inicial; un valor no válido invalida la configuración, como en el resto. */
export function validateSolarPreferences(value: unknown): SolarPreferences {
  const result = defaultSolarPreferences()
  for (const key of ['hideTwilights', 'hideLight', 'hidePosition', 'hideGolden', 'hideEquinoctial'] as const) {
    const hidden = isObject(value) ? field(value, key, result[key], isBoolean) : undefined
    if (hidden === undefined) throw new Error('La configuración de Sol y crepúsculos no es válida.')
    result[key] = hidden
  }
  return result
}
