import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { OPERATIONAL_STATUSES } from '../../domain/operations/statuses'
import { changeElementStatus } from '../../domain/operations/changeStatus'
import { Button } from '@/components/ui/button'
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
  return <div data-slot="operations-module" className={`${styles.base} operations-module`}>
    <div className="operations-cards">
      <div className="operations-states" role="group" aria-label="Estado operativo">
        {OPERATIONAL_STATUSES.map(({ status, icon, abbreviation }) => <Button key={status} className={`${statusStyles.control} operations-state`} aria-label={status} aria-pressed={unit?.operational.status === status} disabled={blocked || !unit}
          onClick={() => {
            if (blockedRef.current || !unit || unit.operational.status === status) return
            try {
              if (!store.applyDocumentCommand(document => changeElementStatus(document, unit.id, status, new Date()))) {
                setError(store.getSnapshot().fileMessage ?? 'No se pudo cambiar el estado.'); return
              }
              setError(null)
            } catch (error) { setError(error instanceof Error ? error.message : 'No se pudo cambiar el estado.') }
          }}><OperationalStatusIcon icon={icon} /><span className="operations-state-name" aria-hidden="true">{status}</span><span className="operations-state-abbr technical-data" aria-hidden="true">{abbreviation}</span></Button>)}
      </div>
    </div>

  </div>
}
