import { useCallback, useState } from 'react'
import type { DialogoId } from '../notices/notificaciones'
import { ConfirmDialog } from './ConfirmDialog'

interface ConfirmRequest { id: DialogoId; datos: Readonly<Record<string, string>>; onConfirm: () => void }

/** Pide confirmación antes de una acción: `confirm(id, acción, datos)`; el cuadro se pinta donde se coloque `dialog`. */
export function useConfirmDialog() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const confirm = useCallback((id: DialogoId, onConfirm: () => void, datos: Readonly<Record<string, string>> = {}) => setRequest({ id, datos, onConfirm }), [])
  const dialog = request && <ConfirmDialog id={request.id} datos={request.datos} onConfirm={request.onConfirm} onClose={() => setRequest(null)} />
  return [dialog, confirm] as const
}
