/**
 * Copias de seguridad (paso C4, 17-12). Antes de que Guardar sobrescriba un dashboard, su versión anterior se copia a
 * `copias/<dashboard>/<dashboard>_<AAAA-MM-DD_HHMMSS>.uiboard.json`, como mucho una vez cada 10 minutos.
 * Rotación acordada con Angie: se conservan las 20 más recientes y, además, la última de cada uno de los 7 últimos días.
 * Una copia nunca sustituye al original: se recupera como dashboard nuevo.
 */
import { DASHBOARDS_FOLDER, UIBOARD_EXTENSION } from './workFolder'
import type { WorkDirectoryHandle, WorkFileHandle } from './workFolder'

export const BACKUPS_FOLDER = 'copias'
export const BACKUP_INTERVAL_MS = 10 * 60_000
export const BACKUP_KEEP_RECENT = 20
export const BACKUP_KEEP_DAYS = 7

function isNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
}
async function childFolder(parent: WorkDirectoryHandle, name: string) {
  try { return await parent.getDirectoryHandle(name) } catch (error) { if (isNotFound(error)) return null; throw error }
}

const pad = (value: number) => String(value).padStart(2, '0')
/** Sufijo de fecha local con segundos: 2026-12-17_193005. */
export function backupStamp(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}
const BACKUP_NAME = /_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})(?:_\d+)?\.uiboard\.json$/i
/** Fecha de una copia según su nombre; `null` si no es una copia de la app. */
export function backupDate(name: string): Date | null {
  const match = BACKUP_NAME.exec(name)
  if (!match) return null
  const [year = 0, month = 1, day = 1, hours = 0, minutes = 0, seconds = 0] = match.slice(1).map(Number)
  return new Date(year, month - 1, day, hours, minutes, seconds)
}

interface BackupFile { name: string; date: Date; handle: WorkFileHandle }
async function backupsIn(folder: WorkDirectoryHandle): Promise<BackupFile[]> {
  const files: BackupFile[] = []
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file') continue
    const date = backupDate(entry.name)
    if (date) files.push({ name: entry.name, date, handle: entry })
  }
  return files.sort((left, right) => right.date.getTime() - left.date.getTime())
}

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
/** Qué copias se borran: fuera de las 20 más recientes y que no sean la última de uno de los 7 últimos días. */
export function backupsToRemove(dates: readonly Date[], now: Date): number[] {
  const order = dates.map((date, index) => ({ date, index })).sort((left, right) => right.date.getTime() - left.date.getTime())
  const keep = new Set(order.slice(0, BACKUP_KEEP_RECENT).map(item => item.index))
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (BACKUP_KEEP_DAYS - 1)).getTime()
  const days = new Set<string>()
  for (const item of order) {
    if (item.date.getTime() < start) continue
    const key = dayKey(item.date)
    if (!days.has(key)) { days.add(key); keep.add(item.index) }
  }
  return order.filter(item => !keep.has(item.index)).map(item => item.index)
}

export async function rotateBackups(folder: WorkDirectoryHandle, now = new Date()): Promise<number> {
  const files = await backupsIn(folder)
  let removed = 0
  for (const index of backupsToRemove(files.map(file => file.date), now)) {
    const file = files[index]
    if (!file) continue
    try { await folder.removeEntry(file.name); removed++ } catch { /* Se intentará en la siguiente copia. */ }
  }
  return removed
}

/** Nombre del dashboard al que pertenece el archivo, si está en `dashboards/<nombre>/`. */
export async function dashboardNameOf(root: WorkDirectoryHandle, file: WorkFileHandle): Promise<string | null> {
  const path = await root.resolve(file)
  return path && path.length === 3 && path[0] === DASHBOARDS_FOLDER && path[1] ? path[1] : null
}

/**
 * Copia la versión que hay ahora en el disco antes de sobrescribirla. No hace nada si el archivo está vacío,
 * si no es un dashboard de la carpeta o si la última copia tiene menos de 10 minutos. Devuelve el nombre de la copia.
 */
export async function backupBeforeSave(root: WorkDirectoryHandle, file: WorkFileHandle, now = new Date()): Promise<string | null> {
  const dashboard = await dashboardNameOf(root, file)
  if (!dashboard) return null
  const current = await file.getFile()
  if (current.size === 0) return null
  const copies = await (await root.getDirectoryHandle(BACKUPS_FOLDER, { create: true })).getDirectoryHandle(dashboard, { create: true })
  const [latest] = await backupsIn(copies)
  if (latest && now.getTime() - latest.date.getTime() < BACKUP_INTERVAL_MS && latest.date.getTime() <= now.getTime()) return null
  const name = `${dashboard}_${backupStamp(now)}${UIBOARD_EXTENSION}`
  const target = await copies.getFileHandle(name, { create: true })
  const stream = await target.createWritable()
  try { await stream.write(current.slice(0, current.size)); await stream.close() }
  catch (error) { try { await stream.abort() } catch { /* Conserva el error original. */ } throw error }
  if ((await target.getFile()).size !== current.size) { try { await copies.removeEntry(name) } catch { /* Ver abajo. */ } throw new Error('La copia de seguridad no está completa.') }
  await rotateBackups(copies, now)
  return name
}

export interface BackupEntry { dashboard: string; name: string; date: Date; file: WorkFileHandle }
/** Todas las copias, de la más reciente a la más antigua. */
export async function listBackups(root: WorkDirectoryHandle): Promise<BackupEntry[]> {
  const folder = await childFolder(root, BACKUPS_FOLDER)
  if (!folder) return []
  const entries: BackupEntry[] = []
  for await (const dashboard of folder.values()) {
    if (dashboard.kind !== 'directory') continue
    for (const copy of await backupsIn(dashboard)) entries.push({ dashboard: dashboard.name, name: copy.name, date: copy.date, file: copy.handle })
  }
  return entries.sort((left, right) => right.date.getTime() - left.date.getTime())
}
