import { useEffect } from 'react'
import { notify } from '@/components/ui/sonner'
import { getWorkFolderStore } from '@/storage/workFolderStore'
import type { DataItem } from '@/platform/files/dashboardData'
import { getCalendarStore } from '../calendar/calendarStore'
import { getTimerStore } from '../clock/timerStore'
import { isAppError } from '../notices/notificaciones'
import { createDashboardDataSync } from './dashboardDataSync'
import type { DashboardDataSource } from './dashboardDataSync'
import { getDocumentStore } from './documentStore'

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`

function createBrowserSync() {
  const timers = getTimerStore()
  // Solo cambia la lista, no el pulso del reloj ni los avisos de estado.
  let list = timers.getSnapshot().timers
  return createDashboardDataSync({
    document: getDocumentStore(),
    calendar: getCalendarStore() as unknown as DashboardDataSource<DataItem>,
    timers: { ...timers, subscribe: (listener: () => void) => timers.subscribe(() => {
      const next = timers.getSnapshot().timers
      if (next !== list) { list = next; listener() }
    }) } as unknown as DashboardDataSource<DataItem>,
    runningAlarms: () => timers.getSnapshot().timers.filter(timer => timer.kind !== 'tzero' && timer.status === 'running').length,
    onClosedRunning: (title, running) => notify('timersLeftRunning', { nombre: `«${title}»`, cantidad: count(running, 'temporizador', 'temporizadores') }),
    onAdopted: (events, running) => notify('dashboardDataAdopted', { nombre: `«${getDocumentStore().getSnapshot().document.document.title}»`,
      cantidad: [events && count(events, 'evento', 'eventos'), running && count(running, 'temporizador', 'temporizadores')].filter(Boolean).join(' y ') }),
    onError: (file, error) => notify('dashboardDataError', { archivo: file, detalle: isAppError(error) ? error.message + ' ' : '' }),
    onDamaged: (file, copy) => notify('dashboardDataDamaged', { archivo: file, copia: copy }),
    lock: (name, run) => navigator.locks ? navigator.locks.request(name, run) : run(),
  })
}
let browserSync: ReturnType<typeof createBrowserSync> | undefined

/** Agenda y temporizadores del dashboard abierto: se ponen al día al abrirlo, con cada cambio, al recuperar el permiso y al volver a la app. */
export function useDashboardData() {
  useEffect(() => {
    const sync = browserSync ??= createBrowserSync(), folders = getWorkFolderStore()
    let status = folders.getSnapshot().status
    const folderChanged = () => {
      const previous = status
      status = folders.getSnapshot().status
      if (status === 'ready' && previous !== 'ready') void sync.sync()
    }
    const visible = () => { if (document.visibilityState === 'visible') void sync.sync() }
    const stops = [sync.connect(), folders.subscribe(folderChanged)]
    document.addEventListener('visibilitychange', visible)
    return () => { stops.forEach(stop => stop()); document.removeEventListener('visibilitychange', visible) }
  }, [])
}
