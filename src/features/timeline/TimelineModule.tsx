import { clickSelection } from '@/hooks/clickSelection'
import { listKeyDown } from '@/hooks/listKeys'
import { touchPointer } from '@/platform/touchInput'
import { useUnsavedWork } from '@/platform/unsavedWork'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { useSettings } from '../settings/useSettings'
import type { TimelineEntry } from '../../domain/document/types'
import { applyDocumentCommands } from '../../domain/document/documentCommand'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { editProblem } from '../notices/editProblem'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { ArrowLeft, PenLine, Save, Trash, X } from 'lucide-react'
import { getTimelineEntryLabel, isTimelineEntryDeleted, isTimelineEntryCorrected, isCurrentTimelineEntry } from '../../domain/operations/timelineProjection'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { useContentSpace } from '../../layout/ModuleSizeContext'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { addManualTimelineEntry, deleteTimelineEntry, reviseTimelineText, formatTimelineTime } from './timelineCommands'
import styles from './timeline.module.css'
import toolbarStyles from '@/layout/moduleToolbar.module.css'

export function TimelineModule({ store }: { store: DocumentStore }) {
  const { documentGeneration } = useDocumentStore(store)
  return <TimelineContent key={documentGeneration} store={store} />
}

function TimelineContent({ store }: { store: DocumentStore }) {
  const { document } = useDocumentStore(store)
  const { settings } = useSettings()
  const { scale } = useModuleZoom()
  const { blocked, blockedRef } = useViewportInteraction()
  const formId = useId()
  const [deleteDialog, confirmDelete] = useConfirmDialog()
  const [text, setText] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectionMode, setSelectionMode] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [editing, setEditing] = useState<{ entry: TimelineEntry; text: string; initial: string }[] | null>(null)
  const [error, setError] = useValidationNotice()
  const [errorField, setErrorField] = useState<'new' | 'edit' | null>(null)
  useUnsavedWork('log', Boolean(text.trim()) || Boolean(editing?.some(draft => draft.text !== draft.initial)), 'timeline')
  const list = useRef<HTMLDivElement>(null)
  const newEntryInput = useRef<HTMLInputElement>(null)
  const editControl = useRef<HTMLButtonElement>(null)
  const listScroll = useRef(0)
  const scrollAnchor = useRef({ viewport: 0, fromBottom: 0 })
  const restoreList = useRef(false)
  const latestId = document.timeline.at(-1)?.id
  const previousLatest = useRef<string | undefined>(undefined)
  const previousScale = useRef(scale)
  const entries = document.timeline.filter(entry => !isTimelineEntryDeleted(entry))
  useContentSpace(entries.length)
  const checked = entries.filter(entry => checkedIds.includes(entry.id))
  const actionEntries = selectionMode ? checked : entries.filter(entry => entry.id === selectedId)
  const editingOpen = editing !== null
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const removeControl = useRef<HTMLButtonElement>(null)
  const rowPointer = useRef<{ id: number; entryId: string; x: number; y: number } | null>(null)
  const activePointers = useRef(new Set<number>())

  function cancelHold() {
    clearTimeout(holdTimer.current); holdTimer.current = undefined; rowPointer.current = null
  }
  function endSelection() { cancelHold(); setSelectionMode(false); setCheckedIds([]) }
  // Multiple selection: the entry goes in or out (the first one starts it).
  function toggleChecked(id: string) {
    setSelectionMode(true); setSelectedId(id)
    setCheckedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])
  }
  useOutsideDismiss(root, selectionMode, endSelection)
  useEffect(() => {
    function release(event: PointerEvent) {
      activePointers.current.delete(event.pointerId)
      if (rowPointer.current?.id === event.pointerId) cancelHold()
    }
    function blur() { cancelHold(); activePointers.current.clear() }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', blur)
    return () => {
      cancelHold()
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', blur)
    }
  }, [])
  useLayoutEffect(() => {
    if (blocked || editingOpen) { cancelHold(); activePointers.current.clear() }
  }, [blocked, editingOpen])
  function attempt(action: () => boolean, field: 'new' | 'edit' | null = null) {
    try {
      if (!action()) {
        setErrorField(field); setError(...editProblem(store.getSnapshot().fileMessage, 'No se pudo modificar la entrada.')); return false
      }
      setError(null); setErrorField(null); return true
    }
    catch (error) { setErrorField(field); setError(...editProblem(error, 'No se pudo modificar la entrada.')); return false }
  }
  // Angie (17-12): el borrado del Registro no se puede deshacer; se confirma antes.
  function removeEntries(targets: TimelineEntry[]) {
    if (blockedRef.current || !targets.length) return
    cancelHold()
    confirmDelete('timelineDelete', () => deleteEntries(targets), { cantidad: targets.length === 1 ? '1 entrada' : `${targets.length} entradas` })
  }
  function deleteEntries(targets: TimelineEntry[]) {
    if (blockedRef.current || !targets.length) return
    const ids = targets.map(entry => entry.id)
    const now = new Date().toISOString()
    if (attempt(() => store.applyDocumentCommand(document => applyDocumentCommands(document, ids.map(id => document => deleteTimelineEntry(document, id, now)))))) {
      setCheckedIds(idsBefore => idsBefore.filter(id => !ids.includes(id)))
      if (selectedId && ids.includes(selectedId)) setSelectedId(null)
    }
  }
  // Context menu of an entry: on a checked entry of the multiple selection it acts on all the checked ones.
  const menuTargets = (entry: TimelineEntry) => selectionMode && checkedIds.includes(entry.id) ? checked : [entry]
  function finishEditing() { restoreList.current = true; setEditing(null); setError(null) }
  function edit(targets: TimelineEntry[]) {
    if (blockedRef.current || !targets.length) return
    cancelHold(); setError(null)
    listScroll.current = list.current?.scrollTop ?? 0
    setEditing(targets.map(entry => ({ entry, text: getTimelineEntryLabel(entry), initial: getTimelineEntryLabel(entry) })))
  }
  useLayoutEffect(() => {
    const node = list.current
    if (!node || editingOpen) return
    const appended = latestId !== previousLatest.current
    const ratio = scale / previousScale.current
    previousLatest.current = latestId
    previousScale.current = scale
    if (restoreList.current) {
      node.scrollTop = listScroll.current * ratio
      restoreList.current = false
      editControl.current?.focus({ preventScroll: true })
    } else if (appended && scrollAnchor.current.fromBottom <= 1) node.scrollTop = node.scrollHeight
    else if (ratio !== 1) node.scrollTop *= ratio
    scrollAnchor.current = { viewport: node.clientHeight, fromBottom: node.scrollHeight - node.clientHeight - node.scrollTop }
  }, [latestId, scale, editingOpen])

  useLayoutEffect(() => {
    const node = list.current
    if (!node || editingOpen) return
    const observer = new ResizeObserver(() => {
      const height = node.clientHeight
      if (!height || height === scrollAnchor.current.viewport) return
      node.scrollTop = node.scrollHeight - height - scrollAnchor.current.fromBottom
      scrollAnchor.current = { viewport: height, fromBottom: Math.max(0, node.scrollHeight - height - node.scrollTop) }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [editingOpen])

  return <div ref={root} data-slot="timeline-module" className={`${styles.base} timeline-module`} onKeyDown={event => listKeyDown(event, {
    remove: () => removeControl.current?.click(),
    escape: () => {
      if (editing) { finishEditing(); return true }
      if (selectionMode) { endSelection(); return true }
      if (selectedId) { setSelectedId(null); return true }
      return false
    },
  })} onPointerDownCapture={event => {
    activePointers.current.add(event.pointerId)
    if (activePointers.current.size > 1) cancelHold()
  }}>
    <div className={`timeline-toolbar ${toolbarStyles.base}`} role="group" aria-label="Acciones de Registro">
      {/* Distinct keys keep the opening click from submitting the newly mounted edit form. */}
      {editing ? <>
        <Button key="save" type="submit" form={formId} aria-label="Guardar" disabled={blocked}><Save aria-hidden="true" /></Button>
        <Button aria-label="Atrás" disabled={blocked} onClick={() => { if (!blockedRef.current) finishEditing() }}><ArrowLeft aria-hidden="true" /></Button>
      </> : <>
        <form aria-label="Nueva entrada" className="timeline-add" onSubmit={event => {
          event.preventDefault()
          if (blockedRef.current) return
          if (attempt(() => store.applyDocumentCommand(document => addManualTimelineEntry(document, text, new Date())), 'new')) { setText(''); newEntryInput.current?.focus({ preventScroll: true }) }
        }}>
          <Input ref={newEntryInput} aria-label="Acontecimiento" aria-invalid={Boolean(error && errorField === 'new')} title="Acontecimiento" value={text} disabled={blocked} onChange={event => setText(event.target.value)} />
        </form>
        <Button key="edit" ref={editControl} aria-label="Editar" disabled={blocked || !actionEntries.length} onClick={() => edit(actionEntries)}><PenLine aria-hidden="true" /></Button>
        <Button ref={removeControl} aria-label="Eliminar" disabled={blocked || !actionEntries.length} onClick={() => removeEntries(actionEntries)}><Trash aria-hidden="true" /></Button>
        {selectionMode && <div className="timeline-selection-controls">
          <label><Checkbox aria-label="Todos" checked={entries.length > 0 && checked.length === entries.length} disabled={blocked || !entries.length} onCheckedChange={next => {
            if (!blockedRef.current) { cancelHold(); setCheckedIds(next ? entries.map(entry => entry.id) : []) }
          }} />Todos</label>
          <Button aria-label="Salir de selección múltiple" disabled={blocked} onClick={() => {
            if (!blockedRef.current) { cancelHold(); setSelectionMode(false); setCheckedIds([]) }
          }}><X aria-hidden="true" /></Button>
        </div>}
      </>}
    </div>
    <div className="timeline-entries" role="log" aria-label="Entradas cronológicas" ref={list} hidden={editingOpen} onScroll={event => {
      const node = event.currentTarget
      if (node.clientHeight && node.clientHeight === scrollAnchor.current.viewport) {
        scrollAnchor.current.fromBottom = Math.max(0, node.scrollHeight - node.clientHeight - node.scrollTop)
      }
    }}>
      <ol>{entries.map(entry => <li key={entry.id} data-entry-type={entry.type} data-current={isCurrentTimelineEntry(document, entry)} data-selected={entry.id === selectedId} data-checked={selectionMode && checkedIds.includes(entry.id)}>
        {selectionMode && <Checkbox aria-label={`Incluir ${getTimelineEntryLabel(entry)} en selección múltiple`} checked={checkedIds.includes(entry.id)} disabled={blocked} onCheckedChange={next => {
          if (!blockedRef.current) setCheckedIds(ids => next ? [...ids.filter(id => id !== entry.id), entry.id] : ids.filter(id => id !== entry.id))
        }} />}
        <ContextMenu><ContextMenuTrigger asChild disabled={blocked}>
        <Button appearance="integrated" className="timeline-entry-line" aria-label={`Seleccionar ${getTimelineEntryLabel(entry)}`} aria-pressed={entry.id === selectedId} disabled={blocked}
          // Mayús or Ctrl + click leaves no focus ring nor selected text: the card looks the same with either key.
          onMouseDown={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault() }}
          onClick={event => {
            if (blockedRef.current) return
            // Mayús or Ctrl + click: multiple selection, adding the entry or taking it out.
            if (event.shiftKey || event.ctrlKey || event.metaKey) { toggleChecked(entry.id); return }
            setSelectedId(clickSelection(selectedId, entry.id, event.detail))
          }}
          onDoubleClick={() => edit([entry])}>
          <time className="technical-data" dateTime={entry.occurredAt}>{formatTimelineTime(entry.occurredAt, settings.formats)}</time>
          <span className="timeline-text">{getTimelineEntryLabel(entry, { icon: false })}</span>
          {isTimelineEntryCorrected(entry) && <Badge variant="outline">Corregida</Badge>}
        </Button>
        </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem onSelect={() => edit(menuTargets(entry))}>Editar</ContextMenuItem>
            <ContextMenuItem onSelect={() => removeEntries(menuTargets(entry))}>Eliminar</ContextMenuItem>
            <ContextMenuSeparator />
            {selectionMode
              ? <ContextMenuItem onSelect={endSelection}>Salir de selección múltiple</ContextMenuItem>
              : <ContextMenuItem onSelect={() => { setSelectionMode(true); setSelectedId(entry.id); setCheckedIds([entry.id]) }}>Seleccionar varias</ContextMenuItem>}
          </ContextMenuContent></ContextMenu>
      </li>)}</ol>
    </div>
    {editing && <form id={formId} className="timeline-edit" data-minimum-scroll-content aria-label="Editar registros" onSubmit={event => {
      event.preventDefault()
      if (blockedRef.current) return
      const now = new Date().toISOString()
      if (attempt(() => store.applyDocumentCommand(document => applyDocumentCommands(document, editing.map(({ entry, text }) => document => reviseTimelineText(document, entry.id, text, now)))), 'edit')) finishEditing()
    }}>
      {editing.map(({ entry, text }, index) => <div className="timeline-edit-field" key={entry.id}>
        <label htmlFor={`${formId}-${entry.id}`}><time className="technical-data" dateTime={entry.occurredAt}>{formatTimelineTime(entry.occurredAt, settings.formats)}</time>{entry.type === 'status-change' && <span>{entry.unitName} · {entry.nextStatus === 'Personalizada' ? entry.customLabel : entry.nextStatus}</span>}</label>
        <Textarea id={`${formId}-${entry.id}`} aria-label={`Texto del registro ${index + 1}`} aria-invalid={Boolean(error && errorField === 'edit')} autoFocus={index === 0 && !touchPointer()} value={text} disabled={blocked} onChange={event => {
          if (!blockedRef.current) setEditing(current => current?.map(draft => draft.entry.id === entry.id ? { ...draft, text: event.target.value } : draft) ?? null)
        }} />
      </div>)}
    </form>}
    {deleteDialog}
  </div>
}
