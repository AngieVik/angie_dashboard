import { useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { FormatSettings } from './FormatSettings'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'

export function GeneralSettings({ store, onReset, onRepair }: { store: SettingsStore; onReset: () => void; onRepair: () => void }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const disabled = !snapshot.ready || snapshot.loading || snapshot.saving
  // Con los ajustes guardados dañados no hay nada que editar: el mismo botón los guarda aparte y vuelve a los predeterminados.
  const damaged = !snapshot.ready && (snapshot.error?.notice === 'settingsDamaged' || snapshot.error?.notice === 'settingsRepairError')
  return <div className={styles.general}>
    <fieldset disabled={disabled}>
      <legend>Formatos</legend>
      <FormatSettings store={store} />
    </fieldset>
    <fieldset disabled={disabled}>
      <legend>Limpieza</legend>
    </fieldset>
    <Button disabled={damaged ? snapshot.loading || snapshot.saving : disabled} onClick={damaged ? onRepair : onReset}>Restablecer los valores predeterminados</Button>
  </div>
}
