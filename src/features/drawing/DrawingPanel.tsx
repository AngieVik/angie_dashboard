import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { BringToFront, Check, Download, Flag, Group, HardDriveDownload, HardDriveUpload, Info, LockKeyhole, LockKeyholeOpen, MapPin, MapPinOff, Pin, Route, SendToBack, Shapes, SquarePi, ToolCase, type LucideIcon } from 'lucide-react'

// Each group's icon, the same as its button in the bar (shown instead of the title when the column is narrow).
const panelIcons: Record<Panel, LucideIcon> = { tools: ToolCase, resources: Pin, groups: Group, geometry: Shapes, info: Info, export: Download, src: SquarePi, markers: Flag, gpx: Route }
import { CheckboxView } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { TitleClose } from '@/components/ui/title-close'
import { PinThumbnail } from '../elements/PinThumbnail'
import type { DocumentElement, DrawingGroup, Position } from '@/domain/document/types'
import { ReportSelectionResize } from '../document/ReportSelectionResize'
import type { Panel } from './DrawingToolbar'
import { GroupTree, type Layering, type Layers } from './GroupTree'
import type { OrderMove } from './drawingOrder'
import type { DrawingMember } from './shapeGeometry'
import styles from './drawing.module.css'

interface Props {
  panels: Panel[]; container: RefObject<HTMLDivElement | null>; width: number; setWidth: (value: number) => void
  elements: DocumentElement[]; placed: Map<string, boolean>
  /** What is selected on the surface and in the list: pins, figures and strokes. */
  selection: string[]; select: (id: string) => void; choose: (ids: string[]) => void
  place: (id: string, client?: Position) => void
  /** The selected pin is waiting on the pointer to be placed; pressing its icon again cancels it. */
  placing: boolean; cancelPlace: () => void
  /** Takes a placed pin off the surface. */
  retire: (id: string) => void
  /** Pines (Angie, 15-12): the name field of each card, with its letter size, eye and contrast (PinNameField). */
  pinName?: (pin: DocumentElement) => ReactNode
  /** Grupos: groups, objects (pins, figures, strokes, labels and notes), hidden and translucent ones. */
  groups: DrawingGroup[]; members: DrawingMember[]; layers: Pick<Layers, 'hidden' | 'opacities'>
  saveLayers: (patch: Layers) => boolean; previewLayers: (patch: Layers | null) => void
  /** Locked objects of the surface, and lock or unlock (a card's padlock, or the whole folder). */
  locked?: string[]; lock?: (ids: string[], on: boolean) => void
  /** Grupos: order of the chosen objects, each among those of its kind. */
  arrange: (ids: string[], move: OrderMove) => void
  /** The quick note chosen on the surface, which is not in `selection`. */
  noteId?: string | null
  /** Grupos: a card dropped just over or under another one (`test`: whether it can go there). */
  arrangeBeside: Layering
  editor: ReactNode; src: ReactNode; blocked: boolean
  /** Closes one group of the column (the X right of its title). */
  close: (panel: Panel) => void
  /** Name of the selected compound figure, shown after «Edición». */
  editTitle?: string | null
  /** «Herramientas»: Plumín, Lápiz, Goma, Conexión and Estilo; type of node; Guiones and Marcadores. */
  tools: ReactNode
  /** «Objetos y formas»: notes, labels and shapes. */
  geometry?: ReactNode
  /** «Información» (15-12): the figure's measures and data, or the Lápiz regla's measurer. */
  info?: ReactNode
  /** «Importar y exportar»: Insertar imagen and (Pizarra) the export options. */
  exporting?: ReactNode
  /** Narrowest column in unzoomed px; the plan needs room for its SRC fields. */
  minimum?: number
  /** Plan: the map portals its layers straight into the SRC section, which then has no title. */
  srcSection?: (node: HTMLElement | null) => void
  /** Plan: the map portals its markers and GPX panels into these sections. */
  markersSection?: (node: HTMLElement | null) => void
  gpxSection?: (node: HTMLElement | null) => void
}
// A press on a card's name field (typing, its buttons) or on its «colocado / sin colocar» icon is theirs, not the card's.
const inField = (target: EventTarget) => target instanceof Element && Boolean(target.closest('[data-pin-name],[data-pin-place]'))
// Narrowest column (10-12): only a limit, so it can be narrowed for a moment; what does not fit is hidden.
const panelMinimum = 40

// Posicionamiento, at the top of Grupos (Angie, 28-12; before, in «Objetos y formas»): order (figures, strokes and labels in their
// lists; pins among pins and notes among notes) and lock of what is chosen. Always in view, disabled with nothing chosen.
function ArrangeTools({ ids, locked = [], arrange, lock, blocked }: { ids: string[] } & Pick<Props, 'locked' | 'arrange' | 'lock' | 'blocked'>) {
  const shut = ids.length > 0 && ids.every(id => locked.includes(id)), disabled = blocked || !ids.length
  const button = (move: OrderMove, text: string, Icon: LucideIcon) => <Button aria-label={text} title={text} disabled={disabled} onClick={() => arrange(ids, move)}><Icon /></Button>
  return <div className={styles.buttonGroup} role="group" aria-label="Posicionamiento">
    {button('front', 'Traer al frente', BringToFront)}{button('up', 'Elevar', HardDriveUpload)}{button('down', 'Bajar', HardDriveDownload)}{button('back', 'Bajar al fondo', SendToBack)}
    {/* One button: the closed padlock (locked) opens it, the open one (unlocked) closes it. Nothing else is hidden. */}
    <Button aria-label={shut ? 'Desbloquear' : 'Bloquear'} title={shut ? 'Desbloquear' : 'Bloquear'} aria-pressed={shut} disabled={disabled || !lock}
      onClick={() => lock?.(ids, !shut)}>{shut ? <LockKeyhole /> : <LockKeyholeOpen />}</Button>
  </div>
}

export function DrawingPanel({ srcSection, markersSection, gpxSection, ...p }: Props) {
  const id = useId()
  // Multiple selection from the list: «Seleccionar varias» in the right-click menu or Mayús/Ctrl + click; it also shows when
  // the surface has several pins selected.
  const [multi, setMulti] = useState(false)
  const aside = useRef<HTMLElement>(null)
  const last = useRef<string | null>(null)
  const gesture = useRef<{ id: string; x: number; y: number; dragged: boolean } | null>(null)
  const skipClick = useRef(false)
  const resourceIds = new Set(p.elements.map(e => e.id))
  const selection = p.selection.filter(key => resourceIds.has(key))
  const selectedIds = new Set(selection)
  const listed = new Set(p.members.map(member => member.id))
  const arranged = (p.selection.length ? p.selection : p.noteId ? [p.noteId] : []).filter(key => listed.has(key))
  const single = selection.length === 1 ? selection[0] : undefined
  const listing = multi || selection.length > 1
  useOutsideDismiss(aside, listing, () => { setMulti(false); if (selection.length > 1) p.choose([]) })
  const toggle = (id: string) => p.choose(p.selection.includes(id) ? p.selection.filter(key => key !== id) : [...p.selection, id])
  // A narrow column shows the group's icon instead of its title, without the X (the bar's button opens and closes it).
  const heading = (title: string, panel: Panel, action?: ReactNode) => {
    const Icon = panelIcons[panel]
    return <div className={styles.heading}><span className={styles.headingIcon} role="img" aria-label={title} title={title}><Icon aria-hidden="true" /></span>
      <strong>{title}</strong>{action}<TitleClose label={'Cerrar ' + title} onClose={() => p.close(panel)} /></div>
  }
  return <>
    <ReportSelectionResize container={p.container} value={p.width} onChange={p.setWidth} controls={id} disabled={p.blocked} label="Cambiar ancho de la columna" keep={p.minimum ?? panelMinimum} pixels />
    {/* Fixed width in unzoomed px: resizing the window only changes the canvas. */}
    <aside ref={aside} className={styles.panel} id={id} aria-label="Panel de dibujo" inert={p.blocked} style={{ flex: `0 1 calc(${p.width}px * var(--module-zoom, 1))` }}>
      {p.panels.includes('tools') && <section aria-label="Herramientas">{heading('Herramientas', 'tools')}{p.tools}</section>}
      {/* Edición and «Objetos y formas» in one group (Angie, 14-12); since 15-12 it closes like the others. */}
      {p.panels.includes('geometry') && <section aria-label="Objetos y formas">{heading(p.editTitle ? 'Objetos y formas · ' + p.editTitle : 'Objetos y formas', 'geometry')}{p.editor}{p.geometry}</section>}
      {/* Información (Angie, 15-12): only data, right after it. */}
      {p.panels.includes('info') && <section aria-label="Información">{heading('Información', 'info')}{p.info}</section>}
      {p.panels.includes('groups') && <section aria-label="Grupos">{heading('Grupos', 'groups')}
        <ArrangeTools ids={arranged} locked={p.locked} arrange={p.arrange} lock={p.lock} blocked={p.blocked} />
        <GroupTree groups={p.groups} members={p.members} hidden={p.layers.hidden} opacities={p.layers.opacities} locked={p.locked} selection={p.selection} choose={p.choose}
          save={p.saveLayers} preview={p.previewLayers} lock={p.lock} beside={p.arrangeBeside} blocked={p.blocked} />
      </section>}
      {p.panels.includes('markers') && <section aria-label="Marcadores" ref={markersSection} />}
      {p.panels.includes('resources') && <>
        <section aria-label="Pines">{/* Terminar selección goes in the title row, so the cards stay still when it shows. */}
          {heading('Pines', 'resources', listing && <Button appearance="integrated" className={styles.headingAction} aria-label="Terminar selección" title="Terminar selección" onClick={() => {
            setMulti(false)
            if (last.current && selectedIds.has(last.current)) p.select(last.current); else p.choose([])
          }}><Check /></Button>)}
          {p.elements.length === 0 && <p className={styles.empty}>Ningún elemento/dotación creado</p>}
          {/* Each card (Angie, 15-12 and 26-12): the icon, whether it is placed (the only button to place it with the pointer or take
              it off) and its name field (with its letter size and contrast), with the information under it. The button and the field
              keep their own pointer: the rest of the card selects or drags the pin. */}
          {p.elements.map(e => { const placed = p.placed.has(e.id), placing = p.placing && single === e.id, placeLabel = placing ? 'Cancelar colocación' : placed ? 'Retirar pin' : 'Colocar pin'
            return <ContextMenu key={e.id}><ContextMenuTrigger asChild disabled={p.blocked}><div className={styles.row + " element-row"} data-selected={selectedIds.has(e.id) || undefined} data-horizontal-drag
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0 || inField(event.target)) return
              skipClick.current = false
              gesture.current = { id: e.id, x: event.clientX, y: event.clientY, dragged: false }
              event.currentTarget.setPointerCapture(event.pointerId)
            }} onPointerMove={event => {
              const g = gesture.current
              if (!g || g.id !== e.id) return
              const dx = Math.abs(event.clientX - g.x), dy = Math.abs(event.clientY - g.y)
              if (Math.max(dx, dy) <= 5) return
              if (dx > dy && !g.dragged && !p.placed.has(e.id)) { g.dragged = true; setMulti(false); p.select(e.id) }
            }} onPointerUp={event => {
              const g = gesture.current
              gesture.current = null
              skipClick.current = Boolean(g?.dragged)
              if (g?.dragged) p.place(e.id, { x: event.clientX, y: event.clientY })
            }} onPointerCancel={() => { gesture.current = null; skipClick.current = true }}
            // Scrolling the list takes the pointer: no click.
            onLostPointerCapture={() => { if (!gesture.current) return; gesture.current = null; skipClick.current = true }}
            // Mayús or Ctrl + click leaves no focus ring nor selected text: the card looks the same with either key.
            onMouseDown={event => { if (!inField(event.target) && (event.shiftKey || event.ctrlKey || event.metaKey)) event.preventDefault() }}
            // Mayús or Ctrl + click, or a click while several are selected, adds the pin to the selection or takes it out.
            onClick={event => {
              if (inField(event.target)) return
              if (skipClick.current) { skipClick.current = false; return }
              last.current = e.id
              if (listing || event.shiftKey || event.ctrlKey || event.metaKey) toggle(e.id); else p.select(e.id)
            }}>
            <button type="button" className={styles.pinPick} aria-label={e.name} aria-pressed={selectedIds.has(e.id)}><PinThumbnail visual={e.visual} /></button>
            <Button data-pin-place appearance="integrated" className={styles.placement} aria-label={placeLabel} title={placeLabel} aria-pressed={placing}
              onClick={() => { if (placing) p.cancelPlace(); else if (placed) p.retire(e.id); else { setMulti(false); p.place(e.id) } }}>{placed ? <MapPin /> : <MapPinOff />}</Button>
            <span className={styles.resourceText}>
              {/* The browser's menu (copy, paste) stays on the field. */}
              <span data-pin-name className={styles.pinName} onContextMenu={event => event.stopPropagation()}>{p.pinName?.(e)}</span>
              {e.information && <span>{e.information}</span>}</span>
            {listing && <CheckboxView checked={selectedIds.has(e.id)} />}
          </div></ContextMenuTrigger>
            <ContextMenuContent>{listing
              ? <ContextMenuItem onSelect={() => { setMulti(false); p.choose([]) }}>Salir de selección múltiple</ContextMenuItem>
              : <ContextMenuItem onSelect={() => { setMulti(true); last.current = e.id; if (!p.selection.includes(e.id)) p.choose([e.id]) }}>Seleccionar varias</ContextMenuItem>}
            </ContextMenuContent></ContextMenu> })}
        </section>
      </>}
      {p.panels.includes('src') && (srcSection || p.src) && <section aria-label={srcSection ? 'MapEngine' : 'SRC'}>{heading(srcSection ? 'MapEngine' : 'SRC', 'src')}<div className={styles.portal} ref={srcSection}>{p.src}</div></section>}
      {p.panels.includes('gpx') && <section aria-label="GPX" ref={gpxSection} />}
      {p.panels.includes('export') && p.exporting && <section aria-label="Importar y exportar">{heading('Importar y exportar', 'export')}{p.exporting}</section>}
    </aside>
  </>
}

