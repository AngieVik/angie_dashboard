import { useSyncExternalStore } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'

// Rows of the Coordinates module: which ones show, and their order.
export function CoordinateSettings({ store }: { store: SettingsStore }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const disabled = !snapshot.ready || snapshot.loading || snapshot.saving
  const rows = snapshot.settings.coordinates.rows
  function move(index: number, step: -1 | 1) {
    const next = [...rows], target = index + step
    if (disabled || target < 0 || target >= rows.length) return
    ;[next[index], next[target]] = [next[target]!, next[index]!]
    void store.updateCoordinates({ rows: next })
  }
  return <div className={styles.general}>
    <fieldset disabled={disabled}>
      <legend>Filas</legend>
      <ol className={styles.coordinateRows}>
        {rows.map((row, index) => <li key={row.id}>
          <label><Checkbox checked={row.visible} disabled={disabled} onCheckedChange={visible => {
            if (!disabled) void store.updateCoordinates({ rows: rows.map(item => item.id === row.id ? { ...item, visible: visible === true } : item) })
          }} />{row.id}</label>
          <Button aria-label={'Subir ' + row.id} title="Subir" disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></Button>
          <Button aria-label={'Bajar ' + row.id} title="Bajar" disabled={disabled || index === rows.length - 1} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></Button>
        </li>)}
      </ol>
    </fieldset>
  </div>
}
