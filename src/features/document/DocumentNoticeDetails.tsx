import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { ClipboardPlus, Clock, FileText, HardDrive, Image, Map, Siren, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PopoverContent } from '@/components/ui/popover'
import type { DocumentSnapshot, DocumentStore } from './documentStore'
import type { MapNotice } from '../map/MapModule'
import type { DocumentNoticesProps } from './FileMenu'
import styles from './FileMenu.module.css'
import { useSettings } from '../settings/useSettings'
import { noticeText } from '../notices/noticePreferences'
import { noticeHistoryStore } from '../notices/noticeHistoryStore'
import { IncidenceSince, NoticeItemList, NotificationItem } from '../notices/NoticeItems'
import { noticeClock } from '../notices/noticeClock'
import { clockNotice as clockDefinition, gpxPendingNoticeMessage, localCopyNotice } from './documentNoticeMessages'

interface DocumentNoticeDetailsProps extends Required<DocumentNoticesProps> {
  store: DocumentStore
  snapshot: DocumentSnapshot
  status: { localProblem: boolean; fileProblem: boolean }
  hasNotices: boolean
  onClose: () => void
}

function NoticeCard({ title, icon: Icon, since, children }: { title: string; icon: LucideIcon; since?: string | null; children: ReactNode }) {
  return <section className={styles.noticeCard}>
    <h3><Icon aria-hidden="true" /><span>{title}</span></h3>
    {since && <IncidenceSince time={since} />}
    {children}
  </section>
}

function CenterSection({ title, count, action, children }: { title: string; count: number; action?: ReactNode; children: ReactNode }) {
  return <section className={styles.centerSection} aria-label={title}>
    <header className={styles.centerSectionHeader}>
      <h3><span>{title}</span><span className={styles.noticeCount}>{count}</span></h3>
      {action}
    </header>
    {children}
  </section>
}

export function DocumentNoticeDetails({ store, snapshot, status, reports, maps, board, clock: clockNotice, hasNotices, onClose }: DocumentNoticeDetailsProps) {
  const { settings } = useSettings()
  const preferences = settings.notices, formats = settings.formats
  const { localProblem, fileProblem } = status
  const fileMessage = snapshot.fileMessage, localNotice = localCopyNotice(snapshot)
  const mapEntries = Object.entries(maps) as ['map' | 'plan', MapNotice][]
  const center = useSyncExternalStore(noticeHistoryStore.subscribe, noticeHistoryStore.getSnapshot)
  // Lo no leído al abrir, y lo que llega con el centro abierto, se marca como nuevo hasta cerrarlo.
  const [openedAt] = useState(() => Date.now())
  const [fresh] = useState(() => new Set(noticeHistoryStore.getSnapshot().notifications.filter(entry => entry.state === 'unread').map(entry => entry.id)))
  useEffect(() => { noticeHistoryStore.markAllRead() }, [center])
  const recent = center.notifications.filter(entry => entry.state !== 'dismissed')
  const since = (...keys: string[]) => {
    const starts = center.incidences.filter(entry => entry.resolvedAt === null && keys.some(key => entry.key === key || entry.key.startsWith(key + ':'))).map(entry => entry.startedAt)
    return starts.length ? noticeClock(Math.min(...starts), formats) : null
  }
  const clockText = (id: Parameters<typeof clockDefinition>[0]) => {
    const { text, detalle } = clockDefinition(id)
    return <><p>{noticeText(preferences, 'centerClock', text)}</p>{detalle && <p>{detalle}</p>}</>
  }
  const activeCount = [localProblem, fileProblem, clockNotice, board, reports].filter(Boolean).length + mapEntries.length
  return (
    <PopoverContent align="end" aria-label="Centro de notificaciones" className={styles.noticePanel}>
      <header className={styles.noticeHeader}>
        <Siren aria-hidden="true" /><h2>Notificaciones</h2>
        <Button aria-label="Cerrar notificaciones" onClick={onClose}><X aria-hidden="true" /></Button>
      </header>
      <div className={styles.noticeList}>
        <CenterSection title="Recientes" count={recent.length}
          action={<Button className={styles.centerAction} disabled={recent.length === 0} onClick={() => noticeHistoryStore.dismissAll()}>Descartar todas</Button>}>
          {recent.length === 0 ? <p className={styles.centerEmpty}>No hay notificaciones recientes.</p> : <NoticeItemList>
            {recent.map(entry => <NotificationItem key={entry.id} entry={entry} formats={formats} fresh={fresh.has(entry.id) || entry.at >= openedAt}
              onDismiss={() => noticeHistoryStore.dismiss(entry.id)} />)}
          </NoticeItemList>}
        </CenterSection>
        <CenterSection title="Incidencias activas" count={activeCount}>
        {!hasNotices && <p className={styles.centerEmpty}>No hay incidencias activas.</p>}
        {localProblem && localNotice && <NoticeCard icon={HardDrive} since={since('local')} title={snapshot.storageConflict ? 'Copia local modificada en otra pestaña' : 'Copia local no disponible'}>
          <p>{noticeText(preferences, 'centerLocal', localNotice.detalle)}</p>
          <div className={styles.noticeActions}>
            {!snapshot.storageConflict && <Button disabled={snapshot.fileBusy || snapshot.autosaveSaving} onClick={() => { void store.retryAutosave() }}>Reintentar copia local</Button>}
            {snapshot.active && <Button disabled={snapshot.fileBusy} onClick={() => { void store.saveAs() }}><ClipboardPlus aria-hidden="true" />Guardar como…</Button>}
          </div>
        </NoticeCard>}
        {fileProblem && <NoticeCard icon={FileText} since={since('file')} title="Archivo"><p>{noticeText(preferences, 'centerFile', snapshot.fileDetail ?? fileMessage ?? '')}</p></NoticeCard>}
        {clockNotice && <NoticeCard icon={Clock} since={since('audio', 'timers')} title="Reloj">
          {clockNotice.audio && <section>
            {clockText(clockNotice.audio)}
            {clockNotice.audio === 'timerAudioBlocked' && <div className={styles.noticeActions}><Button onClick={clockNotice.onActivate}>Activar sonido</Button></div>}
          </section>}
          {clockNotice.storage && <section>
            {clockText('timerStorageUnavailable')}
          </section>}
        </NoticeCard>}
        {board && <NoticeCard icon={Image} since={since('board')} title="Pizarra · Imagen de fondo">
          <p>{noticeText(preferences, 'centerBoard', board.message)}</p>
          {board.detail && <p>{board.detail}</p>}
          <div className={styles.noticeActions}><Button disabled={board.busy || snapshot.replacing} onClick={() => { board.onChoose() }}>Elegir imagen de fondo</Button></div>
        </NoticeCard>}
        {mapEntries.map(([source, notice]) => <NoticeCard key={source} icon={Map} since={since(source)} title={source === 'map' ? 'Mapa' : 'Plano operativo'}>
          {notice.cartography.map(message => <p key={message}>{noticeText(preferences, source === 'map' ? 'centerMap' : 'centerPlan', message)}</p>)}
          {notice.errors.map((message, index) => <p key={index}>{noticeText(preferences, source === 'map' ? 'centerMap' : 'centerPlan', message)}</p>)}
          {notice.errors.length > 0 && <div className={styles.noticeActions}><Button disabled={notice.busy || snapshot.replacing} onClick={() => { notice.onChoose() }}>Seleccionar GPX</Button></div>}
          {notice.missing.map(file => <section key={file.id}>
            <p>{noticeText(preferences, source === 'map' ? 'centerMap' : 'centerPlan', gpxPendingNoticeMessage(file.name))}</p>
            <div className={styles.noticeActions}><Button disabled={notice.busy || snapshot.replacing} onClick={() => { notice.onChoose(file.id) }}>Seleccionar GPX</Button></div>
          </section>)}
          {notice.missing.length > 0 && <div className={styles.noticeActions}><Button disabled={notice.busy || snapshot.replacing} onClick={() => { onClose(); notice.onOpenGpx() }}>Ver GPX</Button></div>}
        </NoticeCard>)}
        {reports && <NoticeCard icon={FileText} since={since('reports')} title="Informes">
          <p>{noticeText(preferences, 'centerReports', reports.message)}</p>
          <p>{reports.detail}</p>
          <div className={styles.noticeActions}><Button disabled={reports.busy || snapshot.replacing} onClick={() => { void reports.onRetry() }}>Reintentar</Button></div>
        </NoticeCard>}
        </CenterSection>
      </div>
    </PopoverContent>
  )
}
