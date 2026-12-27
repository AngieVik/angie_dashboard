import { useEffect } from 'react'
import { getWorkFolderStore } from '@/storage/workFolderStore'
import { createSettingsFolderSync } from './settingsFolderSync'
import { getSettingsRepository, getSettingsStore } from './settingsStore'

function createBrowserSync() {
  const folders = getWorkFolderStore()
  return createSettingsFolderSync({
    repository: getSettingsRepository(),
    store: getSettingsStore(),
    folder: () => { const { status, folder } = folders.getSnapshot(); return status === 'ready' ? folder : null },
    lock: (name, run) => navigator.locks ? navigator.locks.request(name, run) : run(),
  })
}
let browserSync: ReturnType<typeof createBrowserSync> | undefined

/** Ajustes de la app en la carpeta de trabajo: se ponen en común al abrir, con cada guardado, al conectar la carpeta y al volver a la app. */
export function useSettingsFolder() {
  useEffect(() => {
    const sync = browserSync ??= createBrowserSync(), folders = getWorkFolderStore()
    let ready: string | null = null
    const folderChanged = () => {
      const { status, folder } = folders.getSnapshot(), previous = ready
      ready = status === 'ready' ? folder?.id ?? null : null
      if (ready && ready !== previous) void sync.sync()
    }
    const visible = () => { if (document.visibilityState === 'visible') void sync.sync() }
    const stops = [sync.connect(), folders.subscribe(folderChanged)]
    document.addEventListener('visibilitychange', visible)
    if (folders.getSnapshot().status === 'checking') void folders.check()
    folderChanged()
    return () => { stops.forEach(stop => stop()); document.removeEventListener('visibilitychange', visible) }
  }, [])
}
