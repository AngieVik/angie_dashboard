/**
 * Ajustes de la app en la carpeta de trabajo (26-12, E5): `ajustes.json`, junto a la marca y no dentro de ella,
 * para que un corte al escribirlos nunca impida reconocer la carpeta.
 */
import { isNotFound, keepDamagedFile, writeText } from './dashboardData'
import type { WorkDirectoryHandle } from './workFolder'

export const SETTINGS_FILE = 'ajustes.json'
const SETTINGS_FORMAT = 'angie-ajustes'
const SETTINGS_VERSION = 1
const SETTINGS_MAX_BYTES = 1024 * 1024

export interface SettingsFile { savedAt: string; settings: unknown }

function parse(text: string) {
  try { return JSON.parse(text) as { format?: unknown; version?: unknown; savedAt?: unknown; settings?: unknown } | null } catch { return null }
}
/** `null` si no hay archivo, si se quedó vacío o si estaba dañado (se aparta con otro nombre). Error si es de una versión posterior o no se puede leer. */
export async function readSettingsFile(folder: WorkDirectoryHandle): Promise<SettingsFile | null> {
  let text: string
  try {
    const file = await (await folder.getFileHandle(SETTINGS_FILE)).getFile()
    if (file.size > SETTINGS_MAX_BYTES) throw new Error(`«${SETTINGS_FILE}» es demasiado grande.`)
    text = await file.text()
  } catch (error) { if (isNotFound(error)) return null; throw error }
  if (!text.trim()) return null
  const value = parse(text)
  if (value?.format === SETTINGS_FORMAT && Number.isSafeInteger(value.version) && (value.version as number) > SETTINGS_VERSION) throw new Error(`«${SETTINGS_FILE}» es de una versión posterior.`)
  if (value?.format !== SETTINGS_FORMAT || value.version !== SETTINGS_VERSION || typeof value.savedAt !== 'string' || !Number.isFinite(Date.parse(value.savedAt))) {
    await keepDamagedFile(folder, SETTINGS_FILE, text)
    return null
  }
  return { savedAt: new Date(value.savedAt).toISOString(), settings: value.settings }
}
export function writeSettingsFile(folder: WorkDirectoryHandle, file: SettingsFile) {
  return writeText(folder, SETTINGS_FILE, JSON.stringify({ format: SETTINGS_FORMAT, version: SETTINGS_VERSION, ...file }, null, 2) + '\n')
}
