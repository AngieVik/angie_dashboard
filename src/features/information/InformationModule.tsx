import { useState } from 'react'
import type { DocumentElement, PlanPin, TimelineEntry } from '../../domain/document/types'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { OPERATIONAL_STATUSES } from '../../domain/operations/statuses'
import { getTimelineIndex } from '../../domain/operations/operationIndexes'
import { changeElementStatus } from '../../domain/operations/changeStatus'
import { applyCustomStatus } from '../operations/unitStatusCommands'
import { ContextMenu, ContextMenuContent, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from '@/components/ui/context-menu'
import { editProblem } from '../notices/editProblem'
import { useSettings } from '../settings/useSettings'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { OperationalStatusIcon } from '../operations/OperationalStatusIcon'
import statusStyles from '../operations/operationalStatus.module.css'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { useContentSpace } from '../../layout/ModuleSizeContext'
import { PinThumbnail } from '../elements/PinThumbnail'
import pinSummaryStyles from '../elements/pinSummary.module.css'
import { pinListName } from '../elements/pinPresentation'
import { ListChevronsUpDown, ListChevronsDownUp } from 'lucide-react'
import { clickSelection } from '@/hooks/clickSelection'
import styles from './information.module.css'

export function InformationModule({ store, selectedId, onSelect }: { store: DocumentStore; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const { document } = useDocumentStore(store)
  const { blockedRef } = useViewportInteraction()
  const [, setError] = useValidationNotice(null, 0, 3000)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const units = document.elements.filter((element): element is Extract<DocumentElement, { isUnit: true }> => element.isUnit)
  useContentSpace(units.length + ':' + expandedId)
  const entries = getTimelineIndex(document.timeline).byId
  const planPins = new Map<string, PlanPin>(document.plan?.pins.map(pin => [pin.elementId.toLowerCase(), pin]))
  function changeStatus(command: Parameters<DocumentStore['applyDocumentCommand']>[0]) {
    if (blockedRef.current) return
    try {
      if (!store.applyDocumentCommand(command)) { setError(...editProblem(store.getSnapshot().fileMessage, 'No se pudo cambiar el estado.')); return }
      setError(null)
    } catch (error) { setError(...editProblem(error, 'No se pudo cambiar el estado.')) }
  }
  return <div data-slot="information-module" className={`${styles.base} information-module`}>
    {units.length ? units.map(element => <InformationCard key={element.id} element={element} planPin={planPins.get(element.id.toLowerCase())} currentEntry={entries.get(element.operational.currentEntryId?.toLowerCase() ?? '')} selected={element.id === selectedId} onSelect={onSelect} onStatus={changeStatus} expanded={expandedId === element.id} onToggle={() => setExpandedId(current => current === element.id ? null : element.id)} />) : <p className="module-empty">Sin dotaciones</p>}
  </div>
}

function InformationCard({ element, planPin, currentEntry, selected, onSelect, onStatus, expanded, onToggle }: { element: Extract<DocumentElement, { isUnit: true }>; planPin?: PlanPin; currentEntry?: TimelineEntry; selected: boolean; onSelect: (id: string | null) => void; onStatus: (command: Parameters<DocumentStore['applyDocumentCommand']>[0]) => void; expanded: boolean; onToggle: () => void }) {
  const { blocked, blockedRef } = useViewportInteraction()
  const { hidden, custom: customStatuses } = useSettings().settings.operations
  const status = OPERATIONAL_STATUSES.find(item => item.status === element.operational.status)
  const custom = currentEntry?.type === 'status-change' && currentEntry.nextStatus === 'Personalizada' ? currentEntry : undefined
  const statusName = custom ? custom.customLabel || 'Personalizado' : status?.status ?? 'Sin estado'
  const hasDetails = Boolean(planPin || status || element.information.trim())
  // The same states as the Operativo window: the hidden ones do not show up.
  const states = OPERATIONAL_STATUSES.filter(item => !hidden.includes(item.status))
  const customStates = customStatuses.filter(item => item.visible)
  const currentCustom = custom && customStates.find(item => item.label === custom.customLabel && item.color === custom.customColor)
  function chooseStatus(value: string) {
    const next = states.find(item => item.status === value)
    if (next) { if (next.status !== element.operational.status) onStatus(document => changeElementStatus(document, element.id, next.status, new Date())); return }
    const own = customStates.find(item => item.id === value)
    if (own) onStatus(document => applyCustomStatus(document, element.id, own))
  }
  return <ContextMenu><ContextMenuTrigger asChild disabled={blocked || !(states.length + customStates.length)}><article className="information-card" aria-label={element.name} data-element-id={element.id} data-expanded={expanded} data-selected={selected} data-expandable={hasDetails} onClick={event => {
    if (blockedRef.current || !(event.target instanceof Element) || event.target.closest('button,input,textarea,select,a,[role="button"],[contenteditable="true"]')) return
    onSelect(clickSelection(selected ? element.id : null, element.id, event.detail))
  }}>
    <div className="information-heading">
    <div className={`${pinSummaryStyles.layout} information-summary`}>
      <Button appearance="integrated" className="information-select" aria-label={'Seleccionar ' + element.name} aria-pressed={selected} disabled={blocked} onClick={event => { if (!blockedRef.current) onSelect(clickSelection(selected ? element.id : null, element.id, event.detail)) }}>
        <PinThumbnail visual={element.visual} />
      </Button>
      <strong className={`${pinSummaryStyles.name} information-name`} title={pinListName(element.name) === element.name ? undefined : element.name}>{pinListName(element.name)}</strong>
      <Badge className={`${statusStyles.control} information-status`} aria-label="Estado operativo" title={statusName}>
        {custom ? <OperationalStatusIcon color={custom.customColor ?? 'transparent'} /> : <OperationalStatusIcon icon={status?.icon} />}<span className="information-status-name">{statusName}</span>
      </Badge>
      {hasDetails && <Button className="information-expand" aria-label={(expanded ? 'Contraer ' : 'Expandir ') + element.name} aria-expanded={expanded} aria-controls={'information-details-' + element.id} disabled={blocked} onClick={() => { if (!blockedRef.current) { onSelect(element.id); onToggle() } }}>
        {expanded ? <ListChevronsDownUp aria-hidden="true" /> : <ListChevronsUpDown aria-hidden="true" />}
      </Button>}
    </div>
    </div>
    {hasDetails && <div id={'information-details-' + element.id} className="information-additional" hidden={!expanded} aria-hidden={!expanded} inert={!expanded}>
      <div className="information-details">
        {planPin && <p className="information-coordinates technical-data" aria-label="Coordenadas del Plano operativo">{planPin.latitude.toFixed(6)}, {planPin.longitude.toFixed(6)}</p>}
        {status && <>
          <p className="information-phase">Fase: <span>{status.phase}</span></p>
          <p className="information-description">{status.description}</p>
        </>}
        {element.information && <div className="information-text">{element.information}</div>}
      </div>
    </div>}
  </article></ContextMenuTrigger>
    <ContextMenuContent aria-label={element.name}>
      <ContextMenuSub>
        <ContextMenuSubTrigger>Estados</ContextMenuSubTrigger>
        <ContextMenuSubContent>
          <ContextMenuRadioGroup aria-label="Estado operativo" value={currentCustom?.id ?? status?.status ?? ''} onValueChange={chooseStatus}>
            {states.map(item => <ContextMenuRadioItem key={item.status} value={item.status}><OperationalStatusIcon icon={item.icon} />{item.status}</ContextMenuRadioItem>)}
            {customStates.map(item => <ContextMenuRadioItem key={item.id} value={item.id}><OperationalStatusIcon color={item.color} />{item.label}</ContextMenuRadioItem>)}
          </ContextMenuRadioGroup>
        </ContextMenuSubContent>
      </ContextMenuSub>
    </ContextMenuContent>
  </ContextMenu>
}
