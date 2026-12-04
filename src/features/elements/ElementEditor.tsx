import { limitPinText, pinTextFontSize } from './pinText'
import { Select } from '@/components/ui/select'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import type { AssetId, DocumentElement, ElementVisual, PinAnchor, PinNameColor, Position } from '../../domain/document/types'
import type { CreateElementInput, ElementBatchPatch } from './elementTypes'
import { getIconIds, getPinBox, ICON_CATALOG } from './iconCatalog'
import { clampPinSize, PIN_SIZE_RANGE, pinShape } from './pinSize'
import { getPinAnchorFromPoint, getPinAnchorPoint, getRotatedPinBox, PIN_NAME_SIZE, pinListName, pinTransform } from './pinPresentation'
import { PinFields, type PinFieldChange } from './PinFields'
import { Button } from '@/components/ui/button'
import { Crosshair, Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useViewportInteraction } from '../../layout/ViewportContext'

type ElementEditorProps = {
  element?: DocumentElement; isUnit?: boolean; creating?: boolean; formId: string
  onSizeChange?: (patch: Pick<ElementBatchPatch, 'visual' | 'nameFontSize'>) => boolean
} & ({
  onSave: (input: CreateElementInput, keepOpen: boolean) => boolean; onSaveBatch?: never; batchCount?: never
} | {
  onSave?: never; onSaveBatch: (patch: ElementBatchPatch, keepOpen: boolean) => boolean; batchCount: number
})


export function ElementEditor({ element, onSave, onSaveBatch, onSizeChange, batchCount, formId, isUnit = false, creating = !element }: ElementEditorProps) {
  const { blocked, blockedRef } = useViewportInteraction()
  const changed = useRef(new Set<'icon' | 'size' | 'rotation' | 'flipX' | 'nameFontSize' | 'nameHidden' | 'nameColor' | 'pinAnchor'>())
  const [pinAnchor, setPinAnchor] = useState<PinAnchor>(element?.pinAnchor ?? 'center')
  const previewPin = useRef<HTMLDivElement>(null)
  const anchorGesture = useRef<{ pointerId: number; next: Position | null } | null>(null)
  const [anchorPreview, setAnchorPreview] = useState<Position | null>(null)
  const cancelAnchorGesture = useCallback(() => { anchorGesture.current = null; setAnchorPreview(null) }, [])
  useEffect(() => {
    if (blocked) {
      // Discard the draft when the viewport takes over a multi-pointer gesture.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      cancelAnchorGesture()
    }
  }, [blocked, cancelAnchorGesture])
  const [name, setName] = useState(pinListName(element?.name ?? ''))
  const [nameFontSize, setNameFontSize] = useState(element?.nameFontSize ?? 16)
  const setNameSize = (value: number) => {
    if (blockedRef.current || !Number.isFinite(value)) return
    const next = Math.max(PIN_NAME_SIZE.min, Math.min(PIN_NAME_SIZE.max, Math.round(value)))
    if (onSizeChange && !onSizeChange({ nameFontSize: next })) return
    if (!onSizeChange) changed.current.add('nameFontSize')
    setNameFontSize(next)
  }
  const [nameHidden, setNameHidden] = useState(element?.nameHidden ?? false)
  const [draftNameColor, setDraftNameColor] = useState<PinNameColor | null>(null)
  const [information, setInformation] = useState(element?.information ?? '')
  const unit = element?.isUnit ?? isUnit
  const catalog = getIconIds(unit)
  const [representation, setRepresentation] = useState(element?.visual.type ?? 'asset')
  const [assetId, setAssetId] = useState<AssetId>(element?.visual.type === 'asset' ? element.visual.assetId : catalog[0]!)
  const [emoji, setEmoji] = useState<string>(() => element?.visual.type === 'emoji' ? element.visual.value : '')
  const composingText = useRef(false)
  const [rotation, setRotation] = useState(element?.visual.rotation ?? 0)
  const [flipX, setFlipX] = useState(element?.visual.flipX ?? false)
  // The unit is chosen when creating; an existing pin keeps its own (Edición converts it).
  const [sizeUnit, setSizeUnit] = useState(element?.visual.unit ?? 'world')
  const savedSize = element?.visual.size ?? PIN_SIZE_RANGE[sizeUnit].initial
  const [draftSize, setDraftSize] = useState({ source: savedSize, value: savedSize })
  // Direct pin resizing synchronizes the size without replacing the other draft fields.
  if (draftSize.source !== savedSize) setDraftSize({ source: savedSize, value: savedSize })
  const size = draftSize.source === savedSize ? draftSize.value : savedSize
  const setSize = (value: number, nextUnit = sizeUnit) => {
    if (blockedRef.current || !Number.isFinite(value)) return
    const next = clampPinSize(nextUnit, value)
    if (onSizeChange && !onSizeChange({ visual: { size: next, unit: nextUnit } })) return
    if (!onSizeChange) changed.current.add('size')
    setDraftSize({ source: onSizeChange ? next : savedSize, value: next })
  }
  const transforms = { ...(rotation || element?.visual.rotation !== undefined ? { rotation } : {}),
    ...(flipX || element?.visual.flipX !== undefined ? { flipX } : {}) }
  const visual: ElementVisual = representation === 'asset' ? { type: 'asset', assetId, size, unit: sizeUnit, ...transforms } : { type: 'emoji', value: emoji, size, unit: sizeUnit, ...transforms }
  const previewVisual = pinShape(visual, 1)
  const box = getPinBox(previewVisual)
  const rotatedBox = getRotatedPinBox(previewVisual)
  const previewScene = useRef<HTMLDivElement>(null)
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const scene = previewScene.current
    if (!scene) return
    const measure = () => {
      const width = scene.clientWidth, height = scene.clientHeight
      if (!width || !height) return
      setPreviewSize(previous => previous.width === width && previous.height === height ? previous : { width, height })
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(scene)
    return () => observer?.disconnect()
  }, [])
  const previewScale = previewSize.width && previewSize.height ? Math.min(previewSize.width / rotatedBox.width, previewSize.height / rotatedBox.height) : 1
  const previewLeft = (previewSize.width - box.width * previewScale) / 2
  const previewTop = (previewSize.height - box.height * previewScale) / 2
  const anchorPoint = getPinAnchorPoint(previewVisual, blocked ? pinAnchor : anchorPreview ?? pinAnchor)
  function previewAnchor(event: PointerEvent<HTMLButtonElement>) {
    const gesture = anchorGesture.current, rect = previewPin.current?.getBoundingClientRect()
    if (!gesture || gesture.pointerId !== event.pointerId || blockedRef.current || !rect?.width || !rect.height) return
    // Client bounds include module/global zoom; convert back to preview pixels.
    const next = getPinAnchorFromPoint(previewVisual, { x: (event.clientX - rect.left) * box.width / rect.width,
      y: (event.clientY - rect.top) * box.height / rect.height })
    gesture.next = next
    setAnchorPreview(next)
  }
  const nameColor = draftNameColor ?? element?.nameColor
  const changeFields: PinFieldChange = patch => {
    if (blockedRef.current) return
    if (patch.name !== undefined) setName(patch.name)
    if (patch.information !== undefined) setInformation(patch.information)
    if (patch.nameFontSize !== undefined) setNameSize(patch.nameFontSize)
    if (patch.unit) { setSizeUnit(patch.unit); setSize(patch.size ?? PIN_SIZE_RANGE[patch.unit].initial, patch.unit) }
    else if (patch.size !== undefined) setSize(patch.size)
    if (patch.nameColor) { changed.current.add('nameColor'); setDraftNameColor(patch.nameColor) }
    if (patch.rotation !== undefined) {
      // Like size and letter size, an existing pin shows the turn at once.
      if (onSizeChange && !onSizeChange({ visual: { rotation: patch.rotation } })) return
      changed.current.add('rotation'); setRotation(patch.rotation)
    }
    if (patch.flipX) { changed.current.add('flipX'); setFlipX(value => !value) }
  }
  const nameOffset = element?.nameOffset
  // Keep the pin and coordinate tool inside a fixed rotation envelope.
  const diameter = Math.hypot(box.width, box.height)
  return <form id={formId} className="element-editor" aria-label={onSaveBatch ? 'Modificar selección' : creating ? 'Crear elemento' : 'Modificar elemento'} onSubmit={event => {
    event.preventDefault()
    if (blockedRef.current) return
    if (representation === 'emoji' && !emoji.trim() && (!onSaveBatch || changed.current.has('icon'))) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const keepOpen = submitter instanceof HTMLButtonElement && submitter.value === 'apply'
    if (onSaveBatch) {
      const fields = changed.current
      const visualPatch: ElementBatchPatch['visual'] = {
        ...(fields.has('icon') ? { icon: visual.type === 'asset' ? { type: 'asset', assetId: visual.assetId } as const : { type: 'emoji', value: visual.value } as const } : {}),
        ...(fields.has('size') ? { size, unit: sizeUnit } : {}), ...(fields.has('rotation') ? { rotation } : {}),
        ...(fields.has('flipX') ? { flipX } : {}),
      }
      const accepted = onSaveBatch({ ...(fields.has('nameFontSize') ? { nameFontSize } : {}),
        ...(fields.has('nameHidden') ? { nameHidden } : {}), ...(fields.has('nameColor') ? { nameColor } : {}),
        ...(fields.has('pinAnchor') ? { pinAnchor } : {}),
        ...(Object.keys(visualPatch).length ? { visual: visualPatch } : {}) }, keepOpen)
      if (accepted) fields.clear()
    } else onSave?.({ name, nameFontSize, nameHidden, nameOffset, nameColor, pinAnchor: pinAnchor === 'center' && !element?.pinAnchor ? undefined : pinAnchor,
      information, visual, isUnit: unit }, keepOpen)
  }}>
    <fieldset disabled={blocked}>
      {onSaveBatch && <p className="element-batch-summary">{batchCount} pines · Solo controles modificados</p>}
      <PinFields autoFocusName disabled={blocked} onChange={changeFields} values={{ ...(onSaveBatch ? {} : { name, information }),
        nameFontSize, nameColor: nameColor ?? 'dark', size, unit: sizeUnit, rotation }}
        unitChoice={creating}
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
      <div className="element-preview-frame" style={{ '--element-preview-diameter': `${diameter}px` } as CSSProperties}>
        <div className="element-preview" role="img" aria-label="Previsualización del elemento">
          <div ref={previewScene} className="element-preview-scene">
            <div ref={previewPin} className="element-preview-pin" style={{ left: previewLeft, top: previewTop, width: box.width * previewScale, height: box.height * previewScale }}>
              {visual.type === 'asset' ? <img src={ICON_CATALOG[visual.assetId].path} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center', transform: pinTransform(visual) }} /> :
                <span className="board-pin-emoji" style={{ display: 'block', fontSize: pinTextFontSize(visual.value) * previewScale, lineHeight: `${64 * previewScale}px`, transform: pinTransform(visual) }}>{visual.value}</span>}
            </div>
            <Crosshair className="element-anchor-mark" aria-hidden="true" style={{ left: previewLeft + anchorPoint.x * previewScale, top: previewTop + anchorPoint.y * previewScale }} />
          </div>
        </div>
        <button type="button" className="element-anchor-picker" aria-label="Punto de coordenadas"
          aria-description="Arrastra o usa las flechas. Mayús para ajuste fino." disabled={blocked}
          onPointerDown={event => {
            if (blockedRef.current || event.isPrimary === false || anchorGesture.current) { cancelAnchorGesture(); return }
            if (event.button !== 0) return
            event.preventDefault(); event.stopPropagation()
            event.currentTarget.focus({ preventScroll: true })
            event.currentTarget.setPointerCapture?.(event.pointerId)
            anchorGesture.current = { pointerId: event.pointerId, next: null }
            previewAnchor(event)
          }} onPointerMove={previewAnchor} onPointerUp={event => {
            if (anchorGesture.current?.pointerId !== event.pointerId) return
            if (!blockedRef.current) {
              previewAnchor(event)
              const next = anchorGesture.current?.next
              if (next) { changed.current.add('pinAnchor'); setPinAnchor(next) }
            }
            cancelAnchorGesture()
          }} onPointerCancel={cancelAnchorGesture} onLostPointerCapture={cancelAnchorGesture}
          onKeyDown={event => {
            if (blockedRef.current || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
            event.preventDefault(); event.stopPropagation()
            const step = event.shiftKey ? .1 : 1
            changed.current.add('pinAnchor')
            setPinAnchor(getPinAnchorFromPoint(previewVisual, {
              x: anchorPoint.x + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0),
              y: anchorPoint.y + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0),
            }))
          }} />
      </div>
    </fieldset>
  </form>
}
