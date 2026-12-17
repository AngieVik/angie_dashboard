import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { NOTIFICACIONES } from './notificaciones'

export const NOTICE_LEVELS = ['message', 'success', 'info', 'warning', 'error', 'loading'] as const
export type NoticeLevel = typeof NOTICE_LEVELS[number]
export const NOTICE_LEVEL_LABELS: Record<NoticeLevel, string> = { message: 'Aviso', success: 'Completado', info: 'Información', warning: 'Advertencia', error: 'Error', loading: 'En curso' }
export const NOTICE_DURATION_DEFAULT = 5
export const NOTICE_DURATION_MIN = 1
export const NOTICE_DURATION_MAX = 120
const NOTICE_TEXT_LIMIT = 500

// El catálogo vive en notificaciones.ts; aquí quedan las preferencias.
export const NOTICE_CATALOG = NOTIFICACIONES
export type NoticeId = keyof typeof NOTICE_CATALOG
interface NoticeOverride { enabled: boolean; text: string; levels?: NoticeLevel[] }
export interface NoticePreferences { duration: number; levels: NoticeLevel[]; messages: Record<string, NoticeOverride> }
export function defaultNoticePreferences(): NoticePreferences { return { duration: NOTICE_DURATION_DEFAULT, levels: [...NOTICE_LEVELS], messages: {} } }

export function validateNoticePreferences(value: unknown): NoticePreferences {
  const invalid = () => new Error('La configuración de notificaciones no es válida.')
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3
    || !('duration' in value) || typeof value.duration !== 'number' || !Number.isInteger(value.duration) || value.duration < NOTICE_DURATION_MIN || value.duration > NOTICE_DURATION_MAX
    || !('levels' in value) || !Array.isArray(value.levels) || value.levels.length > NOTICE_LEVELS.length || new Set(value.levels).size !== value.levels.length
    || value.levels.some(level => !NOTICE_LEVELS.includes(level))
    || !('messages' in value) || !value.messages || typeof value.messages !== 'object' || Array.isArray(value.messages)) throw invalid()
  const entries = Object.entries(value.messages)
  if (entries.length > INPUT_BUDGETS.collectionItems) throw invalid()
  let characters = 0
  const messages: [string, NoticeOverride][] = []
  for (const [key, entry] of entries) {
    if (!key.trim() || key.length > INPUT_BUDGETS.textCharacters || !entry || typeof entry !== 'object' || Array.isArray(entry)
      || Object.keys(entry).some(key => !['enabled', 'text', 'levels'].includes(key))
      || typeof entry.enabled !== 'boolean' || typeof entry.text !== 'string' || !entry.text.trim() || entry.text.length > Math.max(NOTICE_TEXT_LIMIT, key.length)) throw invalid()
    if ('levels' in entry && (!Array.isArray(entry.levels) || entry.levels.length === 0 || entry.levels.length > NOTICE_LEVELS.length
      || new Set(entry.levels).size !== entry.levels.length || entry.levels.some((level: unknown) => !NOTICE_LEVELS.some(known => known === level)))) throw invalid()
    characters += key.length + entry.text.length
    if (characters > INPUT_BUDGETS.totalTextCharacters) throw invalid()
    messages.push([key, { enabled: entry.enabled, text: entry.text, ...('levels' in entry ? { levels: [...entry.levels] } : {}) }])
  }
  return { duration: value.duration, levels: [...value.levels], messages: Object.fromEntries(messages) }
}

export function noticeEnabled(preferences: NoticePreferences, id: NoticeId, level: NoticeLevel, detail?: string) {
  const message = detail === undefined ? undefined : Object.hasOwn(preferences.messages, detail) ? preferences.messages[detail] : undefined
  return preferences.levels.includes(level) && (message?.enabled ?? preferences.messages[id]?.enabled ?? true)
}
export function noticeText(preferences: NoticePreferences, id: NoticeId, detail: string) {
  const saved = Object.hasOwn(preferences.messages, detail) ? preferences.messages[detail] : undefined
  if (saved) return saved.text
  const template = preferences.messages[id]?.text ?? '{detalle}'
  return template.replaceAll('{detalle}', () => detail)
}
