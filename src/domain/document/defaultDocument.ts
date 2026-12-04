import type { AngieDocument } from './types'
import { tokenColor } from '@/styles/tokenColors'

export function createEmptyDocument(title = ''): AngieDocument {
  const now = new Date().toISOString()
  return {
    document: { id: crypto.randomUUID(), title, createdAt: now, updatedAt: now },
    board: { backgroundColor: tokenColor('--color-default-board-background'), strokes: [], quickNotes: [] },
    elements: [],
    notebook: [],
    timeline: [],
  }
}
