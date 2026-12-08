import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { PinNameColor } from '@/domain/document/types'
import { useAutoGrowingTextarea } from '../notebook/useAutoGrowingTextarea'
import { PIN_NAME_COLORS, pinListName } from './pinPresentation'
import styles from './pinFields.module.css'

export type PinFieldValues = { name?: string; nameColor: PinNameColor; information?: string }
/** `commit` is false while a text is typed; true when the change is finished. */
export type PinFieldChange = (patch: Partial<PinFieldValues>, commit: boolean) => void

function nextNameColor(current: PinNameColor) {
  const colors = Object.keys(PIN_NAME_COLORS) as PinNameColor[]
  return colors[(colors.indexOf(current) + 1) % colors.length]!
}
// Name, contrast and information of a pin: in Edición (each surface) and in Crear/Configurar of Elementos and Dotaciones.
// Size, turn, letter and opacity belong to each surface and are set in its Edición (PinEditor).
export function PinFields({ values, onChange, disabled = false, nameActions, autoFocusName = false }: {
  values: PinFieldValues; onChange: PinFieldChange; disabled?: boolean; nameActions?: ReactNode; autoFocusName?: boolean
}) {
  const informationRef = useAutoGrowingTextarea(values.information ?? '')
  const theme = PIN_NAME_COLORS[values.nameColor]
  return <div className={styles.base} data-pin-fields>
    <div className={styles.row}>
      {values.name !== undefined && <Input className={styles.name} placeholder="Nombre" aria-label="Nombre" autoFocus={autoFocusName} value={values.name} disabled={disabled}
        onChange={event => onChange({ name: pinListName(event.target.value) }, false)} onBlur={() => onChange({}, true)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onChange({}, true) } }} />}
      {nameActions}
      <Button className={styles.sample} aria-label={'Cambiar contraste (' + theme.label + ')'} title={'Contraste: ' + theme.label} disabled={disabled}
        style={{ backgroundColor: theme.backgroundColor, color: theme.color }} onClick={() => onChange({ nameColor: nextNameColor(values.nameColor) }, true)}>A</Button>
    </div>
    {values.information !== undefined && <Textarea className={styles.information} ref={informationRef} rows={1} aria-label="Información" placeholder="Información" value={values.information} disabled={disabled}
      onChange={event => onChange({ information: event.target.value }, false)} onBlur={() => onChange({}, true)} />}
  </div>
}
