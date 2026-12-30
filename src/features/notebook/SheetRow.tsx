import { memo, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent, ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Textarea } from '@/components/ui/textarea'
import type { SheetLine } from './notebookSheet'
import { useAutoGrowingTextarea } from './useAutoGrowingTextarea'
import type { useSheetReorder } from './useSheetReorder'
import styles from './notebook.module.css'

const NAMES = { title: 'Título', text: 'Texto', task: 'Tarea' } as const

/** Text of a line. If the change is not admitted, what was written stays in the field. */
function LineField({ line, disabled, onEdit, onKeyDown, onPaste, onCaret }: {
  line: SheetLine; disabled: boolean
  onEdit: (text: string) => boolean
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void
  onCaret: (at: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? line.text
  const ref = useAutoGrowingTextarea(value)
  return <Textarea ref={ref} className={styles.field} aria-label={NAMES[line.kind]} rows={1} value={value} disabled={disabled}
    onKeyDown={onKeyDown} onPaste={onPaste} onSelect={event => onCaret(event.currentTarget.selectionStart)}
    onChange={event => {
      const text = event.target.value
      setDraft(onEdit(text) ? null : text)
      onCaret(event.target.selectionStart)
    }} />
}

/** Margin of a line: the arrow of a title, the mark of a task, or nothing. */
function LineMargin({ line, folded, disabled, onFold, onCheck }: {
  line: SheetLine; folded: boolean; disabled: boolean; onFold: () => void; onCheck: (checked: boolean) => void
}): ReactNode {
  if (line.kind === 'task') return <Checkbox aria-label={line.text ? `Hecho: ${line.text}` : 'Hecho'} checked={line.checked} disabled={disabled} onCheckedChange={onCheck} />
  if (line.kind === 'title') return <Button className={styles.fold} aria-label={folded ? 'Desplegar' : 'Plegar'} aria-expanded={!folded} disabled={disabled} onClick={onFold}>
    {folded ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}</Button>
  return null
}

/** What a line asks of the sheet. */
export interface RowActions {
  fold: (id: string) => void
  foldEvery: (folded: boolean) => void
  check: (id: string, checked: boolean) => void
  write: (id: string, text: string) => boolean
  caret: (id: string, at: number) => void
  keyDown: (event: KeyboardEvent<HTMLTextAreaElement>, line: SheetLine) => void
  paste: (event: ClipboardEvent<HTMLTextAreaElement>, line: SheetLine) => void
  toTimeline: (text: string) => void
  remove: (line: SheetLine) => void
  marginProps: ReturnType<typeof useSheetReorder>['marginProps']
}

/** A line of the sheet with its margin and its menu. Drawn again only when something of its own changes. */
export const SheetRow = memo(function SheetRow({ line, folded, searching, blocked, dragging, dropTarget, foldAll, unfoldAll, actions }: {
  line: SheetLine; folded: boolean; searching: boolean; blocked: boolean; dragging: boolean; dropTarget: boolean
  /** Whether «Plegar todo» and «Desplegar todo» have something to do. */
  foldAll: boolean; unfoldAll: boolean
  actions: RowActions
}) {
  return <ContextMenu><ContextMenuTrigger asChild disabled={blocked}>
      <li className={`notebook-block ${styles.line}`} data-line-id={line.id} data-kind={line.kind} data-checked={line.kind === 'task' && line.checked || undefined}
        data-dragging={dragging || undefined} data-drop-target={dropTarget || undefined}>
        <div className={`notebook-handle ${styles.margin}`} {...(searching ? {} : actions.marginProps(line.id))}>
          <LineMargin line={line} folded={folded && !searching} disabled={blocked} onFold={() => actions.fold(line.id)} onCheck={checked => actions.check(line.id, checked)} />
        </div>
        {/* Text fields keep the browser's menu. */}
        <div className={styles.content} onContextMenu={event => event.stopPropagation()}>
          <LineField line={line} disabled={blocked} onEdit={text => actions.write(line.id, text)} onCaret={at => actions.caret(line.id, at)}
            onKeyDown={event => actions.keyDown(event, line)} onPaste={event => actions.paste(event, line)} />
        </div>
      </li></ContextMenuTrigger>
      <ContextMenuContent aria-label={NAMES[line.kind]}>
        {line.kind === 'title' && <ContextMenuItem onSelect={() => actions.fold(line.id)}>{folded ? 'Desplegar' : 'Plegar'}</ContextMenuItem>}
        {foldAll && <ContextMenuItem onSelect={() => actions.foldEvery(true)}>Plegar todo</ContextMenuItem>}
        {unfoldAll && <ContextMenuItem onSelect={() => actions.foldEvery(false)}>Desplegar todo</ContextMenuItem>}
        {line.text.trim() && line.kind !== 'title' && <ContextMenuItem onSelect={() => actions.toTimeline(line.text.trim())}>Pasar al Registro</ContextMenuItem>}
        {(line.kind === 'title' || line.text.trim()) && <ContextMenuSeparator />}
        <ContextMenuItem onSelect={() => actions.remove(line)}>Eliminar</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
})
