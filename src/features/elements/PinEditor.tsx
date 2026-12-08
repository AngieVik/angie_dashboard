import { useRef, useState, type ComponentType, type CSSProperties } from 'react'
import { ALargeSmall, Eye, EyeOff, MapPinOff, Opacity, RotateCw, Scaling, TrianglesCenterlineDashedVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import type { DocumentElement, PinUnit } from '@/domain/document/types'
import type { ElementPatch } from './elementTypes'
import { PinFields, type PinFieldChange, type PinFieldValues } from './PinFields'
import { magnetRotation, positionToSize, signedRotation, SIZE_STEPS, sizeToPosition } from './pinSliders'
import { PIN_NAME_SIZE } from './pinPresentation'
import { PIN_UNIT_SYMBOL, type SizeLimits } from './pinSize'
import styles from '../drawing/drawing.module.css'

type Look = { nameFontSize: number; size: number; rotation: number; opacity: number }

// Icon that opens its slider below, in the compact panel (the value shows beside the pointer).
export function SliderButton({ title, icon: Icon, value, min, max, step = 1, midpoint, text, translucent = false, disabled = false, onChange, onCommit }: {
  title: string; icon: ComponentType<{ 'aria-hidden'?: boolean }>; value: number; min: number; max: number; step?: number; midpoint?: number; text: string
  translucent?: boolean; disabled?: boolean; onChange: (value: number) => void; onCommit: () => void
}) {
  return <Popover onOpenChange={open => { if (!open) onCommit() }}>
    <PopoverTrigger asChild><Button disabled={disabled} aria-label={'Abrir deslizador: ' + title} title={title}><Icon aria-hidden /></Button></PopoverTrigger>
    <PopoverContent compact translucent={translucent} hideWhenDetached side="bottom" aria-label={title}
      style={translucent ? { '--overlay-opacity': Math.round(value) + '%' } as CSSProperties : undefined}>
      <Slider label={title} min={min} max={max} step={step} midpoint={midpoint} value={value} valueText={text} onValueChange={onChange} onValueCommit={onCommit} />
      <PointerFeedback value={value} text={text} />
    </PopoverContent>
  </Popover>
}

/** Edición of a pin on one surface (Pizarra or Plano operativo): its own letter, size, turn, opacity, flip and name,
 * and the name and information shared with the element. Sliders preview the change and save it as one step when let go. */
export function PinEditor({ pin, information, ranges, boardUnit, updatePin, previewPin, removePin }: {
  pin: DocumentElement; information: boolean
  /** Sizes the pin may take on this surface, per unit (Configuración). */
  ranges: Record<PinUnit, SizeLimits>
  /** Pizarra: sizes at scale shown in its unit (symbol and metres per unit). */
  boardUnit?: { symbol: string; metres: number }
  updatePin: (patch: ElementPatch) => boolean; previewPin: (patch: ElementPatch) => void; removePin?: () => void
}) {
  const [draft, setDraft] = useState<Partial<Look> | null>(null)
  const draftRef = useRef<Partial<Look> | null>(null)
  const origin = useRef<DocumentElement | null>(null)
  const [fields, setFields] = useState<Partial<PinFieldValues>>({})
  const fieldsRef = useRef(fields)
  // While a slider moves, the pin already shows the previewed values; the draft keeps them exact.
  const look: Look = { nameFontSize: pin.nameFontSize ?? 16, size: pin.visual.size, rotation: pin.visual.rotation ?? 0, opacity: pin.visual.opacity ?? 1, ...draft }
  function patchFor(change: Partial<Look>, from: DocumentElement): ElementPatch {
    const visual = change.size !== undefined || change.rotation !== undefined || change.opacity !== undefined
    return { ...(change.nameFontSize !== undefined ? { nameFontSize: change.nameFontSize } : {}),
      ...(visual ? { visual: { ...from.visual, ...(change.size !== undefined ? { size: change.size } : {}),
        ...(change.rotation !== undefined ? { rotation: change.rotation } : {}), ...(change.opacity !== undefined ? { opacity: change.opacity } : {}) } } : {}) }
  }
  function preview(change: Partial<Look>) {
    origin.current ??= pin
    const next = { ...draftRef.current, ...change }
    draftRef.current = next; setDraft(next)
    previewPin(patchFor(next, origin.current))
  }
  function commit() {
    const change = draftRef.current, from = origin.current
    if (!change || !from) return
    draftRef.current = null; origin.current = null; setDraft(null)
    // Back to the original first, so the finished change is one undo step.
    previewPin({ nameFontSize: from.nameFontSize ?? 16, visual: from.visual })
    updatePin(patchFor(change, from))
  }
  const changeFields: PinFieldChange = (patch, done) => {
    const next = { ...fieldsRef.current, ...patch }
    fieldsRef.current = next; setFields(next)
    if (!done) return
    fieldsRef.current = {}; setFields({})
    const name = next.name?.trim()
    const changes: ElementPatch = { ...(next.nameColor ? { nameColor: next.nameColor } : {}), ...(next.information !== undefined ? { information: next.information } : {}),
      ...(name && name !== pin.name ? { name } : {}) }
    if (Object.keys(changes).length) updatePin(changes)
  }
  const world = pin.visual.unit === 'world', range = ranges[pin.visual.unit]
  const step = world && boardUnit ? boardUnit.metres : 1
  const sizeText = (world && boardUnit ? Number((look.size / step).toFixed(1)) + ' ' + boardUnit.symbol : look.size + ' ' + PIN_UNIT_SYMBOL[pin.visual.unit]).replace('.', ','), rotation = signedRotation(look.rotation), opacity = Math.round(look.opacity * 100)
  const nameName = pin.nameHidden ? 'Mostrar nombre' : 'Ocultar nombre'
  return <div className={styles.objectEditor}>
    <strong>{pin.name}</strong>
    <div className={styles.actions}>
      <SliderButton title="Tamaño de letra" icon={ALargeSmall} min={PIN_NAME_SIZE.min} max={PIN_NAME_SIZE.max} value={look.nameFontSize} text={look.nameFontSize + ' px'}
        onChange={nameFontSize => preview({ nameFontSize })} onCommit={commit} />
      <SliderButton title="Tamaño" icon={Scaling} min={0} max={SIZE_STEPS} value={sizeToPosition(pin.visual.unit, look.size, range)} text={sizeText}
        onChange={position => preview({ size: positionToSize(pin.visual.unit, position, range, step) })} onCommit={commit} />
      <SliderButton title="Giro" icon={RotateCw} min={-180} max={180} midpoint={0} value={rotation} text={rotation + '°'}
        onChange={value => preview({ rotation: (magnetRotation(value) + 360) % 360 })} onCommit={commit} />
      <SliderButton title="Opacidad" icon={Opacity} translucent min={10} max={100} step={5} value={opacity} text={opacity + ' %'}
        onChange={value => preview({ opacity: value / 100 })} onCommit={commit} />
      <Button aria-label="Voltear horizontal" title="Voltear horizontal" onClick={() => updatePin({ visual: { ...pin.visual, flipX: !pin.visual.flipX } })}><TrianglesCenterlineDashedVertical aria-hidden /></Button>
      <Button aria-label={nameName} title={nameName} onClick={() => updatePin({ nameHidden: !pin.nameHidden })}>{pin.nameHidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</Button>
      <Button disabled={!removePin} aria-label="Retirar pin" title="Retirar pin" onClick={removePin}><MapPinOff aria-hidden /></Button>
    </div>
    <PinFields onChange={changeFields} values={{ name: pin.name, nameColor: pin.nameColor ?? 'dark', ...(information ? { information: pin.information ?? '' } : {}), ...fields }} />
  </div>
}
