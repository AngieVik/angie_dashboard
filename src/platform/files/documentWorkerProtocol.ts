import type { UIBoardData, ValidationIssue } from '../../domain/document/types'

export interface DocumentOperation { operationId: string; documentGeneration: number }
export interface DocumentWorkerRequest extends DocumentOperation { source: Blob | string }
export type DocumentWorkerResponse = DocumentOperation & (
  | { ok: true; document: UIBoardData; fingerprint: string }
  | { ok: false; reason: 'invalid' | 'unreadable'; issue?: ValidationIssue }
)
