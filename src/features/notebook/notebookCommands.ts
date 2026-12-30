import type { AngieDocument } from '../../domain/document/types'
import { commandResult } from '../../domain/document/documentCommand'
import { readSheet, writeSheet } from './notebookSheet'
import type { SheetLine } from './notebookSheet'

/** Applies an edit of the sheet over the current Cuaderno. */
export function editSheet(document: AngieDocument, edit: (lines: SheetLine[]) => SheetLine[] | null) {
  const lines = readSheet(document.notebook), next = edit(lines)
  if (!next || next === lines) return commandResult(document, document)
  return commandResult(document, { ...document, notebook: writeSheet(next, document.notebook) })
}
