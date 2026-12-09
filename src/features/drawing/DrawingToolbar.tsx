import { useRef, useState, type Ref } from 'react'
import { Earth, SquareMousePointer, SplinePointer, Undo, Redo, Pencil, DraftingCompass, Eraser, StickyNote, NotebookPen, ImagePlus, Pin, Group, SquarePi, SlidersHorizontal, Flag, Route, X, Ruler, Cable, Unplug, Bolt, Grid3x3, Slice, VectorSquare, ScissorsLineDashed, Download } from 'lucide-react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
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
  { mode: 'unplug', name: 'Desconectar', icon: Unplug },
  { mode: 'vertex', name: 'Añadir vértice', icon: Bolt },
  { mode: 'scissors', name: 'Tijera', icon: ScissorsLineDashed },
] as const
export type DrawingTool = typeof tools[number]['mode']
// Pressed again, these tools give way to the last of Plumín or Seleccionar.
const toggles = new Set<string>(['scissors', 'vertex', 'unplug', 'measure', 'eraser', 'circle', 'square', 'pen'])
// Tools by their mode, so adding one does not move the others.
const toolOf = (mode: DrawingTool) => tools.find(item => item.mode === mode)!
const panels = [{ id: 'resources', name: 'Pines', icon: Pin }, { id: 'edit', name: 'Edición', icon: SlidersHorizontal }, { id: 'groups', name: 'Grupos', icon: Group }, { id: 'src', name: 'SRC', icon: SquarePi },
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
  /** Plan: closes the side column with all its groups. */
  closeColumn?: () => void
  /** «Cable»: dragged points join the point or line they are dropped on. */
  connect: boolean; onConnect: (connect: boolean) => void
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
    <div className={styles.toolGroup} role="group" aria-label="Selección e historial">
      <Button data-board-mode={cursor} aria-label={cursorTool.name} aria-pressed={cursorActive} disabled={props.blocked}
        title={cursorActive ? `${cursorTool.name} · Otro clic: ${cursor === 'pan' ? 'Seleccionar/mover' : 'Desplazar vista'}` : cursorTool.name}
        onClick={chooseCursor}><CursorIcon /></Button>
      {/* Size unit of Trazo, Plumín and Circunferencia, beside the cursor so both read together. */}
      <Button variant="icon" className={styles.unit} disabled={props.blocked} aria-label={props.fixed ? 'Unidad: píxeles de pantalla' : `Unidad: ${props.worldUnit ?? 'm'} a escala`}
        title={props.fixed ? 'Unidad: píxeles de pantalla' : `Unidad: ${props.worldUnit ?? 'm'} a escala`} onClick={() => props.onFixed(!props.fixed)}>{props.fixed ? 'px' : props.worldUnit ?? 'm'}</Button>
      <Button disabled={props.blocked || !props.canUndo} aria-label="Deshacer" title="Deshacer" onClick={() => props.replay('undo')}><Undo /></Button>
      <Button disabled={props.blocked || !props.canRedo} aria-label="Rehacer" title="Rehacer" onClick={() => props.replay('redo')}><Redo /></Button>
    </div>
    <div className={styles.toolGroup} role="group" aria-label="Dibujo">
      {/* Lápiz, Plumín, Cuadro, Circunferencia and Goma. */}
      {(['pen', 'polyline', 'square', 'circle', 'eraser'] as const).map(mode => tool(toolOf(mode)))}
      {tool(toolOf('measure'))}
      <Button disabled={props.blocked} aria-label="Conectar puntos" title="Conectar puntos" aria-pressed={props.connect}
        onClick={() => props.onConnect(!props.connect)}><Cable /></Button>
      {props.onGridSnap && <Button disabled={props.blocked} aria-label="Imán a la malla" title="Imán a la malla" aria-pressed={props.gridSnap}
        onClick={() => props.onGridSnap?.(!props.gridSnap)}><Grid3x3 /></Button>}
      {tool(toolOf('unplug'))}
      {tool(toolOf('vertex'))}
      {tool(toolOf('scissors'))}
      <DrawingControls {...props} />
    </div>
    {props.zoom && <div className={styles.toolGroup} role="group" aria-label="Zoom del lienzo">
      <ZoomControl valueButton label="Zoom del lienzo" scale={props.zoom.scale} min={props.zoom.min} max={props.zoom.max} disabled={props.blocked} onChange={props.zoom.onChange} />
    </div>}
    <div className={`${styles.toolGroup} ${styles.panelGroup}`} role="group" aria-label="Paneles">
      {panels.filter(panel => props.module === 'plan' || !('map' in panel)).map(({ id, name, icon }) => {
        // In the plan the «src» column holds the map layers: MapEngine.
        const [label, Icon] = props.module === 'plan' && id === 'src' ? ['MapEngine', Earth] : [name, icon]
        return <Button key={id} disabled={props.blocked} aria-label={label} title={label} aria-pressed={props.panels.includes(id)}
          onClick={() => props.toggle(id)}><Icon /></Button>
      })}
    </div>
    {props.closeColumn && <div className={styles.toolGroup} role="group" aria-label="Columna">
      <Button disabled={props.blocked || !props.panels.length} aria-label="Cerrar columna" title="Cerrar columna" onClick={props.closeColumn}><X /></Button>
    </div>}
  </div>
}


// Quick note, text label and image: shown under the «Edición» title of the side column.
export type ExportFormat = 'svg' | 'png'
export function AnnotationTools({ mode, onMode, onAddNote, onImage, blocked, onExport, canExportSelection = false }: {
  mode: string; onMode: (mode: DrawingTool) => void; onAddNote: () => void; onImage: (file: File) => void; blocked: boolean
  /** Pizarra: Exportar the drawing (all or the selection) as SVG or PNG, with or without the mesh. */
  onExport?: (format: ExportFormat, selection: boolean, grid: boolean) => void; canExportSelection?: boolean
}) {
  const file = useRef<HTMLInputElement>(null)
  const [withGrid, setWithGrid] = useState(false)
  const label = toolOf('label'), LabelIcon = label.icon
  return <div className={styles.actions} role="group" aria-label="Anotaciones">
    <Button disabled={blocked} aria-label="Nota rápida" title="Nota rápida" aria-pressed={mode === 'note'}
      onClick={onAddNote}><StickyNote /></Button>
    <Button data-board-mode={label.mode} disabled={blocked} aria-label={label.name} title={label.name} aria-pressed={mode === label.mode}
      onClick={() => onMode(label.mode)}><LabelIcon /></Button>
    <Button disabled={blocked} aria-label="Insertar imagen" title="Insertar imagen" onClick={() => file.current?.click()}><ImagePlus /></Button>
    {onExport && <DropdownMenu>
      <DropdownMenuTrigger asChild><Button disabled={blocked} aria-label="Exportar" title="Exportar"><Download /></Button></DropdownMenuTrigger>
      <DropdownMenuContent aria-label="Exportar">
        <DropdownMenuCheckboxItem checked={withGrid} onCheckedChange={setWithGrid} onSelect={event => event.preventDefault()}>Incluir malla</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {(['svg', 'png'] as const).flatMap(format => [false, true].map(selection =>
          <DropdownMenuItem key={format + selection} disabled={selection && !canExportSelection} onSelect={() => onExport(format, selection, withGrid)}>
            {format.toUpperCase()} · {selection ? 'selección' : 'todo'}</DropdownMenuItem>))}
      </DropdownMenuContent>
    </DropdownMenu>}
    <input type="file" hidden ref={file} accept="image/png,image/jpeg" onChange={e => { const image = e.target.files?.[0]; e.target.value = ''; if (image) onImage(image) }} />
  </div>
}
