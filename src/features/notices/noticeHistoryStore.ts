import type { NoticeLevel } from './noticePreferences'
export type { NoticeLevel } from './noticePreferences'

/**
 * Centro de notificaciones: notificaciones e incidencias de la sesión.
 * Se conservan en `sessionStorage` (una copia por pestaña): sobreviven a una recarga y se borran al cerrar la app.
 * Descartar una notificación nunca resuelve una incidencia: las incidencias solo se resuelven cuando desaparece su causa.
 */
export type NotificationState = 'unread' | 'read' | 'dismissed'
export interface NotificationEntry {
  id: number
  /** Hora de la última aparición (las repetidas seguidas se agrupan). */
  at: number
  level: NoticeLevel
  /** Texto mostrado en el aviso emergente. */
  message: string
  /** Texto ampliado, si lo hay. */
  detail?: string
  /** Texto original: clave de las preferencias guardadas. */
  original: string
  notice?: string
  count: number
  state: NotificationState
  dismissedAt?: number
}
export interface IncidenceInput { key: string; title: string; message: string; detail?: string; original: string; notice?: string }
export interface IncidenceEntry extends IncidenceInput { id: number; startedAt: number; resolvedAt: number | null }
export interface NoticeCenterSnapshot { notifications: readonly NotificationEntry[]; incidences: readonly IncidenceEntry[] }
/** Forma mínima que usa la lista de Configuración. */
export interface NoticeHistoryEntry { original: string; level: NoticeLevel; notice?: string }

const STORAGE_KEY = 'angie-dashboard:notificaciones'
const NOTIFICATION_LIMIT = 200
const RESOLVED_LIMIT = 200
const TEXT_LIMIT = 4000
/** Tras recargar, las incidencias que no vuelven a aparecer en este margen se dan por resueltas. */
const RESTORE_GRACE_MS = 5000
const LEVELS: readonly NoticeLevel[] = ['message', 'success', 'info', 'warning', 'error', 'loading']

const listeners = new Set<() => void>()
let snapshot: NoticeCenterSnapshot = { notifications: [], incidences: [] }
let sequence = 0
let restoredUntil = 0
let pendingSync: IncidenceInput[] | null = null
let graceTimer: ReturnType<typeof setTimeout> | null = null

function text(value: unknown, required = true): value is string {
  return typeof value === 'string' && value.length <= TEXT_LIMIT && (!required || value.trim().length > 0)
}
function time(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= 0 }
function optionalText(value: unknown) { return value === undefined || text(value) }

function readNotification(value: unknown): NotificationEntry | null {
  if (!value || typeof value !== 'object') return null
  const entry = value as Record<string, unknown>
  if (!time(entry.id) || !time(entry.at) || !LEVELS.includes(entry.level as NoticeLevel) || !text(entry.message) || !text(entry.original)
    || !optionalText(entry.detail) || !optionalText(entry.notice) || !time(entry.count) || entry.count < 1
    || !['unread', 'read', 'dismissed'].includes(entry.state as string) || !(entry.dismissedAt === undefined || time(entry.dismissedAt))) return null
  return { id: entry.id, at: entry.at, level: entry.level as NoticeLevel, message: entry.message, original: entry.original, count: Math.floor(entry.count),
    state: entry.state as NotificationState, ...(entry.detail === undefined ? {} : { detail: entry.detail as string }),
    ...(entry.notice === undefined ? {} : { notice: entry.notice as string }), ...(entry.dismissedAt === undefined ? {} : { dismissedAt: entry.dismissedAt as number }) }
}
function readIncidence(value: unknown): IncidenceEntry | null {
  if (!value || typeof value !== 'object') return null
  const entry = value as Record<string, unknown>
  if (!time(entry.id) || !text(entry.key) || !text(entry.title) || !text(entry.message) || !text(entry.original) || !optionalText(entry.detail)
    || !optionalText(entry.notice) || !time(entry.startedAt) || !(entry.resolvedAt === null || time(entry.resolvedAt))) return null
  return { id: entry.id, key: entry.key, title: entry.title, message: entry.message, original: entry.original, startedAt: entry.startedAt,
    resolvedAt: entry.resolvedAt as number | null, ...(entry.detail === undefined ? {} : { detail: entry.detail as string }),
    ...(entry.notice === undefined ? {} : { notice: entry.notice as string }) }
}

function restore() {
  try {
    const raw = globalThis.sessionStorage?.getItem(STORAGE_KEY)
    if (!raw || raw.length > 4_000_000) return
    const value = JSON.parse(raw) as { notifications?: unknown; incidences?: unknown }
    const notifications = Array.isArray(value.notifications) ? value.notifications.slice(0, NOTIFICATION_LIMIT).map(readNotification).filter(entry => entry !== null) : []
    const incidences = Array.isArray(value.incidences) ? value.incidences.slice(0, RESOLVED_LIMIT * 2).map(readIncidence).filter(entry => entry !== null) : []
    snapshot = { notifications, incidences }
    sequence = Math.max(0, ...notifications.map(entry => entry.id), ...incidences.map(entry => entry.id))
    if (incidences.some(entry => entry.resolvedAt === null)) restoredUntil = Date.now() + RESTORE_GRACE_MS
  } catch { /* Sin sessionStorage o con datos dañados se empieza en blanco. */ }
}
function persist() {
  try { globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(snapshot)) }
  catch { /* Sin espacio o sin almacenamiento: el centro sigue funcionando en memoria. */ }
}
function commit(next: NoticeCenterSnapshot) {
  snapshot = next
  persist()
  listeners.forEach(listener => listener())
}
function limitNotifications(list: NotificationEntry[]) {
  if (list.length <= NOTIFICATION_LIMIT) return list
  // Primero salen las descartadas más antiguas; después, las más antiguas.
  const excess = list.length - NOTIFICATION_LIMIT
  const dismissed = list.filter(entry => entry.state === 'dismissed').sort((a, b) => (a.dismissedAt ?? a.at) - (b.dismissedAt ?? b.at)).slice(0, excess)
  const removed = new Set(dismissed.map(entry => entry.id))
  const kept = list.filter(entry => !removed.has(entry.id))
  return kept.slice(0, NOTIFICATION_LIMIT)
}
function limitIncidences(list: IncidenceEntry[]) {
  const resolved = list.filter(entry => entry.resolvedAt !== null)
  if (resolved.length <= RESOLVED_LIMIT) return list
  const removed = new Set(resolved.sort((a, b) => a.resolvedAt! - b.resolvedAt!).slice(0, resolved.length - RESOLVED_LIMIT).map(entry => entry.id))
  return list.filter(entry => !removed.has(entry.id))
}
function sameIncidence(a: IncidenceEntry, b: IncidenceInput) {
  return a.title === b.title && a.message === b.message && a.detail === b.detail && a.original === b.original && a.notice === b.notice
}

restore()

export const noticeHistoryStore = {
  getSnapshot: () => snapshot,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
  /** Registra una notificación; si repite la última (mismo texto y tipo), suma una aparición en lugar de añadir otra. */
  record(message: unknown, level: NoticeLevel = 'message', original: unknown = message, notice?: string, detail?: string) {
    if (!text(message)) return
    const now = Date.now(), [last, ...rest] = snapshot.notifications
    const originalText = text(original) ? original : message
    const detailText = detail !== undefined && text(detail) ? detail : undefined
    if (last && last.state !== 'dismissed' && last.level === level && last.message === message && last.detail === detailText) {
      commit({ ...snapshot, notifications: [{ ...last, at: now, count: last.count + 1, state: 'unread' }, ...rest] })
      return
    }
    const entry: NotificationEntry = { id: ++sequence, at: now, level, message, original: originalText, count: 1, state: 'unread',
      ...(detailText ? { detail: detailText } : {}), ...(notice ? { notice } : {}) }
    commit({ ...snapshot, notifications: limitNotifications([entry, ...snapshot.notifications]) })
  },
  markAllRead() {
    if (!snapshot.notifications.some(entry => entry.state === 'unread')) return
    commit({ ...snapshot, notifications: snapshot.notifications.map(entry => entry.state === 'unread' ? { ...entry, state: 'read' } : entry) })
  },
  dismiss(id: number) {
    const now = Date.now()
    commit({ ...snapshot, notifications: snapshot.notifications.map(entry => entry.id === id && entry.state !== 'dismissed' ? { ...entry, state: 'dismissed', dismissedAt: now } : entry) })
  },
  dismissAll() {
    const now = Date.now()
    if (!snapshot.notifications.some(entry => entry.state !== 'dismissed')) return
    commit({ ...snapshot, notifications: snapshot.notifications.map(entry => entry.state === 'dismissed' ? entry : { ...entry, state: 'dismissed', dismissedAt: now }) })
  },
  /**
   * Publica las incidencias activas. Una nueva entra como Activa; una que ya no está pasa a Resuelta (al Historial);
   * si su texto cambia, se actualiza. Una incidencia que vuelve tras resolverse es una entrada nueva.
   */
  syncIncidences(active: readonly IncidenceInput[]) {
    const now = Date.now()
    const inGrace = now < restoredUntil
    if (graceTimer) { clearTimeout(graceTimer); graceTimer = null }
    if (inGrace) {
      pendingSync = [...active]
      graceTimer = setTimeout(() => { graceTimer = null; const list = pendingSync; pendingSync = null; restoredUntil = 0; if (list) noticeHistoryStore.syncIncidences(list) }, restoredUntil - now)
    }
    const byKey = new Map(active.map(item => [item.key, item]))
    let changed = false
    const incidences = snapshot.incidences.map(entry => {
      if (entry.resolvedAt !== null) return entry
      const current = byKey.get(entry.key)
      if (!current) {
        if (inGrace) return entry
        changed = true
        return { ...entry, resolvedAt: now }
      }
      byKey.delete(entry.key)
      if (sameIncidence(entry, current)) return entry
      changed = true
      return { ...entry, ...current, detail: current.detail, notice: current.notice }
    })
    for (const item of byKey.values()) {
      changed = true
      incidences.unshift({ ...item, id: ++sequence, startedAt: now, resolvedAt: null })
    }
    if (changed) commit({ ...snapshot, incidences: limitIncidences(incidences) })
  },
}

/** Textos ya vistos en la sesión, para la lista de Configuración. */
export function noticeHistorySources(center: NoticeCenterSnapshot): NoticeHistoryEntry[] {
  return [...center.notifications.map(entry => ({ original: entry.original, level: entry.level, notice: entry.notice })),
    ...center.incidences.map(entry => ({ original: entry.original, level: 'warning' as const, notice: entry.notice }))]
}
