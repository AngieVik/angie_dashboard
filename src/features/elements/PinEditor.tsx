import { useRef, useState, type ComponentType, type CSSProperties } from 'react'
import { ALargeSmall, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import type { DocumentElement } from '@/domain/document/types'
import type { ElementPatch } from './elementTypes'
import { PinFields, type PinFieldChange, type PinFieldValues } from './PinFields'
import { PIN_NAME_SIZE } from './pinPresentation'

// Icon that opens its slider below, in the compact panel (the value shows beside the pointer).
export function SliderButton({ title, icon: Icon, value, min, max, step = 1, fineStep, midpoint, text, translucent = false, disabled = false, integrated = false, onChange, onCommit }: {
  title: string; icon: ComponentType<{ 'aria-hidden'?: boolean }>; value: number; min: number; max: number; step?: number; fineStep?: number; midpoint?: number; text: string
  translucent?: boolean; disabled?: boolean
  /** Inside a field (no button frame), as the map search's buttons. */
  integrated?: boolean
  onChange: (value: number) => void; onCommit: () => void
}) {
  return <Popover onOpenChange={open => { if (!open) onCommit() }}>
    <PopoverTrigger asChild><Button appearance={integrated ? 'integrated' : 'default'} disabled={disabled} aria-label={'Abrir deslizador: ' + title} title={title}><Icon aria-hidden /></Button></PopoverTrigger>
    <PopoverContent compact translucent={translucent} hideWhenDetached side="bottom" aria-label={title}
      style={translucent ? { '--overlay-opacity': Math.round(value) + '%' } as CSSProperties : undefined}>
      <Slider label={title} min={min} max={max} step={step} fineStep={fineStep} midpoint={midpoint} value={value} valueText={text} onValueChange={onChange} onValueCommit={onCommit} />
      <PointerFeedback value={value} text={text} />
    </PopoverContent>
  </Popover>
}

type LookPreview = (patch: ElementPatch) => void

// The letter size's slider previews on the pin and is saved as one undo step when let go.
function useNameSize(pin: DocumentElement, updatePin: (patch: ElementPatch) => boolean, previewPin: LookPreview) {
  const [draft, setDraft] = useState<number | null>(null)
  const draftRef = useRef<number | null>(null), origin = useRef<number | null>(null)
  const saved = pin.nameFontSize ?? 16
  function preview(size: number) {
    origin.current ??= saved
    draftRef.current = size; setDraft(size)
    previewPin({ nameFontSize: size })
  }
  function commit() {
    const size = draftRef.current, from = origin.current
    if (size === null || from === null) return
    draftRef.current = null; origin.current = null; setDraft(null)
    // Back to the original first, so the finished change is one undo step.
    previewPin({ nameFontSize: from })
    updatePin({ nameFontSize: size })
  }
  return { size: draft ?? saved, preview, commit }
}

/** A pin's name as one field (Angie, 15-12): the name, then the letter size, the name's eye and the contrast inside it, on its
 * right, on each card of Pines («Objetos y formas» only has the name, and the Información is changed in Elementos and
 * Dotaciones: Angie, 24-12). `fixedLook`: the letter size and the eye are this surface's look, which a pin not placed on it lacks. */
export function PinNameField({ pin, disabled = false, fixedLook = false, updatePin, previewPin }: {
  pin: DocumentElement; disabled?: boolean; fixedLook?: boolean
  updatePin: (patch: ElementPatch) => boolean; previewPin: LookPreview
}) {
  const { size, preview, commit } = useNameSize(pin, updatePin, previewPin)
  const [fields, setFields] = useState<Partial<PinFieldValues>>({})
  const fieldsRef = useRef(fields)
  const changeFields: PinFieldChange = (patch, done) => {
    const next = { ...fieldsRef.current, ...patch }
    fieldsRef.current = next; setFields(next)
    if (!done) return
    fieldsRef.current = {}; setFields({})
    const name = next.name?.trim()
    const changes: ElementPatch = { ...(next.nameColor ? { nameColor: next.nameColor } : {}),
      ...(name && name !== pin.name ? { name } : {}) }
    if (Object.keys(changes).length) updatePin(changes)
  }
  const eye = pin.nameHidden ? 'Mostrar nombre' : 'Ocultar nombre'
  return <PinFields inline disabled={disabled} onChange={changeFields} values={{ name: pin.name, nameColor: pin.nameColor ?? 'dark', ...fields }}
    nameActions={<>
      <SliderButton integrated disabled={disabled || fixedLook} title="Tamaño de letra" icon={ALargeSmall} min={PIN_NAME_SIZE.min} max={PIN_NAME_SIZE.max} value={size} text={size + ' px'}
        onChange={preview} onCommit={commit} />
      <Button appearance="integrated" disabled={disabled || fixedLook} aria-label={eye} title={eye} aria-pressed={!!pin.nameHidden}
        onClick={() => updatePin({ nameHidden: !pin.nameHidden })}>{pin.nameHidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</Button>
    </>} />
}
