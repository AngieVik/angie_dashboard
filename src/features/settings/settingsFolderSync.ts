import { readSettingsFile, writeSettingsFile } from '../../platform/files/settingsFile'
import type { WorkDirectoryHandle } from '../../platform/files/workFolder'
import { validateSettings } from './appSettings'
import type { AppSettings } from './appSettings'
import type { SettingsRepository } from './settingsRepository'

interface Context {
  repository: Pick<SettingsRepository, 'loadShared' | 'share'>
  store: { getSnapshot(): { ready: boolean; revision: number | null }; previewing(): boolean; reload(): Promise<void>; subscribe(listener: () => void): () => void }
  /** Carpeta de trabajo lista para usar, sin pedir nada. */
  folder(): { handle: WorkDirectoryHandle; id: string } | null
  lock?<T>(name: string, run: () => Promise<T>): Promise<T>
}
const WRITE_DELAY_MS = 600

/** La clave de openrouteservice no sale de este navegador. */
function forFolder({ routing: _routing, ...settings }: AppSettings) { return settings }
function fromFolder(value: unknown, local: AppSettings): AppSettings {
  return validateSettings({ ...value as object, routing: local.routing })
}

/**
 * Pone en común los ajustes de este navegador con `ajustes.json`. La primera vez con una carpeta valen los suyos, si los tiene;
 * después, los últimos guardados (elegido por Angie, 26-12). Ningún fallo detiene la app ni avisa: el navegador tiene su copia
 * y se reintenta. Con Configuración abierta se escribe lo guardado, pero no se traen
 * los de la carpeta hasta cerrarla, para no cambiar los valores que se están editando.
 */
export function createSettingsFolderSync({ repository, store, folder: currentFolder, lock = (_name, run) => run() }: Context) {
  let queue = Promise.resolve(), queued = false, timer: ReturnType<typeof setTimeout> | undefined
  async function share() {
    const folder = currentFolder()
    if (!folder) return
    const file = await readSettingsFile(folder.handle), local = await repository.loadShared()
    if (file && (!local.folders.includes(folder.id) || !local.savedAt || file.savedAt > local.savedAt)) {
      // Unos ajustes que esta versión no entiende (de otra más nueva) no se usan ni se sobrescriben.
      const settings = fromFolder(file.settings, local.settings)
      if (!store.previewing()) await repository.share(folder.id, file.savedAt, local.revision, settings)
      return
    }
    if (local.revision === null || file && file.savedAt === local.savedAt) return
    if (file) fromFolder(file.settings, local.settings)
    const savedAt = local.savedAt ?? new Date().toISOString()
    await writeSettingsFile(folder.handle, { savedAt, settings: forFolder(local.settings) })
    await repository.share(folder.id, savedAt, local.revision)
  }
  async function run() {
    queued = false
    if (!store.getSnapshot().ready) return
    await lock('angie-dashboard-settings', share)
    // Los ha cambiado la carpeta, ahora o desde otra pestaña.
    if (!store.previewing() && (await repository.loadShared()).revision !== store.getSnapshot().revision) await store.reload()
  }
  function sync() {
    clearTimeout(timer); timer = undefined
    if (!queued) { queued = true; queue = queue.then(run).catch(() => { /* Se reintenta con el siguiente cambio o al volver a la app. */ }) }
    return queue
  }
  return {
    sync,
    connect() {
      let seen = ''
      const changed = () => {
        const { ready, revision } = store.getSnapshot(), key = [ready, revision, store.previewing()].join('|')
        if (key === seen) return
        seen = key
        clearTimeout(timer); timer = setTimeout(() => { void sync() }, WRITE_DELAY_MS)
      }
      const stop = store.subscribe(changed)
      changed()
      return () => { clearTimeout(timer); stop() }
    },
  }
}
