import { notify } from '@/components/ui/sonner'
import { getSettingsStore } from '../settings/settingsStore'
import type { ClockPreferences } from '../settings/clockPreferences'
import type { FormatPreferences } from '../settings/formatPreferences'

// From the module: the same settings as Configuración › Reloj and Configuración › Formatos.
async function report(saving: Promise<boolean>) { if (!await saving) notify('settingsError', { detalle: 'No se pudo guardar el ajuste del Reloj.' }) }
export function changeClock(patch: Partial<ClockPreferences>) { void report(getSettingsStore().updateClock(patch)) }
export function changeTimeFormat(time: FormatPreferences['time']) { void report(getSettingsStore().updateFormats({ time })) }
