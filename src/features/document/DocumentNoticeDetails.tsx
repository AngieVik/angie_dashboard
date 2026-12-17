import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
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
import { noticeEnabled, noticeText } from '../notices/noticePreferences'
import { noticeHistoryStore } from '../notices/noticeHistoryStore'
import { IncidenceSince, NoticeItemList, NotificationItem } from '../notices/NoticeItems'
import { noticeClock } from '../notices/noticeClock'
import { gpxPendingNoticeMessage, localStorageNoticeMessages, timerStorageNoticeMessage } from './documentNoticeMessages'
import { createBrowserFilePlatform } from '../../platform/files/fileAccess'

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

function TimerStorageActions({ clock }: { clock: NonNullable<DocumentNoticesProps['clock']> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const pending = useRef(false)
  async function run(operation: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true); setFeedback(null)
    try { await operation() }
    catch (error) { setFeedback(error instanceof Error ? error.message : 'No se pudo completar la recuperación de temporizadores.') }
    finally { pending.current = false; setBusy(false) }
  }
  return <>
    <div className={styles.noticeActions}>
      <Button disabled={busy} onClick={clock.onRetry}>{clock.storage === 'conflict' ? 'Recargar temporizadores' : 'Reintentar'}</Button>
      {clock.storage === 'corrupt' && <>
        <Button disabled={busy} onClick={() => { void run(async () => {
          const text = await clock.onRescue()
          createBrowserFilePlatform().download(text, 'temporizadores-rescate.json')
          setFeedback('Descarga del registro iniciada. Comprueba el archivo recibido.')
        }) }}>Descargar registro</Button>
        <Button disabled={busy || confirming} onClick={() => { setFeedback(null); setConfirming(true) }}>Restablecer almacén…</Button>
      </>}
    </div>
    {clock.storage === 'corrupt' && confirming && <div>
      <p>¿Rescatar y restablecer los temporizadores? El registro dañado quedará archivado en este dispositivo. Se conservarán los temporizadores de esta sesión.</p>
      <div className={styles.noticeActions}>
        <Button disabled={busy} onClick={() => { void run(async () => {
          if (await clock.onReset()) setConfirming(false)
          else setFeedback('No se pudo restablecer el almacén. Reintenta la carga para comprobar su estado.')
        }) }}>Rescatar y restablecer</Button>
        <Button disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
      </div>
    </div>}
    {feedback && <p role="status">{feedback}</p>}
  </>
}

export function DocumentNoticeDetails({ store, snapshot, status, reports, maps, board, clock: clockNotice, hasNotices, onClose }: DocumentNoticeDetailsProps) {
  const { settings } = useSettings()
  const preferences = settings.notices, formats = settings.formats
  const { localProblem, fileProblem } = status
  const fileMessage = snapshot.fileMessage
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
        {localProblem && <NoticeCard icon={HardDrive} since={since('local')} title={snapshot.storageConflict ? 'Cambios en otra pestaña' : 'Recuperación del dispositivo no disponible'}>
          {localStorageNoticeMessages(snapshot).filter(message => noticeEnabled(preferences, 'centerLocal', 'warning', message))
            .map(message => <p key={message}>{noticeText(preferences, 'centerLocal', message)}</p>)}
          <div className={styles.noticeActions}>
            {!snapshot.storageConflict && <Button disabled={snapshot.fileBusy || snapshot.autosaveSaving} onClick={() => { void store.retryAutosave() }}>Reintentar recuperación local</Button>}
            {snapshot.active && <Button disabled={snapshot.fileBusy} onClick={() => { void store.saveAs() }}><ClipboardPlus aria-hidden="true" />Guardar como…</Button>}
          </div>
        </NoticeCard>}
        {fileProblem && <NoticeCard icon={FileText} since={since('file')} title="Archivo"><p>{noticeText(preferences, 'centerFile', snapshot.fileDetail ?? fileMessage ?? '')}</p></NoticeCard>}
        {clockNotice && <NoticeCard icon={Clock} since={since('audio', 'timers')} title="Reloj">
          {clockNotice.audio && <section>
            <p>{noticeText(preferences, 'centerClock', clockNotice.audio)}</p>
            {clockNotice.audio === 'Sonido bloqueado' && <div className={styles.noticeActions}><Button onClick={clockNotice.onActivate}>Activar sonido</Button></div>}
          </section>}
          {clockNotice.storage && <section>
            <p>{noticeText(preferences, 'centerClock', timerStorageNoticeMessage(clockNotice.storage))}</p>
            <TimerStorageActions clock={clockNotice} />
          </section>}
        </NoticeCard>}
        {board && <NoticeCard icon={Image} since={since('board')} title="Pizarra · Imagen de fondo">
          <p>{noticeText(preferences, 'centerBoard', board.message)}</p>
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
          <div className={styles.noticeActions}><Button disabled={reports.busy || snapshot.replacing} onClick={() => { void reports.onRetry() }}>Reintentar</Button></div>
        </NoticeCard>}
        </CenterSection>
      </div>
    </PopoverContent>
  )
}
