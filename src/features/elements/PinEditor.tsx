import { useRef, useState, type ComponentType, type CSSProperties } from 'react'
import { ALargeSmall, Eye, EyeOff, Opacity } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import type { DocumentElement } from '@/domain/document/types'
import type { ElementPatch } from './elementTypes'
import { PinFields, type PinFieldChange, type PinFieldValues } from './PinFields'
import { PIN_NAME_SIZE } from './pinPresentation'

type Look = { nameFontSize: number; size: number; rotation: number; opacity: number }

// Icon that opens its slider below, in the compact panel (the value shows beside the pointer).
export function SliderButton({ title, icon: Icon, value, min, max, step = 1, midpoint, text, translucent = false, disabled = false, integrated = false, onChange, onCommit }: {
  title: string; icon: ComponentType<{ 'aria-hidden'?: boolean }>; value: number; min: number; max: number; step?: number; midpoint?: number; text: string
  translucent?: boolean; disabled?: boolean
  /** Inside a field (no button frame), as the map search's buttons. */
  integrated?: boolean
  onChange: (value: number) => void; onCommit: () => void
}) {
  return <Popover onOpenChange={open => { if (!open) onCommit() }}>
    <PopoverTrigger asChild><Button appearance={integrated ? 'integrated' : 'default'} disabled={disabled} aria-label={'Abrir deslizador: ' + title} title={title}><Icon aria-hidden /></Button></PopoverTrigger>
    <PopoverContent compact translucent={translucent} hideWhenDetached side="bottom" aria-label={title}
      style={translucent ? { '--overlay-opacity': Math.round(value) + '%' } as CSSProperties : undefined}>
      <Slider label={title} min={min} max={max} step={step} midpoint={midpoint} value={value} valueText={text} onValueChange={onChange} onValueCommit={onCommit} />
      <PointerFeedback value={value} text={text} />
    </PopoverContent>
  </Popover>
}

type LookPreview = (patch: ElementPatch) => void

// Slider changes preview on the pin and are saved as one undo step when let go.
function usePinLook(pin: DocumentElement | undefined, updatePin: (patch: ElementPatch) => boolean, previewPin: LookPreview) {
  const [draft, setDraft] = useState<Partial<Look> | null>(null)
  const draftRef = useRef<Partial<Look> | null>(null)
  const origin = useRef<DocumentElement | null>(null)
  const look: Look = { nameFontSize: pin?.nameFontSize ?? 16, size: pin?.visual.size ?? 0, rotation: pin?.visual.rotation ?? 0, opacity: pin?.visual.opacity ?? 1, ...draft }
  function patchFor(change: Partial<Look>, from: DocumentElement): ElementPatch {
    const visual = change.size !== undefined || change.rotation !== undefined || change.opacity !== undefined
    return { ...(change.nameFontSize !== undefined ? { nameFontSize: change.nameFontSize } : {}),
      ...(visual ? { visual: { ...from.visual, ...(change.size !== undefined ? { size: change.size } : {}),
        ...(change.rotation !== undefined ? { rotation: change.rotation } : {}), ...(change.opacity !== undefined ? { opacity: change.opacity } : {}) } } : {}) }
  }
  function preview(change: Partial<Look>) {
    if (!pin) return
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
  return { look, preview, commit }
}

/** A pin's name as one field (Angie, 15-12): the name, then the letter size, the name's eye and the contrast inside it, on its
 * right. At the top of «Objetos y formas» for the selected pin and of each card of Pines. `information`: also its Información
 * (Plano operativo). `fixedLook`: the letter size and the eye are this surface's look, which a pin not placed on it lacks. */
export function PinNameField({ pin, information = false, disabled = false, fixedLook = false, updatePin, previewPin }: {
  pin: DocumentElement; information?: boolean; disabled?: boolean; fixedLook?: boolean
  updatePin: (patch: ElementPatch) => boolean; previewPin: LookPreview
}) {
  const { look, preview, commit } = usePinLook(pin, updatePin, previewPin)
  const [fields, setFields] = useState<Partial<PinFieldValues>>({})
  const fieldsRef = useRef(fields)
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
  const eye = pin.nameHidden ? 'Mostrar nombre' : 'Ocultar nombre'
  return <PinFields inline disabled={disabled} onChange={changeFields} values={{ name: pin.name, nameColor: pin.nameColor ?? 'dark', ...(information ? { information: pin.information ?? '' } : {}), ...fields }}
    nameActions={<>
      <SliderButton integrated disabled={disabled || fixedLook} title="Tamaño de letra" icon={ALargeSmall} min={PIN_NAME_SIZE.min} max={PIN_NAME_SIZE.max} value={look.nameFontSize} text={look.nameFontSize + ' px'}
        onChange={nameFontSize => preview({ nameFontSize })} onCommit={commit} />
      <Button appearance="integrated" disabled={disabled || fixedLook} aria-label={eye} title={eye} aria-pressed={!!pin.nameHidden}
        onClick={() => updatePin({ nameHidden: !pin.nameHidden })}>{pin.nameHidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</Button>
    </>} />
}

/** Pines menu (Angie, 14-12): the selected pin's opacity, between Reubicar and Retirar (15-12: the flip is Orientación's, in
 * «Objetos y formas», and the name's eye is in its name field).
 * Without a pin the buttons stay in place, disabled. */
export function PinLookActions({ pin, disabled = false, updatePin, previewPin }: {
  pin?: DocumentElement; disabled?: boolean; updatePin: (patch: ElementPatch) => boolean; previewPin: LookPreview
}) {
  const { look, preview, commit } = usePinLook(pin, updatePin, previewPin)
  const off = disabled || !pin, opacity = Math.round(look.opacity * 100)
  return <>
    <SliderButton title="Opacidad" icon={Opacity} translucent disabled={off} min={10} max={100} step={5} value={opacity} text={opacity + ' %'}
      onChange={value => preview({ opacity: value / 100 })} onCommit={commit} />
  </>
}
