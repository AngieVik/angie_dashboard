/**
 * Limpieza de la carpeta de trabajo (17-12, opción «automática + papelera» de Angie).
 * - Automática: registros de sesión ya inútiles y restos `en_uso.json` de la versión anterior.
 * - Papelera: un dashboard (con sus copias de seguridad) se mueve a `papelera/<nombre>_<fecha>/`, se puede restaurar y solo se borra al vaciarla.
 * El navegador no puede mover carpetas: mover = copiar, comprobar la copia y después borrar el original.
 * Si la copia no queda completa, el original no se toca.
 */
import { DASHBOARDS_FOLDER, SESSION_FILE_LIMIT, SESSIONS_FOLDER, nextDashboardName, parseSession, sessionState } from './workFolder'
import type { WorkDirectoryHandle, WorkFileHandle } from './workFolder'
import { BACKUPS_FOLDER } from './workFolderBackups'

export const TRASH_FOLDER = 'papelera'
/** Dentro de cada entrada de la papelera, las copias de seguridad del dashboard (C4). */
export const TRASH_BACKUPS = '_copias'
/** Restos del primer aviso «en uso» (C3, primera versión). */
export const LEGACY_LOCK_FILE = 'en_uso.json'
/** Una sesión «Sin respuesta» se conserva una semana por si vuelve; después ya no aporta nada. */
export const SESSION_KEEP_MS = 7 * 24 * 60 * 60_000
export const SAVER_KEEP_MS = 24 * 60 * 60_000

export class CleanupError extends Error {
  constructor(message: string) { super(message); this.name = 'CleanupError' }
}

function isNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
}
async function childFolder(parent: WorkDirectoryHandle, name: string) {
  try { return await parent.getDirectoryHandle(name) } catch (error) { if (isNotFound(error)) return null; throw error }
}
async function entriesOf(folder: WorkDirectoryHandle) {
  const entries: (WorkDirectoryHandle | WorkFileHandle)[] = []
  for await (const entry of folder.values()) entries.push(entry)
  return entries
}

/**
 * Borra los registros de sesión cerrados (los que guardaron, tras un día) y los «Sin respuesta» de más de 7 días, y el `en_uso.json` antiguo.
 * Nunca toca el registro de `ownSession`. Un registro ilegible se deja. Devuelve cuántos archivos quitó.
 */
export async function pruneDashboard(dashboard: WorkDirectoryHandle, ownSession: string, now = new Date()): Promise<number> {
  let removed = 0
  const time = now.getTime()
  const sessions = await childFolder(dashboard, SESSIONS_FOLDER)
  if (sessions) {
    for (const entry of await entriesOf(sessions)) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
      try {
        const file = await entry.getFile()
        if (file.size > SESSION_FILE_LIMIT) continue
        const record = parseSession(await file.text())
        if (!record || record.session === ownSession) continue
        const state = sessionState(record, time)
        const age = time - Date.parse(record.lastSignal)
        // Una sesión cerrada que guardó se conserva un día: sirve para decir quién cambió el archivo a quien siga abierto.
        const closedDone = state === 'Cerrada' && (!record.savedAt || age >= SAVER_KEEP_MS)
        if (closedDone || (state === 'Sin respuesta' && age >= SESSION_KEEP_MS)) { await sessions.removeEntry(entry.name); removed++ }
      } catch { /* Un registro que no se puede leer o borrar no impide seguir. */ }
    }
  }
  try { await dashboard.removeEntry(LEGACY_LOCK_FILE); removed++ } catch { /* No estaba. */ }
  return removed
}

/** Copia una carpeta entera (archivos binarios incluidos) y comprueba el tamaño de cada archivo copiado. */
async function copyTree(from: WorkDirectoryHandle, to: WorkDirectoryHandle) {
  for (const entry of await entriesOf(from)) {
    if (entry.kind === 'directory') { await copyTree(entry, await to.getDirectoryHandle(entry.name, { create: true })); continue }
    const source = await entry.getFile()
    const target = await to.getFileHandle(entry.name, { create: true })
    const stream = await target.createWritable()
    try { await stream.write(source.slice(0, source.size)); await stream.close() }
    catch (error) { try { await stream.abort() } catch { /* Conserva el error original. */ } throw error }
    if ((await target.getFile()).size !== source.size) throw new CleanupError(`La copia de «${entry.name}» no está completa.`)
  }
}

/** Copia `name` de `from` a `to` con el nombre `targetName`, la comprueba y borra el original. */
async function moveFolder(from: WorkDirectoryHandle, name: string, to: WorkDirectoryHandle, targetName: string) {
  const source = await childFolder(from, name)
  if (!source) throw new CleanupError(`«${name}» ya no existe.`)
  const target = await to.getDirectoryHandle(targetName, { create: true })
  try { await copyTree(source, target) }
  catch (error) {
    // La copia a medias se retira; el original sigue intacto.
    try { await to.removeEntry(targetName, { recursive: true }) } catch { /* Queda en la papelera, sin pérdida. */ }
    throw error
  }
  await from.removeEntry(name, { recursive: true })
}

const pad = (value: number) => String(value).padStart(2, '0')
/** Sufijo de fecha local: 2026-12-17_1930. */
export function trashStamp(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`
}
const TRASH_NAME = /^(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(?:_\d+)?$/

export interface TrashEntry { folder: string; name: string; deletedAt: Date | null }
/** Nombre original y fecha de una entrada de la papelera. */
export function parseTrashName(folder: string): TrashEntry {
  const match = TRASH_NAME.exec(folder)
  if (!match) return { folder, name: folder, deletedAt: null }
  const [, name = folder, ...parts] = match
  const [year = 0, month = 1, day = 1, hours = 0, minutes = 0] = parts.map(Number)
  return { folder, name, deletedAt: new Date(year, month - 1, day, hours, minutes) }
}

export async function listTrash(root: WorkDirectoryHandle): Promise<TrashEntry[]> {
  const trash = await childFolder(root, TRASH_FOLDER)
  if (!trash) return []
  return (await entriesOf(trash)).filter(entry => entry.kind === 'directory').map(entry => parseTrashName(entry.name))
    .sort((left, right) => (right.deletedAt?.getTime() ?? 0) - (left.deletedAt?.getTime() ?? 0))
}

/** Mueve `dashboards/<name>` a `papelera/<name>_<fecha>` (con _2, _3 si coincide). Devuelve el nombre en la papelera. */
export async function moveDashboardToTrash(root: WorkDirectoryHandle, name: string, now = new Date()): Promise<string> {
  const dashboards = await childFolder(root, DASHBOARDS_FOLDER)
  if (!dashboards) throw new CleanupError(`«${name}» ya no existe.`)
  const trash = await root.getDirectoryHandle(TRASH_FOLDER, { create: true })
  const existing = new Set((await entriesOf(trash)).map(entry => entry.name.toLowerCase()))
  const base = `${name}_${trashStamp(now)}`
  let target = base
  for (let index = 2; existing.has(target.toLowerCase()); index++) target = `${base}_${index}`
  await moveFolder(dashboards, name, trash, target)
  // Sus copias de seguridad viajan con él.
  const copies = await childFolder(root, BACKUPS_FOLDER)
  if (copies && await childFolder(copies, name)) await moveFolder(copies, name, await trash.getDirectoryHandle(target), TRASH_BACKUPS)
  return target
}

/** Devuelve una entrada de la papelera a `dashboards/` con su nombre (o _2, _3 si ya existe). Devuelve el nombre final. */
export async function restoreFromTrash(root: WorkDirectoryHandle, folder: string): Promise<string> {
  const trash = await childFolder(root, TRASH_FOLDER)
  if (!trash) throw new CleanupError('La papelera está vacía.')
  const dashboards = await root.getDirectoryHandle(DASHBOARDS_FOLDER, { create: true })
  const target = nextDashboardName(parseTrashName(folder).name, (await entriesOf(dashboards)).map(entry => entry.name))
  const source = await childFolder(trash, folder)
  if (source && await childFolder(source, TRASH_BACKUPS)) {
    await moveFolder(source, TRASH_BACKUPS, await root.getDirectoryHandle(BACKUPS_FOLDER, { create: true }), target)
  }
  await moveFolder(trash, folder, dashboards, target)
  return target
}

/** Borra definitivamente todo lo que hay en la papelera. Devuelve cuántos dashboards borró. */
export async function emptyTrash(root: WorkDirectoryHandle): Promise<number> {
  const trash = await childFolder(root, TRASH_FOLDER)
  if (!trash) return 0
  let removed = 0
  for (const entry of await entriesOf(trash)) { await trash.removeEntry(entry.name, { recursive: true }); if (entry.kind === 'directory') removed++ }
  return removed
}
