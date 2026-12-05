import type { AngieDocument } from './types'

export function createEmptyDocument(title = ''): AngieDocument {
  const now = new Date().toISOString()
  return {
    document: { id: crypto.randomUUID(), title, createdAt: now, updatedAt: now },
    board: { strokes: [], quickNotes: [] },
    elements: [],
    notebook: [],
    timeline: [],
  }
}
