import { useRef, useState, type ReactNode, type Ref } from 'react'
import { Circle, Hand, Shapes, Earth, SplinePointer, Undo, Redo, Pencil, PencilRuler, Eraser, ImagePlus, Pin, Group, SquarePi, Flag, Route, PanelRightClose, PanelRightOpen, Unplug, Grid3x3, Slice, Square, Triangle, Pentagon, Hexagon, Octagon, DraftingCompass, Download, FolderOpen, Info } from 'lucide-react'
import { PersonEllipse } from '@/components/PersonEllipseIcon'
import { LabelTagAngle, LabelTagArea, LabelTagLength, LabelTagPerimeter, LabelTagSide, LabelTagText } from '@/components/labelTagIcons'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { InputGroup } from '@/components/ui/input-group'
import { Button } from '@/components/ui/button'
import toolbar from '@/layout/moduleToolbar.module.css'
import { DrawingControls } from './DrawingControls'
import { ZoomControl } from '@/layout/ZoomControl'
import styles from './drawing.module.css'
import type { SaveTarget } from '../board/boardExport'

const tools = [
  { mode: 'pan', name: 'Desplazar vista', icon: Hand },
  { mode: 'select', name: 'Seleccionar/mover', icon: SplinePointer },
  { mode: 'pen', name: 'Lápiz', icon: Pencil },
  { mode: 'polyline', name: 'Plumín', icon: Slice },
  { mode: 'square', name: 'Cuadrado', icon: Square },
  { mode: 'circle', name: 'Círculo', icon: Circle },
  { mode: 'triangle', name: 'Triángulo', icon: Triangle },
  { mode: 'pentagon', name: 'Pentágono', icon: Pentagon },
  { mode: 'hexagon', name: 'Hexágono', icon: Hexagon },
  { mode: 'octagon', name: 'Octógono', icon: Octagon },
  { mode: 'compass', name: 'Compás', icon: DraftingCompass },
  { mode: 'eraser', name: 'Goma', icon: Eraser },
  { mode: 'label', name: 'Etiqueta para Texto', icon: LabelTagText },
  { mode: 'measure', name: 'Lápiz regla', icon: PencilRuler },
  { mode: 'areaLabel', name: 'Etiqueta para Superficie', icon: LabelTagArea },
  { mode: 'perimeterLabel', name: 'Etiqueta para Perímetro', icon: LabelTagPerimeter },
  { mode: 'lengthLabel', name: 'Etiqueta para Longitud', icon: LabelTagLength },
  { mode: 'sideLabel', name: 'Etiqueta para Segmento / Tramo', icon: LabelTagSide },
  { mode: 'angleLabel', name: 'Etiqueta para Ángulo', icon: LabelTagAngle },
  { mode: 'unplug', name: 'Conexión', icon: Unplug },
] as const
export type DrawingTool = typeof tools[number]['mode']
// Pressed again, these tools give way to the last of Plumín or Seleccionar.
const toggles = new Set<string>(['unplug', 'measure', 'eraser', 'circle', 'square', 'triangle', 'pentagon', 'hexagon', 'octagon', 'compass', 'pen', 'areaLabel', 'perimeterLabel', 'lengthLabel', 'sideLabel', 'angleLabel'])
// Tools by their mode, so adding one does not move the others.
const toolOf = (mode: DrawingTool) => tools.find(item => item.mode === mode)!
// Buttons in the order of the column (Angie, 14-12 and 15-12): «Objetos y formas» (with Edición), «Información» (measures
// and data), Grupos, then the Plano's Marcadores, Pines, its map layers and GPX, and Importar y exportar last.
const panels = [{ id: 'geometry', name: 'Objetos y formas', icon: Shapes }, { id: 'info', name: 'Información', icon: Info }, { id: 'groups', name: 'Grupos', icon: Group },
  // Plan only: the map's markers and GPX open in the same column.
  { id: 'markers', name: 'Marcadores', icon: Flag, map: true }, { id: 'resources', name: 'Pines', icon: Pin }, { id: 'src', name: 'SRC', icon: SquarePi },
  { id: 'gpx', name: 'GPX', icon: Route, map: true }, { id: 'export', name: 'Importar y exportar', icon: Download }] as const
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
  /** Plano: whether the device's location is shown on the map. */
  location?: { shown: boolean; show: (shown: boolean) => void }
  /** Pizarra: canvas zoom shown as a percentage with its slider. */
  zoom?: { scale: number; min: number; max: number; logarithmic?: boolean; onChange: (scale: number) => void }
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
    const setting = item.mode === 'eraser' ? 'Pasa por encima para borrar; un clic sobre lo elegido (en rojo) lo borra' : item.mode === 'pan' ? 'Solo mueve la vista; ignora figuras, pines y notas' : undefined
    return <Button key={item.mode} data-board-mode={item.mode} aria-label={item.name} title={item.name}
      aria-description={setting} disabled={props.blocked} aria-pressed={props.mode === item.mode} onClick={() => props.onMode(props.mode === item.mode && toggles.has(item.mode) ? lastBase : item.mode)}><Icon /></Button>
  }
  return <div ref={toolbarRef} data-drawing-toolbar className={props.module + '-toolbar ' + toolbar.base + ' ' + styles.toolbar}
    role="toolbar" aria-label={props.module === 'board' ? 'Herramientas de Pizarra' : 'Herramientas del Plano operativo'}
    // No browser menu on the toolbar (its text fields keep theirs).
    onContextMenu={e => { if (!(e.target as Element).closest('input,textarea')) e.preventDefault() }}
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
        title={cursorTool.name}
        onClick={chooseCursor}><CursorIcon /></Button>
      {props.location && <Button aria-label={props.location.shown ? 'Ocultar ubicación' : 'Ver ubicación'} title={props.location.shown ? 'Ocultar ubicación' : 'Ver ubicación'} aria-pressed={props.location.shown}
        disabled={props.blocked} onClick={() => props.location?.show(!props.location.shown)}><PersonEllipse /></Button>}
    </div>
    <div className={styles.toolGroup} role="group" aria-label="Dibujar">
      {/* Cuadro, Circunferencia and Regla live in «Objetos y formas». */}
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
      <ZoomControl valueButton label="Zoom del lienzo" scale={props.zoom.scale} min={props.zoom.min} max={props.zoom.max} logarithmic={props.zoom.logarithmic} disabled={props.blocked} onChange={props.zoom.onChange} />
    </div>}
    <div className={`${styles.toolGroup} ${styles.panelGroup}`} role="group" aria-label="Paneles">
      {/* SRC only exists in the Plano (as MapEngine); markers and GPX too. */}
      {panels.filter(panel => props.module === 'plan' || !('map' in panel) && panel.id !== 'src').map(({ id, name, icon }) => {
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


export type ExportFormat = 'svg' | 'png'
/** Fondo: «background» = the board colour, «grid» = colour and mesh, «none» = transparent. */
export type ExportBackground = 'background' | 'grid' | 'none'
export interface ExportOptions { format: ExportFormat; selection: boolean; background: ExportBackground }
const FORMAT_OPTIONS = [{ value: 'png', label: 'PNG' }, { value: 'svg', label: 'SVG' }] as const
// Exportar (Angie, 14-12): three fixed-width lists, «Guardar en» and the button that writes the file.
// «Guardar en» exports as soon as the file is chosen (Angie, 25-12): the browser leaves it empty until something is written.
export function ExportTools({ blocked, canExportSelection, backgrounds = ['background', 'none', 'grid'], pickTarget, onExport }: {
  blocked: boolean; canExportSelection: boolean
  /** Fondo choices this surface can draw; the rest stay listed but disabled (the Plano has no map in the file). */
  backgrounds?: readonly ExportBackground[]
  /** Asks the browser for a file (Chrome, Edge, Chrome for Android); missing elsewhere: the file goes to Descargas. */
  pickTarget?: (format: ExportFormat) => Promise<SaveTarget | null>
  onExport: (options: ExportOptions, target: SaveTarget | null) => void
}) {
  const [format, setFormat] = useState<ExportFormat>('png')
  const [selection, setSelection] = useState(false)
  const [background, setBackground] = useState<ExportBackground>(backgrounds[0] ?? 'none')
  const [target, setTarget] = useState<SaveTarget | null>(null)
  const what = selection && canExportSelection ? 'selection' : 'all'
  const fondo = backgrounds.includes(background) ? background : backgrounds[0] ?? 'none'
  const options: ExportOptions = { format, selection: what === 'selection', background: fondo }
  const place = target?.name ?? (pickTarget ? 'Sin elegir: Descargas' : 'Descargas')
  return <div className={styles.exportForm}>
    <div className={styles.exportRow}>
      <Select className={styles.exportList} aria-label="Formato" title="Formato" disabled={blocked} value={format} options={FORMAT_OPTIONS}
        onValueChange={value => { if ((value === 'png' || value === 'svg') && value !== format) { setFormat(value); setTarget(null) } }} />
      <Select className={styles.exportList} aria-label="Qué exportar" title="Qué exportar" disabled={blocked} value={what}
        options={[{ value: 'all', label: 'Todo' }, { value: 'selection', label: 'Selección', disabled: !canExportSelection }]} onValueChange={value => setSelection(value === 'selection')} />
    </div>
    <Select className={styles.exportWide} aria-label="Fondo" title="Fondo" disabled={blocked || backgrounds.length < 2} value={fondo}
      options={[{ value: 'background', label: 'Con fondo' }, { value: 'none', label: 'Transparente' }, { value: 'grid', label: 'Con fondo y malla' }]
        .map(option => ({ ...option, disabled: !backgrounds.includes(option.value as ExportBackground) }))}
      onValueChange={value => setBackground(value as ExportBackground)} />
    <InputGroup className={styles.exportWide}>
      <Input readOnly aria-label="Guardar en" title={place} value={place} disabled={blocked} />
      <Button appearance="integrated" aria-label="Elegir dónde guardar" title={pickTarget ? 'Elegir dónde guardar y exportar' : 'Este navegador guarda en Descargas'}
        disabled={blocked || !pickTarget} onClick={() => { void pickTarget?.(format).then(file => { if (file) { setTarget(file); onExport(options, file) } }) }}><FolderOpen /></Button>
    </InputGroup>
    <Button disabled={blocked} aria-label="Exportar" title="Exportar" onClick={() => onExport(options, target)}><Download />Exportar</Button>
  </div>
}

// «Importar y exportar» (Angie, 14-12): Importar (Insertar imagen) and, in the Pizarra, Exportar with its options.
export function ImportExportTools({ onImage, blocked, exporting, gpxImport, gpxExport }: { onImage: (file: File) => void; blocked: boolean; exporting?: ReactNode
  /** Plano (24-12): where the map puts Abrir GPX and Exportar GPX. */
  gpxImport?: (node: HTMLElement | null) => void; gpxExport?: (node: HTMLElement | null) => void }) {
  const file = useRef<HTMLInputElement>(null)
  return <div className={styles.exportForm}>
    <span className={styles.subheading}>Importar</span>
    <div className={styles.buttonGroup} role="group" aria-label="Importar">
      <Button disabled={blocked} aria-label="Insertar imagen" title="Insertar imagen" onClick={() => file.current?.click()}><ImagePlus /></Button>
      <input type="file" hidden ref={file} accept="image/png,image/jpeg" onChange={e => { const image = e.target.files?.[0]; e.target.value = ''; if (image) onImage(image) }} />
      {gpxImport && <span className={styles.portal} ref={gpxImport} />}
    </div>
    {(exporting || gpxExport) && <><span className={styles.subheading}>Exportar</span>
      {gpxExport && <div className={styles.buttonGroup} role="group" aria-label="Exportar GPX" ref={gpxExport} />}{exporting}</>}
  </div>
}
