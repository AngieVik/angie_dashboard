import type { DocumentSnapshot } from './documentStore'
import { textoNotificacion } from '../notices/notificaciones'

/** @notice-level warning */
export function localStorageNoticeMessages(snapshot: DocumentSnapshot): string[] {
  const explanation = textoNotificacion(snapshot.storageConflict ? 'localConflict' : !snapshot.active ? 'localUnreadable' : 'localUnconfirmed')
  return [...(snapshot.localStorageMessage ? [snapshot.localStorageMessage] : []), explanation]
}

/** @notice-level warning */
export function timerStorageNoticeMessage(storage: 'conflict' | 'corrupt' | 'unavailable'): string {
  return textoNotificacion(storage === 'conflict' ? 'timerStorageConflict' : storage === 'corrupt' ? 'timerStorageCorrupt' : 'timerStorageUnavailable')
}

/** @notice-level warning */
export function gpxPendingNoticeMessage(name: string): string {
  return textoNotificacion('gpxPending', { nombre: name })
}
