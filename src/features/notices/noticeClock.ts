import { formatInstant } from '@/platform/formatting'
import type { FormatPreferences } from '../settings/formatPreferences'

/** Hora de una notificación con el formato de Configuración. */
export function noticeClock(value: number, formats: FormatPreferences) { return formatInstant(value, formats, { date: false }) }
