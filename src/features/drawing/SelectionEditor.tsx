import { GitBranch, GitMerge, GitPullRequest, Rotate3d, Tangent, ALargeSmall, GitCommitHorizontal, BringToFront, Check, Highlighter, HardDriveDownload, HardDriveUpload, LockKeyhole, LockKeyholeOpen, SendToBack, PaintBucket, Palette, Tag, Trash2, TrianglesCenterlineDashedHorizontal, TrianglesCenterlineDashedVertical, Unlink } from 'lucide-react'
import labelStyles from '@/layout/controlValueLabel.module.css'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import type { DocumentElement, DrawingLabel, DrawingObjects, DrawingShape, PinUnit, QuickNote } from '@/domain/document/types'
import { ShapeStyleEditor } from './ShapeStyleEditor'
import type { OrderMove } from './drawingOrder'
import type { FigureMeasureText } from './figureMeasure'
import type { SizeLimits } from '../elements/pinSize'
import type { ElementPatch } from '../elements/elementTypes'
import { PinEditor, SliderButton } from '../elements/PinEditor'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import { DRAWING_WIDTH_MAX } from './shapeStyle'
import { useDraft, type DraftStore } from './draftStore'
import { anchorsOf, pointFigure, pointType, shapedFigure, usePoints, type PointStore, type PointType } from './penPoints'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { DrawingColorPicker } from './DrawingColorPicker'
import { useState } from 'react'
import styles from './drawing.module.css'
import { tokenColor } from '@/styles/tokenColors'

// Default label size, the same as the interface text.
const labelSize = 13

// Figures and strokes are edited on the canvas and with the toolbar; this panel keeps notes, labels and pins.
export function SelectionEditor<S extends { id: string }>({ objects, selected, selection = [], pin, pinInformation = false, pinUnit, pinRanges, updatePin, previewPin, removePin, clear, change, previewShapes, measure, flip, arrange, lock, focusText = false, ink, draftStore, pointStore, textFocused }: {
  objects: DrawingObjects & { strokes: S[]; quickNotes?: QuickNote[] }; selected: string | null; selection?: string[]; pin?: DocumentElement
  /** The pin's Información field (Plano operativo; the Pizarra has none). */
  pinInformation?: boolean
  /** Pizarra: its unit for pin sizes at scale. */
  pinUnit?: { symbol: string; metres: number }
  /** Sizes a pin may take on this surface, per unit (Configuración). */
  pinRanges: Record<PinUnit, SizeLimits>
  updatePin: (patch: ElementPatch) => boolean
  /** Shows a slider change on the pin without an undo step. */
  previewPin: (patch: ElementPatch) => void; removePin?: () => void; clear: () => void
  change: (patch: Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>) => boolean
  /** Shows the figures as they would be with a slider's value, without saving (null: as saved). */
  previewShapes: (shapes: DrawingShape[] | null) => void
  /** Length, perimeter and area of a figure as this surface measures them, and its measure label. */
  measure?: (shape: DrawingShape) => FigureMeasureText | null
  /** Mirrors the selected figures, strokes and pins across the horizontal (x) or vertical (y) axis of their mark. */
  flip?: (axis: 'x' | 'y') => void
  /** Order of figures, strokes and labels, and lock or unlock of any object. */
  arrange?: (ids: string[], move: OrderMove) => void
  lock?: (ids: string[], on: boolean) => void
  /** A label that was just created: its text is ready to type. */
  focusText?: boolean; textFocused?: () => void
  /** Line colour and width (1–50 px) of the selected figures and strokes, as the toolbar sets them. */
  ink?: { color: string; width: number; opacity: number; restyle: (patch: { color: string } | { width: number } | { strokeOpacity: number }) => void }
  /** The figure being drawn or reshaped: its measures show while the pointer moves. */
  draftStore?: DraftStore
  /** Plumín: the chosen points, which the Moldeador shapes. */
  pointStore?: PointStore
}) {
  const points = usePoints(pointStore)
  const draft = useDraft(draftStore)
  const [palette, setPalette] = useState(false), [backgroundPalette, setBackgroundPalette] = useState(false)
  const shape = objects.shapes?.find(s => s.id === selected), stroke = objects.strokes.find(s => s.id === selected)
  const note = objects.quickNotes?.find(n => n.id === selected), label = objects.labels?.find(l => l.id === selected)
  const drawn = shape ?? stroke
  const image = objects.images?.find(i => i.id === selected)
  // Flip buttons for figures, strokes and several objects (a single pin flips its icon in its own fields).
  const flipButtons = flip && <div className={styles.actions} role="group" aria-label="Voltear">
    <Button aria-label="Voltear horizontal" title="Voltear horizontal" onClick={() => flip('y')}><TrianglesCenterlineDashedVertical /></Button>
    <Button aria-label="Voltear vertical" title="Voltear vertical" onClick={() => flip('x')}><TrianglesCenterlineDashedHorizontal /></Button>
  </div>
  // Order (figures, strokes and labels in their lists; pins among pins and notes among notes) and lock.
  const arrangeRow = (ids: string[]) => {
    const ordered = !!arrange && ids.length > 0, locked = ids.length > 0 && ids.every(id => objects.locked?.includes(id))
    const button = (move: OrderMove, text: string, Icon: typeof LockKeyhole) => <Button aria-label={text} title={text} disabled={!ordered} onClick={() => arrange?.(ids, move)}><Icon /></Button>
    return (arrange || lock) && <div className={styles.actions} role="group" aria-label="Orden y bloqueo">
      {button('front', 'Traer al frente', BringToFront)}{button('up', 'Elevar', HardDriveUpload)}{button('down', 'Bajar', HardDriveDownload)}{button('back', 'Bajar al fondo', SendToBack)}
      {/* One button: the closed padlock (locked) opens it, the open one (unlocked) closes it. Nothing else is hidden. */}
      <Button aria-label={locked ? 'Desbloquear' : 'Bloquear'} title={locked ? 'Desbloquear' : 'Bloquear'} aria-pressed={locked} disabled={!lock || !ids.length}
        onClick={() => lock?.(ids, !locked)}>{locked ? <LockKeyhole /> : <LockKeyholeOpen />}</Button>
    </div>
  }
  const [inkPalette, setInkPalette] = useState(false)
  // Trazo: colour and opacity in one picker, and the width.
  const inkRow = ink && <div className={styles.actions} role="group" aria-label="Trazo">
    <Popover open={inkPalette} onOpenChange={setInkPalette}><PopoverTrigger asChild><Button aria-label="Color del trazo" title="Color del trazo"><InkPaletteIcon color={ink.color} /></Button></PopoverTrigger>
      <PopoverContent className={styles.palette}><DrawingColorPicker key={ink.color} value={ink.color} disabled={false} apply={color => ink.restyle({ color })}
        opacity={ink.opacity} applyOpacity={strokeOpacity => ink.restyle({ strokeOpacity })} /></PopoverContent></Popover>
    <SliderButton title="Grosor" icon={GitCommitHorizontal} value={ink.width} min={1} max={DRAWING_WIDTH_MAX} text={ink.width + ' px'} onChange={width => ink.restyle({ width })} onCommit={() => {}} />
  </div>
  const allShapes = objects.shapes ?? []
  // Moldeador: the chosen points become corners, get one handle (out or in), two mirrored handles or two free ones.
  const pointTypes: [PointType, string, typeof LockKeyhole][] = [['corner', 'Punto sin tiradores', Rotate3d], ['out', 'Tirador de salida', GitBranch],
    ['in', 'Tirador de entrada', GitMerge], ['smooth', 'Tiradores simétricos', Tangent], ['free', 'Tiradores asimétricos', GitPullRequest]]
  const shaped = points.filter(q => allShapes.some(s => s.id === q.id && pointFigure(s)))
  const currentTypes = new Set(shaped.map(q => { const s = allShapes.find(item => item.id === q.id)!; return pointType(anchorsOf(s).anchors, q.anchor) }))
  const shapePoints = (type: PointType) => change({ shapes: allShapes.map(s => {
    const mine = shaped.filter(q => q.id === s.id).map(q => q.anchor)
    return mine.length ? shapedFigure(s, mine, type) : s
  }) } as Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>)
  const moldRow = (chosen: DrawingShape[]) => pointStore && chosen.some(pointFigure) && <div className={styles.actions} role="group" aria-label="Moldeador">
    {pointTypes.map(([type, text, Icon]) => <Button key={type} aria-label={text} title={text} disabled={!shaped.length}
      aria-pressed={shaped.length > 0 && currentTypes.size === 1 && currentTypes.has(type)} onClick={() => shapePoints(type)}><Icon /></Button>)}
  </div>
  // Trazo goes under Relleno when there are figures; with strokes only, where Relleno would be.
  const styleEditor = (chosen: DrawingShape[], withInk: boolean) => chosen.length > 0 ? <ShapeStyleEditor shapes={allShapes} chosen={chosen} ink={withInk && inkRow}
    change={shapes => change({ shapes } as Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>)} preview={previewShapes} /> : withInk && inkRow
  const drawnChosen = selection.some(id => allShapes.some(s => s.id === id) || objects.strokes.some(s => s.id === id))
  if (selection.length > 1) return <div className={styles.objectEditor}><strong>{selection.length} objetos</strong>{moldRow(allShapes.filter(s => selection.includes(s.id)))}{flipButtons}{arrangeRow(selection)}
    {styleEditor(allShapes.filter(s => selection.includes(s.id)), drawnChosen)}</div>
  if (image) return <strong>{image.source.name}</strong>
  const kindName = (s: DrawingShape) => ({ line: 'Polilínea', rectangle: 'Rectángulo', polygon: 'Polígono', ellipse: 'Elipse', curve: 'Curva' })[s.kind]
  // A new figure being drawn: its measures as it grows.
  const drafted = draft && !allShapes.some(s => s.id === draft.id) ? measure?.(draft) : null
  if (draft && drafted) return <div className={styles.objectEditor}><strong>{kindName(draft)}</strong>
    <dl className={styles.measure}>{drafted.rows.map(row => <div key={row.name}><dt>{row.name}</dt><dd>{row.value}</dd></div>)}</dl></div>
  if (!pin && !drawn && !note && !label) return <p className={styles.empty}>Ningún objeto seleccionado</p>
  const shapeName = shape && kindName(shape)
  const name = pin?.name ?? (note ? 'Nota rápida' : label ? 'Etiqueta' : shapeName ?? 'Trazo')
  // While its points move, the figure measures as it is shown.
  const measured = shape && measure?.(draft?.id === shape.id ? draft : shape)
  // The measure stays as a label of the figure (it does not change if the figure changes later).
  const measureLabel = () => { if (shape && measured) change({ labels: [...objects.labels ?? [], { id: crypto.randomUUID(), text: measured.label, point: measured.at, owner: shape.id }] } as Partial<DrawingObjects & { strokes: S[]; quickNotes: QuickNote[] }>) }
  if (drawn) return <div className={styles.objectEditor}><strong>{name}</strong>{shape && moldRow([shape])}{flipButtons}{arrangeRow([drawn.id])}{styleEditor(shape ? [shape] : [], true)}
    {measured && <dl className={styles.measure}>{measured.rows.map(row => <div key={row.name}><dt>{row.name}</dt><dd>{row.value}</dd></div>)}</dl>}
    {measured && <div className={styles.actions}><Button aria-label="Etiqueta con la medida" title="Etiqueta con la medida" onClick={measureLabel}><Tag aria-hidden /></Button></div>}
  </div>
  if (pin) return <><PinEditor pin={pin} information={pinInformation} ranges={pinRanges} boardUnit={pinUnit} updatePin={updatePin} previewPin={previewPin} removePin={removePin} />
    {arrangeRow([pin.id])}</>
  function restyleLabel(patch: Partial<DrawingLabel>) {
    change({ labels: objects.labels?.map(l => l === label ? { ...l, ...patch } : l) })
  }
  function remove() {
    if (label) { if (change({ labels: objects.labels?.filter(l => l !== label) })) clear(); return }
    if (note && change({ quickNotes: objects.quickNotes?.filter(n => n !== note) })) clear()
  }
  const removeName = 'Eliminar ' + name.toLowerCase()
  return <div className={styles.objectEditor}>
    <strong>{name}</strong>
    <div className={styles.actions}>
      {label && <>
        <Popover><PopoverTrigger asChild><Button aria-label="Abrir deslizador: Tamaño de letra" title="Tamaño de letra"><ALargeSmall /></Button></PopoverTrigger>
          <PopoverContent hideWhenDetached side="bottom" aria-label="Tamaño de letra">
            <div className={labelStyles.base}><span>Tamaño de letra</span><output>{label.size ?? labelSize}</output></div>
            <Slider label="Tamaño de letra" min={8} max={48} step={1} value={label.size ?? labelSize} onValueChange={size => restyleLabel({ size })} />
          </PopoverContent></Popover>
        <Popover open={palette} onOpenChange={setPalette}><PopoverTrigger asChild><Button aria-label="Color del texto" title="Color del texto"><Palette /></Button></PopoverTrigger>
          <PopoverContent className={styles.palette}><DrawingColorPicker key={selected + '-text'} value={label.color ?? tokenColor('--color-default-label')} disabled={false}
            apply={color => restyleLabel({ color })} /></PopoverContent></Popover>
        <Button aria-label="Fondo" title="Fondo" aria-pressed={!!label.background}
          onClick={() => restyleLabel(label.background ? { background: undefined } : { background: tokenColor('--color-default-label-background'), color: label.color ?? tokenColor('--color-default-label-on-background') })}><Highlighter /></Button>
        {label.background && <Popover open={backgroundPalette} onOpenChange={setBackgroundPalette}><PopoverTrigger asChild>
          <Button aria-label="Color del fondo" title="Color del fondo"><PaintBucket /></Button></PopoverTrigger>
          <PopoverContent className={styles.palette}><DrawingColorPicker key={selected + '-background'} value={label.background} disabled={false}
            apply={background => restyleLabel({ background })} /></PopoverContent></Popover>}
        {label.owner && <Button aria-label="Soltar de la figura" title="Soltar de la figura" onClick={() => restyleLabel({ owner: undefined })}><Unlink /></Button>}
      </>}
      <Button aria-label={removeName} title={removeName} onClick={remove}><Trash2 /></Button>
    </div>
    {arrangeRow([(label ?? note)!.id])}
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
