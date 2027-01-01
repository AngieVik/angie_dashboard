import { touchPointer } from '@/platform/touchInput'
import { useUnsavedWork } from '@/platform/unsavedWork'
import { useEffect, useRef, useState } from 'react'
import type { AssetId, DocumentElement, ElementVisual, PinNameColor } from '../../domain/document/types'
import type { CreateElementInput, ElementBatchPatch } from './elementTypes'
import { getIconIds, ICON_CATALOG } from './iconCatalog'
import { PIN_SIZE_RANGE } from './pinSize'
import { pinListName } from './pinPresentation'
import { PinThumbnail } from './PinThumbnail'
import { PinFields, type PinFieldChange } from './PinFields'
import { Button } from '@/components/ui/button'
import { useViewportInteraction } from '../../layout/ViewportContext'

type ElementEditorProps = {
  element?: DocumentElement; isUnit?: boolean; creating?: boolean; formId: string
  /** Si hay cambios escritos que aún no se han guardado. */
  onUnsaved: (unsaved: boolean) => void
} & ({
  onSave: (input: CreateElementInput, keepOpen: boolean) => boolean; onSaveBatch?: never; batchCount?: never
} | {
  onSave?: never; onSaveBatch: (patch: ElementBatchPatch, keepOpen: boolean) => boolean; batchCount: number
})

// A new pin starts in screen px; size, turn, letter, opacity and flip are set on each surface (Edición of Pizarra and Plano).
const NEW_PIN_SIZE = { size: PIN_SIZE_RANGE.screen.initial, unit: 'screen' } as const

export function ElementEditor({ element, onSave, onSaveBatch, batchCount, formId, isUnit = false, creating = !element, onUnsaved }: ElementEditorProps) {
  const { blocked, blockedRef } = useViewportInteraction()
  const changed = useRef(new Set<'nameColor'>())
  const [name, setName] = useState(pinListName(element?.name ?? ''))
  const [draftNameColor, setDraftNameColor] = useState<PinNameColor | null>(null)
  const [information, setInformation] = useState(element?.information ?? '')
  const unit = element?.isUnit ?? isUnit
  const [assetId, setAssetId] = useState<AssetId>(() => getIconIds(unit)[0]!)
  // The icon is chosen on creation; an existing pin keeps its look (also the text pins of older UIBoards).
  const visual: ElementVisual = element?.visual ?? { ...NEW_PIN_SIZE, type: 'asset', assetId }
  const nameColor = draftNameColor ?? element?.nameColor
  const unsaved = (name.trim() !== pinListName(element?.name ?? '').trim() && !onSaveBatch) || (information !== (element?.information ?? '') && !onSaveBatch)
    || (draftNameColor !== null && draftNameColor !== element?.nameColor)
  useUnsavedWork(unit ? 'unit' : 'element', unsaved, unit ? 'dotations' : 'elements')
  useEffect(() => { onUnsaved(unsaved) }, [onUnsaved, unsaved])
  useEffect(() => () => onUnsaved(false), [onUnsaved])
  const changeFields: PinFieldChange = patch => {
    if (blockedRef.current) return
    if (patch.name !== undefined) setName(patch.name)
    if (patch.information !== undefined) setInformation(patch.information)
    if (patch.nameColor) { changed.current.add('nameColor'); setDraftNameColor(patch.nameColor) }
  }
  return <form id={formId} className="element-editor" aria-label={onSaveBatch ? 'Modificar selección' : creating ? 'Crear elemento' : 'Modificar elemento'} onSubmit={event => {
    event.preventDefault()
    if (blockedRef.current) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const keepOpen = submitter instanceof HTMLButtonElement && submitter.value === 'apply'
    if (onSaveBatch) {
      const fields = changed.current
      const accepted = onSaveBatch(fields.has('nameColor') ? { nameColor } : {}, keepOpen)
      if (accepted) fields.clear()
    } else onSave?.({ name, nameFontSize: element?.nameFontSize ?? 16, nameHidden: element?.nameHidden ?? false, nameOffset: element?.nameOffset, nameColor, pinAnchor: element?.pinAnchor,
      information, visual, isUnit: unit }, keepOpen)
  }}>
    <fieldset disabled={blocked}>
      {onSaveBatch && <p className="element-batch-summary">{batchCount} pines · Solo controles modificados</p>}
      <PinFields autoFocusName={!touchPointer()} disabled={blocked} onChange={changeFields} values={{ ...(onSaveBatch ? {} : { name, information }), nameColor: nameColor ?? 'dark' }} />
      {creating && <div className="element-pin-choice" role="group" aria-label="Icono">
        {getIconIds(unit).map(id => <Button key={id} aria-label={ICON_CATALOG[id].name} aria-pressed={id === assetId} disabled={blocked} onClick={() => {
          if (!blockedRef.current) setAssetId(id)
        }}><PinThumbnail visual={{ ...NEW_PIN_SIZE, type: 'asset', assetId: id }} /></Button>)}
      </div>}
    </fieldset>
  </form>
}
