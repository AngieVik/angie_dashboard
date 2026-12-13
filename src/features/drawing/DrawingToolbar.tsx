import { useRef, useState, type Ref } from 'react'
import { Shapes, Earth, SquareMousePointer, SplinePointer, Undo, Redo, Pencil, DraftingCompass, Eraser, StickyNote, NotebookPen, ImagePlus, Pin, Group, SquarePi, SlidersHorizontal, Flag, Route, Ruler, PanelRightClose, PanelRightOpen, Unplug, Grid3x3, Slice, VectorSquare, Download } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Button } from '@/components/ui/button'
import toolbar from '@/layout/moduleToolbar.module.css'
import { DrawingControls } from './DrawingControls'
import { ZoomControl } from '@/layout/ZoomControl'
import styles from './drawing.module.css'

const tools = [
  { mode: 'pan', name: 'Desplazar vista', icon: SquareMousePointer },
  { mode: 'select', name: 'Seleccionar/mover', icon: SplinePointer },
  { mode: 'pen', name: 'Lápiz', icon: Pencil },
  { mode: 'polyline', name: 'Plumín', icon: Slice },
  { mode: 'square', name: 'Cuadro', icon: VectorSquare },
  { mode: 'circle', name: 'Circunferencia', icon: DraftingCompass },
  { mode: 'eraser', name: 'Goma', icon: Eraser },
  { mode: 'label', name: 'Etiqueta de texto', icon: NotebookPen },
  { mode: 'measure', name: 'Regla', icon: Ruler },
  { mode: 'unplug', name: 'Conexión', icon: Unplug },
] as const
export type DrawingTool = typeof tools[number]['mode']
// Pressed again, these tools give way to the last of Plumín or Seleccionar.
const toggles = new Set<string>(['unplug', 'measure', 'eraser', 'circle', 'square', 'pen'])
// Tools by their mode, so adding one does not move the others.
const toolOf = (mode: DrawingTool) => tools.find(item => item.mode === mode)!
const panels = [{ id: 'resources', name: 'Pines', icon: Pin }, { id: 'edit', name: 'Edición', icon: SlidersHorizontal }, { id: 'groups', name: 'Grupos', icon: Group }, { id: 'geometry', name: 'Geometría', icon: Shapes }, { id: 'export', name: 'Exportar', icon: Download }, { id: 'src', name: 'SRC', icon: SquarePi },
  // Plan only: the map's markers and GPX open in the same column.
  { id: 'markers', name: 'Marcadores', icon: Flag, map: true }, { id: 'gpx', name: 'GPX', icon: Route, map: true }] as const
export type Panel = typeof panels[number]['id']
export function DrawingToolbar({ toolbarRef, ...props }: React.ComponentProps<typeof DrawingControls> & {
  toolbarRef?: Ref<HTMLDivElement>; module: 'plan' | 'board'; mode: string
  fixed: boolean | null; onFixed: (fixed: boolean) => void
  /** Unit of sizes at scale: the Pizarra's (mm, cm or m); the Plano's is metres. */
  worldUnit?: string
  onMode: (mode: DrawingTool) => void; canUndo: boolean; canRedo: boolean; replay: (dir: 'undo' | 'redo') => void
  panels: Panel[]; toggle: (panel: Panel) => void
  /** Hides the side column with all its groups, or shows them again. */
  toggleColumn?: () => void
  /** Pizarra: «Imán a la malla» (new and dragged points go to the mesh lines near them). */
  gridSnap?: boolean; onGridSnap?: (on: boolean) => void
  /** Pizarra: canvas zoom shown as a percentage with its slider. */
  zoom?: { scale: number; min: number; max: number; onChange: (scale: number) => void }
}) {
  // One button for both cursors: the first click picks the last cursor, the next ones switch it.
  const [lastCursor, setLastCursor] = useState<'pan' | 'select'>(props.mode === 'select' ? 'select' : 'pan')
  // Any change to a cursor (button, Esc, after placing a pin…) becomes the one the button offers next.
  if ((props.mode === 'pan' || props.mode === 'select') && props.mode !== lastCursor) setLastCursor(props.mode)
  const cursor = props.mode === 'pan' || props.mode === 'select' ? props.mode : lastCursor
  const cursorTool = tools.find(item => item.mode === cursor)!, CursorIcon = cursorTool.icon
  const cursorActive = props.mode === cursor
  function chooseCursor() {
    const next = cursorActive ? (cursor === 'pan' ? 'select' : 'pan') : cursor
    setLastCursor(next); props.onMode(next)
  }
  // The last of Plumín or Seleccionar: pressing an active tool again goes back to it.
  const [lastBase, setLastBase] = useState<'polyline' | 'select'>(props.mode === 'polyline' ? 'polyline' : 'select')
  if ((props.mode === 'polyline' || props.mode === 'select') && props.mode !== lastBase) setLastBase(props.mode)
  function tool(item: typeof tools[number]) {
    const Icon = item.icon
    const setting = item.mode === 'eraser' ? 'Pasa por encima para borrar: en una línea borra la figura; en un vértice, solo ese punto' : item.mode === 'pan' ? 'Solo mueve la vista; ignora figuras, pines y notas' : undefined
    return <Button key={item.mode} data-board-mode={item.mode} aria-label={item.name} title={item.name}
      aria-description={setting} disabled={props.blocked} aria-pressed={props.mode === item.mode} onClick={() => props.onMode(props.mode === item.mode && toggles.has(item.mode) ? lastBase : item.mode)}><Icon /></Button>
  }
  return <div ref={toolbarRef} data-drawing-toolbar className={props.module + '-toolbar ' + toolbar.base + ' ' + styles.toolbar}
    role="toolbar" aria-label={props.module === 'board' ? 'Herramientas de Pizarra' : 'Herramientas del Plano operativo'}
    onKeyDown={e => {
      const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
      const at = buttons.indexOf(e.target as HTMLButtonElement)
      if (at < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (at + (e.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length
      buttons[next]?.focus()
    }}>
    {/* Order (10-12): Historial · Cursor · Dibujar · Modificar · Estilo · Ayudas · Vista · Columna. */}
    <div className={styles.toolGroup} role="group" aria-label="Historial">
      <Button disabled={props.blocked || !props.canUndo} aria-label="Deshacer" title="Deshacer" onClick={() => props.replay('undo')}><Undo /></Button>
      <Button disabled={props.blocked || !props.canRedo} aria-label="Rehacer" title="Rehacer" onClick={() => props.replay('redo')}><Redo /></Button>
    </div>
    <div className={styles.toolGroup} role="group" aria-label="Cursor">
      <Button data-board-mode={cursor} aria-label={cursorTool.name} aria-pressed={cursorActive} disabled={props.blocked}
        title={cursorActive ? `${cursorTool.name} · Otro clic: ${cursor === 'pan' ? 'Seleccionar/mover' : 'Desplazar vista'}` : cursorTool.name}
        onClick={chooseCursor}><CursorIcon /></Button>
    </div>
    <div className={styles.toolGroup} role="group" aria-label="Dibujar">
      {/* Cuadro, Circunferencia and Regla live in the Geometría column (10-12). */}
      {(['polyline', 'pen'] as const).map(mode => tool(toolOf(mode)))}
    </div>
    <div className={styles.toolGroup} role="group" aria-label="Modificar">
      {(['eraser', 'unplug'] as const).map(mode => tool(toolOf(mode)))}
    </div>
    <div className={styles.toolGroup} role="group" aria-label="Estilo">
      <DrawingControls {...props} />
      {/* Size unit of Trazo, Plumín and Circunferencia. */}
      <Button variant="icon" className={styles.unit} disabled={props.blocked} aria-label={props.fixed ? 'Unidad: píxeles de pantalla' : `Unidad: ${props.worldUnit ?? 'm'} a escala`}
        title={props.fixed ? 'Unidad: píxeles de pantalla' : `Unidad: ${props.worldUnit ?? 'm'} a escala`} onClick={() => props.onFixed(!props.fixed)}>{props.fixed ? 'px' : props.worldUnit ?? 'm'}</Button>
    </div>
    {props.onGridSnap && <div className={styles.toolGroup} role="group" aria-label="Ayudas">
      <Button disabled={props.blocked} aria-label="Imán a la malla" title="Imán a la malla" aria-pressed={props.gridSnap}
        onClick={() => props.onGridSnap?.(!props.gridSnap)}><Grid3x3 /></Button>
    </div>}
    {props.zoom && <div className={styles.toolGroup} role="group" aria-label="Zoom del lienzo">
      <ZoomControl valueButton label="Zoom del lienzo" scale={props.zoom.scale} min={props.zoom.min} max={props.zoom.max} disabled={props.blocked} onChange={props.zoom.onChange} />
    </div>}
    <div className={`${styles.toolGroup} ${styles.panelGroup}`} role="group" aria-label="Paneles">
      {/* Pines opens from Edición; SRC only exists in the Plano (as MapEngine). */}
      {panels.filter(panel => panel.id !== 'resources' && (props.module === 'plan' ? panel.id !== 'export' : !('map' in panel) && panel.id !== 'src')).map(({ id, name, icon }) => {
        // In the plan the «src» column holds the map layers: MapEngine.
        const [label, Icon] = props.module === 'plan' && id === 'src' ? ['MapEngine', Earth] : [name, icon]
        return <Button key={id} disabled={props.blocked} aria-label={label} title={label} aria-pressed={props.panels.includes(id)}
          onClick={() => props.toggle(id)}><Icon /></Button>
      })}
    </div>
    {props.toggleColumn && <div className={styles.toolGroup} role="group" aria-label="Columna">
      {(() => { const open = props.panels.length > 0, text = open ? 'Ocultar columna' : 'Mostrar columna'
        return <Button disabled={props.blocked} aria-label={text} title={text} onClick={props.toggleColumn}>{open ? <PanelRightClose /> : <PanelRightOpen />}</Button> })()}
    </div>}
  </div>
}


// Geometría column (10-12): Cuadro, Circunferencia and Regla; the Regla's measure and buttons appear under them (`rulerSlot`).
export function GeometryTools({ mode, onMode, blocked, rulerSlot }: {
  mode: string; onMode: (mode: DrawingTool) => void; blocked: boolean; rulerSlot: (node: HTMLDivElement | null) => void
}) {
  return <>
    <div className={styles.actions} role="group" aria-label="Geometría">
      {(['square', 'circle', 'measure'] as const).map(item => {
        const tool = toolOf(item), Icon = tool.icon
        // Pressed again, the tool gives way to Seleccionar.
        return <Button key={item} data-board-mode={item} disabled={blocked} aria-label={tool.name} title={tool.name} aria-pressed={mode === item}
          onClick={() => onMode(mode === item ? 'select' : item)}><Icon /></Button>
      })}
    </div>
    <div ref={rulerSlot} />
  </>
}

export type ExportFormat = 'svg' | 'png'
export interface ExportOptions { format: ExportFormat; selection: boolean; background: boolean; grid: boolean; pick: boolean }
// Exportar (Pizarra): its own section of the column, with every option of the export and the button that makes the file.
export function ExportTools({ blocked, canExportSelection, canPick, onExport }: {
  blocked: boolean; canExportSelection: boolean
  /** The browser can ask where to save (otherwise the file goes to the downloads folder). */
  canPick: boolean
  onExport: (options: ExportOptions) => void
}) {
  const [options, setOptions] = useState<ExportOptions>({ format: 'png', selection: false, background: true, grid: false, pick: canPick })
  const set = (patch: Partial<ExportOptions>) => setOptions(current => ({ ...current, ...patch }))
  const selection = options.selection && canExportSelection
  const check = (key: 'background' | 'grid' | 'pick', text: string, disabled = false) =>
    <label><Checkbox checked={options[key]} disabled={blocked || disabled} onCheckedChange={value => set({ [key]: value === true })} />{text}</label>
  return <div className={styles.exportForm}>
    <RadioGroup className={styles.exportOptions} aria-label="Formato" disabled={blocked} value={options.format}
      onValueChange={value => { if (value === 'svg' || value === 'png') set({ format: value }) }}>
      <label><RadioGroupItem value="png" />PNG</label><label><RadioGroupItem value="svg" />SVG</label>
    </RadioGroup>
    <RadioGroup className={styles.exportOptions} aria-label="Qué exportar" disabled={blocked} value={selection ? 'selection' : 'all'}
      onValueChange={value => set({ selection: value === 'selection' })}>
      <label><RadioGroupItem value="all" />Todo</label><label><RadioGroupItem value="selection" disabled={!canExportSelection} />Selección</label>
    </RadioGroup>
    <div className={styles.exportOptions}>{check('background', 'Fondo')}{check('grid', 'Malla')}</div>
    <div className={styles.exportOptions}>{check('pick', 'Elegir ubicación', !canPick)}</div>
    <Button disabled={blocked} aria-label="Exportar" title="Exportar" onClick={() => onExport({ ...options, selection, pick: options.pick && canPick })}><Download />Exportar</Button>
  </div>
}

// Quick note, text label and image: shown under the «Edición» title of the side column.
export function AnnotationTools({ mode, onMode, onAddNote, onImage, blocked, pins }: {
  mode: string; onMode: (mode: DrawingTool) => void; onAddNote: () => void; onImage: (file: File) => void; blocked: boolean
  /** Pines: opens or closes the pin list in the column (it moved here from the bar, 10-12). */
  pins?: { open: boolean; toggle: () => void }
}) {
  const file = useRef<HTMLInputElement>(null)
  const label = toolOf('label'), LabelIcon = label.icon
  return <div className={styles.actions} role="group" aria-label="Anotaciones">
    {pins && <Button disabled={blocked} aria-label="Pines" title="Pines" aria-pressed={pins.open} onClick={pins.toggle}><Pin /></Button>}
    <Button disabled={blocked} aria-label="Nota rápida" title="Nota rápida" aria-pressed={mode === 'note'}
      onClick={onAddNote}><StickyNote /></Button>
    <Button data-board-mode={label.mode} disabled={blocked} aria-label={label.name} title={label.name} aria-pressed={mode === label.mode}
      onClick={() => onMode(label.mode)}><LabelIcon /></Button>
    <Button disabled={blocked} aria-label="Insertar imagen" title="Insertar imagen" onClick={() => file.current?.click()}><ImagePlus /></Button>
    <input type="file" hidden ref={file} accept="image/png,image/jpeg" onChange={e => { const image = e.target.files?.[0]; e.target.value = ''; if (image) onImage(image) }} />
  </div>
}
