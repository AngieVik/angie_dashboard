import Dexie from 'dexie'
import type { DexieOptions } from 'dexie'
import { sameItems } from '../../platform/files/dashboardData'
import type { TimerRecord } from './timerTypes'
import { MAX_TIMER_SECONDS } from './timerEngine'
import { mergeTimers } from './timerMerge'

/** `changed`: se ha escrito; `damaged`: lo guardado no se podía leer y se ha apartado. */
interface TimerExchange { timers: TimerRecord[]; changed: boolean; damaged: boolean }
export interface InternalTimerRepository {
  /** `scope`: otro dashboard que quedó sin guardar; sin él, el abierto. */
  exchange(base: TimerRecord[], mine: TimerRecord[], scope?: string): Promise<TimerExchange>
  openScope(scope: string | null, carry: boolean): Promise<number>
  mergeTimers(run: (items: TimerRecord[], base: TimerRecord[]) => TimerRecord[]): Promise<{ items: TimerRecord[]; changed: boolean }>
  saveBase(scope: string, items: TimerRecord[]): Promise<void>
}
/** Un registro por dashboard (25-12). `base`: lo último igual en la carpeta y en este navegador. `revision` solo la leen versiones anteriores de la app. */
interface LocalTimerRecord { key: string; timers: unknown; revision?: number | string; base?: unknown }
/** Lista común de antes del 25-12: se pasa una vez al primer dashboard que se abre y queda intacta. */
const LEGACY_KEY = 'active', ADOPTED_KEY = 'comun-pasada'
interface RescuedTimerRecord { key: string; savedAt: string; record: LocalTimerRecord }
/** Temporizadores de un registro; `null` si no hay registro o está dañado. */
function readRecord(record: LocalTimerRecord | undefined) {
  if (!record) return null
  try { return validateTimers(record.timers) } catch { return null }
}
function createTimerDatabase(name = 'angie-dashboard-timers', options?: DexieOptions) {
  const db = new Dexie(name, options)
  db.version(1).stores({ timers: 'key' })
  return db
}
export class TimerRepository implements InternalTimerRepository {
  private key: string | null = null
  constructor(private readonly db: Dexie = createTimerDatabase()) {}
  /** Aparta un registro dañado sin perderlo. Dentro de una transacción. */
  private async rescue(record: LocalTimerRecord) {
    await this.db.table<RescuedTimerRecord, string>('timers').add({ key: `rescued:${crypto.randomUUID()}`, savedAt: new Date().toISOString(), record })
  }
  /** Lee, mezcla y guarda en una sola transacción: dos pestañas nunca se pisan. Sin registro o dañado, vale lo de esta pestaña. */
  async exchange(base: TimerRecord[], mine: TimerRecord[], scope?: string): Promise<TimerExchange> {
    const key = scope === undefined ? this.key : 'dashboard:' + scope
    if (key === null) return { timers: mine, changed: false, damaged: false }
    if (!this.db.isOpen()) await this.db.open()
    const table = this.db.table<LocalTimerRecord, string>('timers')
    return this.db.transaction('rw', table, async () => {
      const record = await table.get(key), stored = readRecord(record), damaged = Boolean(record) && !stored
      const timers = validateTimers(stored ? mergeTimers(base, mine, stored) : mine)
      if (stored ? sameItems(stored, timers) : !record && !timers.length) return { timers, changed: false, damaged }
      if (record && damaged) await this.rescue(record)
      // Sin la versión común de un registro dañado, la carpeta devuelve los suyos en la siguiente mezcla.
      await table.put({ ...(damaged ? {} : record), key, timers, revision: crypto.randomUUID() })
      return { timers, changed: true, damaged }
    })
  }
  /** Pasa a los temporizadores de otro dashboard. `carry`: el documento cambió de sitio y se lleva los suyos. Devuelve cuántos recibe de la lista común de antes. */
  async openScope(scope: string | null, carry: boolean): Promise<number> {
    const previous = this.key, key = scope && 'dashboard:' + scope
    this.key = key
    if (key === null) return 0
    if (!this.db.isOpen()) await this.db.open()
    const table = this.db.table<LocalTimerRecord, string>('timers')
    return this.db.transaction('rw', table, async () => {
      const add = async (from: string) => {
        const incoming = readRecord(await table.get(from))
        if (!incoming?.length) return 0
        const current = await table.get(key), stored = readRecord(current), ids = new Set(incoming.map(timer => timer.id))
        if (current && !stored) await this.rescue(current)
        await table.put({ ...(stored ? current : {}), key, timers: [...(stored ?? []).filter(timer => !ids.has(timer.id)), ...incoming], revision: crypto.randomUUID() })
        return incoming.length
      }
      if (carry && previous !== null) await add(previous)
      if (await table.get(ADOPTED_KEY)) return 0
      const adopted = await add(LEGACY_KEY)
      await table.put({ key: ADOPTED_KEY, timers: [] })
      return adopted
    })
  }
  async mergeTimers(run: (items: TimerRecord[], base: TimerRecord[]) => TimerRecord[]) {
    const key = this.key
    if (key === null) throw new Error('Ningún UIBoard abierto.')
    const table = this.db.table<LocalTimerRecord, string>('timers')
    return this.db.transaction('rw', table, async () => {
      const record = await table.get(key), items = record ? validateTimers(record.timers) : []
      let base: TimerRecord[] = []
      try { base = validateTimers(record?.base ?? []) } catch { /* Sin versión común se conserva todo. */ }
      const next = validateTimers(run(items, base))
      if (sameItems(items, next)) return { items: next, changed: false }
      await table.put({ ...record, key, timers: next, revision: crypto.randomUUID() })
      return { items: next, changed: true }
    })
  }
  async saveBase(scope: string, items: TimerRecord[]) {
    const table = this.db.table<LocalTimerRecord, string>('timers'), key = 'dashboard:' + scope
    await this.db.transaction('rw', table, async () => { await table.put({ timers: [], revision: 0, ...await table.get(key), key, base: items }) })
  }
}

export function validateTimers(value: unknown): TimerRecord[] {
  const invalid = () => { throw new Error('Datos internos de temporizadores inválidos') }
  if (!Array.isArray(value)) return invalid()
  const ids = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object') return invalid()
    const allowed = ['id', 'kind', 'note', 'status', 'elapsedMs', 'startedAt', 'alertActive', ...(item.kind === 'tzero' ? [] : ['durationSeconds'])]
    if (Object.keys(item).length !== allowed.length || Object.keys(item).some(key => !allowed.includes(key))) return invalid()
    if (typeof item.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.id) || ids.has(item.id)) return invalid()
    ids.add(item.id)
    if (!['tzero', 'tminus', 'advisory'].includes(item.kind) || !['idle', 'running', 'paused', 'completed'].includes(item.status)) return invalid()
    if (typeof item.note !== 'string' || typeof item.alertActive !== 'boolean' || !Number.isFinite(item.elapsedMs) || item.elapsedMs < 0) return invalid()
    if (item.status === 'running' ? !Number.isFinite(item.startedAt) : item.startedAt !== null) return invalid()
    const limit = item.kind === 'tzero' ? MAX_TIMER_SECONDS : item.durationSeconds
    if (!Number.isInteger(limit) || limit < 0 || limit > MAX_TIMER_SECONDS || item.elapsedMs > limit * 1000) return invalid()
    if (limit === 0 && item.status !== 'idle') return invalid()
    if (item.alertActive && item.status !== 'completed') return invalid()
    if (item.kind === 'tzero' && (item.status === 'completed' || item.alertActive)) return invalid()
    if (item.status === 'completed' && item.elapsedMs !== limit * 1000) return invalid()
    if (item.status === 'idle' && item.elapsedMs !== 0) return invalid()
  }
  return value as TimerRecord[]
}
