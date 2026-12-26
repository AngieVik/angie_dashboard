import { validateDocument } from '../../domain/document/validateDocument'
import { checkDocumentBudget, checkFileBytes, checkTextBytes, InputBudgetError } from '../../domain/input/inputBudgets'
import type { DocumentWorkerRequest, DocumentWorkerResponse } from './documentWorkerProtocol'

self.onmessage = async (event: MessageEvent<DocumentWorkerRequest>) => {
  const { operationId, documentGeneration, source } = event.data
  const identity = { operationId, documentGeneration }
  let response: DocumentWorkerResponse
  try {
    if (typeof source !== 'string') checkFileBytes(source.size, 'json')
    const text = typeof source === 'string' ? source : await source.text()
    checkTextBytes(text, 'json')
    const input: unknown = JSON.parse(text)
    const result = validateDocument(input)
    if (!result.success) {
      // Un límite superado se explica; el resto de fallos técnicos solo dicen que el archivo no es válido.
      const issue = checkDocumentBudget(input)
      throw issue ? new InputBudgetError(issue) : new SyntaxError('UIBoard no válido')
    }
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    const fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
    response = { ...identity, ok: true, document: result.document, fingerprint }
  } catch (error) {
    response = { ...identity, ok: false, reason: error instanceof SyntaxError ? 'invalid' : 'unreadable',
      ...(error instanceof InputBudgetError ? { issue: error.issue } : {}) }
  }
  self.postMessage(response)
}
