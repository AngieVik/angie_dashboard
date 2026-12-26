import { ensureLayout, openOrCreateWorkFolder, pickDirectory, readMarker, workFolderSupported } from '../platform/files/workFolder'
import type { WorkDirectoryHandle } from '../platform/files/workFolder'
import { WorkFolderRepository } from './workFolderRepository'
import type { RememberedWorkFolder, WorkFolderStorage } from './workFolderRepository'

export type WorkFolderStatus = 'checking' | 'unsupported' | 'none' | 'permission' | 'ready' | 'missing'
export interface WorkFolderSnapshot {
  status: WorkFolderStatus
  folder: RememberedWorkFolder | null
  busy: boolean
  message: { text: string; alert: boolean } | null
}
interface Environment {
  supported: () => boolean
  pick: () => Promise<WorkDirectoryHandle>
  newId: () => string
}

function isCancellation(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}
function errorText(error: unknown, fallback: string) {
  if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'NotFoundError') return 'No se encuentra la carpeta de trabajo: puede haberse movido, renombrado o borrado. Elígela de nuevo.'
  return error instanceof Error && error.name === 'WorkFolderError' ? error.message : fallback
}

/**
 * Estado común de la carpeta de trabajo: lo usan Configuración y el menú Archivo.
 * Las peticiones de permiso y el selector se lanzan dentro del clic que las pide.
 */
export function createWorkFolderStore(storage: WorkFolderStorage, environment: Environment) {
  let state: WorkFolderSnapshot = { status: 'checking', folder: null, busy: false, message: null }
  let loading: Promise<void> | null = null
  const listeners = new Set<() => void>()
  function update(patch: Partial<WorkFolderSnapshot>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()) }
  function failure(error: unknown, fallback: string) { update({ message: { text: errorText(error, fallback), alert: true } }) }

  /** Comprueba que la carpeta recordada sigue ahí y es la misma (marca con el mismo id). */
  async function verify(folder: RememberedWorkFolder) {
    try {
      const marker = await readMarker(folder.handle)
      if (!marker || marker.id !== folder.id) {
        update({ status: 'missing', folder, message: { text: 'La carpeta ya no tiene la marca de Angie o es otra. Elígela de nuevo.', alert: true } })
        return false
      }
      await ensureLayout(folder.handle)
      update({ status: 'ready', folder })
      return true
    } catch (error) {
      update({ status: 'missing', folder }); failure(error, 'No se pudo leer la carpeta de trabajo.')
      return false
    }
  }
  async function load() {
    if (!environment.supported()) { update({ status: 'unsupported', folder: null }); return }
    let folder: RememberedWorkFolder | null
    try { folder = await storage.load() } catch {
      update({ status: 'none', folder: null, message: { text: 'No se pudo leer la carpeta recordada en este navegador. Elígela de nuevo.', alert: true } })
      return
    }
    if (!folder) { update({ status: 'none', folder: null }); return }
    let permission: PermissionState = 'prompt'
    try { permission = await folder.handle.queryPermission({ mode: 'readwrite' }) } catch { /* Se trata como pendiente. */ }
    if (permission !== 'granted') { update({ status: 'permission', folder }); return }
    await verify(folder)
  }
  function check() { return loading ??= load().finally(() => { loading = null }) }

  async function grant(folder: RememberedWorkFolder) {
    let permission: PermissionState = 'denied'
    try { permission = await folder.handle.requestPermission({ mode: 'readwrite' }) } catch { /* Se trata como no concedido. */ }
    if (permission !== 'granted') {
      update({ status: 'permission', folder, message: { text: 'Permiso no concedido. En el PC, la app instalada lo recuerda; en Android, Chrome lo pide en cada visita.', alert: false } })
      return false
    }
    return verify(folder)
  }
  /** Elige una ubicación y reconoce, adopta o crea allí la carpeta de trabajo, que pasa a ser la activa. */
  async function adopt(): Promise<WorkDirectoryHandle | null> {
    let picked: WorkDirectoryHandle
    try { picked = await environment.pick() } catch (error) {
      if (!isCancellation(error)) failure(error, 'No se pudo abrir el selector de carpetas.')
      return null
    }
    try {
      const opened = await openOrCreateWorkFolder(picked, environment.newId)
      const folder: RememberedWorkFolder = { handle: opened.folder, id: opened.marker.id, name: opened.folder.name }
      await storage.save(folder)
      update({ status: 'ready', folder, message: { text: opened.created ? `Carpeta «${folder.name}» creada.` : `Carpeta «${folder.name}» reconocida.`, alert: false } })
      return folder.handle
    } catch (error) {
      failure(error, 'No se pudo preparar la carpeta de trabajo. No se ha borrado nada.')
      return null
    }
  }
  async function busy<T>(task: () => Promise<T>, idle: T): Promise<T> {
    if (state.busy) return idle
    update({ busy: true, message: null })
    try { return await task() } finally { update({ busy: false }) }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    supported: () => environment.supported(),
    check,
    /** Al volver a la app: el navegador puede haber retirado el permiso en segundo plano (siempre en Android). */
    async refresh() {
      if (state.status !== 'ready' || state.busy || !state.folder) return
      const folder = state.folder
      let permission: PermissionState = 'prompt'
      try { permission = await folder.handle.queryPermission({ mode: 'readwrite' }) } catch { /* Se trata como pendiente. */ }
      if (permission !== 'granted' && state.status === 'ready' && !state.busy && state.folder === folder) update({ status: 'permission' })
    },
    choose: () => busy(() => adopt(), null),
    grant: () => busy(async () => state.folder ? grant(state.folder) : false, false),
    forget: () => busy(async () => {
      try {
        await storage.clear()
        update({ status: 'none', folder: null, message: { text: 'Angie ha olvidado la carpeta en este navegador. La carpeta y sus archivos siguen intactos.', alert: false } })
      } catch { update({ message: { text: 'No se pudo olvidar la carpeta.', alert: true } }) }
    }, undefined),
    /**
     * Para guardar: devuelve la carpeta lista. Pide permiso o, si no hay carpeta, abre el selector.
     * `null` si el navegador no admite carpetas o el usuario cancela.
     */
    ensure: () => busy(async () => {
      if (!environment.supported()) return null
      await check()
      if (state.status === 'ready' && state.folder && await verify(state.folder)) return state.folder.handle
      if (state.status === 'permission' && state.folder) return await grant(state.folder) ? state.folder.handle : null
      return adopt()
    }, null),
    /** Guardar como (N2): elige ubicación y esa carpeta pasa a ser la activa. */
    pickAndAdopt: () => busy(() => adopt(), null),
    /** Carpeta lista sin pedir nada (para listar dashboards tras un permiso ya concedido). */
    readyFolder: () => state.status === 'ready' ? state.folder?.handle ?? null : null,
  }
}
export type WorkFolderStore = ReturnType<typeof createWorkFolderStore>

let browserStore: WorkFolderStore | undefined
export function getWorkFolderStore(): WorkFolderStore {
  return browserStore ??= createWorkFolderStore(new WorkFolderRepository(), {
    supported: () => workFolderSupported(window),
    pick: pickDirectory,
    newId: () => crypto.randomUUID(),
  })
}
