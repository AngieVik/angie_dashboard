import type { ModuleId } from '@/layout/layoutTypes'
import { MODULE_REGISTRY } from '@/layout/moduleRegistry'
import { useModuleZoomEntry } from '@/layout/moduleZoomStore'
import { ZoomControl } from '@/layout/ZoomControl'
import styles from './settings.module.css'

// Applies at once to the open module; it is window state, not a saved preference.
export function ModuleZoomSetting({ id }: { id: ModuleId }) {
  const entry = useModuleZoomEntry(id)
  return <div className={`${styles.initialOptions} ${styles.moduleZoom}`}>
    <label>Zoom de la ventana{!entry && ' (módulo cerrado)'}<span className={styles.initialZoom}>
      <ZoomControl scale={entry?.scale ?? 1} onChange={value => entry?.change(value)} label={'Zoom de ' + MODULE_REGISTRY[id].name} disabled={!entry} />
    </span></label>
  </div>
}
