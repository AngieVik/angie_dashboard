import { Checkbox } from '@/components/ui/checkbox'
import { blocked } from './settingsStore'
import type { SettingsSnapshot, SettingsStore } from './settingsStore'
import type { SolarPreferences } from './solarPreferences'
import styles from './settings.module.css'

// All of them are also in the module's right-click menu.
export function SolarSettings({ store, settings }: { store: SettingsStore; settings: SettingsSnapshot }) {
  const disabled = blocked(settings)
  const option = (key: keyof SolarPreferences, label: string) => <label className={styles.magnetEdges}><Checkbox checked={settings.settings.solar[key]} disabled={disabled}
    onCheckedChange={checked => { if (!disabled) void store.updateSolar({ [key]: checked }) }} />{label}</label>
  return <fieldset className={styles.settingsGroup}>
    <legend>Tablas</legend>
    {option('hideTwilights', 'Ocultar Crepúsculos')}
    {option('hideLight', 'Ocultar Fases de luz')}
    {option('hideGolden', 'Ocultar Hora dorada y hora azul')}
    {option('hidePosition', 'Ocultar Posición del sol')}
    {option('hideEquinoctial', 'Ocultar Línea equinoccial')}
  </fieldset>
}
