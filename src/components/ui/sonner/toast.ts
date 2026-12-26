import { createElement, isValidElement } from 'react'
import { toast as sonnerToast } from 'sonner'
import type { ExternalToast } from 'sonner'
import { noticeHistoryStore } from '@/features/notices/noticeHistoryStore'
import { NOTICE_LEVELS, noticeEnabled, noticeText } from '@/features/notices/noticePreferences'
import { NOTIFICACIONES, rellenarNotificacion } from '@/features/notices/notificaciones'
import type { NoticeId, NoticeLevel } from '@/features/notices/noticePreferences'
import { getSettingsStore } from '@/features/settings/settingsStore'

/**
 * `detail`: texto ampliado que queda en el centro de notificaciones; el aviso emergente muestra el corto.
 * `record: false`: no se anota en Recientes (las incidencias ya tienen su propio apartado).
 */
type NoticeOptions = ExternalToast & { notice?: NoticeId; requiredAction?: boolean; detail?: string; record?: boolean }
type NoticeMethod = (message: Parameters<typeof sonnerToast>[0], options?: NoticeOptions) => string | number
type AppToast = Omit<typeof sonnerToast, NoticeLevel> & NoticeMethod & Record<NoticeLevel, NoticeMethod>
let hiddenSequence = 0

function show(level: NoticeLevel, message: Parameters<typeof sonnerToast>[0], options: NoticeOptions = {}) {
  const { notice, requiredAction = false, detail, record = true, ...data } = options
  const preferences = getSettingsStore().getSnapshot().settings.notices
  const text = !requiredAction && notice && typeof message === 'string' ? noticeText(preferences, notice, message) : message
  // El centro registra también los avisos ocultos por las preferencias; «En curso» solo cuenta su resultado.
  if (record && level !== 'loading') noticeHistoryStore.record(text, level, message, notice, detail)
  if (!requiredAction && !(notice ? noticeEnabled(preferences, notice, level, typeof message === 'string' ? message : undefined) : preferences.levels.includes(level))) {
    if (data.id !== undefined) sonnerToast.dismiss(data.id)
    return data.id ?? `hidden-notice-${++hiddenSequence}`
  }
  // Sonner ignores its cancel button on toasts that cannot be dismissed, so required actions get their own.
  if (requiredAction && data.cancel && !isValidElement(data.cancel)) {
    const cancel = data.cancel as { label: React.ReactNode; onClick: (event: React.MouseEvent<HTMLButtonElement>) => void }, id = data.id ?? `required-notice-${++hiddenSequence}`
    data.id = id
    data.cancel = createElement('button', { type: 'button', 'data-button': true, 'data-cancel': true,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => { cancel.onClick(event); sonnerToast.dismiss(id) } }, cancel.label)
  }
  return sonnerToast[level](text, { ...data, duration: requiredAction ? Infinity : preferences.duration * 1000,
    ...(requiredAction ? { dismissible: false, closeButton: false } : {}) })
}

// Keep the shared API, including dismiss, while applying saved notice preferences.
export const toast = new Proxy(sonnerToast, {
  apply(_target, _receiver, args) {
    return show('message', args[0], args[1])
  },
  get(target, property, receiver) {
    const method = Reflect.get(target, property, receiver)
    if (!NOTICE_LEVELS.some(level => level === property)) return method
    return (message: Parameters<NoticeMethod>[0], options?: NoticeOptions) => show(property as NoticeLevel, message, options)
  },
}) as AppToast

/** Lanza una notificación del catálogo (`notificaciones.ts`) con sus datos: texto corto en el aviso y ampliado en el centro. */
export function notify(id: NoticeId, datos: Readonly<Record<string, string>> = {}, options: Omit<NoticeOptions, 'notice' | 'detail'> = {}) {
  const definition: { level: NoticeLevel; text: string; detalle?: string } = NOTIFICACIONES[id]
  const detail = definition.detalle && rellenarNotificacion(definition.detalle, datos)
  return show(definition.level, rellenarNotificacion(definition.text, datos),
    { ...options, notice: id, ...(detail ? { detail } : {}) })
}
