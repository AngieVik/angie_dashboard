import { InputBudgetError } from '@/domain/input/inputBudgets'
import { EditError } from '@/domain/document/documentCommand'

/** De los motivos del documento solo se entiende el límite; el resto nombra campos internos y queda vacío. */
export function limitReason(message: string): string {
  const [, limit, unit] = /: límite de ([\d.]+) ([^.]+)\./.exec(message) ?? []
  return limit && unit ? `Se ha alcanzado el límite de ${Number(limit).toLocaleString('es-ES')} ${unit.replace('MiB', 'MB')}.` : ''
}

/** Aviso corto y texto ampliado de un cambio que no se ha podido hacer. `failure`: el error, o el motivo que dejó el documento. */
export function editProblem(failure: unknown, fallback: string): [text: string, detail: string] {
  if (failure instanceof EditError) return failure.reason ? [fallback, failure.message] : [failure.message, '']
  return [fallback, limitReason(failure instanceof InputBudgetError ? failure.message : typeof failure === 'string' ? failure : '')]
}

/** Igual que `editProblem`, con los nombres de los huecos del catálogo. */
export function editNotice(failure: unknown, fallback: string) {
  const [detalle, ampliado] = editProblem(failure, fallback)
  return { detalle, ampliado }
}
