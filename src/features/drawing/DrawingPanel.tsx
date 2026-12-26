import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { Check, Download, Flag, Group, Info, MapPin, MapPinOff, Pin, Route, Shapes, SquarePi, type LucideIcon } from 'lucide-react'

// Each group's icon, the same as its button in the bar (shown instead of the title when the column is narrow).
const panelIcons: Record<Panel, LucideIcon> = { resources: Pin, groups: Group, geometry: Shapes, info: Info, export: Download, src: SquarePi, markers: Flag, gpx: Route }
import { CheckboxView } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { TitleClose } from '@/components/ui/title-close'
import { PinThumbnail } from '../elements/PinThumbnail'
import type { DocumentElement, DrawingGroup, Position } from '@/domain/document/types'
import { ReportSelectionResize } from '../document/ReportSelectionResize'
import type { Panel } from './DrawingToolbar'
import { GroupTree, type Layering, type Layers } from './GroupTree'
import type { DrawingMember } from './shapeGeometry'
import styles from './drawing.module.css'

interface Props {
  panels: Panel[]; container: RefObject<HTMLDivElement | null>; width: number; setWidth: (value: number) => void
  elements: DocumentElement[]; placed: Map<string, boolean>
  /** What is selected on the surface and in the list: pins, figures and strokes. */
  selection: string[]; select: (id: string) => void; choose: (ids: string[]) => void
  place: (id: string, client?: Position) => void
  /** A pin is waiting on the pointer to be placed; pressing Colocar again cancels it. */
  placing: boolean; cancelPlace: () => void
  pins: (ids: string[], visible: boolean | null) => void
  /** Pines menu: opacity of the selected pin (between Reubicar and Retirar). */
  pinLook?: ReactNode
  /** Pines (Angie, 15-12): the name field of each card, with its letter size, eye and contrast (PinNameField). */
  pinName?: (pin: DocumentElement) => ReactNode
  /** Grupos: groups, objects (pins, figures, strokes, labels and notes), hidden and translucent ones. */
  groups: DrawingGroup[]; members: DrawingMember[]; layers: Pick<Layers, 'hidden' | 'opacities'>
  saveLayers: (patch: Layers) => boolean; previewLayers: (patch: Layers | null) => void
  /** Locked objects of the surface, and lock or unlock (a card's padlock, or the whole folder). */
  locked?: string[]; lock?: (ids: string[], on: boolean) => void
  /** Grupos: a card dropped just over or under another one (`test`: whether it can go there). */
  arrangeBeside: Layering
  editor: ReactNode; src: ReactNode; blocked: boolean
  /** Closes one group of the column (the X right of its title). */
  close: (panel: Panel) => void
  /** Name of the selected compound figure, shown after «Edición». */
  editTitle?: string | null
  /** «Objetos y formas»: notes, labels and the drawing tools. */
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
// A press on a card's name field is the field's (typing, its buttons), not the card's.
const inField = (target: EventTarget) => target instanceof Element && Boolean(target.closest('[data-pin-name]'))
// Narrowest column (10-12): only a limit, so it can be narrowed for a moment; what does not fit is hidden.
const panelMinimum = 40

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
  const single = selection.length === 1 ? selection[0] : undefined
  const listing = multi || selection.length > 1
  useOutsideDismiss(aside, listing, () => { setMulti(false); if (selection.length > 1) p.choose([]) })
  const toggle = (id: string) => p.choose(p.selection.includes(id) ? p.selection.filter(key => key !== id) : [...p.selection, id])
  const placed = selection.filter(key => p.placed.has(key))
  // A placed pin keeps the same action: placing it again relocates it.
  const placeLabel = p.placing ? 'Cancelar colocación' : single && p.placed.has(single) ? 'Reubicar pin' : 'Colocar pin'
  // A narrow column shows the group's icon instead of its title, without the X (the bar's button opens and closes it).
  const heading = (title: string, panel: Panel) => {
    const Icon = panelIcons[panel]
    return <div className={styles.heading}><span className={styles.headingIcon} role="img" aria-label={title} title={title}><Icon aria-hidden="true" /></span>
      <strong>{title}</strong><TitleClose label={'Cerrar ' + title} onClose={() => p.close(panel)} /></div>
  }
  return <>
    <ReportSelectionResize container={p.container} value={p.width} onChange={p.setWidth} controls={id} disabled={p.blocked} label="Cambiar ancho de la columna" keep={p.minimum ?? panelMinimum} pixels />
    {/* Fixed width in unzoomed px: resizing the window only changes the canvas. */}
    <aside ref={aside} className={styles.panel} id={id} aria-label="Panel de dibujo" inert={p.blocked} style={{ flex: `0 1 calc(${p.width}px * var(--module-zoom, 1))` }}>
      {/* Edición and «Objetos y formas» in one group, first (Angie, 14-12); since 15-12 it closes like the others. */}
      {p.panels.includes('geometry') && <section aria-label="Objetos y formas">{heading(p.editTitle ? 'Objetos y formas · ' + p.editTitle : 'Objetos y formas', 'geometry')}{p.editor}{p.geometry}</section>}
      {/* Información (Angie, 15-12): only data, right after it. */}
      {p.panels.includes('info') && <section aria-label="Información">{heading('Información', 'info')}{p.info}</section>}
      {p.panels.includes('groups') && <section aria-label="Grupos">{heading('Grupos', 'groups')}
        <GroupTree groups={p.groups} members={p.members} hidden={p.layers.hidden} opacities={p.layers.opacities} locked={p.locked} selection={p.selection} choose={p.choose}
          save={p.saveLayers} preview={p.previewLayers} lock={p.lock} beside={p.arrangeBeside} blocked={p.blocked} />
      </section>}
      {p.panels.includes('markers') && <section aria-label="Marcadores" ref={markersSection} />}
      {p.panels.includes('resources') && <>
        <section aria-label="Pines">{heading('Pines', 'resources')}
          {/* Pines menu (Angie, 14-12): Reubicar, opacity and Retirar side by side. */}
          <div className={styles.buttonGroup}>
            <Button aria-label={placeLabel} title={placeLabel} aria-pressed={p.placing} disabled={!single && !p.placing} onClick={() => p.placing ? p.cancelPlace() : single && p.place(single)}><MapPin /></Button>
            {p.pinLook}
            <Button aria-label="Retirar pin" title="Retirar pin" disabled={!placed.length} onClick={() => p.pins(placed, null)}><MapPinOff /></Button>
            {listing && <Button aria-label="Terminar selección" title="Terminar selección" onClick={() => {
              setMulti(false)
              if (last.current && selectedIds.has(last.current)) p.select(last.current); else p.choose([])
            }}><Check /></Button>}
          </div>
          {p.elements.length === 0 && <p className={styles.empty}>Ningún elemento/dotación creado</p>}
          {/* Each card (Angie, 15-12): the icon, then its name field where the name was (with its letter size and contrast) and
              the information under it, and whether it is placed. The field keeps its own pointer: the rest of the card selects or
              drags the pin. */}
          {p.elements.map(e => <ContextMenu key={e.id}><ContextMenuTrigger asChild disabled={p.blocked}><div className={styles.row + " element-row"} data-selected={selectedIds.has(e.id) || undefined} data-horizontal-drag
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
            <span className={styles.resourceText}>
              {/* The browser's menu (copy, paste) stays on the field. */}
              <span data-pin-name className={styles.pinName} onContextMenu={event => event.stopPropagation()}>{p.pinName?.(e)}</span>
              {e.information && <span>{e.information}</span>}</span>
            {/* Placed or not (15-12: the icon no longer goes away, it is crossed out). */}
            {p.placed.has(e.id) ? <span className={styles.placement} role="img" aria-label="Pin colocado" title="Pin colocado"><MapPin /></span>
              : <span className={styles.placement} role="img" aria-label="Pin sin colocar" title="Pin sin colocar"><MapPinOff /></span>}
            {listing && <CheckboxView checked={selectedIds.has(e.id)} />}
          </div></ContextMenuTrigger>
            <ContextMenuContent>{listing
              ? <ContextMenuItem onSelect={() => { setMulti(false); p.choose([]) }}>Salir de selección múltiple</ContextMenuItem>
              : <ContextMenuItem onSelect={() => { setMulti(true); last.current = e.id; if (!p.selection.includes(e.id)) p.choose([e.id]) }}>Seleccionar varias</ContextMenuItem>}
            </ContextMenuContent></ContextMenu>)}
        </section>
      </>}
      {p.panels.includes('src') && (srcSection || p.src) && <section aria-label={srcSection ? 'MapEngine' : 'SRC'}>{heading(srcSection ? 'MapEngine' : 'SRC', 'src')}<div className={styles.portal} ref={srcSection}>{p.src}</div></section>}
      {p.panels.includes('gpx') && <section aria-label="GPX" ref={gpxSection} />}
      {p.panels.includes('export') && p.exporting && <section aria-label="Importar y exportar">{heading('Importar y exportar', 'export')}{p.exporting}</section>}
    </aside>
  </>
}

