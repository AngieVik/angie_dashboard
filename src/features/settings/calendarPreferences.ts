import { field, isObject } from './drawingPreferences'

/** Sitio de los eventos del Calendario y su ancho a la derecha, en px sin zoom; se cambian con el botón y la barra vertical del módulo. */
export interface CalendarPreferences { eventsPosition: 'below' | 'right'; eventsWidth: number }
export const EVENTS_WIDTH_MIN = 100
const EVENTS_WIDTH_MAX = 4000

export function defaultCalendarPreferences(): CalendarPreferences { return { eventsPosition: 'below', eventsWidth: 240 } }

const isPosition = (value: unknown): value is CalendarPreferences['eventsPosition'] => value === 'below' || value === 'right'
const isWidth = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= EVENTS_WIDTH_MIN && value <= EVENTS_WIDTH_MAX

/** Lo que falta (ajustes anteriores) toma su valor inicial; un valor no válido invalida la configuración, como en el resto. */
export function validateCalendarPreferences(value: unknown): CalendarPreferences {
  const base = defaultCalendarPreferences()
  const eventsPosition = isObject(value) ? field(value, 'eventsPosition', base.eventsPosition, isPosition) : undefined
  const eventsWidth = isObject(value) ? field(value, 'eventsWidth', base.eventsWidth, isWidth) : undefined
  if (eventsPosition === undefined || eventsWidth === undefined) throw new Error('La configuración del Calendario no es válida.')
  return { eventsPosition, eventsWidth }
}
