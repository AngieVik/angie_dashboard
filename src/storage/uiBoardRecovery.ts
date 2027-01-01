import Dexie from 'dexie'
import type { Table } from 'dexie'
import { validateDocument } from '../domain/document/validateDocument'
import type { UIBoardData } from '../domain/document/types'
import type { SaveFileHandle } from '../platform/files/fileHandleTypes'
import { INPUT_BUDGETS } from '../domain/input/inputBudgets'

export interface RecoverySnapshot {
  data: UIBoardData
  savedAt: string
  fileHandle?: SaveFileHandle
  fileFingerprint: string | null
  fileName: string | null
  fileSavedAt: string | null
  fileDirty: boolean
}
interface RecoveryRecord extends RecoverySnapshot { key: string; token: string }

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}

function isFileName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= INPUT_BUDGETS.textCharacters && value.trim().length > 0
}

function isFileHandle(value: unknown): value is SaveFileHandle {
  if (!value || typeof value !== 'object') return false
  const handle = value as Partial<SaveFileHandle>
  return (!('kind' in value) || value.kind === 'file')
    && (handle.name === undefined || isFileName(handle.name))
    && typeof handle.getFile === 'function' && typeof handle.createWritable === 'function' && typeof handle.queryPermission === 'function'
    && (handle.requestPermission === undefined || typeof handle.requestPermission === 'function')
    && (handle.isSameEntry === undefined || typeof handle.isSameEntry === 'function')
}

export class RecoveryConflictError extends Error {
  constructor() { super('Copia local modificada en otra pestaña.'); this.name = 'RecoveryConflictError' }
}

export interface UIBoardRecovery {
  load(): Promise<RecoverySnapshot | null>
  save(snapshot: RecoverySnapshot): Promise<void>
  clear(): Promise<void>
  allData(): Promise<unknown[]>
}

/** Coordinación entre pestañas: sessionStorage sobrevive a la recarga de la misma pestaña; Web Locks dice qué ranuras están vivas. */
export interface RecoveryTabs {
  storedKey(): string | null
  rememberKey(key: string): void
  /** Retiene la ranura mientras viva la pestaña; `false` si otra pestaña ya la tiene. */
  hold(key: string): Promise<boolean>
  newKey(): string
}
const TAB_KEY = 'angie-uiboard-recovery-slot'
function browserTabs(name: string): RecoveryTabs | null {
  if (typeof navigator === 'undefined' || !navigator.locks || typeof sessionStorage === 'undefined') return null
  return {
    storedKey: () => { try { return sessionStorage.getItem(TAB_KEY) } catch { return null } },
    rememberKey: key => { try { sessionStorage.setItem(TAB_KEY, key) } catch { /* Sin sessionStorage la recarga elige la ranura más reciente libre. */ } },
    hold: key => new Promise<boolean>(resolve => {
      void navigator.locks.request(`${name}:${key}`, { ifAvailable: true }, lock => {
        resolve(Boolean(lock))
        return lock ? new Promise<void>(() => { /* Se retiene hasta cerrar la pestaña. */ }) : undefined
      }).catch(() => resolve(false))
    }),
    newKey: () => crypto.randomUUID(),
  }
}

/**
 * Una ranura por pestaña, sobrescrita en transacción. Así dos pestañas no se disputan la copia.
 * Al recargar, la pestaña recupera su ranura; una pestaña nueva adopta la ranura libre más reciente
 * (la de una pestaña cerrada); una pestaña duplicada continúa con una copia propia.
 * Sin Web Locks se usa la ranura única de siempre («active»).
 */
export class UIBoardRecoveryRepository implements UIBoardRecovery {
  private readonly db: Dexie
  private readonly table: Table<RecoveryRecord, string>
  private readonly tabs: RecoveryTabs | null
  private expectedToken: string | null = null
  private key: string | null = null

  constructor(name = 'angie-uiboard', tabs: RecoveryTabs | null = browserTabs(name)) {
    this.db = new Dexie(name)
    this.db.version(1).stores({ recovery: 'key' })
    this.table = this.db.table<RecoveryRecord, string>('recovery')
    this.tabs = tabs
  }

  private async slot(): Promise<string> {
    if (this.key) return this.key
    const tabs = this.tabs
    if (!tabs) return this.key = 'active'
    const stored = tabs.storedKey()
    if (stored && await tabs.hold(stored)) return this.adopt(stored)
    const records = (await this.table.toArray()).filter(record => record.key !== stored)
      .sort((left, right) => (right.savedAt ?? '').localeCompare(left.savedAt ?? ''))
    if (stored) {
      // Pestaña duplicada: su ranura la tiene la original. Sigue con una copia propia.
      const key = tabs.newKey()
      await tabs.hold(key)
      const source = await this.table.get(stored)
      if (source) await this.table.put({ ...source, key, token: crypto.randomUUID() })
      return this.adopt(key)
    }
    for (const record of records) if (await tabs.hold(record.key)) return this.adopt(record.key)
    const key = tabs.newKey()
    await tabs.hold(key)
    return this.adopt(key)
  }
  private adopt(key: string) { this.tabs?.rememberKey(key); return this.key = key }

  async load(): Promise<RecoverySnapshot | null> {
    const key = await this.slot()
    const record = await this.table.get(key)
    this.expectedToken = record?.token ?? null
    if (!record) return null
    const result = validateDocument(record.data)
    if (!result.success) throw new Error('La copia local no contiene datos válidos de UIBoard.')
    if (record.key !== key || typeof record.token !== 'string' || !record.token || typeof record.fileDirty !== 'boolean' || !isTimestamp(record.savedAt)) {
      throw new Error('No se pudo comprobar la copia local.')
    }
    const fileNameValid = record.fileName === null || isFileName(record.fileName)
    const fileSavedAtValid = record.fileSavedAt === null || isTimestamp(record.fileSavedAt)
    const fingerprintValid = record.fileFingerprint === null || typeof record.fileFingerprint === 'string' && /^[0-9a-f]{64}$/.test(record.fileFingerprint)
    const accessValid = fingerprintValid && (record.fileHandle === undefined || isFileHandle(record.fileHandle) && record.fileFingerprint !== null)
    // Losing the fingerprint must also detach the handle: otherwise the next
    // save could overwrite external changes without a comparison.
    return { data: result.document, savedAt: record.savedAt,
      fileHandle: accessValid ? record.fileHandle : undefined,
      fileFingerprint: accessValid ? record.fileFingerprint : null,
      fileName: fileNameValid ? record.fileName : null,
      fileSavedAt: fileSavedAtValid ? record.fileSavedAt : null,
      fileDirty: record.fileDirty || !fileNameValid || !fileSavedAtValid || !accessValid }
  }

  async save(snapshot: RecoverySnapshot): Promise<void> {
    const token = crypto.randomUUID(), key = await this.slot()
    await this.db.transaction('rw', this.table, async () => {
      const previous = await this.table.get(key)
      if ((previous?.token ?? null) !== this.expectedToken) throw new RecoveryConflictError()
      await this.table.put({ ...snapshot, key, token })
    })
    this.expectedToken = token
  }

  /** Los UIBoard de todas las pestañas, sin validar: la limpieza respeta lo que usan aunque esté sin guardar. */
  async allData(): Promise<unknown[]> { return (await this.table.toArray()).map(record => record.data) }

  async clear(): Promise<void> {
    const key = await this.slot()
    await this.db.transaction('rw', this.table, async () => {
      const previous = await this.table.get(key)
      // Closing this tab must leave another tab's recovery untouched.
      if ((previous?.token ?? null) !== this.expectedToken) return
      await this.table.delete(key)
    })
    this.expectedToken = null
  }
}
