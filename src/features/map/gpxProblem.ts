import { notify } from '@/components/ui/sonner'
import { InputBudgetError } from '../../domain/input/inputBudgets'
import { limitReason } from '../notices/editProblem'
import { isAppError } from '../notices/notificaciones'

/** El documento conserva la referencia, pero su archivo original no está en la sesión ni en la carpeta. */
export class GpxMissingError extends Error {}

/** Motivo de un fallo con un GPX para el texto ampliado; vacío si el error es del navegador o interno. */
export function gpxReason(failure: unknown): string {
  if (!isAppError(failure)) return ''
  return limitReason(failure.message) || (failure instanceof InputBudgetError ? '' : failure.message)
}

export function notifyGpxProblem(notice: 'mapSave' | 'gpxExport' | 'trackEdit' | 'trackCreate' | 'trackSave' | 'trackJoin' | 'trackCut', failure: unknown, id?: string) {
  if (failure instanceof GpxMissingError) notify('gpxMissing', {}, { id })
  else notify(notice, { ampliado: gpxReason(failure) }, { id })
}
