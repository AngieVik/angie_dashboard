import { listKeyDown } from '@/hooks/listKeys'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Checkbox } from '@/components/ui/checkbox'
import { useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import { useOutsideDismiss } from '@/hooks/useOutsideDismiss'
import { Button } from '@/components/ui/button'

import { ArrowBigLeft, CopyPlus, Eye, EyeOff, ListCheck, ListPlus, PackageCheck, PackagePlus, ScanBox, ScanText, Trash, Wrench, X } from 'lucide-react'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { ModuleSizeContext, useContentSpace } from '../../layout/ModuleSizeContext'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { createElement, updateElement, updateElements, duplicateElement, deleteElement, MissingElementError, togglePinVisibility } from './elementCommands'
import { applyDocumentCommands, EditError } from '../../domain/document/documentCommand'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { editProblem } from '../notices/editProblem'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { ElementEditor } from './ElementEditor'
import { PinThumbnail } from './PinThumbnail'
import { pinListName } from './pinPresentation'
import styles from './elements.module.css'
import pinSummaryStyles from './pinSummary.module.css'
import toolbarStyles from '@/layout/moduleToolbar.module.css'
export interface ElementsModuleProps { store: DocumentStore; selectedId: string | null; onSelect: (id: string | null) => void }
type Props = ElementsModuleProps & { isUnit?: boolean }
export function ElementsModule(props: Props) {
  const { documentGeneration } = useDocumentStore(props.store)
  return <ElementsContent key={documentGeneration} {...props} />
}
function ElementsContent({ store, selectedId, onSelect, isUnit = false }: Props) {
  const { document } = useDocumentStore(store)
  const { blocked, blockedRef } = useViewportInteraction()
  const formId = useId()
  const [deleteDialog, confirmDelete] = useConfirmDialog()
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
  const cardPointer = useRef<{ id: number; elementId: string; x: number; y: number } | null>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const activePointers = useRef(new Set<number>())
  const lastCardTap = useRef<{ id: string; time: number; x: number; y: number } | null>(null)
  const emptyPointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const dragged = useRef(false)
  const addControl = useRef<HTMLButtonElement>(null)
  const removeControl = useRef<HTMLButtonElement>(null)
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
  const focusList = useRef(false)
  useLayoutEffect(() => {
    if (!editor && focusList.current) { addControl.current?.focus(); focusList.current = false }
  }, [editor])
  function back() { focusList.current = true; if (editor?.kind !== 'batch') onSelect(null); setEditor(null) }
  function cancelHold() {
    clearTimeout(holdTimer.current); holdTimer.current = undefined
    cardPointer.current = null; lastCardTap.current = null
  }
  function endSelection() { cancelHold(); setSelectionMode(false); setCheckedIds([]) }
  // Multiple selection: the card goes in or out (the first one starts it).
  function toggleChecked(id: string) {
    setSelectionMode(true); onSelect(id)
    setCheckedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])
  }
  useOutsideDismiss(root, selectionMode, endSelection)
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
  // Toolbar and context menu actions (the menu acts on the card, or on all the checked cards when it is one of them).
  type Item = (typeof elements)[number]
  function modifyElements(targets: Item[], batch: boolean) {
    if (blockedRef.current || !targets.length) return
    cancelHold()
    if (batch) setEditor({ kind: 'batch', id: null })
    else edit(targets[0]!.id)
  }
  function duplicateElements(targets: Item[]) {
    if (blockedRef.current || !targets.length) return
    cancelHold()
    let id = ''
    if (!mutate(document => applyDocumentCommands(document, targets.map(element => document => {
      const result = duplicateElement(document, element.id)
      id = result.value.id
      return result
    })))) return
    addControl.current?.focus(); onSelect(id)
  }
  function togglePins(targets: Item[]) {
    const placed = targets.filter(element => element.position !== null), hide = placed.some(element => element.pinVisible)
    if (blockedRef.current || !placed.length) return
    cancelHold()
    mutate(document => applyDocumentCommands(document, placed.filter(element => element.pinVisible === hide)
      .map(element => document => togglePinVisibility(document, element.id))))
  }
  // Always asks first (Angie, 24-12).
  function removeElements(targets: Item[]) {
    if (blockedRef.current || !targets.length) return
    cancelHold()
    const [one, many] = isUnit ? ['la dotación', 'dotaciones'] : ['el elemento', 'elementos']
    confirmDelete(isUnit ? 'unitsDelete' : 'elementsDelete', () => deleteElements(targets),
      { eliminado: targets.length === 1 ? `Se eliminará ${one} «${targets[0]!.name}»` : `Se eliminarán ${targets.length} ${many}` })
  }
  function deleteElements(targets: Item[]) {
    if (blockedRef.current) return
    const ids = targets.map(element => element.id)
    if (!mutate(document => applyDocumentCommands(document, ids.map(id => document => deleteElement(document, id))))) return
    setCheckedIds(checkedIds => checkedIds.filter(id => !ids.includes(id)))
    if (selectedId && ids.includes(selectedId)) onSelect(null)
    addControl.current?.focus()
  }
  const inSelection = (element: Item) => selectionMode && checkedIds.includes(element.id)
  function mutate(command: DocumentCommand) {
    if (blockedRef.current) return false
    const failure = isUnit ? 'No se pudo modificar la dotación.' : 'No se pudo modificar el elemento.'
    try {
      if (!store.applyDocumentCommand(command)) { setError(...editProblem(store.getSnapshot().fileMessage, failure)); return false }
      setError(null); return true
    } catch (error) { setError(...editProblem(isUnit && error instanceof MissingElementError ? new EditError('La dotación ya no existe.') : error, failure)); return false }
  }
  return <div ref={root} data-slot="elements-module" className={`${styles.base} elements-module`} onKeyDown={event => listKeyDown(event, {
    remove: () => removeControl.current?.click(),
    escape: () => {
      if (editor) { back(); return true }
      if (selectionMode) { endSelection(); return true }
      if (selectedId) { onSelect(null); return true }
      return false
    },
  })} onPointerDownCapture={event => {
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
            <Button aria-label="Modificar" disabled={blocked || !actionElements.length} onClick={() => modifyElements(actionElements, selectionMode)}><Wrench aria-hidden="true" /></Button>
            <Button aria-label="Duplicar" disabled={blocked || !actionElements.length} onClick={() => duplicateElements(actionElements)}><CopyPlus aria-hidden="true" /></Button>
            <Button aria-label={visibilityLabel} disabled={blocked || !placedElements.length} onClick={() => togglePins(actionElements)}>{hidePins ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}</Button>
            <Button ref={removeControl} aria-label="Borrar" disabled={blocked || !actionElements.length} onClick={() => removeElements(actionElements)}><Trash aria-hidden="true" /></Button>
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
      onSaveBatch={(patch, keepOpen) => {
        if (blockedRef.current) return false
        if (Object.keys(patch).length && !mutate(document => updateElements(document, checked.map(element => element.id), patch))) return false
        if (!keepOpen) { focusList.current = true; setEditor(null) }
        return true
      }} /> : editor ? <ElementEditor key={editor.kind === 'create' ? 'create' : editor.id} element={edited} creating={editor.kind === 'create'} isUnit={isUnit}
      formId={formId} onSave={(input, keepOpen) => {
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
              <ContextMenu><ContextMenuTrigger asChild disabled={blocked}>
              <Button className={`${pinSummaryStyles.layout} element-select`} aria-label={`Seleccionar ${element.name}`} aria-pressed={element.id === selectedId} disabled={blocked}
                // Mayús or Ctrl + click leaves no focus ring nor selected text: the card looks the same with either key.
                onMouseDown={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault() }}
                onClick={event => {
                  if (blockedRef.current) return
                  // Mayús or Ctrl + click: multiple selection, adding the card or taking it out.
                  if (event.shiftKey || event.ctrlKey || event.metaKey) { toggleChecked(element.id); return }
                  onSelect(element.id)
                }}
                onDoubleClick={() => edit(element.id)}
                onPointerDown={event => {
                  if (blockedRef.current || activePointers.current.size > 1 || event.button !== 0) { cancelHold(); return }
                  clearTimeout(holdTimer.current)
                  const pointer = { id: event.pointerId, elementId: element.id, x: event.clientX, y: event.clientY }
                  cardPointer.current = pointer
                }} onPointerMove={event => {
                  const pointer = cardPointer.current
                  if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 4) {
                    cancelHold()
                  }
                }} onPointerUp={event => {
                  const pointer = cardPointer.current
                  clearTimeout(holdTimer.current); holdTimer.current = undefined; cardPointer.current = null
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
              </ContextMenuTrigger>
                {(() => {
                  // Modificar and Mostrar/Ocultar pin stay on the toolbar: each pin is edited from Pizarra or Plano (decisión de Angie 14-12).
                  const targets = inSelection(element) ? checked : [element]
                  return <ContextMenuContent>
                    <ContextMenuItem onSelect={() => duplicateElements(targets)}>Duplicar</ContextMenuItem>
                    <ContextMenuItem onSelect={() => removeElements(targets)}>Borrar</ContextMenuItem>
                    <ContextMenuSeparator />
                    {selectionMode
                      ? <ContextMenuItem onSelect={endSelection}>Salir de selección múltiple</ContextMenuItem>
                      : <ContextMenuItem onSelect={() => { setSelectionMode(true); setCheckedIds([element.id]); onSelect(element.id) }}>Seleccionar varias</ContextMenuItem>}
                  </ContextMenuContent>
                })()}</ContextMenu>
            </div>
          })}</div>
          {!elements.length && <p className="elements-empty">{isUnit ? 'Sin dotaciones' : 'Sin elementos'}</p>}
        </section>
      </div>
    </>}
    {deleteDialog}
  </div>
}
