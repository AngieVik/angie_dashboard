import { Checkbox } from '@/components/ui/checkbox'
import { blocked } from './settingsStore'
import type { SettingsSnapshot, SettingsStore } from './settingsStore'
import type { ClockPreferences } from './clockPreferences'
import styles from './settings.module.css'

// All of them are also in the module's right-click menu.
export function ClockSettings({ store, settings }: { store: SettingsStore; settings: SettingsSnapshot }) {
  const disabled = blocked(settings)
  const option = (key: keyof ClockPreferences, label: string) => <label className={styles.magnetEdges}><Checkbox checked={settings.settings.clock[key]} disabled={disabled}
    onCheckedChange={checked => { if (!disabled) void store.updateClock({ [key]: checked }) }} />{label}</label>
  return <>
    <fieldset className={styles.settingsGroup}>
      <legend>Hora</legend>
      {option('hideZulu', 'Ocultar Zulu')}
      {option('hideFormat', 'Ocultar 24/12')}
      {option('hideOffset', 'Ocultar huso horario')}
      {option('hideCity', 'Ocultar ciudad')}
    </fieldset>
    <fieldset className={styles.settingsGroup}>
      <legend>Temporizadores</legend>
      {option('hideTimerNames', 'Ocultar nombre')}
    </fieldset>
  </>
}
