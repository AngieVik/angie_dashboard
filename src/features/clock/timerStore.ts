import { acknowledgeTimer, clearTimer, createTimer, deactivateTimer, MAX_TIMER_COUNT, pauseTimer, resetTimer, settleTimer, startTimer } from './timerEngine'
import { AlarmController } from './alarmController'
import { sameItems } from '../../platform/files/dashboardData'
import { mergeTimers } from './timerMerge'
import { TimerRepository, validateTimers } from './timerRepository'
import type { InternalTimerRepository } from './timerRepository'
import type { TimerKind, TimerRecord } from './timerTypes'
import { TimerClock } from './timerClock'
import type { TimerInstant } from './timerClock'

type TimerAction = (timers: TimerRecord[], now: number) => TimerRecord[]
const RETRY_MS = 30_000
/** Un guardado que no contesta cuenta como fallo: nada espera por él. Si llega tarde, se mezcla igual. */
const STORAGE_WAIT_MS = 5000

/**
 * Manda lo que hay en memoria: cada orden y cada alarma se aplican al momento, y guardar va por detrás. Un fallo al
 * guardar, la carpeta sin permiso u otra pestaña nunca paran el Reloj ni callan una alarma.
 */
export function createTimerStore(repository: InternalTimerRepository, alarm: AlarmController, storageWait = STORAGE_WAIT_MS) {
  const clock = new TimerClock(), initial = clock.read()
  let state = { timers: [] as TimerRecord[], ready: false, storageUnavailable: false, damagedRecords: 0 }
  let time = initial
  let civilOffset = initial.civil - initial.monotonic
  let observedOffset = civilOffset
  let clockNeedsSave = false, resumePending = false
  let initialization: Promise<void> | undefined
  /** Lo último igual en memoria y en el navegador. */
  let base: TimerRecord[] = []
  let scopeOpen = false, openScope: string | null = null
  /** Lo que no se pudo guardar de otros UIBoard: espera aquí a que se reabran o a que se pueda guardar. */
  const unsaved = new Map<string, { base: TimerRecord[]; timers: TimerRecord[] }>()
  let lastAttempt = 0
  let operations = Promise.resolve()
  let queuedSync: Promise<void> | undefined
  let connected = false
  let channel: BroadcastChannel | undefined
  let wake: Worker | undefined
  const sounding = new Set<string>()
  const listeners = new Set<() => void>()
  const timeListeners = new Set<() => void>()

  function update(patch: Partial<typeof state>) {
    if (!(Object.keys(patch) as (keyof typeof state)[]).some(key => patch[key] !== state[key])) return
    state = { ...state, ...patch }
    listeners.forEach(listener => listener())
  }
  function updateTime(now: TimerInstant) {
    time = now
    timeListeners.forEach(listener => listener())
  }
  function readTime() {
    const now = clock.read(), offset = now.civil - now.monotonic
    if (!resumePending) clock.observeCivilAdjustment(offset - observedOffset)
    observedOffset = offset
    // Repair the civil starts after an observed adjustment. This never changes
    // the duration of an active execution.
    if (Math.abs(offset - civilOffset) >= 1000) { clockNeedsSave = true; civilOffset = offset }
    return now
  }
  function syncAlarms() {
    const ringing = new Set(connected ? state.timers.filter(timer => timer.alertActive).map(timer => timer.id) : [])
    for (const id of sounding) if (!ringing.has(id)) { sounding.delete(id); alarm.acknowledge(id) }
    for (const id of ringing) if (!sounding.has(id)) { sounding.add(id); void alarm.startAlarm(id) }
  }
  function scheduleWake() {
    if (!wake) return
    const now = clock.read().monotonic
    const pending = state.timers.flatMap(timer => timer.kind !== 'tzero' && timer.status === 'running' && timer.startedAt !== null
      ? [timer.durationSeconds * 1000 - timer.elapsedMs - (now - timer.startedAt)] : [])
    wake.postMessage(pending.length ? Math.max(0, Math.min(...pending)) + 20 : null)
  }
  function replace(timers: TimerRecord[], now: TimerInstant) {
    // Retain unchanged identities so a refresh or a command on one timer does
    // not render every other row again.
    const previous = new Map(state.timers.map(timer => [timer.id, timer]))
    timers = timers.map(timer => {
      const saved = previous.get(timer.id)
      return saved && saved.kind === timer.kind && saved.note === timer.note && saved.status === timer.status
        && saved.elapsedMs === timer.elapsedMs && saved.startedAt === timer.startedAt && saved.alertActive === timer.alertActive
        && (saved.kind === 'tzero' || timer.kind !== 'tzero' && saved.durationSeconds === timer.durationSeconds) ? saved : timer
    })
    if (timers.length === state.timers.length && timers.every((timer, index) => timer === state.timers[index])) timers = state.timers
    const changed = timers !== state.timers
    clock.retain(timers, now)
    time = now
    update({ timers })
    updateTime(now)
    syncAlarms()
    if (changed) scheduleWake()
  }
  /** Pone la memoria al día: vuelta de una suspensión y temporizadores que han llegado a cero. */
  function settle() {
    const now = readTime()
    let timers = state.timers
    if (resumePending) {
      resumePending = false
      const resumed = clock.resume(timers, now)
      if (resumed.some((timer, index) => timer !== timers[index])) clockNeedsSave = true
      timers = resumed
    }
    const settled = timers.map(timer => settleTimer(timer, now.monotonic))
    if (settled.some((timer, index) => timer !== state.timers[index])) { replace(settled, now); return { now, changed: true } }
    return { now, changed: false }
  }
  function enqueue(operation: () => Promise<void>) {
    operations = operations.then(operation).catch(() => { update({ storageUnavailable: true }) })
    return operations
  }
  function limited<T>(operation: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('El guardado de los temporizadores no responde.'))
        operation.then(() => { void sync() }, () => { /* Ya cuenta como fallo; lo reintenta el pulso. */ })
      }, storageWait)
      void operation.then(resolve, reject).finally(() => clearTimeout(timer))
    })
  }
  async function saveOthers() {
    for (const [scope, kept] of unsaved) {
      const { changed } = await limited(repository.exchange(kept.base, kept.timers, scope))
      unsaved.delete(scope)
      if (changed) announceChange()
    }
  }
  function announceChange() {
    // A closed/unavailable notification channel must not turn a commit into a failure.
    try { channel?.postMessage('changed') } catch { /* The other tabs also read on focus and before saving. */ }
  }
  /** Mezcla la memoria con lo guardado. Las órdenes que lleguen mientras tanto se conservan. */
  async function exchange() {
    lastAttempt = performance.now()
    const started = settle().now, mine = clock.store(state.timers, started)
    let result
    try { result = await limited(repository.exchange(base, mine)) }
    catch { update({ storageUnavailable: true }); return false }
    const { now } = settle()
    const merged = mergeTimers(mine, clock.store(state.timers, now), result.timers)
    base = result.timers
    replace(clock.restore(merged, now).map(timer => settleTimer(timer, now.monotonic)), now)
    update({ storageUnavailable: false, damagedRecords: state.damagedRecords + (result.damaged ? 1 : 0) })
    if (result.changed) announceChange()
    if (clockNeedsSave) { clockNeedsSave = false; clock.reanchor() }
    if (!sameItems(clock.store(state.timers, now), base)) void sync()
    try { await saveOthers() } catch { update({ storageUnavailable: true }) }
    return true
  }
  function sync(): Promise<void> {
    return queuedSync ??= enqueue(async () => { queuedSync = undefined; await exchange() })
  }
  function mutate(action: TimerAction) {
    const { now } = settle()
    replace(action(state.timers, now.monotonic).map(timer => settleTimer(timer, now.monotonic)), now)
    void sync()
  }
  function change(id: string, action: (timer: TimerRecord, now: number) => TimerRecord) {
    mutate((timers, now) => timers.map(timer => timer.id === id ? action(timer, now) : timer))
  }
  function tick() {
    const { now, changed } = settle()
    if (!changed) updateTime(now)
    alarm.keepSounding()
    if (state.storageUnavailable ? performance.now() - lastAttempt >= RETRY_MS : changed || clockNeedsSave) void sync()
  }
  /** Cada dashboard tiene sus temporizadores (25-12): lo pendiente termina en el anterior y se lee el nuevo. */
  async function switchScope(scope: string | null, carry: boolean) {
    let adopted = 0
    await enqueue(async () => {
      const saved = !scopeOpen || await exchange()
      if (!saved && !carry && openScope !== null) unsaved.set(openScope, { base, timers: clock.store(state.timers, settle().now) })
      // Sin dashboard anterior, lo ya puesto en el Reloj pasa al que se abre.
      if (scopeOpen && !carry) replace([], readTime())
      scopeOpen = scope !== null; openScope = scope
      base = []
      const kept = scope !== null && !carry ? unsaved.get(scope) : undefined
      if (kept) {
        unsaved.delete(scope!)
        const now = readTime()
        base = kept.base
        replace([...state.timers, ...clock.restore(kept.timers, now).map(timer => settleTimer(timer, now.monotonic))], now)
      }
      try { adopted = await limited(repository.openScope(scope, carry)) } catch { /* `exchange` lo reintenta y avisa. */ }
      await exchange()
    })
    if (adopted) announceChange()
    return adopted
  }
  /** Mezcla con el archivo de la carpeta. `null` si ahora no se puede guardar en este navegador. */
  async function merge(run: (items: TimerRecord[], base: TimerRecord[]) => TimerRecord[]) {
    let merged: TimerRecord[] | null = null
    await enqueue(async () => {
      if (!scopeOpen || !await exchange()) return
      const { items, changed } = await limited(repository.mergeTimers(run))
      merged = items
      if (changed) { await exchange(); announceChange() }
    })
    return merged as TimerRecord[] | null
  }
  return {
    alarm,
    switchScope,
    merge,
    saveBase: (scope: string, items: TimerRecord[]) => repository.saveBase(scope, items),
    parse: (value: unknown) => validateTimers(value),
    getSnapshot: () => state,
    getTimeSnapshot: () => time,
    getReferenceSecond: () => Math.floor(time.civil / 1000) * 1000,
    getReportRecords: () => clock.serialize(state.timers, readTime()),
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    subscribeTime(listener: () => void) { timeListeners.add(listener); return () => { timeListeners.delete(listener) } },
    initialize() { initialization ??= sync().then(() => { update({ ready: true }) }); return initialization },
    connect() {
      connected = true
      let connection: BroadcastChannel | undefined, worker: Worker | undefined
      try { if (typeof BroadcastChannel !== 'undefined') connection = new BroadcastChannel('angie-dashboard-timers') }
      catch { /* Saving merges with the other tabs without notifications too. */ }
      try { worker = new Worker(new URL('./timerWake.worker.ts', import.meta.url), { type: 'module' }) }
      catch { /* The page interval still ends the timers, later in a hidden tab. */ }
      channel = connection
      wake = worker
      const refresh = () => { void sync() }
      if (connection) connection.onmessage = event => { if (event.data === 'changed') refresh() }
      if (worker) worker.onmessage = tick
      const suspend = () => { clock.suspend(state.timers, readTime()) }
      const freeze = () => { suspend(); clock.freeze() }
      const resume = () => { resumePending = true; tick(); refresh() }
      const visibility = () => {
        if (document.hidden) { suspend(); refresh() }
        else resume()
      }
      if (document.hidden) suspend()
      else resume()
      syncAlarms()
      scheduleWake()
      const interval = window.setInterval(tick, 250)
      window.addEventListener('pagehide', suspend)
      window.addEventListener('pageshow', resume)
      window.addEventListener('focus', refresh)
      document.addEventListener('visibilitychange', visibility)
      document.addEventListener('freeze', freeze)
      document.addEventListener('resume', resume)
      return () => {
        connected = false
        syncAlarms()
        window.clearInterval(interval)
        suspend()
        window.removeEventListener('pagehide', suspend)
        window.removeEventListener('pageshow', resume)
        window.removeEventListener('focus', refresh)
        document.removeEventListener('visibilitychange', visibility)
        document.removeEventListener('freeze', freeze)
        document.removeEventListener('resume', resume)
        connection?.close()
        worker?.terminate()
        if (channel === connection) channel = undefined
        if (wake === worker) wake = undefined
        alarm.stop()
      }
    },
    tick,
    add(kind: TimerKind) {
      mutate(timers => timers.length < MAX_TIMER_COUNT ? [...timers, createTimer(kind)] : timers)
    },
    start(id: string) { change(id, startTimer) },
    pause(id: string) { change(id, pauseTimer) },
    reset(id: string) { change(id, resetTimer) },
    deactivate(id: string) { change(id, deactivateTimer) },
    clear(id: string) { change(id, clearTimer) },
    acknowledge(id: string) { change(id, acknowledgeTimer) },
    close(id: string) { mutate(timers => timers.filter(timer => timer.id !== id)) },
    clearAll() { mutate(() => []) },
    setNote(id: string, note: string) { change(id, timer => ({ ...timer, note })) },
    setDuration(id: string, durationSeconds: number) {
      change(id, timer => timer.kind !== 'tzero' && timer.status === 'idle' ? { ...timer, durationSeconds } : timer)
    },
    activateSound: () => alarm.activateSound(),
    flush: () => operations,
    /** Antes de recargar: guarda lo último y dice si está todo a salvo. Nunca espera más que el límite del guardado. */
    async secure() {
      if (!state.timers.length && !base.length && !unsaved.size) return true
      try { await limited(sync().then(() => operations)) } catch { return false }
      return !state.storageUnavailable && !unsaved.size
    },
  }
}
export type TimerStore = ReturnType<typeof createTimerStore>
let browserTimers: TimerStore | undefined
export function getTimerStore() {
  browserTimers ??= createTimerStore(new TimerRepository(), new AlarmController())
  return browserTimers
}
