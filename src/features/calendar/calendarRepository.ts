import Dexie from 'dexie'
import type { DexieOptions } from 'dexie'
import { sameItems } from '../../platform/files/dashboardData'
import { parseCalendarEvent } from './calendarEvents'
import type { CalendarEvent } from './calendarEvents'

export interface CalendarStorage {
  loadEvents(): Promise<CalendarEvent[]>
  saveEvent(event: CalendarEvent): Promise<void>
  deleteEvent(id: string): Promise<void>
  openScope(scope: string | null, carry: boolean): Promise<number>
  merge(run: (items: CalendarEvent[], base: CalendarEvent[]) => CalendarEvent[]): Promise<{ items: CalendarEvent[]; changed: boolean }>
  saveBase(scope: string, items: CalendarEvent[]): Promise<void>
}
interface EventRecord { scope: string; id: string; event: unknown; revision: number }
/** `base`: lo último igual en la carpeta y en este navegador. El registro `LEGACY` dice que la agenda común ya se pasó a un dashboard. */
interface ScopeRecord { scope: string; base: CalendarEvent[] }
const LEGACY = '#comun'
class CalendarConflictError extends Error {
  constructor() { super('Este evento cambió en otra pestaña. Recarga la agenda antes de continuar.'); this.name = 'CalendarConflictError' }
}
/** Base nueva: la de antes del 25-12 (`angie-dashboard-calendar`, común a todos) se lee una vez y queda intacta. */
function createCalendarDatabase(name = 'angie-dashboard-calendar-dashboards', options?: DexieOptions) {
  const db = new Dexie(name, options)
  db.version(1).stores({ events: '[scope+id], scope', scopes: 'scope' })
  return db
}
export async function loadLegacyEvents(name = 'angie-dashboard-calendar', options?: DexieOptions): Promise<CalendarEvent[]> {
  if (!await Dexie.exists(name)) return []
  const db = new Dexie(name, options)
  db.version(1).stores({ events: 'id' })
  try {
    return (await db.table<{ event: unknown }, string>('events').toArray()).flatMap(record => { try { return [parseCalendarEvent(record.event)] } catch { return [] } })
  } finally { db.close() }
}
function revision(record?: EventRecord): number | null {
  if (!record) return null
  if (!Number.isSafeInteger(record.revision) || record.revision < 1 || record.revision >= Number.MAX_SAFE_INTEGER) throw new Error('Revisión de evento inválida.')
  return record.revision
}

export class CalendarRepository implements CalendarStorage {
  private revisions = new Map<string, number | null>()
  private scope: string | null = null
  constructor(private readonly db: Dexie = createCalendarDatabase(), private readonly legacy: () => Promise<CalendarEvent[]> = loadLegacyEvents) {}
  private get events() { return this.db.table<EventRecord, [string, string]>('events') }
  private get scopes() { return this.db.table<ScopeRecord, string>('scopes') }
  private required() { if (this.scope === null) throw new Error('Abre un UIBoard para usar la agenda.'); return this.scope }
  private async read(scope: string) {
    const records = await this.events.where('scope').equals(scope).toArray()
    return records.map(record => {
      const event = parseCalendarEvent(record.event)
      if (event.id !== record.id) throw new Error('Identificador de evento inválido.')
      return { event, revision: revision(record)! }
    })
  }
  async loadEvents() {
    const scope = this.scope
    if (scope === null) { this.revisions.clear(); return [] }
    const records = await this.read(scope)
    this.revisions = new Map(records.map(record => [record.event.id, record.revision]))
    return records.map(record => record.event)
  }
  async saveEvent(event: CalendarEvent) {
    const scope = this.required(), copy = parseCalendarEvent(event), expected = this.revisions.get(event.id) ?? null
    const next = await this.db.transaction('rw', this.events, async () => {
      const actual = revision(await this.events.get([scope, copy.id]))
      if (expected !== actual) throw new CalendarConflictError()
      const nextRevision = (actual ?? 0) + 1
      await this.events.put({ scope, id: copy.id, event: copy, revision: nextRevision })
      return nextRevision
    })
    this.revisions.set(copy.id, next)
  }
  async deleteEvent(id: string) {
    const scope = this.required(), expected = this.revisions.get(id) ?? null
    await this.db.transaction('rw', this.events, async () => {
      if (revision(await this.events.get([scope, id])) !== expected) throw new CalendarConflictError()
      await this.events.delete([scope, id])
    })
    this.revisions.delete(id)
  }
  /** `carry`: lleva al nuevo sitio la agenda abierta. La primera vez, el dashboard recibe la agenda común de antes; devuelve cuántos eventos. */
  async openScope(scope: string | null, carry: boolean) {
    const previous = this.scope
    this.scope = scope; this.revisions.clear()
    if (scope === null) return 0
    if (carry && previous !== null) {
      await this.db.transaction('rw', this.events, async () => {
        for (const { event } of await this.read(previous)) await this.put(scope, event)
      })
    }
    if (await this.scopes.get(LEGACY)) return 0
    const legacy = await this.legacy()
    return this.db.transaction('rw', this.events, this.scopes, async () => {
      if (await this.scopes.get(LEGACY)) return 0
      for (const event of legacy) await this.put(scope, event)
      await this.scopes.put({ scope: LEGACY, base: [] })
      return legacy.length
    })
  }
  private async put(scope: string, event: CalendarEvent) {
    const actual = revision(await this.events.get([scope, event.id]))
    await this.events.put({ scope, id: event.id, event, revision: (actual ?? 0) + 1 })
  }
  async merge(run: (items: CalendarEvent[], base: CalendarEvent[]) => CalendarEvent[]) {
    const scope = this.required()
    return this.db.transaction('rw', this.events, this.scopes, async () => {
      const items = (await this.read(scope)).map(record => record.event), next = run(items, (await this.scopes.get(scope))?.base ?? [])
      if (sameItems(items, next)) return { items: next, changed: false }
      const before = new Map(items.map(event => [event.id, event])), kept = new Set(next.map(event => event.id))
      for (const event of next) { const old = before.get(event.id); if (!old || !sameItems([old], [event])) await this.put(scope, event) }
      for (const id of before.keys()) if (!kept.has(id)) await this.events.delete([scope, id])
      return { items: next, changed: true }
    })
  }
  async saveBase(scope: string, items: CalendarEvent[]) { await this.scopes.put({ scope, base: items }) }
}
