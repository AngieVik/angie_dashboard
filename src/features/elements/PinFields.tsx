import type { ReactNode } from 'react'
import { TrianglesCenterlineDashedVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import type { PinNameColor, PinUnit } from '@/domain/document/types'
import { useAutoGrowingTextarea } from '../notebook/useAutoGrowingTextarea'
import { PIN_SIZE_RANGE, PIN_UNIT_SYMBOL, roundPinSize } from './pinSize'
import { PIN_NAME_COLORS, PIN_NAME_SIZE, pinListName } from './pinPresentation'
import styles from './pinFields.module.css'

export type PinFieldValues = { name?: string; nameFontSize: number; nameColor: PinNameColor; size: number; unit: PinUnit; rotation: number; information?: string }
/** `commit` is false while a slider is dragged or a text is typed; true when the change is finished. */
export type PinFieldChange = (patch: Partial<PinFieldValues> & { flipX?: true }, commit: boolean) => void

function nextNameColor(current: PinNameColor) {
  const colors = Object.keys(PIN_NAME_COLORS) as PinNameColor[]
  return colors[(colors.indexOf(current) + 1) % colors.length]!
}
// The slider shows −180°…180° with 0° in the middle; the pin keeps 0°…360°.
const signedRotation = (rotation: number) => rotation > 180 ? rotation - 360 : rotation
// Magnet every 30°: values this close to a multiple stick to it.
const ROTATION_MAGNET = { step: 30, reach: 4 }
function magnetRotation(value: number) {
  const near = Math.round(value / ROTATION_MAGNET.step) * ROTATION_MAGNET.step
  return Math.abs(value - near) <= ROTATION_MAGNET.reach ? near : Math.round(value)
}

// Metres span 1 m…5 km: the slider is logarithmic so small and large pins are equally easy to set.
// Pixels are linear. Positions run 0…1000.
const SIZE_STEPS = 1000
function sizeToPosition(unit: PinUnit, size: number) {
  const { min, max } = PIN_SIZE_RANGE[unit]
  return unit === 'world' ? Math.log(size / min) / Math.log(max / min) * SIZE_STEPS : (size - min) / (max - min) * SIZE_STEPS
}
function positionToSize(unit: PinUnit, position: number) {
  const { min, max } = PIN_SIZE_RANGE[unit]
  return roundPinSize(unit === 'world' ? min * (max / min) ** (position / SIZE_STEPS) : min + (max - min) * position / SIZE_STEPS)
}

// Same pin fields in the Edición panel and in Crear/Configurar of Elementos and Dotaciones.
export function PinFields({ values, onChange, disabled = false, nameActions, autoFocusName = false, unitChoice = false }: {
  values: PinFieldValues; onChange: PinFieldChange; disabled?: boolean; nameActions?: ReactNode; autoFocusName?: boolean
  /** Crear chooses the unit here; elsewhere the pin keeps its unit (Edición changes it with the m/px button of the toolbar). */
  unitChoice?: boolean
}) {
  const informationRef = useAutoGrowingTextarea(values.information ?? '')
  const theme = PIN_NAME_COLORS[values.nameColor]
  const sizeText = values.size + ' ' + PIN_UNIT_SYMBOL[values.unit]
  // With the unit button beside Tamaño, the other sliders keep the same length.
  const slot = unitChoice && <span className={styles.slot} aria-hidden="true" />
  const rotation = signedRotation(values.rotation)
  return <div className={styles.base} data-pin-fields>
    <div className={styles.row}>
      {values.name !== undefined && <Input className={styles.name} placeholder="Nombre" aria-label="Nombre" autoFocus={autoFocusName} value={values.name} disabled={disabled}
        onChange={event => onChange({ name: pinListName(event.target.value) }, false)} onBlur={() => onChange({}, true)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onChange({}, true) } }} />}
      {nameActions}
      <Button className={styles.sample} aria-label={'Cambiar contraste (' + theme.label + ')'} title={'Contraste: ' + theme.label} disabled={disabled}
        style={{ backgroundColor: theme.backgroundColor, color: theme.color }} onClick={() => onChange({ nameColor: nextNameColor(values.nameColor) }, true)}>A</Button>
    </div>
    <div className={styles.row}>
      <span className={styles.label}>Letra</span>
      <Slider label="Tamaño de letra del nombre" min={PIN_NAME_SIZE.min} max={PIN_NAME_SIZE.max} value={values.nameFontSize} valueText={values.nameFontSize + ' px'} disabled={disabled}
        onValueChange={nameFontSize => onChange({ nameFontSize }, false)} onValueCommit={() => onChange({}, true)} />
      <PointerFeedback value={values.nameFontSize} text={values.nameFontSize + ' px'} />
      {slot}
    </div>
    <div className={styles.row}>
      <span className={styles.label}>Tamaño</span>
      <Slider label={'Tamaño del pin en ' + (values.unit === 'world' ? 'metros' : 'píxeles')} min={0} max={SIZE_STEPS} value={sizeToPosition(values.unit, values.size)} valueText={sizeText} disabled={disabled}
        onValueChange={position => onChange({ size: positionToSize(values.unit, position) }, false)} onValueCommit={() => onChange({}, true)} />
      <PointerFeedback value={values.size} text={sizeText} />
      {unitChoice && <Button className={styles.unit} aria-label={values.unit === 'world' ? 'Unidad: metros a escala' : 'Unidad: píxeles de pantalla'}
        title={values.unit === 'world' ? 'Metros a escala · Clic: píxeles de pantalla' : 'Píxeles de pantalla · Clic: metros a escala'} disabled={disabled}
        onClick={() => { const unit = values.unit === 'world' ? 'screen' : 'world'; onChange({ unit, size: PIN_SIZE_RANGE[unit].initial }, true) }}>{PIN_UNIT_SYMBOL[values.unit]}</Button>}
    </div>
    <div className={styles.row}>
      <span className={styles.label}>Giro</span>
      <Slider label="Giro" min={-180} max={180} midpoint={0} value={rotation} valueText={rotation + '°'} disabled={disabled}
        onValueChange={value => onChange({ rotation: (magnetRotation(value) + 360) % 360 }, false)} onValueCommit={() => onChange({}, true)} />
      <PointerFeedback value={rotation} text={rotation + '°'} />
      {slot}
    </div>
    <div className={styles.row}>
      <span className={styles.label}>Voltear</span>
      <Button aria-label="Voltear horizontal" title="Voltear horizontal" disabled={disabled} onClick={() => onChange({ flipX: true }, true)}><TrianglesCenterlineDashedVertical aria-hidden="true" /></Button>
    </div>
    {values.information !== undefined && <Textarea className={styles.information} ref={informationRef} rows={1} aria-label="Información" placeholder="Información" value={values.information} disabled={disabled}
      onChange={event => onChange({ information: event.target.value }, false)} onBlur={() => onChange({}, true)} />}
  </div>
}
