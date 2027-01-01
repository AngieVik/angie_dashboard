import { ALargeSmall, Crop, GitCommitHorizontal, Check, RotateCcwSquare, RotateCwSquare, PaintBucket, Palette, Trash2, TrianglesCenterlineDashedHorizontal, TrianglesCenterlineDashedVertical, Unlink } from 'lucide-react'
import labelStyles from '@/layout/controlValueLabel.module.css'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import type { DocumentElement, DrawingLabel, DrawingObjects, DrawingShape, QuickNote } from '@/domain/document/types'
import { ShapeStyleEditor } from './ShapeStyleEditor'
import type { ElementPatch } from '../elements/elementTypes'
import { SliderButton } from '../elements/PinEditor'
import { pinListName } from '../elements/pinPresentation'
import { drawingMembers } from './shapeGeometry'
import { labelTool } from './figureMeasure'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import { DRAWING_WIDTH_FINE, DRAWING_WIDTH_FINE_STEP, DRAWING_WIDTH_MAX } from './shapeStyle'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { DrawingColorPicker } from './DrawingColorPicker'
import { useEffect, useRef, useState } from 'react'
import styles from './drawing.module.css'
import { rememberLabelStyle, type LabelSurface } from './labelStyle'
import { tokenColor } from '@/styles/tokenColors'

// Default label size, the same as the interface text.
const labelSize = 13

/** Title of what is chosen, at the top of «Objetos y formas» (Angie, 15-12): its name in a field. Figures, strokes, labels and
 * notes keep their own name (`names`); without one they show the name Grupos gives them; a pin, the element's. No buttons
 * (24-12): letter size, eye and contrast are only in the name fields of Pines, and hiding is in Grupos. */
function ObjectTitle({ name, placeholder, limit, rename, typing, focus = false, focused }: { name: string; placeholder?: string
  /** Shortens what is typed (a pin's name). */
  limit?: (name: string) => string
  /** Saves a new name (empty: back to the one of its kind). Without it the field is disabled. */
  rename?: (name: string) => void
  /** What is being typed, letter by letter (null: no longer typing). */
  typing?: (text: string | null) => void
  /** Ready to type as it appears (a new label). */
  focus?: boolean; focused?: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const done = useRef(false)
  // Gone while typing (another object chosen, the panel closed): the canvas shows what is saved.
  const preview = useRef(typing)
  useEffect(() => { preview.current = typing })
  useEffect(() => () => preview.current?.(null), [])
  const type = (next: string | null) => { setText(next); typing?.(next) }
  const save = () => { if (text === null || !rename) return; const next = text.trim(); type(null); if (next !== name) rename(next) }
  return <Input ref={input => { if (input && focus) { input.focus({ preventScroll: true }); input.select(); focused?.() } }} className={styles.objectTitle} aria-label="Nombre" title={rename ? 'Nombre' : undefined} placeholder={placeholder ?? 'Nombre'} disabled={!rename} value={text ?? name} maxLength={INPUT_BUDGETS.textCharacters}
    onFocus={() => { done.current = false }} onChange={e => type(limit ? limit(e.target.value) : e.target.value)} onBlur={() => { if (!done.current) save() }}
    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save() } if (e.key === 'Escape') { e.stopPropagation(); done.current = true; type(null); e.currentTarget.blur() } }} />
}

// Figures and strokes are edited on the canvas and with the toolbar; this panel keeps notes, labels and pins.
export function SelectionEditor<S extends { id: string }>({ surface, objects, selected, selection = [], pin, updatePin, clear, change, previewShapes, previewLabel, flip, turn, crop, focusText = false, ink, textFocused }: {
  objects: DrawingObjects & { strokes: S[]; quickNotes?: QuickNote[] }; selected: string | null; selection?: string[]; pin?: DocumentElement
  updatePin: (patch: ElementPatch) => boolean; clear: () => void
  change: (patch: Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>) => boolean
  /** Shows the figures as they would be with a slider's value, without saving (null: as saved). */
  previewShapes: (shapes: DrawingShape[] | null) => void
  /** Shows a text label with what is being typed, without saving (null: as saved). */
  previewLabel: (label: { id: string; text: string } | null) => void
  /** Mirrors the selected figures, strokes and pins across the horizontal (x) or vertical (y) axis of their mark. */
  flip?: (axis: 'x' | 'y') => void
  /** Turns the selection 90° round the centre of its mark (negative: to the left). */
  turn?: (deg: number) => void
  /** Recortar (24-12), after the turns: crop handles on the selected image instead of its frame. */
  crop?: { active: boolean; toggle: () => void }
  /** Where the objects are: each surface remembers the style of its last label. */
  surface: LabelSurface
  /** A label that was just created: its text is ready to type. */
  focusText?: boolean; textFocused?: () => void
  /** Line colour and width (1–50 px) of the selected figures and strokes, as the toolbar sets them. */
  ink?: { color: string; width: number; opacity: number; restyle: (patch: { color: string } | { width: number } | { strokeOpacity: number }) => void }
}) {
  const [palette, setPalette] = useState(false), [backgroundPalette, setBackgroundPalette] = useState(false)
  const shape = objects.shapes?.find(s => s.id === selected), stroke = objects.strokes.find(s => s.id === selected)
  const note = objects.quickNotes?.find(n => n.id === selected), label = objects.labels?.find(l => l.id === selected)
  const drawn = shape ?? stroke
  const image = objects.images?.find(i => i.id === selected)
  // Orientación (Angie, 14-12): flip vertical and horizontal, turn 90° left and right; for figures, strokes and several objects
  // (a single pin flips its icon from the Pines menu).
  const flipButtons = (flip || turn) && <div className={styles.buttonGroup} role="group" aria-label="Orientación">
    <Button aria-label="Voltear vertical" title="Voltear vertical" disabled={!flip} onClick={() => flip?.('x')}><TrianglesCenterlineDashedHorizontal /></Button>
    <Button aria-label="Voltear horizontal" title="Voltear horizontal" disabled={!flip} onClick={() => flip?.('y')}><TrianglesCenterlineDashedVertical /></Button>
    <Button aria-label="Girar 90° a la izquierda" title="Girar 90° a la izquierda" disabled={!turn} onClick={() => turn?.(-90)}><RotateCcwSquare /></Button>
    <Button aria-label="Girar 90° a la derecha" title="Girar 90° a la derecha" disabled={!turn} onClick={() => turn?.(90)}><RotateCwSquare /></Button>
    {crop && <Button aria-label="Recortar" title="Recortar" aria-pressed={!!image && crop.active} disabled={!image} onClick={crop.toggle}><Crop /></Button>}
  </div>
  const [inkPalette, setInkPalette] = useState(false)
  // Trazo (border): colour and opacity in one picker, and the width; buttons only, placed in the «Color y grosor» group.
  const inkRow = ink && <>
    <Popover open={inkPalette} onOpenChange={setInkPalette}><PopoverTrigger asChild><Button aria-label="Color del trazo" title="Color del trazo"><InkPaletteIcon color={ink.color} /></Button></PopoverTrigger>
      <PopoverContent className={styles.palette}><DrawingColorPicker key={ink.color} value={ink.color} disabled={false} apply={color => ink.restyle({ color })}
        opacity={ink.opacity} applyOpacity={strokeOpacity => ink.restyle({ strokeOpacity })} /></PopoverContent></Popover>
    <SliderButton title="Grosor" icon={GitCommitHorizontal} value={ink.width} min={1} max={DRAWING_WIDTH_MAX} midpoint={DRAWING_WIDTH_FINE} fineStep={DRAWING_WIDTH_FINE_STEP} text={ink.width + ' px'} onChange={width => ink.restyle({ width })} onCommit={() => {}} />
  </>
  const allShapes = objects.shapes ?? []
  // Color y grosor: fill (figures), then the border's colour and width; with strokes only, just the border.
  const styleEditor = (chosen: DrawingShape[], withInk: boolean) => chosen.length > 0 ? <ShapeStyleEditor shapes={allShapes} chosen={chosen} ink={withInk && inkRow}
    change={shapes => change({ shapes } as Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>)} preview={previewShapes} />
    : withInk && inkRow && <div className={styles.buttonGroup} role="group" aria-label="Color y grosor">{inkRow}</div>
  const drawnChosen = selection.some(id => allShapes.some(s => s.id === id) || objects.strokes.some(s => s.id === id))
  if (selection.length > 1) return <div className={styles.objectEditor}><ObjectTitle name={selection.length + ' objetos'} />{flipButtons}
    {styleEditor(allShapes.filter(s => selection.includes(s.id)), drawnChosen)}</div>
  // An image (24-12): its name and Orientación with Recortar.
  if (image) {
    const ownImageName = objects.names?.find(item => item.id === image.id)?.name
    return <div className={styles.objectEditor}><ObjectTitle name={ownImageName ?? image.source.name}
      rename={next => change({ names: [...(objects.names ?? []).filter(item => item.id !== image.id), ...(next && next !== image.source.name ? [{ id: image.id, name: next }] : [])] } as Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>)} />
      {flipButtons}</div>
  }
  const kindName = (s: DrawingShape) => ({ line: 'Polilínea', rectangle: 'Rectángulo', polygon: 'Polígono', ellipse: 'Elipse', curve: 'Curva' })[s.kind]
  // Nothing selected (Angie, 14-12): Edición stays in view with its controls disabled, so nothing moves when something is chosen.
  if (!pin && !drawn && !note && !label) return <div className={styles.objectEditor}><ObjectTitle name="" placeholder="Ningún objeto seleccionado" />
    <fieldset disabled className={styles.idleEditor} aria-label="Edición sin selección">
      {flipButtons}
      <ShapeStyleEditor shapes={allShapes} chosen={[]} ink={inkRow} change={() => false} preview={() => {}} /></fieldset></div>
  const shapeName = shape && kindName(shape)
  const name = pin?.name ?? (note ? 'Nota rápida' : label ? 'Etiqueta' : shapeName ?? 'Trazo')
  // The chosen object's title: its own name, or the one Grupos gives it.
  const objectId = (drawn ?? label ?? note)?.id
  const ownName = objectId ? objects.names?.find(item => item.id === objectId)?.name : undefined
  const listedName = objectId ? drawingMembers({ ...objects, names: undefined }).find(member => member.id === objectId)?.name ?? name : name
  // A label has one field (Angie, 25-12): its text; one that measures has the measure, which cannot be typed.
  const measuring = Boolean(label && labelTool(label)) || label?.measure === 'figure'
  const title = label ? <ObjectTitle name={label.text} focus={focusText && !measuring} focused={textFocused}
    typing={measuring ? undefined : text => previewLabel(text === null ? null : { id: label.id, text })} rename={measuring ? undefined : text => { if (text) restyleLabel({ text }) }} /> : objectId && <ObjectTitle name={ownName ?? listedName}
    rename={next => change({ names: [...(objects.names ?? []).filter(item => item.id !== objectId), ...(next && next !== listedName ? [{ id: objectId, name: next }] : [])] } as Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>)} />
  if (drawn) return <div className={styles.objectEditor}>{title}{flipButtons}{styleEditor(shape ? [shape] : [], true)}
  </div>
  // A pin (Angie, 15-12): its name on top (the element's; empty is ignored) and every row of «Objetos y formas», those that do not act on pins disabled;
  // Orientación flips and turns it.
  if (pin) return <div className={styles.objectEditor}><ObjectTitle name={pin.name} limit={pinListName} rename={name => { if (name) updatePin({ name }) }} />
    {flipButtons}
    <fieldset disabled className={styles.idleEditor} aria-label="Color y grosor"><ShapeStyleEditor shapes={allShapes} chosen={[]} ink={inkRow} change={() => false} preview={() => {}} /></fieldset></div>
  function restyleLabel(patch: Partial<DrawingLabel>) {
    if (change({ labels: objects.labels?.map(l => l === label ? { ...l, ...patch } : l) }) && label) rememberLabelStyle(surface, { ...label, ...patch }, patch)
  }
  function remove() {
    if (label) { if (change({ labels: objects.labels?.filter(l => l !== label) })) clear(); return }
    if (note && change({ quickNotes: objects.quickNotes?.filter(n => n !== note) })) clear()
  }
  const removeName = 'Eliminar ' + name.toLowerCase()
  return <div className={styles.objectEditor}>
    {title}
    <div className={styles.buttonGroup}>
      {label && <>
        <Popover><PopoverTrigger asChild><Button aria-label="Abrir deslizador: Tamaño de letra" title="Tamaño de letra"><ALargeSmall /></Button></PopoverTrigger>
          <PopoverContent hideWhenDetached side="bottom" aria-label="Tamaño de letra">
            <div className={labelStyles.base}><span>Tamaño de letra</span><output>{label.size ?? labelSize}</output></div>
            <Slider label="Tamaño de letra" min={8} max={48} step={1} value={label.size ?? labelSize} onValueChange={size => restyleLabel({ size })} />
          </PopoverContent></Popover>
        <Popover open={palette} onOpenChange={setPalette}><PopoverTrigger asChild><Button aria-label="Color del texto" title="Color del texto"><Palette /></Button></PopoverTrigger>
          <PopoverContent className={styles.palette}><DrawingColorPicker key={selected + '-text'} value={label.color ?? tokenColor('--color-default-label')} disabled={false}
            apply={color => restyleLabel({ color })} /></PopoverContent></Popover>
        {/* Fondo (Angie, 14-12): the standard bucket with its colour, always visible; colour and opacity in one picker. */}
        <Popover open={backgroundPalette} onOpenChange={setBackgroundPalette}><PopoverTrigger asChild>
          <Button aria-label="Color del fondo" title="Color del fondo" aria-pressed={!!label.background}><InkPaletteIcon color={label.background ?? 'transparent'} icon={PaintBucket} /></Button></PopoverTrigger>
          <PopoverContent className={styles.palette}><DrawingColorPicker key={selected + '-background'} value={label.background ?? tokenColor('--color-default-label-background')} disabled={false}
            apply={background => restyleLabel(label.background ? { background } : { background, color: label.color ?? tokenColor('--color-default-label-on-background') })}
            opacity={label.backgroundOpacity ?? 1} applyOpacity={backgroundOpacity => restyleLabel({ background: label.background ?? tokenColor('--color-default-label-background'), backgroundOpacity })} />
            <Button disabled={!label.background} onClick={() => { restyleLabel({ background: undefined, backgroundOpacity: undefined }); setBackgroundPalette(false) }}>Sin fondo</Button>
          </PopoverContent></Popover>
        {label.owner && <Button aria-label="Soltar de la figura" title="Soltar de la figura" onClick={() => restyleLabel({ owner: undefined })}><Unlink /></Button>}
      </>}
      <Button aria-label={removeName} title={removeName} onClick={remove}><Trash2 /></Button>
    </div>
    {note && <form className={styles.inlineForm} key={selected + note.text} onSubmit={e => {
      e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text') ?? '')
      change({ quickNotes: objects.quickNotes?.map(n => n === note ? { ...n, title: '', text } : n) })
    }}>
      <textarea aria-label="Texto de la nota" name="text" defaultValue={[note.title, note.text].filter(Boolean).join('\n')} maxLength={INPUT_BUDGETS.textCharacters} />
      <Button type="submit" aria-label="Guardar texto" title="Guardar texto"><Check /></Button>
    </form>}
  </div>
}
