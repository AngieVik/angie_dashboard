import type { DocumentSnapshot } from './documentStore'
import { NOTIFICACIONES, textoNotificacion } from '../notices/notificaciones'
import type { DefinicionNotificacion } from '../notices/notificaciones'
import type { AlarmProblem } from '../clock/alarmController'
import type { WorkFolderMessage } from '../../storage/workFolderStore'

/** Aviso de la carpeta de trabajo con su texto ampliado, si lo tiene. */
export function workFolderNotice({ notice, detalle = '' }: WorkFolderMessage) {
  const definition: DefinicionNotificacion = NOTIFICACIONES[notice]
  return { text: textoNotificacion(notice, { detalle }), detalle: definition.detalle ?? null }
}

/** Problema de la copia local: aviso corto (`text`) y texto ampliado para el centro (`detalle`). */
export function localCopyNotice(snapshot: DocumentSnapshot) {
  return snapshot.localProblem ? NOTIFICACIONES[snapshot.localProblem] : null
}

/** Incidencia del Reloj: aviso corto y texto ampliado, si lo tiene. */
export function clockNotice(id: AlarmProblem | 'timerStorageUnavailable'): DefinicionNotificacion { return NOTIFICACIONES[id] }

/** @notice-level warning */
export function gpxPendingNoticeMessage(name: string): string {
  return textoNotificacion('gpxPending', { nombre: name })
}
