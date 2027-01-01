/**
 * Agenda y temporizadores de cada dashboard (25-12, E5): `dashboards/<nombre>/calendario.json` y `temporizadores.json`.
 * El navegador guarda la copia de trabajo y la carpeta, la que viaja con el dashboard. Se juntan elemento a elemento con la
 * última versión común (`base`): lo cambiado en un solo lado gana y lo cambiado en los dos nunca borra nada.
 */
import type { WorkDirectoryHandle } from './workFolder'

export const CALENDAR_FILE = 'calendario.json'
export const TIMERS_FILE = 'temporizadores.json'
export const DASHBOARD_DATA_FILES = [CALENDAR_FILE, TIMERS_FILE] as const
const DATA_VERSION = 1
const DATA_MAX_BYTES = 8 * 1024 * 1024

export interface DataItem { id: string }
/** Archivo de una versión posterior de la app: no se toca. */
export class NewerDataError extends Error {
  constructor(name: string) { super(`«${name}» se guardó con una versión más nueva de Angie. Actualiza la app para usarlo.`); this.name = 'NewerDataError' }
}

export function isNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
}
/** Contenido comparable de un elemento, sin depender del orden de sus campos. */
function content(item: object | undefined) {
  return item && JSON.stringify(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
}
/** Sin mirar el orden: cada equipo tiene el suyo y, si contara, se reescribirían el archivo uno a otro sin parar. */
export function sameItems(left: readonly DataItem[], right: readonly DataItem[]) {
  const others = new Map(right.map(item => [item.id, item]))
  return left.length === right.length && left.every(item => content(item) === content(others.get(item.id)))
}

/** Mezcla de tres vías por `id`. Cambiado en los dos lados: gana el de este equipo; borrado en uno y cambiado en otro: se conserva. */
export function mergeItems<T extends DataItem>(base: readonly T[], local: readonly T[], file: readonly T[]): T[] {
  const bases = new Map(base.map(item => [item.id, item])), files = new Map(file.map(item => [item.id, item]))
  const locals = new Set(local.map(item => item.id))
  const pick = (id: string, mine: T | undefined) => {
    const common = content(bases.get(id)), theirs = files.get(id)
    if (content(theirs) === common) return mine
    if (content(mine) === common) return theirs
    return mine ?? theirs
  }
  return [...local.map(item => pick(item.id, item)), ...file.filter(item => !locals.has(item.id)).map(item => pick(item.id, undefined))]
    .filter((item): item is T => item !== undefined)
}

export interface DataFile<T> { items: T[] | null; /** Texto que no se pudo leer; se aparta antes de volver a escribir. */ damaged: string | null }
/** `items: null` si no hay archivo (o se quedó vacío a medio escribir) o si está dañado. */
export async function readDataFile<T>(folder: WorkDirectoryHandle, name: string, parse: (items: unknown) => T[]): Promise<DataFile<T>> {
  let text: string
  try {
    const file = await (await folder.getFileHandle(name)).getFile()
    if (file.size > DATA_MAX_BYTES) throw new Error(`«${name}» es demasiado grande.`)
    text = await file.text()
  } catch (error) { if (isNotFound(error)) return { items: null, damaged: null }; throw error }
  if (!text.trim()) return { items: null, damaged: null }
  try {
    const value = JSON.parse(text) as { format?: unknown; version?: unknown; items?: unknown }
    if (value.format === name && Number.isSafeInteger(value.version) && (value.version as number) > DATA_VERSION) throw new NewerDataError(name)
    if (value.format !== name || value.version !== DATA_VERSION) throw new Error('Formato desconocido.')
    return { items: parse(value.items), damaged: null }
  } catch (error) { if (error instanceof NewerDataError) throw error; return { items: null, damaged: text } }
}

export async function writeText(folder: WorkDirectoryHandle, name: string, text: string) {
  const stream = await (await folder.getFileHandle(name, { create: true })).createWritable()
  try { await stream.write(text); await stream.close() }
  catch (error) { try { await stream.abort() } catch { /* Conserva el error original. */ } throw error }
}
export function writeDataFile(folder: WorkDirectoryHandle, name: string, items: readonly DataItem[]) {
  return writeText(folder, name, JSON.stringify({ format: name, version: DATA_VERSION, items }, null, 2) + '\n')
}
/** Un archivo ilegible se conserva aparte, con la hora en el nombre. Devuelve ese nombre. */
export async function keepDamagedFile(folder: WorkDirectoryHandle, name: string, text: string, now = new Date()) {
  const copy = name.replace(/\.json$/, `_dañado_${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_')}.json`)
  await writeText(folder, copy, text)
  return copy
}
/** Copia la agenda y los temporizadores de un dashboard a otro recién creado (copia de seguridad recuperada). */
export async function copyDashboardData(from: WorkDirectoryHandle, to: WorkDirectoryHandle) {
  for (const name of DASHBOARD_DATA_FILES) {
    let text: string
    try {
      const file = await (await from.getFileHandle(name)).getFile()
      if (file.size > DATA_MAX_BYTES) continue // Tampoco se podría abrir.
      text = await file.text()
    } catch (error) { if (isNotFound(error)) continue; throw error }
    await writeText(to, name, text)
  }
}
