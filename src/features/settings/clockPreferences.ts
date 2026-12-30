import { field, isObject } from './drawingPreferences'

/** Lo que se oculta del Reloj; se cambia en Configuración › Reloj, y también con el clic derecho del módulo. */
export interface ClockPreferences { hideTimerNames: boolean; hideZulu: boolean; hideFormat: boolean; hideOffset: boolean; hideCity: boolean }

export function defaultClockPreferences(): ClockPreferences { return { hideTimerNames: false, hideZulu: false, hideFormat: false, hideOffset: false, hideCity: false } }

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

/** Lo que falta (ajustes anteriores) toma su valor inicial; un valor no válido invalida la configuración, como en el resto. */
export function validateClockPreferences(value: unknown): ClockPreferences {
  const result = defaultClockPreferences()
  for (const key of ['hideTimerNames', 'hideZulu', 'hideFormat', 'hideOffset', 'hideCity'] as const) {
    const hidden = isObject(value) ? field(value, key, result[key], isBoolean) : undefined
    if (hidden === undefined) throw new Error('La configuración del Reloj no es válida.')
    result[key] = hidden
  }
  return result
}
