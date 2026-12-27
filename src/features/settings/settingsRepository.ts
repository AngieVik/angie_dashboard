import Dexie from 'dexie'
import type { DexieOptions } from 'dexie'
import { emptySettings, validateSettings } from './appSettings'
import type { AppSettings } from './appSettings'
import { validateSavedDesktopViews } from './savedDesktopViews'

interface SettingsSnapshot { settings: AppSettings; revision: number | null }
export interface SettingsStorage {
  load(): Promise<SettingsSnapshot>
  save(settings: AppSettings, expectedRevision: number | null): Promise<number>
  /** Guarda aparte los ajustes dañados y deja los predeterminados. */
  repair?(): Promise<void>
}
/** `savedAt`: cuándo se guardaron, para compararlos con `ajustes.json`; `folders`: carpetas de trabajo con las que ya se han puesto en común. */
interface SettingsRecord { key: string; settings: unknown; revision: number; savedAt?: string; folders?: string[] }
/** Ajustes guardados en este navegador, para ponerlos en común con la carpeta. `revision: null`: nunca se han guardado. */
export interface SharedSettings { settings: AppSettings; revision: number | null; savedAt: string | null; folders: string[] }
const KNOWN_FOLDERS_LIMIT = 20
interface RescuedSettings { key: string; savedAt: string; record: unknown }
export class SettingsConflictError extends Error {
  constructor() { super('Configuración modificada en otra pestaña.'); this.name = 'SettingsConflictError' }
}
export class SettingsDataError extends Error {
  constructor() { super('La configuración guardada está dañada.'); this.name = 'SettingsDataError' }
}
function createSettingsDatabase(name = 'angie-dashboard-settings', options?: DexieOptions) {
  const db = new Dexie(name, options)
  db.version(1).stores({ settings: 'key' })
  return db
}
function recordRevision(record?: SettingsRecord): number | null {
  if (!record) return null
  if (!Number.isSafeInteger(record.revision) || record.revision < 1 || record.revision >= Number.MAX_SAFE_INTEGER) throw new SettingsDataError()
  return record.revision
}
function readRecord(record?: SettingsRecord) {
  const revision = recordRevision(record)
  if (!record) return { settings: emptySettings(), revision }
  try { return { settings: validateSettings(record.settings), revision } } catch { throw new SettingsDataError() }
}
/** Hora del guardado, siempre posterior a la anterior: un reloj atrasado no hace que un cambio nuevo parezca viejo. */
function nextSavedAt(previous: unknown) {
  const last = typeof previous === 'string' ? Date.parse(previous) : NaN
  return new Date(Number.isFinite(last) ? Math.max(Date.now(), last + 1) : Date.now()).toISOString()
}
const knownFolders = (record?: SettingsRecord) => Array.isArray(record?.folders) ? record.folders.filter(id => typeof id === 'string') : []
/** Las vistas guardadas se mantienen si se pueden leer, como al restablecer los valores predeterminados. */
function readableViews(record: SettingsRecord) {
  try { return validateSavedDesktopViews((record.settings as Partial<AppSettings>).savedDesktopViews) } catch { return [] }
}
export class SettingsRepository implements SettingsStorage {
  constructor(private readonly db: Dexie = createSettingsDatabase()) {}
  async load() {
    if (!this.db.isOpen()) await this.db.open()
    return readRecord(await this.db.table<SettingsRecord, string>('settings').get('active'))
  }
  async repair() {
    if (!this.db.isOpen()) await this.db.open()
    const table = this.db.table<SettingsRecord | RescuedSettings, string>('settings')
    await this.db.transaction('rw', table, async () => {
      const record = await table.get('active') as SettingsRecord | undefined
      // Otra pestaña ya los ha restablecido: no se toca nada.
      try { readRecord(record); return } catch { /* Sigue dañada. */ }
      await table.add({ key: `rescued:${crypto.randomUUID()}`, savedAt: new Date().toISOString(), record })
      await table.put({ key: 'active', settings: { ...emptySettings(), savedDesktopViews: readableViews(record!) }, revision: 1, savedAt: nextSavedAt(record?.savedAt), folders: knownFolders(record) })
    })
  }
  async save(settings: AppSettings, expectedRevision: number | null) {
    const copy = validateSettings(settings)
    if (!this.db.isOpen()) await this.db.open()
    const table = this.db.table<SettingsRecord, string>('settings')
    return this.db.transaction('rw', table, async () => {
      const current = await table.get('active'), actual = recordRevision(current)
      if (actual !== expectedRevision) throw new SettingsConflictError()
      const revision = (actual ?? 0) + 1
      await table.put({ key: 'active', settings: copy, revision, savedAt: nextSavedAt(current?.savedAt), folders: knownFolders(current) })
      return revision
    })
  }
  async loadShared(): Promise<SharedSettings> {
    if (!this.db.isOpen()) await this.db.open()
    const record = await this.db.table<SettingsRecord, string>('settings').get('active')
    return { ...readRecord(record), savedAt: record?.savedAt ?? null, folders: knownFolders(record) }
  }
  /** Apunta que ya coinciden con los de la carpeta; con `settings`, los sustituye por ellos. `false` si han cambiado mientras tanto. */
  async share(folder: string, savedAt: string, expectedRevision: number | null, settings?: AppSettings) {
    const copy = settings && validateSettings(settings)
    if (!this.db.isOpen()) await this.db.open()
    const table = this.db.table<SettingsRecord, string>('settings')
    return this.db.transaction('rw', table, async () => {
      const current = await table.get('active')
      if (recordRevision(current) !== expectedRevision || !copy && !current) return false
      const folders = [folder, ...knownFolders(current).filter(id => id !== folder)].slice(0, KNOWN_FOLDERS_LIMIT)
      await table.put({ key: 'active', settings: copy ?? current!.settings, revision: copy ? (expectedRevision ?? 0) + 1 : expectedRevision!, savedAt, folders })
      return true
    })
  }
}
