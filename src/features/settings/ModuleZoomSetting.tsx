import type { ModuleId } from '@/layout/layoutTypes'
import { MODULE_REGISTRY } from '@/layout/moduleRegistry'
import { changeModuleZoom, useModuleZoomScale } from '@/layout/moduleZoomStore'
import { ZoomControl } from '@/layout/ZoomControl'
import styles from './settings.module.css'

// Applies at once to the open module, and to a closed one when it opens; it is window state, not a saved preference.
export function ModuleZoomSetting({ id }: { id: ModuleId }) {
  const scale = useModuleZoomScale(id)
  return <div className={styles.settingRow}>
    <span>Zoom de la ventana</span><span className={styles.initialZoom}>
      <ZoomControl scale={scale ?? 1} onChange={value => changeModuleZoom(id, value)} label={'Zoom de ' + MODULE_REGISTRY[id].name} disabled={scale === null} side="right" />
    </span>
  </div>
}
