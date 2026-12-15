import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { focusField } from '@/platform/touchInput'
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from 'react'
import type { Position, QuickNote as Note } from '../../domain/document/types'
import type { Size } from '../../layout/layoutTypes'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import styles from './QuickNote.module.css'
import { boardDelta } from './boardViewport'
import type { BoardViewportState } from './boardViewport'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { fitNoteFont, NOTE_FONT, resizeQuickNote } from './noteGeometry'
import { X } from 'lucide-react'
import type { NoteEdit } from './boardTypes'

export function QuickNote({ note, selected, enabled, surface, onSelect, onMove, onResize, onEdit, onDelete, initialDraft, onDraftChange, focusBody = false, view = { scale: 1, offsetX: 0, offsetY: 0 }, viewportSize, opacity }: {
  note: Note; selected: boolean; enabled: boolean; surface: RefObject<HTMLDivElement | null>; focusBody?: boolean
  onSelect: () => void; onMove: (position: Position) => void; onResize: (size: Size) => void; onEdit: (patch: NoteEdit) => boolean; onDelete: () => boolean
  initialDraft?: string; onDraftChange: (text: string | null) => void
  view?: BoardViewportState; viewportSize?: Size
  /** Opacity chosen in the Grupos panel. */
  opacity?: number
}) {
  const { blocked, blockedRef } = useViewportInteraction()
  const root = useRef<HTMLDivElement>(null), textarea = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false), deleted = useRef(false)
  const originalText = note.title ? [note.title, note.text].filter(Boolean).join('\n') : note.text
  const [draft, setDraft] = useState<string | null>(initialDraft ?? null)
  const active = useRef<{ original: string; value: string } | null>(initialDraft === undefined ? null : { original: originalText, value: initialDraft })
  const text = draft ?? originalText
  const [preview, setPreview] = useState<Note | null>(null)
  const drag = useRef<{ kind: 'move' | 'resize'; pointerId: number; x: number; y: number; base: Note; moved: boolean; next: Note | null } | null>(null)
  const cancel = useCallback(() => { drag.current = null; setPreview(null) }, [])
  useEffect(() => {
    // Navigation cancels only the gesture, preserving the active field draft and focus.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (blocked || !enabled) cancel()
  }, [blocked, enabled, cancel])
  useLayoutEffect(() => { if (focusBody) focusField(textarea.current) }, [focusBody, textarea])
  function commit(render = true) {
    const editing = active.current
    if (!editing || deleted.current) return
    if (editing.value !== editing.original && !onEdit({ text: editing.value, ...(note.title ? { title: '' } : {}) })) return
    active.current = null
    onDraftChange(null)
    if (render) setDraft(null)
  }
  const commitOnClose = useRef<() => void>(() => {})
  useLayoutEffect(() => { commitOnClose.current = () => commit(false) })
  useLayoutEffect(() => () => commitOnClose.current(), [])
  function begin() {
    if (!active.current) {
      active.current = { original: originalText, value: originalText }
      setDraft(originalText)
    }
    onSelect()
  }
  // The text fits at this letter size (the field shows no scroll: what does not fit is never left out).
  function fitsAt(node: HTMLTextAreaElement, size: number) {
    node.style.fontSize = size + 'px'
    return node.scrollHeight <= node.clientHeight + 1
  }
  // As big as fits (Angie, 14-12): it shrinks while writing or making the note smaller and grows back up to the maximum.
  const box = preview ?? note
  useLayoutEffect(() => {
    const node = textarea.current
    if (!node || !node.clientHeight) return
    node.style.fontSize = fitNoteFont(size => fitsAt(node, size), node.clientHeight) + 'px'
  }, [text, box.width, box.height])
  function change(value: string) {
    const node = textarea.current, previous = active.current?.value ?? originalText
    if (node && value.length > previous.length && node.clientHeight) {
      const shown = parseFloat(node.style.fontSize) || 0, lines = (t: string) => t.split('\n').length
      if (lines(value) > lines(previous) && shown && !fitsAt(node, shown)) {
        // A new line at the bottom makes the note one row taller instead of shrinking the text (its top left stays).
        const extra = node.scrollHeight - node.clientHeight
        node.style.fontSize = shown + 'px'
        onResize({ width: note.width, height: note.height + extra })
      } else if (!fitsAt(node, NOTE_FONT.min)) {
        // Already at the smallest letter and full: no more writing.
        node.style.fontSize = shown + 'px'
        return
      } else node.style.fontSize = shown + 'px'
    }
    active.current ??= { original: originalText, value: originalText }
    active.current.value = value; setDraft(value); onDraftChange(value)
  }
  function key(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); active.current = null; setDraft(null); onDraftChange(null); root.current?.focus()
    }
  }
  function start(event: PointerEvent<HTMLElement>, kind: 'move' | 'resize') {
    if (!enabled || blockedRef.current || event.button !== 0) return
    event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = { kind, pointerId: event.pointerId, x: event.clientX, y: event.clientY, base: note, moved: false, next: null }
  }
  function move(event: PointerEvent<HTMLElement>) {
    const current = drag.current, rect = surface.current?.getBoundingClientRect()
    if (!current || current.pointerId !== event.pointerId || blockedRef.current || !rect?.width) return
    if (!current.moved && current.kind === 'move' && Math.hypot(event.clientX - current.x, event.clientY - current.y) <= 4) return
    current.moved = true
    event.stopPropagation()
    const delta = boardDelta({ x: event.clientX - current.x, y: event.clientY - current.y }, rect, view,
      viewportSize ?? { width: surface.current!.clientWidth || rect.width, height: surface.current!.clientHeight || rect.height })
    if (current.kind === 'move') current.next = { ...current.base, position: { x: current.base.position.x + delta.x, y: current.base.position.y + delta.y } }
    // Resized from its top left corner, which stays: the grip follows the pointer.
    else current.next = resizeQuickNote(current.base, { width: current.base.width + delta.x, height: current.base.height + delta.y })
    setPreview(current.next)
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    event.stopPropagation()
    if (!blockedRef.current && enabled) {
      onSelect()
      if (current.next) { if (current.kind === 'move') onMove(current.next.position); else onResize({ width: current.next.width, height: current.next.height }) }
    }
    cancel()
  }
  // readOnly keeps drafts/focus intact when two fingers temporarily own navigation.
  const readOnly = !enabled || blocked
  return <div ref={root} tabIndex={-1} className={`quick-note ${styles.base}`} data-note-id={note.id} data-selected={selected}
    style={{ left: box.position.x, top: box.position.y, width: box.width, height: box.height,
      pointerEvents: enabled && !blocked ? 'auto' : 'none', zIndex: selected ? 1 : undefined, opacity: opacity !== undefined && opacity < 1 ? opacity : undefined } as CSSProperties}>
    <div className="quick-note-header" aria-label="Mover nota rápida" onPointerDown={event => start(event, 'move')} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} />
    <Button appearance="integrated" className="quick-note-delete" disabled={!enabled || blocked} aria-label="Eliminar nota" onPointerDown={event => { event.stopPropagation(); event.preventDefault() }}
      onClick={() => { if (onDelete()) { deleted.current = true; active.current = null; onDraftChange(null) } }}><X aria-hidden="true" /></Button>
    <div className="quick-note-body" onPointerDown={event => event.stopPropagation()}><Textarea ref={textarea} rows={1} className="quick-note-text" aria-label="Texto de nota rápida" value={text} readOnly={readOnly}
      onPointerDown={event => event.stopPropagation()} onFocus={begin} onChange={event => change(event.target.value)} onBlur={() => commit()}
      onKeyDown={key} onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }} /></div>
    {selected && enabled && <button type="button" className="quick-note-resize" aria-label="Redimensionar nota rápida" disabled={blocked}
      onPointerDown={event => start(event, 'resize')} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} />}
  </div>
}
