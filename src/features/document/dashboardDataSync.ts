import { CALENDAR_FILE, keepDamagedFile, mergeItems, readDataFile, sameItems, TIMERS_FILE, writeDataFile } from '../../platform/files/dashboardData'
import type { DataItem } from '../../platform/files/dashboardData'
import type { WorkDirectoryHandle } from '../../platform/files/workFolder'

/** Dashboard abierto: `scope` identifica su agenda y sus temporizadores en este navegador; `folder`, su carpeta si se puede usar. */
export interface DashboardDataTarget { scope: string; folder: WorkDirectoryHandle | null }
/** Lo que la agenda y los temporizadores ofrecen para ser de cada dashboard. */
export interface DashboardDataSource<T extends DataItem> {
  subscribe(listener: () => void): () => void
  /** Pasa a otro dashboard (`null`: ninguno). `carry`: el mismo documento cambió de sitio y se lleva lo suyo. Devuelve cuántos elementos comunes de antes del 25-12 recibe. */
  switchScope(scope: string | null, carry: boolean): Promise<number>
  /** Mezcla y guarda de una vez en este navegador. `null` si ahora no puede (cambios sin confirmar). */
  merge(run: (items: T[], base: T[]) => T[]): Promise<T[] | null>
  saveBase(scope: string, items: T[]): Promise<void>
  parse(items: unknown): T[]
}
interface Snapshot { active: boolean; documentGeneration: number; fileBusy: boolean; replacing: boolean; fileName: string | null; fileSavedAt: string | null; document: { document: { title: string } } }
interface Context {
  document: { getSnapshot(): Snapshot; subscribe(listener: () => void): () => void; dataTarget(): Promise<DashboardDataTarget | null> }
  calendar: DashboardDataSource<DataItem>
  timers: DashboardDataSource<DataItem>
  /** Avisos y cuenta atrás en marcha, que dejan de sonar al cerrar su dashboard. */
  runningAlarms(): number
  onAdopted(events: number, timers: number): void
  onClosedRunning(title: string, count: number): void
  onError(file: string, error: unknown): void
  onDamaged(file: string, copy: string): void
  lock?<T>(name: string, run: () => Promise<T>): Promise<T>
}
const WRITE_DELAY_MS = 600

/** Une cada dashboard con su agenda y sus temporizadores. Ningún fallo de la carpeta detiene la app: el navegador tiene su copia y se reintenta. */
export function createDashboardDataSync(context: Context) {
  const sources = [[CALENDAR_FILE, context.calendar], [TIMERS_FILE, context.timers]] as const
  const lock = context.lock ?? ((_name: string, run: () => Promise<unknown>) => run()) as NonNullable<Context['lock']>
  let current: { scope: string | null; generation: number; title: string } = { scope: null, generation: -1, title: '' }
  let queue = Promise.resolve(), queued = false, timer: ReturnType<typeof setTimeout> | undefined
  let seen = ''
  const failed = new Set<string>()

  async function follow(target: DashboardDataTarget | null, snapshot: Snapshot) {
    const scope = target?.scope ?? null, title = snapshot.document.document.title
    if (scope === current.scope) { current = { scope, generation: snapshot.documentGeneration, title }; return }
    const carry = Boolean(scope && current.scope) && current.generation === snapshot.documentGeneration
    const running = current.scope && !carry ? context.runningAlarms() : 0, closed = current.title
    current = { scope, generation: snapshot.documentGeneration, title }
    failed.clear()
    const [events = 0, timers = 0] = await Promise.all(sources.map(async ([name, source]) => {
      try { return await source.switchScope(scope, carry) } catch (error) { failed.add(name); context.onError(name, error); return 0 }
    }))
    if (running) context.onClosedRunning(closed, running)
    if (events || timers) context.onAdopted(events, timers)
  }
  async function syncFile(name: string, source: DashboardDataSource<DataItem>, scope: string, folder: WorkDirectoryHandle) {
    try {
      const file = await readDataFile(folder, name, source.parse)
      if (file.damaged !== null) context.onDamaged(name, await keepDamagedFile(folder, name, file.damaged))
      // Sin archivo (dashboard nuevo, copia o borrado a mano) vale lo de este navegador.
      const merged = await source.merge((items, base) => file.items ? mergeItems(base, items, file.items) : items)
      if (!merged) return
      if (file.items ? !sameItems(merged, file.items) : merged.length > 0 || file.damaged !== null) await writeDataFile(folder, name, merged)
      await source.saveBase(scope, merged)
      failed.delete(name)
    } catch (error) {
      if (!failed.has(name)) { failed.add(name); context.onError(name, error) }
    }
  }
  async function run() {
    queued = false
    const snapshot = context.document.getSnapshot()
    if (snapshot.replacing || snapshot.fileBusy) return
    const target = await context.document.dataTarget()
    if (context.document.getSnapshot().documentGeneration !== snapshot.documentGeneration) { sync(); return }
    await follow(target, snapshot)
    if (!target?.folder) return
    const { scope, folder } = target
    await lock('angie-dashboard-data:' + scope, async () => { for (const [name, source] of sources) await syncFile(name, source, scope, folder) })
  }
  function sync() {
    clearTimeout(timer); timer = undefined
    if (!queued) { queued = true; queue = queue.then(run).catch(() => { /* Se reintenta con el siguiente cambio. */ }) }
    return queue
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { void sync() }, WRITE_DELAY_MS) }
  return {
    sync,
    connect() {
      const documentChanged = () => {
        const s = context.document.getSnapshot(), key = [s.active, s.documentGeneration, s.replacing || s.fileBusy, s.fileName, s.fileSavedAt].join('|')
        if (key === seen) return
        seen = key
        if (!s.replacing && !s.fileBusy) void sync()
      }
      const stops = [context.document.subscribe(documentChanged), ...sources.map(([, source]) => source.subscribe(later))]
      documentChanged()
      return () => { seen = ''; clearTimeout(timer); stops.forEach(stop => stop()) }
    },
  }
}
