import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent, PointerEvent } from 'react'
import { ClipboardList, Clock3, Heading, ListChecks, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { notify } from '@/components/ui/sonner'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { formatInstant } from '@/platform/formatting'
import { focusField } from '@/platform/touchInput'
import toolbarStyles from '@/layout/moduleToolbar.module.css'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { ModuleSizeContext } from '../../layout/ModuleSizeContext'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { sizesWithWheel, wheelFactor } from '../../layout/wheelSize'
import { VIEWPORT_ZOOM_MAX, VIEWPORT_ZOOM_MIN } from '../../layout/viewportMath'
import { PointerFeedback } from '../../layout/ZoomFeedback'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { editProblem } from '../notices/editProblem'
import { useSettings } from '../settings/useSettings'
import { addManualTimelineEntry } from '../timeline/timelineCommands'
import { editSheet } from './notebookCommands'
import { appendLine, breakLine, changeKind, joinBackwards, moveLine, pasteTasks, readSheet, removeLine, rowAt, searchSheet, sectionTitle, setLineText, setTaskChecked, stepTarget, unfoldedLines } from './notebookSheet'
import type { LineFocus, SheetEdit, SheetLine } from './notebookSheet'
import { SheetRow } from './SheetRow'
import type { RowActions } from './SheetRow'
import { useSheetReorder } from './useSheetReorder'
import styles from './notebook.module.css'

export function NotebookModule({ store }: { store: DocumentStore }) {
  const { documentGeneration } = useDocumentStore(store)
  return <NotebookContent key={documentGeneration} store={store} />
}

// Folded titles are remembered while the app is open; the UIBoard does not keep them.
const foldedTitles = new Set<string>()

function describe(line: SheetLine) {
  const text = line.text.trim().replace(/\s+/g, ' '), short = text.length > 40 ? `${text.slice(0, 40)}…` : text
  return line.kind === 'title' ? `«${short || 'sin título'}» con todo lo que hay debajo hasta el siguiente título` : `«${short}»`
}

function NotebookContent({ store }: { store: DocumentStore }) {
  const { document } = useDocumentStore(store)
  const { settings } = useSettings()
  const { blocked, blockedRef } = useViewportInteraction()
  const { scale, changeScale } = useModuleZoom()
  const requestSpace = useContext(ModuleSizeContext)
  const [, setError] = useValidationNotice()
  const [confirmation, confirm] = useConfirmDialog()
  const [caret, setCaret] = useState<LineFocus | null>(null)
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(foldedTitles))
  const [query, setQuery] = useState<string | null>(null)
  const [edited, setEdited] = useState<string | null>(null)
  const list = useRef<HTMLOListElement>(null), searchControl = useRef<HTMLButtonElement>(null), searchField = useRef<HTMLInputElement>(null)
  const pendingFocus = useRef<{ target: LineFocus; typing: boolean } | null>(null)
  const contentHeight = useRef<number | null>(null)
  // Shift + wheel changes the size of the text, which is the window's zoom (Angie, 1-1).
  const size = useRef(scale)
  useLayoutEffect(() => { size.current = scale }, [scale])
  useEffect(() => {
    const node = list.current
    if (!node) return
    function wheel(event: WheelEvent) {
      if (!sizesWithWheel(event)) return
      event.preventDefault(); event.stopPropagation()
      if (blockedRef.current) return
      size.current = Math.min(VIEWPORT_ZOOM_MAX, Math.max(VIEWPORT_ZOOM_MIN, size.current * wheelFactor(event, node!.clientHeight)))
      changeScale?.(size.current)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [blockedRef, changeScale])
  const lines = readSheet(document.notebook)
  const current = lines.find(line => line.id === caret?.id)
  const row = current && caret ? rowAt(current, Math.min(caret.at, current.text.length)).text.trim() : ''
  const search = query?.trim() ? searchSheet(lines, query) : null

  function mutate(command: DocumentCommand) {
    if (blockedRef.current) return false
    try {
      if (!store.applyDocumentCommand(command)) { setError(...editProblem(store.getSnapshot().fileMessage, 'No se pudo modificar el Cuaderno.')); return false }
      setError(null); return true
    } catch (error) { setError(...editProblem(error, 'No se pudo modificar el Cuaderno.')); return false }
  }
  const change = (edit: (lines: SheetLine[]) => SheetLine[] | null) => mutate(document => editSheet(document, edit))
  const reorder = useSheetReorder(list, (id, beforeId) => { change(before => moveLine(before, id, beforeId)) })
  function fold(id: string, next: boolean) {
    const titles = new Set(folded)
    if (next) { titles.add(id); foldedTitles.add(id) } else { titles.delete(id); foldedTitles.delete(id) }
    setFolded(titles)
  }
  function unfold(id: string) {
    const title = sectionTitle(readSheet(store.getSnapshot().document.notebook), id)
    if (title && folded.has(title.id)) fold(title.id, false)
  }
  /** Applies an edit and leaves the cursor where it says. */
  function edit(action: (lines: SheetLine[]) => SheetEdit | null) {
    let focus: LineFocus | undefined
    const accepted = change(before => {
      const result = action(before)
      focus = result?.focus
      return result?.lines ?? null
    })
    if (!accepted || !focus) return false
    // While already writing the field keeps the focus, also with the on-screen keyboard.
    pendingFocus.current = { target: focus, typing: list.current?.contains(globalThis.document.activeElement) ?? false }
    setCaret({ ...focus }); setEdited(focus.id)
    unfold(focus.id)
    return true
  }
  function fieldOf(id: string) {
    return Array.from(list.current?.querySelectorAll<HTMLElement>('[data-line-id]') ?? []).find(node => node.dataset.lineId === id)?.querySelector('textarea') ?? null
  }
  useLayoutEffect(() => {
    const pending = pendingFocus.current
    if (!pending) return
    pendingFocus.current = null
    const field = fieldOf(pending.target.id)
    if (!field) return
    if (pending.typing) field.focus(); else focusField(field)
    field.setSelectionRange(pending.target.at, pending.target.at)
  })
  // The window follows the sheet while nobody has resized it, like the other lists.
  useLayoutEffect(() => {
    const height = Array.from(list.current?.children ?? []).reduce((total, node) => total + (node as HTMLElement).offsetHeight, 0)
    if (contentHeight.current !== null && contentHeight.current !== height && query === null) requestSpace('items')
    if (query === null) contentHeight.current = height
  }, [lines, folded, query, requestSpace])

  function toggleKind(kind: 'title' | 'task') {
    edit(before => current && caret ? changeKind(before, current.id, kind, Math.min(caret.at, current.text.length)) : appendLine(before, kind))
  }
  function insertTime() {
    const time = `${formatInstant(new Date(), settings.formats, { date: false, seconds: false })} `
    edit(before => {
      const base = current && caret ? { lines: before, focus: { id: current.id, at: Math.min(caret.at, current.text.length) } } : appendLine(before, 'text')
      const line = base.lines.find(line => line.id === base.focus.id)
      if (!line) return null
      return { lines: setLineText(base.lines, line.id, line.text.slice(0, base.focus.at) + time + line.text.slice(base.focus.at)), focus: { id: line.id, at: base.focus.at + time.length } }
    })
  }
  function toTimeline(text: string) {
    if (text && mutate(document => addManualTimelineEntry(document, text, new Date()))) notify('notebookToTimeline', {})
  }
  // Angie (17-12): borrar en el Cuaderno no se puede deshacer; se confirma antes, salvo una línea vacía.
  function remove(line: SheetLine) {
    if (blockedRef.current) return
    const action = () => { edit(before => removeLine(before, line.id)) }
    if (line.kind !== 'title' && !line.text.trim()) action()
    else confirm('notebookDelete', action, { linea: describe(line) })
  }
  function closeSearch() {
    setQuery(null)
    if (current) { unfold(current.id); pendingFocus.current = { target: { id: current.id, at: Math.min(caret?.at ?? 0, current.text.length) }, typing: false } }
    else searchControl.current?.focus()
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>, line: SheetLine) {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || blockedRef.current) return
    const field = event.currentTarget, { selectionStart: start, selectionEnd: end, value } = field
    // A draft that was not admitted stays in its field: the sheet does not have it yet.
    if (value !== line.text) return
    if (event.altKey) {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      edit(before => {
        const target = stepTarget(before, line.id, event.key === 'ArrowUp' ? -1 : 1)
        const moved = target === undefined ? null : moveLine(before, line.id, target)
        return moved && { lines: moved, focus: { id: line.id, at: start } }
      })
      return
    }
    if (event.key === 'Enter' && line.kind !== 'text' && !event.shiftKey) {
      event.preventDefault()
      edit(before => breakLine(before, line.id, start, end))
    } else if (event.key === 'Backspace' && start === 0 && end === 0) {
      if (edit(before => joinBackwards(before, line.id))) event.preventDefault()
    } else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !event.shiftKey && start === end) {
      const up = event.key === 'ArrowUp'
      const singleRow = field.clientHeight < 2 * parseFloat(getComputedStyle(field).lineHeight)
      if (!singleRow && start !== (up ? 0 : value.length)) return
      const fields = Array.from(list.current?.querySelectorAll('textarea') ?? []), next = fields[fields.indexOf(field) + (up ? -1 : 1)]
      if (!next) return
      event.preventDefault()
      next.focus()
      const at = singleRow ? Math.min(start, next.value.length) : 0
      const position = up ? Math.max(next.value.lastIndexOf('\n') + 1, Math.min(next.value.length, next.value.lastIndexOf('\n') + 1 + at)) : at
      next.setSelectionRange(position, position)
    }
  }
  // A press on the empty part of the sheet writes at its end.
  function writeAtEnd(event: PointerEvent<HTMLOListElement>) {
    if (event.target !== event.currentTarget || event.button !== 0 || blockedRef.current || search) return
    const bounds = event.currentTarget.getBoundingClientRect(), end = event.currentTarget.lastElementChild?.getBoundingClientRect().bottom ?? 0
    if (event.clientX > bounds.right - (event.currentTarget.offsetWidth - event.currentTarget.clientWidth) || event.clientY < end) return
    event.preventDefault()
    edit(before => appendLine(before, 'text'))
    const field = list.current && fieldOf(readSheet(store.getSnapshot().document.notebook).at(-1)?.id ?? '')
    if (field) field.focus()
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>, line: SheetLine) {
    const { selectionStart, selectionEnd } = event.currentTarget, text = event.clipboardData.getData('text/plain')
    if (!event.defaultPrevented && line.kind === 'task' && edit(before => pasteTasks(before, line.id, selectionStart, selectionEnd, text))) event.preventDefault()
  }
  function foldEvery(next: boolean) {
    for (const title of titles) if (next) foldedTitles.add(title.id); else foldedTitles.delete(title.id)
    setFolded(new Set(foldedTitles))
  }

  // A line touched during the search stays in sight even if it no longer matches.
  const shown = search ? lines.filter(line => search.shown.has(line.id) || line.id === edited) : unfoldedLines(lines, folded)
  const titles = lines.filter(line => line.kind === 'title')
  // Always the same object for the rows, so that moving the cursor or writing in a line does not draw the others again.
  const latest = useRef<RowActions>(null!)
  useLayoutEffect(() => {
    latest.current = {
      fold: id => fold(id, !folded.has(id)), foldEvery, toTimeline, remove, keyDown, paste, marginProps: reorder.marginProps,
      check: (id, checked) => { change(before => setTaskChecked(before, id, checked)) },
      write: (id, text) => change(before => setLineText(before, id, text)),
      caret: (id, at) => { setEdited(id); setCaret(before => before?.id === id && before.at === at ? before : { id, at }) },
    }
  })
  const [rowActions] = useState<RowActions>(() => ({
    fold: id => latest.current.fold(id), foldEvery: next => latest.current.foldEvery(next), toTimeline: text => latest.current.toTimeline(text),
    remove: line => latest.current.remove(line), keyDown: (event, line) => latest.current.keyDown(event, line), paste: (event, line) => latest.current.paste(event, line),
    check: (id, checked) => latest.current.check(id, checked), write: (id, text) => latest.current.write(id, text), caret: (id, at) => latest.current.caret(id, at),
    marginProps: id => ({
      onPointerDown: event => latest.current.marginProps(id).onPointerDown(event), onPointerMove: event => latest.current.marginProps(id).onPointerMove(event),
      onPointerUp: event => latest.current.marginProps(id).onPointerUp(event), onPointerCancel: () => latest.current.marginProps(id).onPointerCancel(),
      onClickCapture: event => latest.current.marginProps(id).onClickCapture(event),
    }),
  }))
  return <div data-slot="notebook-module" className={`${styles.base} notebook-module`}>
    {/* The tools act on the row of the cursor, so pressing them does not take it out of its field. */}
    <div className={`notebook-toolbar ${toolbarStyles.base}`} role="group" aria-label="Acciones del Cuaderno"
      onPointerDown={event => { if (query === null) event.preventDefault() }} onMouseDown={event => { if (query === null) event.preventDefault() }}>
      {query === null ? <>
        <Button aria-label="Tarea" aria-pressed={current?.kind === 'task'} disabled={blocked} onClick={() => toggleKind('task')}><ListChecks aria-hidden="true" /></Button>
        <Button aria-label="Título" aria-pressed={current?.kind === 'title'} disabled={blocked} onClick={() => toggleKind('title')}><Heading aria-hidden="true" /></Button>
        <Button aria-label="Insertar la hora" disabled={blocked} onClick={insertTime}><Clock3 aria-hidden="true" /></Button>
        <Button className={styles.toEnd} aria-label="Pasar al Registro" disabled={blocked || !row} onClick={() => toTimeline(row)}><ClipboardList aria-hidden="true" /></Button>
        <Button ref={searchControl} aria-label="Buscar" disabled={blocked} onClick={() => { setEdited(null); setQuery('') }}><Search aria-hidden="true" /></Button>
      </> : <>
        <Input ref={searchField} autoFocus className={styles.search} type="text" aria-label="Buscar en el Cuaderno" value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSearch() } }} />
        <output className={styles.matches} aria-label="Líneas encontradas">{search?.matches ?? ''}</output>
        <Button aria-label="Cerrar la búsqueda" onClick={closeSearch}><X aria-hidden="true" /></Button>
      </>}
    </div>
    <ol className="notebook-list" data-wheel-size aria-label="Hoja del Cuaderno" ref={list} data-drop-end={reorder.preview?.beforeId === null || undefined} onPointerDown={writeAtEnd}>
      {shown.map(line => <SheetRow key={line.id} line={line} folded={folded.has(line.id)} searching={search !== null} blocked={blocked}
        dragging={reorder.preview?.id === line.id} dropTarget={reorder.preview?.beforeId === line.id}
        foldAll={line.kind === 'title' && titles.length > 1 && titles.some(title => !folded.has(title.id))}
        unfoldAll={line.kind === 'title' && titles.length > 1 && titles.some(title => folded.has(title.id))} actions={rowActions} />)}
    </ol>
    {confirmation}<PointerFeedback value={scale} text={Math.round(scale * 100) + ' %'} />
  </div>
}
