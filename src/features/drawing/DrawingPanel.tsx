import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { Check, Eye, EyeOff, Focus, Group, Lock, LockOpen, MapPin, MapPinOff, Trash2 } from 'lucide-react'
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
  /** Narrowest column in unzoomed px; the plan needs room for its SRC fields. */
  minimum?: number
  /** Plan: the map portals its layers straight into the SRC section, which then has no title. */
  srcSection?: (node: HTMLElement | null) => void
  /** Plan: the map portals its markers and GPX panels into these sections. */
  markersSection?: (node: HTMLElement | null) => void
  gpxSection?: (node: HTMLElement | null) => void
}
// Narrowest panel: a row of four icon buttons.
const panelMinimum = 180

export function DrawingPanel({ srcSection, markersSection, gpxSection, ...p }: Props) {
  const id = useId(), groupFormId = useId()
  // Multiple selection from the list: held on a row; it also shows when the surface has several pins selected.
  const [multi, setMulti] = useState(false)
  const aside = useRef<HTMLElement>(null)
  const last = useRef<string | null>(null)
  const [name, setName] = useState('')
  const [active, setActive] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const gesture = useRef<{ id: string; x: number; y: number; dragged: boolean; held: boolean } | null>(null)
  const skipClick = useRef(false)
  useEffect(() => () => clearTimeout(timer.current), [])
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
  const heading = (title: string, panel: Panel) => <div className={styles.heading}><strong>{title}</strong><TitleClose label={'Cerrar ' + title} onClose={() => p.close(panel)} /></div>
  return <>
    <ReportSelectionResize container={p.container} value={p.width} onChange={p.setWidth} controls={id} disabled={p.blocked} label="Cambiar ancho de la columna" keep={p.minimum ?? panelMinimum} pixels />
    {/* Fixed width in unzoomed px: resizing the window only changes the canvas. */}
    <aside ref={aside} className={styles.panel} id={id} aria-label="Panel de dibujo" inert={p.blocked} style={{ flex: `0 1 calc(${p.width}px * var(--module-zoom, 1))` }}>
      {p.panels.includes('edit') && <section aria-label="Edición">{heading(p.editTitle ? 'Edición · ' + p.editTitle : 'Edición', 'edit')}{p.annotations}{p.editor}</section>}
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
          {p.elements.map(e => <button type="button" key={e.id} className={styles.row} aria-pressed={selectedIds.has(e.id)} data-horizontal-drag
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0) return
              skipClick.current = false
              gesture.current = { id: e.id, x: event.clientX, y: event.clientY, dragged: false, held: false }
              event.currentTarget.setPointerCapture(event.pointerId)
              clearTimeout(timer.current)
              timer.current = setTimeout(() => {
                if (!gesture.current) return
                gesture.current.held = true; setMulti(true); last.current = e.id
                if (!p.selection.includes(e.id)) p.choose([...p.selection, e.id])
              }, 2000)
            }} onPointerMove={event => {
              const g = gesture.current
              if (!g || g.id !== e.id || g.held) return
              const dx = Math.abs(event.clientX - g.x), dy = Math.abs(event.clientY - g.y)
              if (Math.max(dx, dy) <= 5) return
              clearTimeout(timer.current)
              if (dx > dy && !g.dragged && !p.placed.has(e.id)) { g.dragged = true; setMulti(false); p.select(e.id) }
            }} onPointerUp={event => {
              const g = gesture.current
              clearTimeout(timer.current); gesture.current = null
              skipClick.current = Boolean(g?.dragged || g?.held)
              if (g?.dragged) p.place(e.id, { x: event.clientX, y: event.clientY })
            }} onPointerCancel={() => { clearTimeout(timer.current); gesture.current = null; skipClick.current = true }}
            // Scrolling the list takes the pointer: no hold to multiple selection, no click.
            onLostPointerCapture={() => { if (!gesture.current) return; clearTimeout(timer.current); gesture.current = null; skipClick.current = true }}
            // Ctrl + click, or a click while several are selected, adds the pin to the selection or takes it out.
            onClick={event => {
              if (skipClick.current) { skipClick.current = false; return }
              last.current = e.id
              if (listing || event.ctrlKey || event.metaKey) toggle(e.id); else p.select(e.id)
            }}>
            <PinThumbnail visual={e.visual} />
            <span className={styles.resourceText}><strong>{e.name}</strong>{e.information && <span>{e.information}</span>}</span>
            {p.placed.has(e.id) && <span className={styles.placement} role="img" aria-label="Pin colocado" title="Pin colocado"><MapPin /></span>}
            {listing && <CheckboxView checked={selectedIds.has(e.id)} />}
          </button>)}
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
      {p.panels.includes('src') && <section aria-label={srcSection ? 'MapEngine' : 'SRC'}>{heading(srcSection ? 'MapEngine' : 'SRC', 'src')}<div className={styles.portal} ref={srcSection}>{p.src}</div></section>}
      {p.panels.includes('markers') && <section aria-label="Marcadores" ref={markersSection} />}
      {p.panels.includes('gpx') && <section aria-label="GPX" ref={gpxSection} />}
    </aside>
  </>
}

