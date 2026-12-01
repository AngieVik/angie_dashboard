import { OPERATIONAL_STATUSES } from '@/domain/operations/statuses'

type StandardStatus = typeof OPERATIONAL_STATUSES[number]['status']
// As long as the longest standard state, so it fits the 111px card.
export const CUSTOM_STATUS_NAME_MAX = 13
export const CUSTOM_STATUS_LIMIT = 20
/** A custom state applied as «Personalizada» with its name and color. */
export interface CustomStatus { id: string; label: string; color: string; visible: boolean }
/** Which states the Operativo window shows, and the custom ones. */
export interface OperationsPreferences { hidden: StandardStatus[]; custom: CustomStatus[] }

export function defaultOperationsPreferences(): OperationsPreferences {
  return { hidden: [], custom: [] }
}

// Unknown standard states are dropped so saved settings keep loading after a rename.
export function validateOperationsPreferences(value: unknown): OperationsPreferences {
  const invalid = () => new Error('La configuración de Operativo no es válida.')
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('hidden' in value) || !('custom' in value)
    || !Array.isArray(value.hidden) || !Array.isArray(value.custom) || value.custom.length > CUSTOM_STATUS_LIMIT) throw invalid()
  const hidden = OPERATIONAL_STATUSES.map(item => item.status).filter(status => (value.hidden as unknown[]).includes(status))
  const custom: CustomStatus[] = []
  for (const item of value.custom as unknown[]) {
    if (!item || typeof item !== 'object' || !('id' in item) || !('label' in item) || !('color' in item) || !('visible' in item)
      || typeof item.id !== 'string' || !item.id || custom.some(other => other.id === item.id)
      || typeof item.label !== 'string' || !item.label.trim() || item.label.length > CUSTOM_STATUS_NAME_MAX
      || typeof item.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(item.color) || typeof item.visible !== 'boolean') throw invalid()
    custom.push({ id: item.id, label: item.label.trim(), color: item.color, visible: item.visible })
  }
  return { hidden, custom }
}
