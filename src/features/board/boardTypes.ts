import type { Size } from '../../layout/layoutTypes'
import type { AngieDocument, BoardStroke, Position, QuickNote } from '../../domain/document/types'
export type NoteEdit = { title?: string; text?: string }

export type Board = AngieDocument['board']
export type BoardMode = import('../drawing/DrawingToolbar').DrawingTool | 'image' | 'place' | 'note'
export interface BoardState { board: Board; mode: BoardMode; draft: BoardStroke | null; selectedNoteId: string | null }
export type BoardAction =
  | { type: 'mode'; mode: BoardMode }
  | { type: 'start'; id: string; point: Position; color: string; width: number; opacity?: number }
  | { type: 'point'; point: Position }
  | { type: 'finish'; place?: (stroke: BoardStroke) => BoardStroke }
  | { type: 'cancel' }
  | { type: 'select-note'; id: string | null }
  | { type: 'add-note'; note: QuickNote }
  | { type: 'move-note'; id: string; position: Position }
  | { type: 'resize-note'; id: string; size: Size }
  | ({ type: 'edit-note'; id: string } & NoteEdit)
  | { type: 'delete-note'; id: string }

/** Fallo de una imagen: aviso corto y, si hace falta, texto ampliado. */
export interface ImageProblem { message: string; detail?: string }
export type BoardImageResult =
  | { success: true; image: ImageBitmap; width: number; height: number; dispose: () => void }
  | ({ success: false } & ImageProblem)
export type BoardImage = Extract<BoardImageResult, { success: true }>
