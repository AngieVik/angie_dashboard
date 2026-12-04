import { ALargeSmall, Check, Highlighter, MapPinOff, PaintBucket, Palette, Pencil, Trash2, TrianglesCenterlineDashedHorizontal, TrianglesCenterlineDashedVertical, Unlink } from 'lucide-react'
import labelStyles from '@/layout/controlValueLabel.module.css'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import type { DocumentElement, DrawingLabel, DrawingObjects, QuickNote } from '@/domain/document/types'
import type { ElementPatch } from '../elements/elementTypes'
import { PinFields, type PinFieldChange, type PinFieldValues } from '../elements/PinFields'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { DrawingColorPicker } from './DrawingColorPicker'
import { useRef, useState } from 'react'
import styles from './drawing.module.css'
import { tokenColor } from '@/styles/tokenColors'

// Default label size, the same as the interface text.
const labelSize = 13

// Figures and strokes are edited on the canvas and with the toolbar; this panel keeps notes, labels and pins.
export function SelectionEditor<S extends { id: string }>({ objects, selected, selection = [], pin, updatePin, previewPin, editPin, removePin, clear, change, flip, focusText = false, textFocused }: {
  objects: DrawingObjects & { strokes: S[]; quickNotes?: QuickNote[] }; selected: string | null; selection?: string[]; pin?: DocumentElement
  updatePin: (patch: ElementPatch) => boolean
  /** Shows a slider change on the pin without an undo step. */
  previewPin: (patch: ElementPatch) => void; editPin: () => void; removePin?: () => void; clear: () => void
  change: (patch: Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>) => boolean
  /** Mirrors the selected figures, strokes and pins across the horizontal (x) or vertical (y) axis of their mark. */
  flip?: (axis: 'x' | 'y') => void
  /** A label that was just created: its text is ready to type. */
  focusText?: boolean; textFocused?: () => void
}) {
  const [palette, setPalette] = useState(false), [backgroundPalette, setBackgroundPalette] = useState(false)
  // Pin fields: sliders and texts keep a draft until the change is finished, so each one is a single undo step.
  const [pinDraft, setPinDraft] = useState<Partial<PinFieldValues>>({})
  const pinDraftRef = useRef(pinDraft)
  const pinOrigin = useRef<Pick<DocumentElement, 'nameFontSize' | 'visual'> | null>(null)
  const shape = objects.shapes?.find(s => s.id === selected), stroke = objects.strokes.find(s => s.id === selected)
  const note = objects.quickNotes?.find(n => n.id === selected), label = objects.labels?.find(l => l.id === selected)
  const drawn = shape ?? stroke
  const image = objects.images?.find(i => i.id === selected)
  // Flip buttons for figures, strokes and several objects (a single pin flips its icon in its own fields).
  const flipButtons = flip && <div className={styles.actions} role="group" aria-label="Voltear">
    <Button aria-label="Voltear horizontal" title="Voltear horizontal" onClick={() => flip('y')}><TrianglesCenterlineDashedVertical /></Button>
    <Button aria-label="Voltear vertical" title="Voltear vertical" onClick={() => flip('x')}><TrianglesCenterlineDashedHorizontal /></Button>
  </div>
  if (selection.length > 1) return <div className={styles.objectEditor}><strong>{selection.length} objetos</strong>{flipButtons}</div>
  if (image) return <strong>{image.source.name}</strong>
  if (!pin && !drawn && !note && !label) return <p className={styles.empty}>Ningún objeto seleccionado</p>
  const shapeName = shape && { line: 'Polilínea', rectangle: 'Rectángulo', polygon: 'Polígono', ellipse: 'Elipse' }[shape.kind]
  const name = pin?.name ?? (note ? 'Nota rápida' : label ? 'Etiqueta' : shapeName ?? 'Trazo')
  if (drawn) return <div className={styles.objectEditor}><strong>{name}</strong>{flipButtons}</div>
  const pinValues: PinFieldValues | null = pin ? { name: pin.name, nameFontSize: pin.nameFontSize ?? 16, nameColor: pin.nameColor ?? 'dark',
    size: pin.visual.size, unit: pin.visual.unit, rotation: pin.visual.rotation ?? 0, information: pin.information ?? '', ...pinDraft } : null
  const changePin: PinFieldChange = ({ flipX, ...patch }, commit) => {
    if (!pin) return
    if (flipX) { updatePin({ visual: { ...pin.visual, flipX: !pin.visual.flipX } }); return }
    const draft = { ...pinDraftRef.current, ...patch }
    pinDraftRef.current = draft; setPinDraft(draft)
    if (!commit) {
      if (patch.nameFontSize === undefined && patch.size === undefined && patch.rotation === undefined) return
      const origin = pinOrigin.current ??= { nameFontSize: pin.nameFontSize ?? 16, visual: pin.visual }
      previewPin({ ...(draft.nameFontSize !== undefined ? { nameFontSize: draft.nameFontSize } : {}), visual: { ...origin.visual,
        ...(draft.size !== undefined ? { size: draft.size } : {}), ...(draft.rotation !== undefined ? { rotation: draft.rotation } : {}) } })
      return
    }
    // Back to the original first, so the finished change is one undo step.
    if (pinOrigin.current) { previewPin(pinOrigin.current); pinOrigin.current = null }
    const { name: draftName, size, unit: _unit, rotation, ...rest } = draft
    void _unit
    const name = draftName?.trim()
    pinDraftRef.current = {}; setPinDraft({})
    const changes: ElementPatch = { ...rest, ...(name && name !== pin.name ? { name } : {}),
      ...(size !== undefined || rotation !== undefined ? { visual: { ...pin.visual, ...(size !== undefined ? { size } : {}), ...(rotation !== undefined ? { rotation } : {}) } } : {}) }
    if (Object.keys(changes).length) updatePin(changes)
  }
  function restyleLabel(patch: Partial<DrawingLabel>) {
    change({ labels: objects.labels?.map(l => l === label ? { ...l, ...patch } : l) })
  }
  function remove() {
    if (pin) { removePin?.(); return }
    if (label) { if (change({ labels: objects.labels?.filter(l => l !== label) })) clear(); return }
    if (note && change({ quickNotes: objects.quickNotes?.filter(n => n !== note) })) clear()
  }
  const removeName = pin ? 'Retirar pin' : 'Eliminar ' + name.toLowerCase()
  return <div className={styles.objectEditor}>
    <strong>{name}</strong>
    <div className={styles.actions}>
      {pin && <Button title="Editar recurso" aria-label="Editar recurso" onClick={editPin}><Pencil /></Button>}
      {label && <>
        <Popover><PopoverTrigger asChild><Button aria-label="Abrir deslizador: Tamaño de letra" title="Tamaño de letra"><ALargeSmall /></Button></PopoverTrigger>
          <PopoverContent hideWhenDetached side="bottom" aria-label="Tamaño de letra">
            <div className={labelStyles.base}><span>Tamaño de letra</span><output>{label.size ?? labelSize}</output></div>
            <Slider label="Tamaño de letra" min={8} max={48} step={1} value={label.size ?? labelSize} onValueChange={size => restyleLabel({ size })} />
          </PopoverContent></Popover>
        <Popover open={palette} onOpenChange={setPalette}><PopoverTrigger asChild><Button aria-label="Color del texto" title="Color del texto"><Palette /></Button></PopoverTrigger>
          <PopoverContent className={styles.palette}><DrawingColorPicker key={selected + '-text'} value={label.color ?? tokenColor('--color-default-label')} disabled={false}
            apply={color => { restyleLabel({ color }); setPalette(false) }} /></PopoverContent></Popover>
        <Button aria-label="Fondo" title="Fondo" aria-pressed={!!label.background}
          onClick={() => restyleLabel(label.background ? { background: undefined } : { background: tokenColor('--color-default-label-background'), color: label.color ?? tokenColor('--color-default-label-on-background') })}><Highlighter /></Button>
        {label.background && <Popover open={backgroundPalette} onOpenChange={setBackgroundPalette}><PopoverTrigger asChild>
          <Button aria-label="Color del fondo" title="Color del fondo"><PaintBucket /></Button></PopoverTrigger>
          <PopoverContent className={styles.palette}><DrawingColorPicker key={selected + '-background'} value={label.background} disabled={false}
            apply={background => { restyleLabel({ background }); setBackgroundPalette(false) }} /></PopoverContent></Popover>}
        {label.owner && <Button aria-label="Soltar de la figura" title="Soltar de la figura" onClick={() => restyleLabel({ owner: undefined })}><Unlink /></Button>}
      </>}
      <Button disabled={!!pin && !removePin} aria-label={removeName} title={removeName} onClick={remove}>{pin ? <MapPinOff /> : <Trash2 />}</Button>
    </div>
    {pinValues && <PinFields values={pinValues} onChange={changePin} />}
    {(label || note) && <form className={styles.inlineForm} key={selected + (label?.text ?? note?.text ?? '')} onSubmit={e => {
      e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text') ?? '')
      if (label && text.trim()) change({ labels: objects.labels?.map(l => l === label ? { ...l, text: text.trim() } : l) })
      if (note) change({ quickNotes: objects.quickNotes?.map(n => n === note ? { ...n, title: '', text } : n) })
    }}>
      {note ? <textarea aria-label="Texto de la nota" name="text" defaultValue={[note.title, note.text].filter(Boolean).join('\n')} maxLength={INPUT_BUDGETS.textCharacters} /> :
        <Input ref={input => { if (input && focusText) { input.focus({ preventScroll: true }); input.select(); textFocused?.() } }} aria-label="Texto de la etiqueta" name="text" defaultValue={label?.text} maxLength={INPUT_BUDGETS.textCharacters} required />}
      <Button type="submit" aria-label="Guardar texto" title="Guardar texto"><Check /></Button>
    </form>}
  </div>
}
