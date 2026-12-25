import { SESSION_BEAT_MS, dashboardFolderOf, readSessions, sessionConfirmed, sessionState, writeSession } from '../../platform/files/workFolder'
import type { SessionRecord, SessionState, WorkDirectoryHandle, WorkFileHandle } from '../../platform/files/workFolder'
import { getWorkFolderStore } from '../../storage/workFolderStore'
import { pruneDashboard } from '../../platform/files/workFolderCleanup'

export interface OtherSession { record: SessionRecord; state: SessionState }
interface SessionContext {
  root: () => Promise<WorkDirectoryHandle | null>
  /** Identificador de esta pestaña; se conserva al recargar (ver `tabSessionId`). */
  session: string | Promise<string>
  origin: string
  now?: () => Date
  /** Visibilidad y foco de esta ventana. */
  presence?: () => { visible: boolean; focused: boolean }
}

/**
 * Registro de sesiones del dashboard abierto (control de concurrencia, C3).
 * Solo avisa; nunca bloquea ni habilita la escritura (eso es la huella del archivo).
 * Cualquier fallo (permiso, disco, corte) se ignora: no rompe la app.
 */
export function createDashboardSessions(context: SessionContext) {
  let folder: WorkDirectoryHandle | null = null
  let record: SessionRecord | null = null
  let lastFile: WorkFileHandle | null = null
  let others: OtherSession[] = []
  let timer: ReturnType<typeof setInterval> | undefined
  let queue = Promise.resolve()
  const listeners = new Set<(others: OtherSession[]) => void>()
  const now = () => context.now?.() ?? new Date()
  let session = typeof context.session === 'string' ? context.session : ''
  const ready = Promise.resolve(context.session).then(id => { session = id })
  const enqueue = (task: () => Promise<void>) => (queue = queue.then(() => ready).then(task).catch(() => { /* Solo es un aviso. */ }))
  async function folderOf(file: WorkFileHandle) {
    const root = await context.root()
    return root ? dashboardFolderOf(root, file) : null
  }
  async function othersIn(target: WorkDirectoryHandle) {
    const time = now().getTime()
    return (await readSessions(target)).filter(item => item.session !== session)
      .map(item => ({ record: item, state: sessionState(item, time) }))
      .filter(item => item.state !== 'Cerrada')
      .sort((left, right) => right.record.lastSignal.localeCompare(left.record.lastSignal))
  }
  function publish(next: OtherSession[]) {
    if (JSON.stringify(next) === JSON.stringify(others)) return
    others = next; listeners.forEach(listener => listener(others))
  }
  async function signal(patch: Partial<SessionRecord> = {}) {
    if (!folder || !record) return
    const presence = context.presence?.() ?? { visible: true, focused: true }
    record = { ...record, ...presence, ...patch, lastSignal: now().toISOString() }
    await writeSession(folder, record)
    publish(await othersIn(folder))
  }
  async function close() {
    clearInterval(timer); timer = undefined
    const previous = folder, closing = record
    folder = null; record = null
    publish([])
    if (previous && closing) await writeSession(previous, { ...closing, closedAt: now().toISOString(), lastSignal: now().toISOString() })
  }
  async function open(file: WorkFileHandle | null | undefined) {
    lastFile = file ?? null
    const target = file ? await folderOf(file) : null
    if (folder && target && await folder.isSameEntry?.(target)) { await signal(); return }
    await close()
    if (!target) return
    const time = now().toISOString()
    folder = target
    record = { session, origin: context.origin, openedAt: time, lastInteraction: time, lastSignal: time,
      visible: true, focused: true, closedAt: null, savedAt: null, savedFingerprint: null }
    await signal()
    timer = setInterval(() => { void enqueue(signal) }, SESSION_BEAT_MS)
    // Limpieza automática al abrir: registros ya inútiles de otras sesiones y restos antiguos.
    try { await pruneDashboard(target, session, now()) } catch { /* Solo es limpieza. */ }
  }

  return {
    get session() { return session },
    getOthers: () => others,
    onChange(listener: (others: OtherSession[]) => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    /** Otras sesiones no cerradas de ese dashboard (antes de abrirlo). */
    async inspect(file: WorkFileHandle): Promise<OtherSession[]> {
      try { await ready; const target = await folderOf(file); return target ? await othersIn(target) : [] } catch { return [] }
    },
    /** Si esta pestaña tiene abierto ese dashboard (no se puede mover a la papelera). */
    async holds(file: WorkFileHandle): Promise<boolean> {
      await ready
      try { const target = await folderOf(file); return Boolean(folder && target && await folder.isSameEntry?.(target)) } catch { return false }
    },
    /** La sesión que dejó el archivo con esa huella, si fue alguna sesión de Angie. */
    async whoSaved(file: WorkFileHandle, fingerprint: string): Promise<SessionRecord | null> {
      try {
        const target = await folderOf(file)
        if (!target) return null
        return (await readSessions(target)).filter(item => item.savedFingerprint === fingerprint)
          .sort((left, right) => (right.savedAt ?? '').localeCompare(left.savedAt ?? ''))[0] ?? null
      } catch { return null }
    },
    /** Abre la sesión en el dashboard del archivo (cierra la anterior). Los archivos sueltos no llevan registro. */
    open: (file: WorkFileHandle | null | undefined) => enqueue(() => open(file)),
    /** Guardado hecho por esta sesión: sirve para que otras sepan quién cambió el archivo. */
    saved(fingerprint: string) { return enqueue(() => signal({ savedAt: now().toISOString(), savedFingerprint: fingerprint })) },
    /** Cambio de foco o visibilidad: señal al momento. */
    presenceChanged() { if (record) void enqueue(signal) },
    /** Interacción del usuario: se anota y viaja con la siguiente señal. */
    interacted() { if (record) record = { ...record, lastInteraction: now().toISOString() } },
    /** Vuelta a la página desde la caché del navegador: la sesión se reabre. */
    resume() { const file = lastFile; if (file && !record) void enqueue(() => open(file)) },
    /** Cierre confirmado (cerrar el UIBoard o la ventana). */
    close: () => enqueue(close),
    /** Cierre de la ventana: se anota el cierre pero se recuerda el archivo por si la página vuelve. */
    pageHidden() { const file = lastFile; void enqueue(close).then(() => { lastFile = file }) },
  }
}
export type DashboardSessions = ReturnType<typeof createDashboardSessions>

/** Las sesiones con presencia confirmada generan la incidencia; las «Sin respuesta» solo se informan al abrir. */
export function confirmedOthers(others: readonly OtherSession[]) { return others.filter(item => sessionConfirmed(item.state)) }

/**
 * La misma pestaña conserva su identificador al recargar (sessionStorage), así no se detecta a sí misma
 * con el registro que dejó antes de recargar. Una pestaña duplicada copia sessionStorage: el Web Lock
 * del identificador lo detecta y le da uno nuevo.
 */
const TAB_SESSION_KEY = 'angie-dashboard-session'
export async function tabSessionId(): Promise<string> {
  let stored: string | null = null
  try { stored = sessionStorage.getItem(TAB_SESSION_KEY) } catch { /* Sin sessionStorage, uno nuevo por carga. */ }
  const hold = (id: string) => new Promise<boolean>(resolve => {
    if (!navigator.locks) { resolve(true); return }
    navigator.locks.request(`${TAB_SESSION_KEY}:${id}`, { ifAvailable: true }, lock => {
      resolve(Boolean(lock))
      return lock ? new Promise<void>(() => { /* Se retiene mientras viva la pestaña. */ }) : undefined
    }).catch(() => resolve(false))
  })
  let id = stored && await hold(stored) ? stored : null
  if (!id) { id = crypto.randomUUID(); await hold(id) }
  try { sessionStorage.setItem(TAB_SESSION_KEY, id) } catch { /* Ver arriba. */ }
  return id
}

let browserSessions: DashboardSessions | undefined
export function getDashboardSessions(): DashboardSessions {
  if (browserSessions) return browserSessions
  const folders = getWorkFolderStore()
  const sessions = browserSessions = createDashboardSessions({
    root: async () => { if (!folders.readyFolder()) await folders.check(); return folders.readyFolder() },
    session: tabSessionId(), origin: location.origin,
    presence: () => ({ visible: document.visibilityState === 'visible', focused: document.hasFocus() }),
  })
  const presence = () => sessions.presenceChanged()
  document.addEventListener('visibilitychange', presence)
  window.addEventListener('focus', presence)
  window.addEventListener('blur', presence)
  let lastInteraction = 0
  const interaction = () => { const time = Date.now(); if (time - lastInteraction > 5000) { lastInteraction = time; sessions.interacted() } }
  window.addEventListener('pointerdown', interaction, { capture: true, passive: true })
  window.addEventListener('keydown', interaction, { capture: true, passive: true })
  // Cierre confirmado cuando el navegador da tiempo a escribirlo; si no, la sesión quedará «Sin respuesta».
  window.addEventListener('pagehide', () => sessions.pageHidden())
  window.addEventListener('pageshow', event => { if (event.persisted) sessions.resume() })
  return sessions
}
