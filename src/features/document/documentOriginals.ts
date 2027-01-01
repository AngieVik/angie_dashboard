import type { UIBoardData } from '../../domain/document/types'
import { readImage, readTrack, referencedResources, storeImage, storeTrack } from '../../platform/files/dashboardResources'
import type { SaveFileHandle } from '../../platform/files/fileHandleTypes'
import { DASHBOARDS_FOLDER, dashboardFolderOf } from '../../platform/files/workFolder'
import type { WorkDirectoryHandle, WorkFileHandle } from '../../platform/files/workFolder'
import { gpxResource } from '../../storage/gpxResources'
import { imageBlob } from '../../storage/imageResources'
import type { PendingOriginals } from '../../storage/pendingOriginals'
import type { WorkFolderStore } from '../../storage/workFolderStore'

interface OriginalsContext {
  /** `null` si el navegador no admite carpetas: los originales solo están en memoria. */
  workFolder: Pick<WorkFolderStore, 'getSnapshot' | 'readyFolder' | 'refresh'> | null
  pending: PendingOriginals
  /** UIBoard abierto y su archivo, leídos en cada uso. */
  session: () => { data: UIBoardData | null; file: SaveFileHandle | undefined }
  /** Un original no se pudo escribir en la carpeta. */
  onFailure: () => void
}
const imageKey = (id: string) => 'i:' + id
const trackKey = (id: string) => 't:' + id
function usedKeys(data: unknown) {
  const used = referencedResources(data)
  return [...[...used.images.keys()].map(imageKey), ...[...used.tracks.keys()].map(trackKey)]
}
const inMemory = (key: string) => key.startsWith('i:') ? imageBlob(key.slice(2)) : gpxResource(key.slice(2))?.blob

/**
 * Imágenes y tracks del UIBoard abierto (17-12). Se guardan en la carpeta de su dashboard al importarlos y se leen de ahí
 * al reabrir. Lo que no se puede copiar queda en el navegador (`pendingOriginals`) hasta que se pueda. Se buscan por este
 * orden: memoria, carpeta, navegador.
 */
export function createDocumentOriginals({ workFolder, pending, session, onFailure }: OriginalsContext) {
  let current: { file: SaveFileHandle; folder: WorkDirectoryHandle } | null = null
  /** Carpeta del dashboard anterior tras Guardar como: de ahí se copian los originales que no están en memoria. */
  let previous: WorkDirectoryHandle | null = null
  // Al cambiar de UIBoard se sustituyen por otros: una copia a medias sigue con los suyos.
  let stored = new Set<string>()
  let waiting: { scope: string; keys: Set<string>; added: Set<string> } | null = null
  /** Lo que usa la última versión guardada; `null` si no se conoce (copia local recuperada con cambios). */
  let saved: ReadonlySet<string> | null = null
  /** Archivo suelto, fuera de `dashboards/`: no tiene dónde guardar originales. */
  let loose = false
  let queue = Promise.resolve()

  /** Nombre del dashboard del archivo; '' si no se sabe y `null` si es un archivo suelto. No necesita permiso. */
  async function dashboardName(): Promise<string | null> {
    const { file } = session(), root = workFolder?.getSnapshot().folder?.handle
    if (!file || !root) return ''
    try {
      const path = await root.resolve(file as unknown as WorkFileHandle)
      return path?.length === 3 && path[0] === DASHBOARDS_FOLDER ? path[1] ?? '' : null
    } catch { return '' }
  }
  async function folder(): Promise<WorkDirectoryHandle | null> {
    const root = workFolder?.readyFolder(), { file } = session()
    if (!root || !file) return null
    if (current?.file === file) return current.folder
    const found = await dashboardFolderOf(root, file as unknown as WorkFileHandle).catch(() => null)
    if (!found || file !== session().file) return null
    if (current) previous = current.folder
    current = { file, folder: found }; stored = new Set()
    return found
  }
  async function waitingIn(documentId: string, dashboard: string) {
    const scope = `${documentId}/${dashboard}`
    if (waiting?.scope !== scope) {
      const keys = new Set(await pending.keys(documentId, dashboard).catch(() => []))
      waiting = { scope, keys, added: new Set() }
    }
    return waiting
  }
  async function copy() {
    const { data, file } = session()
    if (!data || !workFolder) return
    const used = referencedResources(data), documentId = data.document.id
    // Los de memoria se retienen ya: cerrar el UIBoard a mitad de copia no la corta.
    const memory = new Map(usedKeys(data).map(key => [key, inMemory(key)]))
    if (!memory.size) return
    const name = await dashboardName(), target = await folder()
    if (session().data?.document.id !== documentId || session().file !== file) return // Guardar vuelve a pedir la copia.
    loose = name === null
    if (name === null) return
    const done = stored, before = previous, kept = await waitingIn(documentId, name), copied: string[] = []
    let failed = false
    async function keep(key: string, blob: Blob | null | undefined) {
      if (!blob || kept.keys.has(key)) return
      try { await pending.put(documentId, name!, key, blob); kept.keys.add(key); kept.added.add(key) } catch { failed = true }
    }
    async function store(key: string, earlier: () => Promise<Blob | null>, write: (folder: WorkDirectoryHandle, blob: Blob) => Promise<boolean>) {
      if (done.has(key)) return
      let blob = memory.get(key)
      if (!target) { await keep(key, blob); return }
      try {
        blob ??= await pending.get(documentId, key).catch(() => null) ?? await earlier() ?? undefined
        if (!blob) return
        await write(target, blob); done.add(key)
        if (kept.keys.has(key)) copied.push(key)
      } catch { failed = true; await keep(key, blob) }
    }
    for (const [id, label] of used.images) await store(imageKey(id), async () => before && readImage(before, id), (to, blob) => storeImage(to, id, blob, label))
    for (const [id, label] of used.tracks) await store(trackKey(id), async () => before && readTrack(before, id), (to, blob) => storeTrack(to, id, blob, label))
    if (copied.length) {
      try { await pending.remove(documentId, name, copied); for (const key of copied) { kept.keys.delete(key); kept.added.delete(key) } }
      catch { /* Ya están en la carpeta: se quitarán en otro momento. */ }
    }
    if (failed) { onFailure(); await workFolder.refresh() }
  }
  /** Copia lo que falte, después de lo que ya esté en marcha. */
  function sync() { return queue = queue.then(copy).catch(() => { /* Se reintenta en el siguiente cambio. */ }) }
  async function read(key: string, fromFolder: (folder: WorkDirectoryHandle) => Promise<Blob | null>): Promise<Blob | null> {
    const documentId = session().data?.document.id
    const source = await folder(), done = stored
    const blob = source && await fromFolder(source).catch(() => null)
    if (blob) { done.add(key); return blob }
    // Una versión anterior, soltada de la memoria, puede estar solo en la carpeta de antes de Guardar como.
    const earlier = previous && await fromFolder(previous).catch(() => null)
    if (earlier) return earlier
    return documentId && workFolder ? pending.get(documentId, key).catch(() => null) : null
  }
  const lacking = () => { const { data } = session(); return data && workFolder && !loose ? usedKeys(data).filter(key => !stored.has(key)) : [] }

  return {
    folder,
    sync,
    image: (id: string) => read(imageKey(id), from => readImage(from, id)),
    track: (fingerprint: string) => read(trackKey(fingerprint), from => readTrack(from, fingerprint)),
    /** El track ya está en la carpeta: se puede volver a leer de ella. */
    copied: (fingerprint: string) => stored.has(trackKey(fingerprint)),
    /** Copia lo pendiente y espera, como mucho `limit`: un disco que no responde no bloquea la app. */
    async settle(limit: number) {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([sync(), new Promise<void>(resolve => { timer = setTimeout(resolve, limit) })])
      clearTimeout(timer)
    },
    /** Se ha abierto otro UIBoard (o ninguno). `version`: lo que hay guardado en su archivo, si se sabe. */
    opened(version: unknown) {
      current = null; previous = null; stored = new Set(); waiting = null; loose = false
      saved = version ? new Set(usedKeys(version)) : null
    },
    saved(version: unknown) { saved = new Set(usedKeys(version)) },
    /** El archivo es el mismo con otro identificador del navegador. */
    rebound(from: SaveFileHandle, to: SaveFileHandle) { if (current?.file === from) current = { ...current, file: to } },
    /** Al salir del UIBoard: quita del navegador lo añadido en esta sesión que no usa la última versión guardada. */
    async discard() {
      const { data, file } = session(), kept = waiting, keep = saved ?? (file ? null : new Set<string>())
      if (!data || !kept || !keep) return
      const unused = [...kept.added].filter(key => !keep.has(key))
      if (unused.length) await pending.remove(data.document.id, kept.scope.slice(data.document.id.length + 1), unused).catch(() => { /* Solo es limpieza. */ })
    },
    /** Falta copiar a la carpeta algún original que la app tiene. */
    uncopied: () => lacking().some(key => inMemory(key) || waiting?.keys.has(key)),
    /** Algún original está solo en memoria: se perdería al salir de la página. */
    unsafe: () => lacking().some(key => inMemory(key) && !waiting?.keys.has(key)),
  }
}
