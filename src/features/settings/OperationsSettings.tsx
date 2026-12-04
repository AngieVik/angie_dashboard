import { useState, useSyncExternalStore } from 'react'
import { Plus, Trash } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { OPERATIONAL_STATUSES } from '@/domain/operations/statuses'
import { OperationalStatusIcon } from '../operations/OperationalStatusIcon'
import { CUSTOM_STATUS_LIMIT, CUSTOM_STATUS_NAME_MAX } from './operationsPreferences'
import type { OperationsPreferences } from './operationsPreferences'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'
import { tokenColor } from '@/styles/tokenColors'

// States shown in the Operativo window, and the custom ones applied as «Personalizada».
export function OperationsSettings({ store }: { store: SettingsStore }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const disabled = !snapshot.ready || snapshot.loading || snapshot.saving
  const operations = snapshot.settings.operations
  const [name, setName] = useState('')
  const [color, setColor] = useState(() => tokenColor('--color-default-status'))
  function update(next: OperationsPreferences) { if (!disabled) void store.updateOperations(next) }
  function add() {
    const label = name.trim()
    if (disabled || !label || operations.custom.length >= CUSTOM_STATUS_LIMIT) return
    update({ ...operations, custom: [...operations.custom, { id: crypto.randomUUID(), label, color, visible: true }] })
    setName('')
  }
  return <div className={styles.general}>
    <fieldset disabled={disabled}>
      <legend>Estados</legend>
      <ul className={styles.operationsStates}>
        {OPERATIONAL_STATUSES.map(({ status, icon }) => <li key={status}>
          <label><Checkbox checked={!operations.hidden.includes(status)} disabled={disabled} onCheckedChange={visible => update({ ...operations,
            hidden: OPERATIONAL_STATUSES.map(item => item.status).filter(item => item === status ? visible !== true : operations.hidden.includes(item)) })} />
            <OperationalStatusIcon icon={icon} />{status}</label>
        </li>)}
      </ul>
    </fieldset>
    <fieldset disabled={disabled}>
      <legend>Personalizados</legend>
      <ul className={styles.operationsStates}>
        {operations.custom.map(item => <li key={item.id}>
          <label><Checkbox checked={item.visible} disabled={disabled} aria-label={'Mostrar ' + item.label} onCheckedChange={visible => update({ ...operations,
            custom: operations.custom.map(other => other.id === item.id ? { ...other, visible: visible === true } : other) })} />
            <OperationalStatusIcon color={item.color} />{item.label}</label>
          <Button aria-label={'Borrar ' + item.label} title="Borrar" disabled={disabled} onClick={() => update({ ...operations, custom: operations.custom.filter(other => other.id !== item.id) })}><Trash aria-hidden="true" /></Button>
        </li>)}
      </ul>
      <form className={styles.operationsAdd} onSubmit={event => { event.preventDefault(); add() }}>
        <label className={styles.operationsColor} data-focus-proxy><OperationalStatusIcon color={color} />
          <input type="color" aria-label="Color del nuevo estado" value={color} disabled={disabled} onChange={event => setColor(event.target.value)} /></label>
        <Input aria-label="Nombre del nuevo estado" placeholder="Nuevo estado" maxLength={CUSTOM_STATUS_NAME_MAX} value={name} disabled={disabled} onChange={event => setName(event.target.value.replace(/[\r\n]+/g, ' '))} />
        <Button type="submit" aria-label="Añadir estado personalizado" title="Añadir" disabled={disabled || !name.trim() || operations.custom.length >= CUSTOM_STATUS_LIMIT}><Plus aria-hidden="true" /></Button>
      </form>
    </fieldset>
  </div>
}
