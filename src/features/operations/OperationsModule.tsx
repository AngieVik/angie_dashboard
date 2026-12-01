import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { OPERATIONAL_STATUSES } from '../../domain/operations/statuses'
import { changeElementStatus } from '../../domain/operations/changeStatus'
import { applyDocumentCommands } from '../../domain/document/documentCommand'
import { setUnitNotes, setUnitNotesColor } from '../../domain/operations/unitAnnotations'
import { Button } from '@/components/ui/button'
import { useSettings } from '../settings/useSettings'
import type { CustomStatus } from '../settings/operationsPreferences'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { OperationalStatusIcon } from './OperationalStatusIcon'
import statusStyles from './operationalStatus.module.css'
import styles from './OperationsModule.module.css'

export function OperationsModule({ store, selectedId }: { store: DocumentStore; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const { document } = useDocumentStore(store)
  const { blocked, blockedRef } = useViewportInteraction()
  const [, setError] = useValidationNotice(null, 0, 3000)
  const selected = document.elements.find(element => element.id === selectedId)
  const unit = selected?.isUnit ? selected : null
  const { hidden, custom } = useSettings().settings.operations
  function run(command: Parameters<DocumentStore['applyDocumentCommand']>[0], failure: string) {
    if (blockedRef.current || !unit) return
    try {
      if (!store.applyDocumentCommand(command)) { setError(store.getSnapshot().fileMessage ?? failure); return }
      setError(null)
    } catch (error) { setError(error instanceof Error ? error.message : failure) }
  }
  // Custom states keep their name and color in the unit notes, as the timeline expects.
  function applyCustom(item: CustomStatus) {
    if (!unit) return
    run(document => applyDocumentCommands(document, [
      document => setUnitNotes(document, unit.id, item.label),
      document => setUnitNotesColor(document, unit.id, item.color),
      document => changeElementStatus(document, unit.id, 'Personalizada', new Date()),
    ]), 'No se pudo aplicar el estado personalizado.')
  }
  return <div data-slot="operations-module" className={`${styles.base} operations-module`}>
    <div className="operations-cards">
      <div className="operations-states" role="group" aria-label="Estado operativo">
        {OPERATIONAL_STATUSES.filter(({ status }) => !hidden.includes(status)).map(({ status, icon, abbreviation }) => <Button key={status} className={`${statusStyles.control} operations-state`} aria-label={status} aria-pressed={unit?.operational.status === status} disabled={blocked || !unit}
          onClick={() => {
            if (!unit || unit.operational.status === status) return
            run(document => changeElementStatus(document, unit.id, status, new Date()), 'No se pudo cambiar el estado.')
          }}><OperationalStatusIcon icon={icon} /><span className="operations-state-name" aria-hidden="true">{status}</span><span className="operations-state-abbr technical-data" aria-hidden="true">{abbreviation}</span></Button>)}
        {custom.filter(item => item.visible).map(item => <Button key={item.id} className={`${statusStyles.control} operations-state`} aria-label={'Aplicar ' + item.label} disabled={blocked || !unit}
          onClick={() => applyCustom(item)}><OperationalStatusIcon color={item.color} /><span className="operations-state-name" aria-hidden="true">{item.label}</span><span className="operations-state-abbr technical-data" aria-hidden="true">{item.label.slice(0, 4).toUpperCase()}</span></Button>)}
      </div>
    </div>
  </div>
}
