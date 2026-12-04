import { Checkbox } from '@/components/ui/checkbox'
import { useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { Button } from '@/components/ui/button'

import { ArrowBigLeft, CopyPlus, Eye, EyeOff, ListCheck, ListPlus, PackageCheck, PackagePlus, ScanBox, ScanText, Trash, Wrench, X } from 'lucide-react'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { ModuleSizeContext, useContentSpace } from '../../layout/ModuleSizeContext'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { createElement, updateElement, updateElements, duplicateElement, deleteElement, togglePinVisibility } from './elementCommands'
import { applyDocumentCommands } from '../../domain/document/documentCommand'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { ElementEditor } from './ElementEditor'
import { PinThumbnail } from './PinThumbnail'
import { pinListName } from './pinPresentation'
import styles from './elements.module.css'
import pinSummaryStyles from './pinSummary.module.css'
import toolbarStyles from '@/layout/moduleToolbar.module.css'
export interface ElementsModuleProps { store: DocumentStore; selectedId: string | null; onSelect: (id: string | null) => void; editRequest?: { id: string } }
type Props = ElementsModuleProps & { isUnit?: boolean }
export function ElementsModule(props: Props) {
  const { documentGeneration } = useDocumentStore(props.store)
  return <ElementsContent key={documentGeneration} {...props} />
}
function ElementsContent({ store, selectedId, onSelect, editRequest, isUnit = false }: Props) {
  const { document } = useDocumentStore(store)
  const { blocked, blockedRef } = useViewportInteraction()
  const formId = useId()
  const [, setError] = useValidationNotice()
  const [editor, setEditor] = useState<{ kind: 'create' | 'edit' | 'batch'; id: string | null } | null>(null)
  const modifying = editor !== null && editor.kind !== 'create'
  const CreateIcon = isUnit ? ListPlus : PackagePlus
  const SaveIcon = isUnit ? ListCheck : PackageCheck
  const ApplyIcon = isUnit ? ScanText : ScanBox
  const PrimaryIcon = modifying ? SaveIcon : CreateIcon
  const requestSpace = useContext(ModuleSizeContext)
  const editorWasOpen = useRef(false)
  const editorOpen = Boolean(editor)
  useLayoutEffect(() => {
    if (editorOpen === editorWasOpen.current) return
    editorWasOpen.current = editorOpen
    requestSpace({ editorOpen })
  }, [editorOpen, requestSpace])
  const [selectionMode, setSelectionMode] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [handledEdit, setHandledEdit] = useState<typeof editRequest>(undefined)
  const cardPointer = useRef<{ id: number; elementId: string; x: number; y: number; held: boolean } | null>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const activePointers = useRef(new Set<number>())
  const longPressed = useRef(false)
  const lastCardTap = useRef<{ id: string; time: number; x: number; y: number } | null>(null)
  const emptyPointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const dragged = useRef(false)
  const addControl = useRef<HTMLButtonElement>(null)
  const selected = document.elements.find(element => element.id === selectedId && element.isUnit === isUnit)
  const elements = document.elements.filter(element => element.isUnit === isUnit)
  useContentSpace(elements.length)
  const checked = elements.filter(element => checkedIds.includes(element.id))
  const actionElements = selectionMode ? checked : selected ? [selected] : []
  const placedElements = actionElements.filter(element => element.position !== null)
  const hidePins = placedElements.some(element => element.pinVisible)
  const visibilityLabel = `${hidePins ? 'Ocultar' : 'Mostrar'} ${selectionMode ? 'pines' : 'pin'}`
  const edited = editor?.id ? document.elements.find(element => element.id === editor.id && element.isUnit === isUnit) : undefined
  if (editor?.kind === 'edit' && editor.id !== selected?.id) setEditor(null)
  if (editor?.kind === 'batch' && !checked.length) setEditor(null)
  if (editRequest !== handledEdit) {
    setHandledEdit(editRequest)
    if (editRequest && document.elements.some(element => element.id === editRequest.id && element.isUnit === isUnit)) setEditor({ kind: 'edit', id: editRequest.id })
  }
  const focusList = useRef(false)
  useLayoutEffect(() => {
    if (!editor && focusList.current) { addControl.current?.focus(); focusList.current = false }
  }, [editor])
  function back() { focusList.current = true; if (editor?.kind !== 'batch') onSelect(null); setEditor(null) }
  function cancelHold() {
    clearTimeout(holdTimer.current); holdTimer.current = undefined
    cardPointer.current = null; lastCardTap.current = null
  }
  useOutsideDismiss(root, selectionMode, () => { cancelHold(); setSelectionMode(false); setCheckedIds([]) })
  useLayoutEffect(() => {
    if (blocked || editor) {
      clearTimeout(holdTimer.current); holdTimer.current = undefined
      cardPointer.current = null; lastCardTap.current = null; activePointers.current.clear()
    }
  }, [blocked, editor])
  useLayoutEffect(() => {
    function release(event: PointerEvent) {
      activePointers.current.delete(event.pointerId)
      if (cardPointer.current?.id === event.pointerId) {
        clearTimeout(holdTimer.current); holdTimer.current = undefined; cardPointer.current = null
      }
    }
    function blur() {
      clearTimeout(holdTimer.current); holdTimer.current = undefined
      cardPointer.current = null; lastCardTap.current = null; activePointers.current.clear()
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', blur)
    return () => {
      clearTimeout(holdTimer.current)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', blur)
    }
  }, [])
  function edit(id: string) {
    if (blockedRef.current) return
    lastCardTap.current = null
    onSelect(id); setEditor({ kind: 'edit', id })
  }
  function mutate(command: DocumentCommand) {
    if (blockedRef.current) return false
    try {
      if (!store.applyDocumentCommand(command)) { setError(store.getSnapshot().fileMessage ?? 'No se pudo modificar el elemento.'); return false }
      setError(null); return true
    } catch (error) { setError(error instanceof Error ? error.message : 'No se pudo modificar el elemento.'); return false }
  }
  return <div ref={root} data-slot="elements-module" className={`${styles.base} elements-module`} onPointerDownCapture={event => {
    activePointers.current.add(event.pointerId)
    if (activePointers.current.size > 1) cancelHold()
  }}>
    <div className={`elements-configure-actions ${toolbarStyles.base}`}>
      <div className="elements-primary-actions">
        <Button ref={addControl} aria-label={modifying ? 'Guardar' : 'Crear'} type={editor ? 'submit' : 'button'} form={editor ? formId : undefined} disabled={blocked} onClick={event => {
          if (!editor) {
            event.preventDefault()
            if (!blockedRef.current) setEditor({ kind: 'create', id: null })
          }
        }}><PrimaryIcon aria-hidden="true" /></Button>
        {!editor &&
          <div className="elements-selection-actions" role="group" aria-label={selectionMode ? 'Acciones de la selección' : 'Acciones del elemento seleccionado'}>
            <Button aria-label="Modificar" disabled={blocked || !actionElements.length} onClick={() => {
              if (blockedRef.current || !actionElements.length) return
              cancelHold()
              if (selectionMode) setEditor({ kind: 'batch', id: null })
              else edit(actionElements[0]!.id)
            }}><Wrench aria-hidden="true" /></Button>
            <Button aria-label="Duplicar" disabled={blocked || !actionElements.length} onClick={() => {
              if (blockedRef.current || !actionElements.length) return
              cancelHold()
              let id = ''
              if (!mutate(document => applyDocumentCommands(document, actionElements.map(element => document => {
                const result = duplicateElement(document, element.id)
                id = result.value.id
                return result
              })))) return
              addControl.current?.focus(); onSelect(id)
            }}><CopyPlus aria-hidden="true" /></Button>
            <Button aria-label={visibilityLabel} disabled={blocked || !placedElements.length} onClick={() => {
              if (blockedRef.current || !placedElements.length) return
              cancelHold()
              mutate(document => applyDocumentCommands(document, placedElements.filter(element => element.pinVisible === hidePins)
                .map(element => document => togglePinVisibility(document, element.id))))
            }}>{hidePins ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}</Button>
            <Button aria-label="Borrar" disabled={blocked || !actionElements.length} onClick={() => {
              if (blockedRef.current || !actionElements.length) return
              cancelHold()
              const ids = actionElements.map(element => element.id)
              if (!mutate(document => applyDocumentCommands(document, ids.map(id => document => deleteElement(document, id))))) return
              setCheckedIds(checkedIds => checkedIds.filter(id => !ids.includes(id)))
              if (selectedId && ids.includes(selectedId)) onSelect(null)
              addControl.current?.focus()
            }}><Trash aria-hidden="true" /></Button>
          </div>}
        {editor && <>
          {modifying && <Button type="submit" form={formId} name="action" value="apply" aria-label="Aplicar" disabled={blocked}><ApplyIcon aria-hidden="true" /></Button>}
          <Button aria-label="Atrás" disabled={blocked} onClick={() => { if (!blockedRef.current) back() }}><ArrowBigLeft aria-hidden="true" /></Button>
        </>}
      </div>
      {!editor && selectionMode && <div className="elements-selection-controls">
        <label><Checkbox aria-label="Todos" checked={elements.length > 0 && checked.length === elements.length} disabled={blocked || !elements.length} onCheckedChange={nextChecked => {
          if (!blockedRef.current) { cancelHold(); setCheckedIds(nextChecked ? elements.map(element => element.id) : []) }
        }} />Todos</label>
        <Button aria-label="Salir de selección múltiple" disabled={blocked} onClick={() => {
          if (!blockedRef.current) { cancelHold(); setSelectionMode(false); setCheckedIds([]) }
        }}><X aria-hidden="true" /></Button>
      </div>}
    </div>
    {editor?.kind === 'batch' ? <ElementEditor key="batch" element={checked[0]} creating={false} isUnit={isUnit} formId={formId} batchCount={checked.length}
      onSizeChange={patch => mutate(document => updateElements(document, checked.map(element => element.id), patch))}
      onSaveBatch={(patch, keepOpen) => {
        if (blockedRef.current) return false
        if (Object.keys(patch).length && !mutate(document => updateElements(document, checked.map(element => element.id), patch))) return false
        if (!keepOpen) { focusList.current = true; setEditor(null) }
        return true
      }} /> : editor ? <ElementEditor key={editor.kind === 'create' ? 'create' : editor.id} element={edited} creating={editor.kind === 'create'} isUnit={isUnit}
      formId={formId} onSizeChange={edited ? patch => mutate(document => updateElements(document, [edited.id], patch)) : undefined} onSave={(input, keepOpen) => {
        if (blockedRef.current) return false
        let id: string | null = null
        if (!mutate(document => {
          if (edited) {
            id = edited.id
            return updateElement(document, edited.id, { name: input.name, information: input.information, visual: input.visual, nameFontSize: input.nameFontSize, nameHidden: input.nameHidden, nameOffset: input.nameOffset, nameColor: input.nameColor, pinAnchor: input.pinAnchor })
          }
          const result = createElement(document, { ...input, position: null })
          id = result.value.id
          return result
        })) return false
        onSelect(id)
        if (keepOpen) setEditor({ kind: editor.kind, id })
        else { focusList.current = true; setEditor(null) }
        return true
      }} /> : <>
      <div className="elements-list" onPointerDown={event => {
        dragged.current = false
        emptyPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
      }} onPointerUp={event => {
        const pointer = emptyPointer.current
        dragged.current = Boolean(pointer && pointer.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 4)
        emptyPointer.current = null
      }} onPointerCancel={() => { emptyPointer.current = null; dragged.current = true }} onClick={event => {
        if (dragged.current) { dragged.current = false; return }
        if (!blockedRef.current && !(event.target as HTMLElement).closest('.element-row, button, input, textarea, select')) onSelect(null)
      }}>
        <section aria-label={isUnit ? 'Dotaciones' : 'Generales'}>
          <div className="element-rows">{elements.map(element => {
            return <div className="element-row" key={element.id} data-selected={element.id === selectedId} data-checked={selectionMode && checkedIds.includes(element.id)} data-unit={element.isUnit}>
              {selectionMode && <Checkbox className="element-row-checkbox" aria-label={`Incluir ${element.name} en selección múltiple`}
                checked={checkedIds.includes(element.id)} disabled={blocked} onCheckedChange={nextChecked => {
                  if (blockedRef.current) return
                  const checked = nextChecked
                  setCheckedIds(ids => checked ? [...ids.filter(id => id !== element.id), element.id] : ids.filter(id => id !== element.id))
                }} />}
              <Button className={`${pinSummaryStyles.layout} element-select`} aria-label={`Seleccionar ${element.name}`} aria-pressed={element.id === selectedId} disabled={blocked}
                onClick={() => { if (!blockedRef.current) onSelect(element.id) }}
                onDoubleClick={() => { if (!longPressed.current) edit(element.id) }} onContextMenu={event => event.preventDefault()}
                onPointerDown={event => {
                  if (blockedRef.current || activePointers.current.size > 1 || event.button !== 0) { cancelHold(); return }
                  clearTimeout(holdTimer.current); longPressed.current = false
                  const pointer = { id: event.pointerId, elementId: element.id, x: event.clientX, y: event.clientY, held: false }
                  cardPointer.current = pointer
                  holdTimer.current = setTimeout(() => {
                    holdTimer.current = undefined
                    if (blockedRef.current || cardPointer.current !== pointer || activePointers.current.size !== 1 ||
                      !store.getSnapshot().document.elements.some(candidate => candidate.id === element.id && candidate.isUnit === isUnit)) return
                    pointer.held = true; lastCardTap.current = null; longPressed.current = true
                    setSelectionMode(true)
                    setCheckedIds(ids => ids.includes(element.id) ? ids : [...ids, element.id])
                    onSelect(element.id)
                  }, 500)
                }} onPointerMove={event => {
                  const pointer = cardPointer.current
                  if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 4) {
                    cancelHold()
                  }
                }} onPointerUp={event => {
                  const pointer = cardPointer.current
                  clearTimeout(holdTimer.current); holdTimer.current = undefined; cardPointer.current = null
                  if (pointer?.held) {
                    lastCardTap.current = null
                    if (event.pointerType === 'touch') event.preventDefault()
                    return
                  }
                  if (blockedRef.current || event.pointerType !== 'touch' || pointer?.id !== event.pointerId || pointer.elementId !== element.id ||
                    Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 4) { lastCardTap.current = null; return }
                  const previous = lastCardTap.current, time = Date.now()
                  if (previous?.id === element.id && time - previous.time <= 350 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= 24) {
                    event.preventDefault(); edit(element.id)
                  } else lastCardTap.current = { id: element.id, time, x: event.clientX, y: event.clientY }
                }} onPointerCancel={cancelHold} onPointerLeave={() => { if (cardPointer.current?.elementId === element.id) cancelHold() }}>
                <span className="element-row-visual"><PinThumbnail visual={element.visual} /></span>
                <span className={`${pinSummaryStyles.name} element-row-text`} title={pinListName(element.name) === element.name ? undefined : element.name}><strong>{pinListName(element.name)}</strong></span>
              </Button>
            </div>
          })}</div>
          {!elements.length && <p className="elements-empty">{isUnit ? 'Sin dotaciones' : 'Sin elementos'}</p>}
        </section>
      </div>
    </>}
  </div>
}
