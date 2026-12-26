import { isAppError } from '../notices/notificaciones'
import { CalendarConflictError, CalendarRepository } from './calendarRepository'
import type { CalendarStorage } from './calendarRepository'
import { CalendarDataError, calendarDateKey, isCalendarDate, parseCalendarEvent, parseCalendarEvents } from './calendarEvents'
import type { CalendarEvent } from './calendarEvents'

/** Aviso del catálogo; `detalle` rellena el genérico (`calendar`). */
export interface CalendarProblem { notice: 'calendar' | 'calendarUnavailable' | 'calendarDamaged' | 'calendarConflict'; detalle: string }
function problem(error: unknown): CalendarProblem {
  if (error instanceof CalendarConflictError) return { notice: 'calendarConflict', detalle: '' }
  if (error instanceof CalendarDataError) return { notice: 'calendarDamaged', detalle: '' }
  return isAppError(error) ? { notice: 'calendar', detalle: error.message } : { notice: 'calendarUnavailable', detalle: '' }
}

function createCalendarStore(repository: CalendarStorage) {
  let state = { events: [] as CalendarEvent[], selectedDate: calendarDateKey(new Date()), ready: false, busy: false, error: null as CalendarProblem | null }
  let initialization: Promise<void> | undefined
  let pendingReload = false
  let channel: BroadcastChannel | undefined
  const listeners = new Set<() => void>()
  function update(patch: Partial<typeof state>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()) }
  async function reload() {
    if (state.busy) { pendingReload = true; return }
    update({ busy: true })
    try { update({ events: await repository.loadEvents(), ready: true, error: null }) }
    catch (error) { update({ ready: true, error: problem(error) }) }
    finally {
      update({ busy: false })
      if (pendingReload) { pendingReload = false; void reload() }
    }
  }
  async function write(action: () => Promise<CalendarEvent[]>) {
    if (!state.ready || state.busy || state.error) return false
    update({ busy: true })
    try { update({ events: await action(), error: null }); channel?.postMessage('changed'); return true }
    catch (error) { update({ error: problem(error) }); return false }
    finally {
      update({ busy: false })
      if (pendingReload) { pendingReload = false; void reload() }
    }
  }
  /** Cada dashboard tiene su agenda (25-12): lo pendiente termina en la anterior y se lee la nueva. */
  async function switchScope(scope: string | null, carry: boolean) {
    await settled()
    try { return await repository.openScope(scope, carry) }
    finally { await reload(); await settled(); channel?.postMessage('changed') }
  }
  function settled() {
    return new Promise<void>(resolve => {
      if (!state.busy) { resolve(); return }
      const stop = () => { if (!state.busy) { listeners.delete(stop); resolve() } }
      listeners.add(stop)
    })
  }
  return {
    switchScope,
    parse: parseCalendarEvents,
    saveBase: (scope: string, items: CalendarEvent[]) => repository.saveBase(scope, items),
    async merge(run: (items: CalendarEvent[], base: CalendarEvent[]) => CalendarEvent[]) {
      await settled()
      const { items, changed } = await repository.merge(run)
      if (changed) { await reload(); channel?.postMessage('changed') }
      return items
    },
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    selectDate(selectedDate: string) {
      if (!isCalendarDate(selectedDate)) return false
      if (selectedDate !== state.selectedDate) update({ selectedDate })
      return true
    },
    initialize() { initialization ??= reload(); return initialization },
    reload,
    save(event: CalendarEvent) { return write(async () => {
      const copy = parseCalendarEvent(event)
      await repository.saveEvent(copy)
      return [...state.events.filter(current => current.id !== copy.id), copy]
    }) },
    remove(id: string) { return write(async () => { await repository.deleteEvent(id); return state.events.filter(event => event.id !== id) }) },
    connect() {
      const connection = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('angie-calendar')
      channel = connection
      const refresh = () => { void reload() }
      if (connection) connection.onmessage = refresh
      window.addEventListener('focus', refresh)
      return () => { window.removeEventListener('focus', refresh); connection?.close(); if (channel === connection) channel = undefined }
    },
  }
}
export type CalendarStore = ReturnType<typeof createCalendarStore>
let browserCalendar: CalendarStore | undefined
export function getCalendarStore() { browserCalendar ??= createCalendarStore(new CalendarRepository()); return browserCalendar }
