/**
 * Imágenes y tracks de cada dashboard (17-12): los originales viven en `dashboards/<nombre>/imagenes/` y `.../tracks/`,
 * con el nombre que tenían (24-12; si ya hay otro distinto con ese nombre, `_2`, `_3`…). El UIBoard guarda su huella y por
 * ella se encuentran, se llamen como se llamen: también los de antes del 24-12, que tienen la huella por nombre.
 * Se escriben al importarlos y nunca se modifican ni se sobrescriben. Solo «Quitar archivos sin usar» (Limpieza) borra los que no usan ni el dashboard ni sus copias.
 */
import { cleanDashboardName, DASHBOARDS_FOLDER, UIBOARD_EXTENSION } from './workFolder'
import type { WorkDirectoryHandle, WorkFileHandle } from './workFolder'
import { BACKUPS_FOLDER } from './workFolderBackups'

export const IMAGES_FOLDER = 'imagenes'
export const TRACKS_FOLDER = 'tracks'
const TRACK_TYPE = 'application/gpx+xml'
/** Extensiones de cada tipo; la primera es la que se pone si el nombre no trae ninguna suya. */
const EXTENSIONS: Readonly<Record<string, readonly string[]>> = { 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'], [TRACK_TYPE]: ['.gpx'] }
const IMAGE_ID = /^sha256:([0-9a-f]{64})$/
const TRACK_ID = /^[0-9a-f]{64}$/

function isNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
}
async function childFolder(parent: WorkDirectoryHandle, name: string) {
  try { return await parent.getDirectoryHandle(name) } catch (error) { if (isNotFound(error)) return null; throw error }
}
async function childFile(parent: WorkDirectoryHandle, name: string) {
  try { return await parent.getFileHandle(name) } catch (error) { if (isNotFound(error)) return null; throw error }
}

/** Tipo de un original por su nombre de archivo; `null` si no es una imagen ni un GPX. */
function typeOf(name: string) {
  const lower = name.toLowerCase()
  return Object.keys(EXTENSIONS).find(type => EXTENSIONS[type]!.some(extension => lower.endsWith(extension))) ?? null
}
/** Nombre de archivo limpio con la extensión de su tipo, partido en dos para poder numerarlo. */
export function resourceFileName(name: string, type: string): { base: string; extension: string } | null {
  const extensions = EXTENSIONS[type]
  if (!extensions) return null
  const extension = extensions.find(item => name.toLowerCase().endsWith(item))
  const base = cleanDashboardName(extension ? name.slice(0, -extension.length) : name)
  return { base: base || (type === TRACK_TYPE ? 'track' : 'imagen'), extension: extension ?? extensions[0]! }
}

/** Huellas ya calculadas de los archivos de una carpeta (mientras no cambien): se leen enteros una sola vez. */
const known = new WeakMap<WorkDirectoryHandle, Map<string, { stamp: string; hash: Promise<string> }>>()
async function hashOf(owner: WorkDirectoryHandle, folderName: string, file: WorkFileHandle) {
  const content = await file.getFile(), stamp = content.size + '·' + content.lastModified, key = folderName + '/' + file.name
  const cache = known.get(owner) ?? new Map<string, { stamp: string; hash: Promise<string> }>()
  known.set(owner, cache)
  const entry = cache.get(key)
  if (entry?.stamp === stamp) return entry.hash
  const hash = (async () => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await content.slice(0, content.size).arrayBuffer())),
    byte => byte.toString(16).padStart(2, '0')).join(''))()
  cache.set(key, { stamp, hash })
  hash.catch(() => cache.delete(key))
  return hash
}
/** El archivo con esa huella en `imagenes/` o `tracks/` del dashboard, sea cual sea su nombre. */
async function findFile(dashboard: WorkDirectoryHandle, folderName: string, hash: string): Promise<WorkFileHandle | null> {
  const folder = await childFolder(dashboard, folderName)
  if (!folder) return null
  const files: WorkFileHandle[] = []
  for await (const item of folder.values()) if (item.kind === 'file' && typeOf(item.name)) files.push(item)
  // Los de antes del 24-12 llevan la huella por nombre: se miran primero.
  files.sort((a, b) => Number(b.name.startsWith(hash)) - Number(a.name.startsWith(hash)))
  for (const file of files) { try { if (await hashOf(dashboard, folderName, file) === hash) return file } catch { /* Ilegible o borrado: se mira el siguiente. */ } }
  return null
}

/** Escribe el original con su nombre si su contenido aún no está. Nunca sobrescribe. Devuelve si lo escribió. */
async function writeOnce(dashboard: WorkDirectoryHandle, folderName: string, hash: string, name: string, type: string, blob: Blob) {
  const parts = resourceFileName(name, type)
  if (!parts || await findFile(dashboard, folderName, hash)) return false
  const folder = await dashboard.getDirectoryHandle(folderName, { create: true })
  let free = parts.base + parts.extension
  for (let n = 2; await childFile(folder, free); n++) free = `${parts.base}_${n}${parts.extension}`
  const file = await folder.getFileHandle(free, { create: true })
  try {
    const stream = await file.createWritable()
    try { await stream.write(blob); await stream.close() }
    catch (error) { try { await stream.abort() } catch { /* Conserva el error original. */ } throw error }
    if ((await file.getFile()).size !== blob.size) throw new Error(`No se pudo guardar «${free}» completo.`)
  } catch (error) {
    try { await folder.removeEntry(free) } catch { /* Se repetirá en el siguiente intento. */ }
    throw error
  }
  return true
}
/** Nombre con el que se guarda: el del UIBoard o, si no lo tiene (fondo de la Pizarra), el del propio archivo. */
const originalName = (blob: Blob, name?: string) => name || (blob instanceof File && !/^[0-9a-f]{64}\./.test(blob.name) ? blob.name : 'fondo')
export async function storeImage(dashboard: WorkDirectoryHandle, resourceId: string, blob: Blob, name?: string) {
  const hash = IMAGE_ID.exec(resourceId)?.[1]
  return hash && blob.type.startsWith('image/') ? writeOnce(dashboard, IMAGES_FOLDER, hash, originalName(blob, name), blob.type, blob) : false
}
export async function storeTrack(dashboard: WorkDirectoryHandle, fingerprint: string, blob: Blob, name?: string) {
  return TRACK_ID.test(fingerprint) ? writeOnce(dashboard, TRACKS_FOLDER, fingerprint, name || 'track', TRACK_TYPE, blob) : false
}

async function readResource(dashboard: WorkDirectoryHandle, folderName: string, hash: string | undefined): Promise<File | null> {
  const file = hash && await findFile(dashboard, folderName, hash)
  if (!file) return null
  const content = await file.getFile()
  return new File([content.slice(0, content.size)], file.name, { type: typeOf(file.name) ?? '' })
}
/** Lee una imagen del dashboard (PNG o JPEG); `null` si no está. */
export function readImage(dashboard: WorkDirectoryHandle, resourceId: string): Promise<File | null> {
  return readResource(dashboard, IMAGES_FOLDER, IMAGE_ID.exec(resourceId)?.[1])
}
export function readTrack(dashboard: WorkDirectoryHandle, fingerprint: string): Promise<File | null> {
  return readResource(dashboard, TRACKS_FOLDER, TRACK_ID.exec(fingerprint)?.[0])
}

/** Huella de cada original y el nombre que le da el UIBoard (vacío si no lo guarda: el fondo de la Pizarra). */
export interface ResourceReferences { images: Map<string, string>; tracks: Map<string, string> }
/** Imágenes y tracks que usa un UIBoard (su JSON ya leído). Tolera archivos antiguos o incompletos. */
export function referencedResources(data: unknown, into: ResourceReferences = { images: new Map(), tracks: new Map() }): ResourceReferences {
  const record = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const list = (value: unknown) => Array.isArray(value) ? value.map(record) : []
  const root = record(data), board = record(root.board), plan = record(root.plan), map = record(root.map)
  const background = record(board.backgroundImage).resourceId
  if (typeof background === 'string' && !into.images.has(background)) into.images.set(background, '')
  for (const image of [...list(board.images), ...list(plan.images)]) if (typeof image.resourceId === 'string') into.images.set(image.resourceId, typeof image.name === 'string' ? image.name : '')
  for (const gpx of list(map.gpx)) if (typeof gpx.fingerprint === 'string') into.tracks.set(gpx.fingerprint, typeof gpx.name === 'string' ? gpx.name : '')
  return into
}

/** Copia a otro dashboard los originales que faltan (Guardar como, copia recuperada). No sobrescribe nada. */
export async function copyResources(from: WorkDirectoryHandle, to: WorkDirectoryHandle, references: ResourceReferences) {
  for (const [id, name] of references.images) { const blob = await readImage(from, id); if (blob) await storeImage(to, id, blob, name) }
  for (const [id, name] of references.tracks) { const blob = await readTrack(from, id); if (blob) await storeTrack(to, id, blob, name) }
}

async function readReferences(file: WorkFileHandle, into: ResourceReferences) {
  try { referencedResources(JSON.parse(await (await file.getFile()).text()), into) } catch { throw new Error(`No se pudo leer «${file.name}».`) }
}

/**
 * Quita de `imagenes/` y `tracks/` los originales que no usan ni el dashboard ni ninguna de sus copias de seguridad.
 * Si algún archivo de ese dashboard no se puede leer, ese dashboard no se toca. Devuelve cuántos archivos quitó.
 */
export async function removeUnusedResources(root: WorkDirectoryHandle): Promise<number> {
  const dashboards = await childFolder(root, DASHBOARDS_FOLDER)
  if (!dashboards) return 0
  const backups = await childFolder(root, BACKUPS_FOLDER)
  let removed = 0
  for await (const dashboard of dashboards.values()) {
    if (dashboard.kind !== 'directory') continue
    const used: ResourceReferences = { images: new Map(), tracks: new Map() }
    try {
      for await (const item of dashboard.values()) if (item.kind === 'file' && item.name.toLowerCase().endsWith(UIBOARD_EXTENSION)) await readReferences(item, used)
      const copies = backups && await childFolder(backups, dashboard.name)
      if (copies) for await (const item of copies.values()) if (item.kind === 'file' && item.name.toLowerCase().endsWith(UIBOARD_EXTENSION)) await readReferences(item, used)
    } catch { continue }
    const hashes = new Set([...[...used.images.keys()].map(id => IMAGE_ID.exec(id)?.[1]), ...used.tracks.keys()])
    for (const folderName of [IMAGES_FOLDER, TRACKS_FOLDER]) {
      const folder = await childFolder(dashboard, folderName)
      if (!folder) continue
      const names: string[] = []
      // Solo imágenes y GPX: cualquier otro archivo que haya ahí no es de la app.
      for await (const item of folder.values()) {
        if (item.kind !== 'file' || !typeOf(item.name)) continue
        try { if (!hashes.has(await hashOf(dashboard, folderName, item))) names.push(item.name) } catch { /* Ilegible: se deja. */ }
      }
      for (const name of names) { try { await folder.removeEntry(name); removed++ } catch { /* Se intentará la próxima vez. */ } }
    }
  }
  return removed
}
