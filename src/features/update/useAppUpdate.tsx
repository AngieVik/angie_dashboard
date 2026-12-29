import { useEffect, useRef } from 'react'
import { notify, toast } from '@/components/ui/sonner'
import { unsavedWork } from '@/platform/unsavedWork'
import type { UnsavedWork } from '@/platform/unsavedWork'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { getTimerStore } from '../clock/timerStore'
import type { DocumentStore, ReloadLoss } from '../document/documentStore'
import type { FormatPreferences } from '../settings/formatPreferences'
import { formatTimelineDate } from '../timeline/timelineCommands'
import { APP_VERSION, applyUpdate, checkForUpdate, onUpdatedElsewhere, takeUpdateResult } from './appUpdate'

const NOTICE = 'app-update'
const LOSSES: Record<ReloadLoss | UnsavedWork | 'timers', string> = {
  busy: 'la operación de archivo en curso',
  board: 'los cambios del UIBoard sin guardar en su archivo',
  note: 'el texto de la nota rápida abierta',
  resources: 'las imágenes y los tracks que no están en la carpeta de trabajo',
  track: 'los cambios del track en edición',
  settings: 'los cambios sin guardar de Configuración',
  timers: 'los temporizadores, que no se han podido guardar',
}
function versionLabel(version: string, formats: FormatPreferences) {
  return version ? formatTimelineDate(version, formats) : 'desconocida'
}

/** Archivo › Actualizar: looks for a new version, downloads it, asks and reloads. Always available. */
export function useAppUpdate(store: DocumentStore, formats: FormatPreferences) {
  const [dialog, confirm] = useConfirmDialog()
  const running = useRef(false)
  useEffect(() => {
    const result = takeUpdateResult()
    if (result) notify(result === 'updated' ? 'appUpdated' : 'appUpdateFailed', {}, { id: NOTICE })
    return onUpdatedElsewhere(() => notify('appUpdatedElsewhere', {}, { id: NOTICE }))
  }, [])

  async function losses() {
    const timers = getTimerStore().getSnapshot()
    return [...await store.prepareReload(), ...unsavedWork(), ...(timers.storageUnavailable && timers.timers.length ? ['timers' as const] : [])]
  }
  function ask(version: string, lost: Awaited<ReturnType<typeof losses>>) {
    confirm(lost.length ? 'appUpdateUnsaved' : 'appUpdate', () => { void refresh(version, lost) },
      { version: versionLabel(version, formats), perdido: new Intl.ListFormat('es').format(lost.map(loss => LOSSES[loss])) })
  }
  async function refresh(version: string, accepted: Awaited<ReturnType<typeof losses>>) {
    const lost = await losses()
    // Something else would be lost since the question: ask again with it.
    if (lost.some(loss => !accepted.includes(loss))) { ask(version, lost); return }
    store.allowReload()
    await applyUpdate()
  }
  async function update() {
    if (running.current) return
    running.current = true
    notify('appUpdateChecking', {}, { id: NOTICE })
    try {
      const result = await checkForUpdate(() => notify('appUpdateDownloading', {}, { id: NOTICE }))
      if (result.status === 'ready') { const lost = await losses(); toast.dismiss(NOTICE); ask(result.version, lost) }
      else notify(result.status === 'current' ? 'appUpdateCurrent' : result.status === 'unreachable' ? 'appUpdateUnreachable' : 'appUpdateDownloadFailed', {}, { id: NOTICE })
    } finally { running.current = false }
  }

  return { dialog, update, version: versionLabel(APP_VERSION, formats) }
}
