import type { AngieDocument } from '../../domain/document/types'
import { applyDocumentCommands } from '../../domain/document/documentCommand'
import { changeElementStatus } from '../../domain/operations/changeStatus'
import { setUnitNotes, setUnitNotesColor } from '../../domain/operations/unitAnnotations'
import type { CustomStatus } from '../settings/operationsPreferences'

// Custom states keep their name and color in the unit notes, as the timeline expects.
export function applyCustomStatus(document: AngieDocument, unitId: string, item: CustomStatus) {
  return applyDocumentCommands(document, [
    document => setUnitNotes(document, unitId, item.label),
    document => setUnitNotesColor(document, unitId, item.color),
    document => changeElementStatus(document, unitId, 'Personalizada', new Date()),
  ])
}
