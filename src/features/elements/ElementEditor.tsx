import { limitPinText } from './pinText'
import { touchPointer } from '@/platform/touchInput'
import { Select } from '@/components/ui/select'
import { useRef, useState } from 'react'
import type { AssetId, DocumentElement, ElementVisual, PinNameColor } from '../../domain/document/types'
import type { CreateElementInput, ElementBatchPatch } from './elementTypes'
import { getIconIds, ICON_CATALOG } from './iconCatalog'
import { PIN_SIZE_RANGE } from './pinSize'
import { pinListName } from './pinPresentation'
import { PIN_TEXT_REQUIRED } from './elementCommands'
import { PinFields, type PinFieldChange } from './PinFields'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { Button } from '@/components/ui/button'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useViewportInteraction } from '../../layout/ViewportContext'

type ElementEditorProps = {
  element?: DocumentElement; isUnit?: boolean; creating?: boolean; formId: string
} & ({
  onSave: (input: CreateElementInput, keepOpen: boolean) => boolean; onSaveBatch?: never; batchCount?: never
} | {
  onSave?: never; onSaveBatch: (patch: ElementBatchPatch, keepOpen: boolean) => boolean; batchCount: number
})

// A new pin starts in screen px; size, turn, letter, opacity and flip are set on each surface (Edición of Pizarra and Plano).
const NEW_PIN_SIZE = { size: PIN_SIZE_RANGE.screen.initial, unit: 'screen' } as const

export function ElementEditor({ element, onSave, onSaveBatch, batchCount, formId, isUnit = false, creating = !element }: ElementEditorProps) {
  const { blocked, blockedRef } = useViewportInteraction()
  const [, setError] = useValidationNotice()
  const changed = useRef(new Set<'icon' | 'nameHidden' | 'nameColor'>())
  const [name, setName] = useState(pinListName(element?.name ?? ''))
  const [nameHidden, setNameHidden] = useState(element?.nameHidden ?? false)
  const [draftNameColor, setDraftNameColor] = useState<PinNameColor | null>(null)
  const [information, setInformation] = useState(element?.information ?? '')
  const unit = element?.isUnit ?? isUnit
  const catalog = getIconIds(unit)
  const [representation, setRepresentation] = useState(element?.visual.type ?? 'asset')
  const [assetId, setAssetId] = useState<AssetId>(element?.visual.type === 'asset' ? element.visual.assetId : catalog[0]!)
  const [emoji, setEmoji] = useState<string>(() => element?.visual.type === 'emoji' ? element.visual.value : '')
  const composingText = useRef(false)
  // The icon changes here; the rest of the pin's look stays as each surface left it.
  const { type: _type, ...look } = element?.visual ?? { type: 'asset', ...NEW_PIN_SIZE }
  void _type
  const kept = { ...look } as Omit<ElementVisual, 'type' | 'assetId' | 'value'> & { assetId?: unknown; value?: unknown }
  delete kept.assetId; delete kept.value
  const visual: ElementVisual = representation === 'asset' ? { ...kept, type: 'asset', assetId } : { ...kept, type: 'emoji', value: emoji }
  const nameColor = draftNameColor ?? element?.nameColor
  const changeFields: PinFieldChange = patch => {
    if (blockedRef.current) return
    if (patch.name !== undefined) setName(patch.name)
    if (patch.information !== undefined) setInformation(patch.information)
    if (patch.nameColor) { changed.current.add('nameColor'); setDraftNameColor(patch.nameColor) }
  }
  return <form id={formId} className="element-editor" aria-label={onSaveBatch ? 'Modificar selección' : creating ? 'Crear elemento' : 'Modificar elemento'} onSubmit={event => {
    event.preventDefault()
    if (blockedRef.current) return
    if (representation === 'emoji' && !emoji.trim() && (!onSaveBatch || changed.current.has('icon'))) {
      setError(PIN_TEXT_REQUIRED); return
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const keepOpen = submitter instanceof HTMLButtonElement && submitter.value === 'apply'
    if (onSaveBatch) {
      const fields = changed.current
      const visualPatch: ElementBatchPatch['visual'] = {
        ...(fields.has('icon') ? { icon: visual.type === 'asset' ? { type: 'asset', assetId: visual.assetId } as const : { type: 'emoji', value: visual.value } as const } : {}),
      }
      const accepted = onSaveBatch({ ...(fields.has('nameHidden') ? { nameHidden } : {}), ...(fields.has('nameColor') ? { nameColor } : {}),
        ...(Object.keys(visualPatch).length ? { visual: visualPatch } : {}) }, keepOpen)
      if (accepted) fields.clear()
    } else onSave?.({ name, nameFontSize: element?.nameFontSize ?? 16, nameHidden, nameOffset: element?.nameOffset, nameColor, pinAnchor: element?.pinAnchor,
      information, visual, isUnit: unit }, keepOpen)
  }}>
    <fieldset disabled={blocked}>
      {onSaveBatch && <p className="element-batch-summary">{batchCount} pines · Solo controles modificados</p>}
      <PinFields autoFocusName={!touchPointer()} disabled={blocked} onChange={changeFields} values={{ ...(onSaveBatch ? {} : { name, information }), nameColor: nameColor ?? 'dark' }}
        nameActions={<Button aria-label={nameHidden ? 'Mostrar nombre' : 'Ocultar nombre'} title={nameHidden ? 'Mostrar nombre' : 'Ocultar nombre'} disabled={blocked} onClick={() => {
          if (!blockedRef.current) { changed.current.add('nameHidden'); setNameHidden(value => !value) }
        }}>{nameHidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</Button>} />
      {creating && <>
        <div className="element-representation-row">
          <div className="element-representation-control" role="group" aria-label="Tipo de pin">
            <Button aria-pressed={representation === 'asset'} disabled={blocked} onClick={() => {
              if (!blockedRef.current && representation !== 'asset') { changed.current.add('icon'); setRepresentation('asset') }
            }}>PNG</Button>
            <Button aria-pressed={representation === 'emoji'} disabled={blocked} onClick={() => {
              if (!blockedRef.current && representation !== 'emoji') { changed.current.add('icon'); setRepresentation('emoji') }
            }}>TXT</Button>
          </div>
          <Input className="element-emoji-control" aria-label="TXT" disabled={blocked || representation !== 'emoji'} value={emoji}
            onCompositionStart={() => { composingText.current = true }}
            onCompositionEnd={event => {
              composingText.current = false
              if (!blockedRef.current && representation === 'emoji') setEmoji(limitPinText(event.currentTarget.value))
            }} onChange={event => {
            if (!blockedRef.current && representation === 'emoji') {
              changed.current.add('icon')
              const value = event.currentTarget.value
              setEmoji(composingText.current ? value : limitPinText(value))
            }
          }} />
        </div>
        <label className="element-pin-choice">PIN<Select aria-label="PIN" value={assetId} disabled={blocked || representation !== 'asset'}
          onValueChange={value => { if (!blockedRef.current && representation === 'asset') { changed.current.add('icon'); setAssetId(value as AssetId) } }}
          options={[...(!catalog.includes(assetId) ? [{ value: assetId, label: ICON_CATALOG[assetId].name + ' (actual)' }] : []), ...catalog.map(id => ({ value: id, label: ICON_CATALOG[id].name }))]} />
        </label>
      </>}
    </fieldset>
  </form>
}
