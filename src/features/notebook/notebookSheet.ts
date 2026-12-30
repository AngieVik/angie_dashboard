import type { NotebookBlock } from '../../domain/document/types'

/**
 * The Cuaderno is written as one sheet of lines: titles, texts (one or more rows) and tasks. The UIBoard keeps its blocks:
 * a text is a note, tasks in a row are a checklist, and a title is the title of the block under it.
 */
export type SheetLine =
  | { id: string; kind: 'title'; text: string; block?: string }
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'task'; text: string; checked: boolean; block?: string }
export type LineKind = SheetLine['kind']
/** Where the cursor goes after an edit. */
export interface LineFocus { id: string; at: number }
export interface SheetEdit { lines: SheetLine[]; focus: LineFocus }

// Blocks without a title of their own carry these names, as they always have.
const UNTITLED = { note: 'Nota', checklist: 'Checklist' } as const
const newId = () => crypto.randomUUID()
export const titleId = (blockId: string) => `title:${blockId}`

// A title being written may be empty, or match a default name: a final space tells it from a block without a title.
function readTitle(block: NotebookBlock): string | null {
  const { title } = block
  if (title === '' || title === UNTITLED[block.type]) return null
  return title === ' ' ? '' : title === `${UNTITLED[block.type]} ` ? UNTITLED[block.type] : title
}
function storedTitle(type: NotebookBlock['type'], title: string | null) {
  if (title === null) return UNTITLED[type]
  return title === '' || title === UNTITLED[type] ? `${title} ` : title
}

// Keeps the lines (and with them the fields and the cursor) of the blocks the sheet itself has just written.
const known = new WeakMap<readonly NotebookBlock[], SheetLine[]>()

export function readSheet(blocks: readonly NotebookBlock[]): SheetLine[] {
  const cached = known.get(blocks)
  if (cached) return cached
  const lines: SheetLine[] = []
  for (const block of blocks) {
    const title = readTitle(block)
    if (title !== null) lines.push({ id: titleId(block.id), kind: 'title', text: title, block: block.id })
    if (block.type === 'note') lines.push({ id: block.id, kind: 'text', text: block.text })
    else for (const item of block.items) lines.push({ id: item.id, kind: 'task', text: item.text, checked: item.checked, block: block.id })
  }
  const sheet = lines.length ? lines : [{ id: newId(), kind: 'text' as const, text: '' }]
  known.set(blocks, sheet)
  return sheet
}

/** Blocks of the sheet. The ones that have not changed stay the same object. */
export function writeSheet(lines: readonly SheetLine[], previous: readonly NotebookBlock[]): NotebookBlock[] {
  const before = new Map(previous.map(block => [block.id, block]))
  const used = new Set(lines.filter(line => line.kind !== 'title').map(line => line.id))
  const take = (id?: string) => { const free = id !== undefined && !used.has(id) ? id : newId(); used.add(free); return free }
  const blocks: NotebookBlock[] = [], sheet: SheetLine[] = []
  let title: { index: number; text: string; block?: string } | null = null
  let list: { block: Extract<NotebookBlock, { type: 'checklist' }>; source?: string } | null = null
  function closeTitle() {
    if (!title) return
    const id = take(title.block)
    blocks.push({ id, type: 'checklist', title: storedTitle('checklist', title.text), items: [] })
    sheet[title.index] = { ...sheet[title.index], block: id } as SheetLine
    title = null
  }
  for (const line of lines) {
    if (line.kind === 'title') {
      closeTitle()
      list = null
      title = { index: sheet.length, text: line.text, block: line.block }
      sheet.push(line)
    } else if (line.kind === 'text') {
      list = null
      blocks.push({ id: line.id, type: 'note', title: storedTitle('note', title ? title.text : null), text: line.text })
      title = null
      sheet.push(line)
    } else {
      if (!list || (line.block !== undefined && list.source !== undefined && line.block !== list.source)) {
        list = { source: line.block, block: { id: take(line.block), type: 'checklist', title: storedTitle('checklist', title ? title.text : null), items: [] } }
        blocks.push(list.block)
        title = null
      }
      list.source ??= line.block
      list.block.items.push({ id: line.id, text: line.text, checked: line.checked })
      sheet.push(line.block === list.block.id ? line : { ...line, block: list.block.id })
    }
  }
  closeTitle()
  const only = lines.length === 1 ? lines[0] : undefined
  const result = only?.kind === 'text' && !only.text ? [] : blocks.map(block => {
    const same = before.get(block.id)
    return same && sameBlock(same, block) ? same : block
  })
  known.set(result, sheet)
  return result
}
function sameBlock(left: NotebookBlock, right: NotebookBlock) {
  if (left.title !== right.title) return false
  if (left.type === 'note') return right.type === 'note' && left.text === right.text
  return right.type === 'checklist' && left.items.length === right.items.length && left.items.every((item, index) => {
    const other = right.items[index]
    return other !== undefined && item.id === other.id && item.text === other.text && item.checked === other.checked
  })
}

/** The lines in sight, leaving out what is under a folded title. */
export function unfoldedLines(lines: readonly SheetLine[], folded: ReadonlySet<string>) {
  let hidden = false
  return lines.filter(line => {
    if (line.kind === 'title') { hidden = folded.has(line.id); return true }
    return !hidden
  })
}

/** Index after the last line of the section that starts in `index` (a title and all up to the next one). */
export function sectionEnd(lines: readonly SheetLine[], index: number) {
  if (lines[index]?.kind !== 'title') return index + 1
  const next = lines.findIndex((line, position) => position > index && line.kind === 'title')
  return next < 0 ? lines.length : next
}
export function sectionTitle(lines: readonly SheetLine[], id: string) {
  const index = lines.findIndex(line => line.id === id)
  if (index < 0 || lines[index]?.kind === 'title') return undefined
  return lines.slice(0, index).filter(line => line.kind === 'title').at(-1)
}

/** The row of a text where the cursor is; a task or a title is a single row. */
export function rowAt(line: SheetLine, at: number) {
  if (line.kind !== 'text') return { start: 0, end: line.text.length, text: line.text }
  const start = line.text.lastIndexOf('\n', at - 1) + 1, found = line.text.indexOf('\n', at)
  const end = found < 0 ? line.text.length : found
  return { start: at === 0 ? 0 : start, end, text: line.text.slice(at === 0 ? 0 : start, end) }
}

const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')
function splice(lines: readonly SheetLine[], index: number, remove: number, ...added: SheetLine[]) {
  const next = [...lines]
  next.splice(index, remove, ...added)
  return next
}

export function setLineText(lines: readonly SheetLine[], id: string, text: string) {
  return lines.map(line => line.id === id ? { ...line, text: line.kind === 'title' ? flat(text) : text } : line)
}
export function setTaskChecked(lines: readonly SheetLine[], id: string, checked: boolean) {
  return lines.map(line => line.id === id && line.kind === 'task' ? { ...line, checked } : line)
}

/** The line becomes text, in one piece with the text above and below. */
function toText(lines: readonly SheetLine[], index: number, at: number): SheetEdit | null {
  const line = lines[index], before = lines[index - 1], after = lines[index + 1]
  if (!line) return null
  let id = line.kind === 'title' ? newId() : line.id, text = line.text, start = index, remove = 1
  if (after?.kind === 'text') { text += `\n${after.text}`; remove++ }
  if (before?.kind === 'text') { id = before.id; at += before.text.length + 1; text = `${before.text}\n${text}`; start--; remove++ }
  return { lines: splice(lines, start, remove, { id, kind: 'text', text }), focus: { id, at } }
}

/** Task or title: turns the row of the cursor into it, or back into text if it already was. */
export function changeKind(lines: readonly SheetLine[], id: string, kind: 'title' | 'task', at: number): SheetEdit | null {
  const index = lines.findIndex(line => line.id === id), line = lines[index]
  if (!line) return null
  if (line.kind === kind) return toText(lines, index, at)
  const make = (lineId: string, text: string): SheetLine => kind === 'task' ? { id: lineId, kind, text, checked: false } : { id: titleId(newId()), kind, text: flat(text) }
  if (line.kind !== 'text') {
    const made = make(line.kind === 'title' ? newId() : line.id, line.text)
    return { lines: splice(lines, index, 1, made), focus: { id: made.id, at } }
  }
  const row = rowAt(line, at)
  const made = make(newId(), row.text)
  const added: SheetLine[] = [made]
  // The rows before keep the line, and the ones after are a new text.
  if (row.start > 0) added.unshift({ ...line, text: line.text.slice(0, row.start - 1) })
  if (row.end < line.text.length) added.push({ id: row.start > 0 ? newId() : line.id, kind: 'text', text: line.text.slice(row.end + 1) })
  return { lines: splice(lines, index, 1, ...added), focus: { id: made.id, at: at - row.start } }
}

/** Intro in a task or a title (a text writes its own row). */
export function breakLine(lines: readonly SheetLine[], id: string, start: number, end = start): SheetEdit | null {
  const index = lines.findIndex(line => line.id === id), line = lines[index]
  if (!line || line.kind === 'text') return null
  const head = line.text.slice(0, start), tail = line.text.slice(end)
  if (line.kind === 'task') {
    if (!line.text) return toText(lines, index, 0)
    const added: SheetLine = { id: newId(), kind: 'task', text: '', checked: false }
    // At the start, the new row goes above and the task stays whole, with its mark.
    if (!head && start === end) return { lines: splice(lines, index, 0, added), focus: { id: line.id, at: 0 } }
    return { lines: splice(lines, index, 1, { ...line, text: head }, { ...added, text: tail }), focus: { id: added.id, at: 0 } }
  }
  // At the start of a written title, the new row goes above it.
  if (!head && tail) {
    const above = lines[index - 1]
    return { lines: above?.kind === 'text' ? splice(lines, index - 1, 1, { ...above, text: `${above.text}\n` }) : splice(lines, index, 0, { id: newId(), kind: 'text', text: '' }), focus: { id, at: 0 } }
  }
  const next = lines[index + 1], title: SheetLine = { ...line, text: head }
  if (next?.kind === 'text') {
    return { lines: splice(lines, index, 2, title, tail ? { ...next, text: `${tail}\n${next.text}` } : next), focus: { id: next.id, at: 0 } }
  }
  const added: SheetLine = { id: newId(), kind: 'text', text: tail }
  return { lines: splice(lines, index, 1, title, added), focus: { id: added.id, at: 0 } }
}

/** Retroceso at the start of a line: a task or title goes back to text; a text joins what is above. Nothing written is lost. */
export function joinBackwards(lines: readonly SheetLine[], id: string): SheetEdit | null {
  const index = lines.findIndex(line => line.id === id), line = lines[index], before = lines[index - 1]
  if (!line) return null
  if (line.kind !== 'text') return toText(lines, index, 0)
  if (!before) return null
  if (before.kind === 'text') return { lines: splice(lines, index - 1, 2, { ...before, text: before.text + line.text }), focus: { id: before.id, at: before.text.length } }
  const [first, ...rest] = line.text.split('\n')
  return { lines: splice(lines, index - 1, 2, { ...before, text: before.text + first }, ...(rest.length ? [{ ...line, text: rest.join('\n') }] : [])),
    focus: { id: before.id, at: before.text.length } }
}

/** Several rows pasted in a task: one task each. */
export function pasteTasks(lines: readonly SheetLine[], id: string, start: number, end: number, pasted: string): SheetEdit | null {
  const index = lines.findIndex(line => line.id === id), line = lines[index]
  const rows = pasted.split(/\r?\n/).map(row => row.trim()).filter(Boolean)
  if (line?.kind !== 'task' || rows.length < 2) return null
  const tail = line.text.slice(end), last = rows.length - 1
  const added = rows.map((row, position): SheetLine => position === 0 ? { ...line, text: line.text.slice(0, start) + row }
    : { id: newId(), kind: 'task', text: position === last ? row + tail : row, checked: false })
  return { lines: splice(lines, index, 1, ...added), focus: { id: added.at(-1)!.id, at: added.at(-1)!.text.length - tail.length } }
}

/** A new line at the end of the sheet; an empty text at the end is used instead. */
export function appendLine(lines: readonly SheetLine[], kind: LineKind): SheetEdit {
  const last = lines.at(-1)
  if (last?.kind === 'text' && (kind === 'text' || !last.text)) {
    return kind === 'text' ? { lines: [...lines], focus: { id: last.id, at: last.text.length } } : changeKind(lines, last.id, kind, 0)!
  }
  const id = kind === 'title' ? titleId(newId()) : newId()
  const added: SheetLine = kind === 'task' ? { id, kind, text: '', checked: false } : { id, kind, text: '' }
  return { lines: [...lines, added], focus: { id, at: 0 } }
}

/** Removes a line; a title goes with its whole section. */
export function removeLine(lines: readonly SheetLine[], id: string): SheetEdit | null {
  const index = lines.findIndex(line => line.id === id)
  if (index < 0) return null
  const next = splice(lines, index, sectionEnd(lines, index) - index)
  if (!next.length) return appendLine(next, 'text')
  const target = next[index] ?? next.at(-1)!
  return { lines: next, focus: { id: target.id, at: target.text.length } }
}

/** Puts a line (or a title with its section) before `beforeId`; null, at the end. */
export function moveLine(lines: readonly SheetLine[], id: string, beforeId: string | null): SheetLine[] | null {
  const index = lines.findIndex(line => line.id === id)
  if (index < 0) return null
  const end = sectionEnd(lines, index), next = [...lines]
  const moved = next.splice(index, end - index)
  const target = beforeId === null ? next.length : next.findIndex(line => line.id === beforeId)
  if (target < 0 || target === index) return null
  // A task takes the list where it lands.
  next.splice(target, 0, ...moved.map(line => moved.length === 1 && line.kind === 'task' ? { ...line, block: undefined } : line))
  return next
}
/** Where `moveLine` puts a line one step up or down (a section jumps a whole section). `undefined`: it cannot move. */
export function stepTarget(lines: readonly SheetLine[], id: string, step: -1 | 1): string | null | undefined {
  const index = lines.findIndex(line => line.id === id), line = lines[index]
  if (!line) return undefined
  if (line.kind !== 'title') return step < 0 ? lines[index - 1]?.id : index + 1 >= lines.length ? undefined : lines[index + 2]?.id ?? null
  if (step < 0) return lines.slice(0, index).filter(item => item.kind === 'title').at(-1)?.id
  const end = sectionEnd(lines, index)
  return end >= lines.length ? undefined : lines[sectionEnd(lines, end)]?.id ?? null
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Lines with the searched text, and the titles of their sections. A title that matches shows all its section. */
export function searchSheet(lines: readonly SheetLine[], query: string) {
  const wanted = plain(query.trim()), shown = new Set<string>()
  let matches = 0, title: SheetLine | undefined, whole = false
  for (const line of lines) {
    const found = plain(line.text).includes(wanted)
    if (found) matches++
    if (line.kind === 'title') { title = line; whole = found }
    if (found || whole) { shown.add(line.id); if (title) shown.add(title.id) }
  }
  return { shown, matches }
}
