import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { Check, Download, Eye, EyeOff, Flag, Focus, Group, Lock, LockOpen, MapPin, MapPinOff, Pin, Route, Shapes, SlidersHorizontal, SquarePi, Trash2, type LucideIcon } from 'lucide-react'

// Each group's icon, the same as its button in the bar (shown instead of the title when the column is narrow).
const panelIcons: Record<Panel, LucideIcon> = { resources: Pin, edit: SlidersHorizontal, groups: Group, geometry: Shapes, export: Download, src: SquarePi, markers: Flag, gpx: Route }
import { Input } from '@/components/ui/input'
import { Checkbox, CheckboxView } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { TitleClose } from '@/components/ui/title-close'
import { toast } from '@/components/ui/sonner'
import { PinThumbnail } from '../elements/PinThumbnail'
import type { DocumentElement, DrawingGroup, Position } from '@/domain/document/types'
import { INPUT_BUDGETS } from '@/domain/input/inputBudgets'
import { ReportSelectionResize } from '../document/ReportSelectionResize'
import type { Panel } from './DrawingToolbar'
import styles from './drawing.module.css'

interface Props {
  panels: Panel[]; container: RefObject<HTMLDivElement | null>; width: number; setWidth: (value: number) => void
  elements: DocumentElement[]; placed: Map<string, boolean>
  /** What is selected on the surface and in the list: pins, figures and strokes. */
  selection: string[]; select: (id: string) => void; choose: (ids: string[]) => void
  place: (id: string, client?: Position) => void
  /** A pin is waiting on the pointer to be placed; pressing Colocar again cancels it. */
  placing: boolean; cancelPlace: () => void
  center: (id: string) => void; pins: (ids: string[], visible: boolean | null) => void
  groups: DrawingGroup[]; members: { id: string; name: string }[]; saveGroups: (groups: DrawingGroup[]) => boolean
  fit: (ids: string[]) => void
  /** Locked objects of the surface, and lock or unlock (a member's lock button, or the whole group). */
  locked?: string[]; lock?: (ids: string[], on: boolean) => void
  editor: ReactNode; src: ReactNode; blocked: boolean
  /** Closes one group of the column (the X right of its title). */
  close: (panel: Panel) => void
  /** Name of the selected compound figure, shown after «Edición». */
  editTitle?: string | null
  /** Quick note, label and image tools, right under the «Edición» title. */
  annotations?: ReactNode
  /** Geometría column: Cuadro, Circunferencia and Regla. */
  geometry?: ReactNode
  /** Exportar column (Pizarra): format, what, background, mesh and where to save. */
  exporting?: ReactNode
  /** Narrowest column in unzoomed px; the plan needs room for its SRC fields. */
  minimum?: number
  /** Plan: the map portals its layers straight into the SRC section, which then has no title. */
  srcSection?: (node: HTMLElement | null) => void
  /** Plan: the map portals its markers and GPX panels into these sections. */
  markersSection?: (node: HTMLElement | null) => void
  gpxSection?: (node: HTMLElement | null) => void
}
// Narrowest column (10-12): only a limit, so it can be narrowed for a moment; what does not fit is hidden.
const panelMinimum = 40

export function DrawingPanel({ srcSection, markersSection, gpxSection, ...p }: Props) {
  const id = useId(), groupFormId = useId()
  // Multiple selection from the list: «Seleccionar varias» in the right-click menu or Mayús/Ctrl + click; it also shows when
  // the surface has several pins selected.
  const [multi, setMulti] = useState(false)
  const aside = useRef<HTMLElement>(null)
  const last = useRef<string | null>(null)
  const [name, setName] = useState('')
  const [active, setActive] = useState('')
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
  const visible = placed.some(key => p.placed.get(key))
  // A placed pin keeps the same action: placing it again relocates it.
  const placeLabel = p.placing ? 'Cancelar colocación' : single && p.placed.has(single) ? 'Reubicar pin' : 'Colocar pin'
  const group = p.groups.find(g => g.id === active)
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
      {p.panels.includes('edit') && <section aria-label="Edición">{heading(p.editTitle ? 'Edición · ' + p.editTitle : 'Edición', 'edit')}{p.annotations}{p.editor}</section>}
      {p.panels.includes('geometry') && <section aria-label="Geometría">{heading('Geometría', 'geometry')}{p.geometry}</section>}
      {p.panels.includes('export') && p.exporting && <section aria-label="Exportar">{heading('Exportar', 'export')}{p.exporting}</section>}
      {p.panels.includes('resources') && <>
        <section aria-label="Pines">{heading('Pines', 'resources')}
          <div className={styles.actions}>
            <Button aria-label={placeLabel} title={placeLabel} aria-pressed={p.placing} disabled={!single && !p.placing} onClick={() => p.placing ? p.cancelPlace() : single && p.place(single)}><MapPin /></Button>
            <Button aria-label={visible ? 'Ocultar pin' : 'Mostrar pin'} title={visible ? 'Ocultar pin' : 'Mostrar pin'} disabled={!placed.length} onClick={() => p.pins(placed, !visible)}>{visible ? <EyeOff /> : <Eye />}</Button>
            <Button aria-label="Centrar pin" title="Centrar pin" disabled={!single || !p.placed.has(single)} onClick={() => single && p.center(single)}><Focus /></Button>
            <Button aria-label="Retirar pin" title="Retirar pin" disabled={!placed.length} onClick={() => p.pins(placed, null)}><MapPinOff /></Button>
            {listing && <Button aria-label="Terminar selección" title="Terminar selección" onClick={() => {
              setMulti(false)
              if (last.current && selectedIds.has(last.current)) p.select(last.current); else p.choose([])
            }}><Check /></Button>}
          </div>
          {p.elements.length === 0 && <p className={styles.empty}>Ningún elemento/dotación creado</p>}
          {p.elements.map(e => <ContextMenu key={e.id}><ContextMenuTrigger asChild disabled={p.blocked}><button type="button" className={styles.row} aria-pressed={selectedIds.has(e.id)} data-horizontal-drag
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0) return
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
            onMouseDown={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault() }}
            // Mayús or Ctrl + click, or a click while several are selected, adds the pin to the selection or takes it out.
            onClick={event => {
              if (skipClick.current) { skipClick.current = false; return }
              last.current = e.id
              if (listing || event.shiftKey || event.ctrlKey || event.metaKey) toggle(e.id); else p.select(e.id)
            }}>
            <PinThumbnail visual={e.visual} />
            <span className={styles.resourceText}><strong>{e.name}</strong>{e.information && <span>{e.information}</span>}</span>
            {p.placed.has(e.id) && <span className={styles.placement} role="img" aria-label="Pin colocado" title="Pin colocado"><MapPin /></span>}
            {listing && <CheckboxView checked={selectedIds.has(e.id)} />}
          </button></ContextMenuTrigger>
            <ContextMenuContent>{listing
              ? <ContextMenuItem onSelect={() => { setMulti(false); p.choose([]) }}>Salir de selección múltiple</ContextMenuItem>
              : <ContextMenuItem onSelect={() => { setMulti(true); last.current = e.id; if (!p.selection.includes(e.id)) p.choose([e.id]) }}>Seleccionar varias</ContextMenuItem>}
            </ContextMenuContent></ContextMenu>)}
        </section>
      </>}
      {p.panels.includes('groups') && <section aria-label="Grupos">{heading('Grupos', 'groups')}
        {/* Same pattern as Pines: fixed icons first; they act on the selected group (create: on the typed name). */}
        <div className={styles.actions}>
          <Button type="submit" form={groupFormId} disabled={!name.trim()} aria-label="Crear grupo" title="Crear grupo"><Group /></Button>
          <Button aria-label={group ? (group.visible ? 'Ocultar ' : 'Mostrar ') + group.name : 'Ocultar grupo'} title={group?.visible === false ? 'Mostrar grupo' : 'Ocultar grupo'} disabled={!group}
            onClick={() => group && p.saveGroups(p.groups.map(item => item === group ? { ...group, visible: !group.visible } : item))}>{group?.visible === false ? <EyeOff /> : <Eye />}</Button>
          <Button aria-label={group ? 'Encuadrar ' + group.name : 'Encuadrar grupo'} title="Encuadrar grupo" disabled={!group?.members.length} onClick={() => group && p.fit(group.members)}><Focus /></Button>
          {(() => { const shut = !!group?.members.length && group.members.every(key => p.locked?.includes(key)), text = shut ? 'Desbloquear grupo' : 'Bloquear grupo'
            return <Button aria-label={group ? (shut ? 'Desbloquear ' : 'Bloquear ') + group.name : text} title={text} aria-pressed={shut} disabled={!group?.members.length || !p.lock}
              onClick={() => group && p.lock?.(group.members, !shut)}>{shut ? <Lock /> : <LockOpen />}</Button> })()}
          <Button aria-label={group ? 'Borrar ' + group.name : 'Borrar grupo'} title="Borrar grupo" disabled={!group} onClick={() => group && toast.warning(`¿Borrar el grupo «${group.name}»? Sus objetos se conservan.`, { id: 'drawing-remove-group', requiredAction: true,
            action: { label: 'Borrar', onClick: () => { if (p.saveGroups(p.groups.filter(item => item.id !== group.id)) && active === group.id) setActive('') } },
            cancel: { label: 'Cancelar', onClick: () => {} } })}><Trash2 /></Button>
        </div>
        <form id={groupFormId} onSubmit={event => {
          event.preventDefault()
          if (!name.trim()) return
          const item = { id: crypto.randomUUID(), name: name.trim(), visible: true, members: [] }
          if (p.saveGroups([...p.groups, item])) { setName(''); setActive(item.id) }
        }}><Input aria-label="Nombre del grupo" placeholder="Nombre del grupo" value={name} maxLength={INPUT_BUDGETS.textCharacters} onChange={e => setName(e.target.value)} /></form>
        {p.groups.map(g => <Button className={styles.groupName} key={g.id} aria-pressed={g.id === active} onClick={() => setActive(g.id)}>{g.name}</Button>)}
        {/* The pressed button already names the group: its members follow without a second title. */}
        {group && p.members.map(m => { const shut = !!p.locked?.includes(m.id), text = (shut ? 'Desbloquear ' : 'Bloquear ') + m.name
          return <div key={m.id} className={styles.member}><label>
            <Checkbox aria-label={m.name} checked={group.members.includes(m.id)} onCheckedChange={checked => p.saveGroups(p.groups.map(item => item === group
              ? { ...group, members: checked ? [...group.members, m.id] : group.members.filter(key => key !== m.id) } : item))} />{m.name}
          </label>
          {/* Locked or not, always in the same place: the icon tells which. */}
          <Button aria-label={text} title={shut ? 'Desbloquear' : 'Bloquear'} aria-pressed={shut} disabled={!p.lock} onClick={() => p.lock?.([m.id], !shut)}>{shut ? <Lock /> : <LockOpen />}</Button>
        </div> })}
      </section>}
      {p.panels.includes('src') && (srcSection || p.src) && <section aria-label={srcSection ? 'MapEngine' : 'SRC'}>{heading(srcSection ? 'MapEngine' : 'SRC', 'src')}<div className={styles.portal} ref={srcSection}>{p.src}</div></section>}
      {p.panels.includes('markers') && <section aria-label="Marcadores" ref={markersSection} />}
      {p.panels.includes('gpx') && <section aria-label="GPX" ref={gpxSection} />}
    </aside>
  </>
}

