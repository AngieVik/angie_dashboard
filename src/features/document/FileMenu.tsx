import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ClipboardPen, ClipboardList, ClipboardCheck, ClipboardPlus, ClipboardX, RefreshCw, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverTrigger } from '@/components/ui/popover'
import { notify, toast } from '@/components/ui/sonner'
import { useSettings } from '../settings/useSettings'
import { useAppUpdate } from '../update/useAppUpdate'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { listUnsavedWork, unsavedWork } from '@/platform/unsavedWork'
import { noticeHistoryStore } from '../notices/noticeHistoryStore'
import { noticeEnabled, noticeText } from '../notices/noticePreferences'
import type { NoticeId } from '../notices/noticePreferences'
import type { IncidenceInput } from '../notices/noticeHistoryStore'
import { textoNotificacion } from '../notices/notificaciones'
import { NoticeCenterIcon } from '../notices/NoticeCenterIcon'
import { clockNotice, gpxPendingNoticeMessage, localCopyNotice, workFolderNotice } from './documentNoticeMessages'
import type { DesktopViewsController } from '../settings/savedDesktopViews'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { MenubarMenu, MenubarContent, MenubarGroup, MenubarItem, MenubarSeparator, MenubarTrigger } from '@/components/ui/menubar'
import { concurrentSessionText, getDocumentStore, useDocumentStore } from './documentStore'
import type { DocumentStore, DocumentSnapshot } from './documentStore'
import type { Naming } from './FileMenuDialogs'
import type { ReportsNotice } from './ReportsModule'
import type { AlarmProblem } from '../clock/alarmController'
import type { MapNotice } from '../map/MapModule'
import { formatTimelineDate, formatTimelineTime } from '../timeline/timelineCommands'
import { createDashboardFile, listDashboards } from '@/platform/files/workFolder'
import type { DashboardEntry, WorkDirectoryHandle } from '@/platform/files/workFolder'
import { copyDashboardData } from '@/platform/files/dashboardData'
import { listBackups } from '@/platform/files/workFolderBackups'
import { copyResources, referencedResources } from '@/platform/files/dashboardResources'
import type { BackupEntry } from '@/platform/files/workFolderBackups'
import { analyzeDocument } from '@/platform/files/documentWorkerClient'
import { writeTextFile } from '@/platform/files/fileAccess'
import type { DocumentFile, SaveFileHandle } from '@/platform/files/fileHandleTypes'
import { getWorkFolderStore } from '@/storage/workFolderStore'
import type { WorkFolderMessage } from '@/storage/workFolderStore'
import { confirmedOthers, getDashboardSessions } from './dashboardLock'
import type { OtherSession } from './dashboardLock'
import type { SettingsSection } from '../settings/SettingsDialog'
import type { FormatPreferences } from '../settings/formatPreferences'
import { documentNameError } from '../../domain/document/documentName'
import { LazySurface } from '../../app/recovery/LazySurface'
import styles from './FileMenu.module.css'
import controlStyles from '@/layout/controlButton.module.css'

const loadFileMenuDialogs = () => import('./FileMenuDialogs').then(module => ({ default: module.FileMenuDialogs }))
const loadDocumentNoticeDetails = () => import('./DocumentNoticeDetails').then(module => ({ default: module.DocumentNoticeDetails }))
const loadSettingsDialog = () => import('../settings/SettingsDialog').then(module => ({ default: module.SettingsDialog }))

/** En los cuadros de Abrir no hay centro de notificaciones: van juntos el aviso corto y su texto ampliado. */
function folderError(message: WorkFolderMessage) { const { text, detalle } = workFolderNotice(message); return detalle ? `${text} ${detalle}` : text }
/** Fecha de una copia de seguridad con el formato de la app. */
function formatBackupDate(date: Date, formats: FormatPreferences) { return formatTimelineDate(date.toISOString(), formats) }
function saveLabels(snapshot: DocumentSnapshot, formats: FormatPreferences) {
  const local = snapshot.storageConflict ? 'Copia local: modificada en otra pestaña' : snapshot.autosaveSaving ? 'Copia local: guardando…' : snapshot.autosaveUnavailable ? 'Copia local: no disponible' :
    snapshot.localSavedAt ? 'Copia local: guardada ' + formatTimelineTime(snapshot.localSavedAt, formats) : 'Copia local: pendiente de guardar'
  const file = snapshot.fileBusy ? 'Procesando archivo…' : snapshot.fileDirty ? 'Archivo: cambios sin guardar' :
    snapshot.fileSavedAt ? 'Archivo: guardado ' + formatTimelineTime(snapshot.fileSavedAt, formats) : snapshot.fileName ? 'Archivo: abierto sin cambios' : 'Archivo: sin guardar'
  const download = snapshot.downloadStartedAt ? 'Descarga iniciada ' + formatTimelineTime(snapshot.downloadStartedAt, formats) : null
  return { local, file, download }
}
export function FileMenu({ store = getDocumentStore(), desktopViews }: { store?: DocumentStore; desktopViews?: DesktopViewsController }) {
  const snapshot = useDocumentStore(store)
  const { active, ready, fileBusy, document } = snapshot
  const { settings } = useSettings()
  const labels = saveLabels(snapshot, settings.formats)
  const appUpdate = useAppUpdate(store, settings.formats)
  const [workDialog, confirmWork] = useConfirmDialog()
  const trigger = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null), nameInput = useRef<HTMLInputElement>(null)
  const [naming, setNaming] = useState<Naming | null>(null)
  const [name, setName] = useState('')
  const [namingBusy, setNamingBusy] = useState(false)
  const namingSubmission = useRef(false)
  const [closing, setClosing] = useState(false)
  const [configuration, setConfiguration] = useState<SettingsSection | null>(null)
  const [pending, setPending] = useState<(() => Promise<unknown>) | null>(null)
  const [dashboards, setDashboards] = useState<{ items: DashboardEntry[] | null; error: string | null } | null>(null)
  const [inUse, setInUse] = useState<{ entry: DashboardEntry; other: OtherSession } | null>(null)
  const [backups, setBackups] = useState<{ root: WorkDirectoryHandle | null; items: BackupEntry[] | null; error: string | null } | null>(null)
  const [dialogError, setDialogError] = useValidationNotice(null, 0, null)
  // Un UIBoard nuevo puede quedar sin nombre: se llamará dashboard_N.
  const nameError = naming === 'new' && !name.trim() ? null : documentNameError(name)

  useEffect(() => {
    const save = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (active && !fileBusy && !naming && !pending && !configuration && !closing && !dashboards && !inUse && !backups) {
          void store.saveDocument()
        }
      }
    }
    window.addEventListener('keydown', save)
    return () => window.removeEventListener('keydown', save)
  }, [active, fileBusy, naming, pending, configuration, closing, dashboards, inUse, backups, store])

  function closeConfiguration() {
    setConfiguration(null)
  }
  function cancelFileDialogs() {
    setNaming(null); setPending(null); setClosing(false); setDashboards(null); setInUse(null); setBackups(null); setDialogError(null)
  }
  async function transition(action: () => Promise<unknown>, onPending?: () => void, discardWork = false) {
    setDialogError(null)
    const lost = unsavedWork()
    if (lost.length && !discardWork) {
      onPending?.()
      confirmWork('workLost', () => { void transition(action, undefined, true) }, { perdido: listUnsavedWork(lost) })
      return
    }
    const current = store.getSnapshot()
    if (current.active && current.fileDirty) {
      onPending?.()
      setPending(() => action)
    }
    else await action()
  }
  function showNaming(mode: Naming) {
    setName(mode === 'rename' ? document.document.title : '')
    setDialogError(null); setNaming(mode)
  }
  async function acceptName() {
    if (!naming || namingSubmission.current || store.getSnapshot().fileBusy) return
    if (nameError) { setDialogError(nameError); return }
    const mode = naming, requested = name
    namingSubmission.current = true
    setNamingBusy(true)
    const action = async () => {
      const success = mode === 'rename' ? await store.setTitle(requested) : await store.newDocument(requested)
      if (success) setNaming(null)
      else {
        setNaming(mode)
        setDialogError(store.getSnapshot().fileMessage ?? textoNotificacion(mode === 'rename' ? 'documentRenameFailed' : 'documentCreateFailed'))
      }
    }
    try {
      if (mode === 'new') await transition(action, () => setNaming(null))
      else await action()
    } finally { namingSubmission.current = false; setNamingBusy(false) }
  }
  /** Con carpeta de trabajo: lista de sus dashboards. Sin soporte de carpetas: selector de archivo como siempre. */
  async function selectFile() {
    store.cancelDocumentRead()
    const folders = getWorkFolderStore()
    if (!folders.supported()) { await pickLooseFile(); return }
    const root = await folders.ensure()
    if (!root) {
      const notice = folders.getSnapshot().message
      if (notice?.alert) setDashboards({ items: [], error: folderError(notice) })
      return
    }
    setDashboards({ items: null, error: null })
    try {
      const items = await listDashboards(root)
      setDashboards(current => current && { items, error: null })
    } catch { setDashboards(current => current && { items: [], error: 'No se pudo leer la lista de UIBoard.' }) }
  }
  async function openDashboard(entry: DashboardEntry, force = false) {
    setDashboards(null); setInUse(null)
    // Aviso de «en uso» (C3): otra ventana lo tiene abierto; se puede abrir igualmente. Una «Sin respuesta» no avisa: si vuelve, se sabrá.
    const [other] = force ? [] : confirmedOthers(await getDashboardSessions().inspect(entry.file))
    if (other) { setInUse({ entry, other }); return }
    try {
      const file = await entry.file.getFile()
      await transition(() => store.loadDocument(file, entry.file))
    } catch { setDashboards({ items: [], error: `No se pudo abrir «${entry.folder}».` }) }
  }
  /** C4: lista de copias de seguridad de la carpeta de trabajo. */
  async function selectBackup() {
    store.cancelDocumentRead()
    const folders = getWorkFolderStore()
    const root = await folders.ensure()
    if (!root) {
      const notice = folders.getSnapshot().message
      if (notice?.alert) setBackups({ root: null, items: [], error: folderError(notice) })
      return
    }
    setBackups({ root, items: null, error: null })
    try {
      const items = await listBackups(root)
      setBackups(current => current && { root, items, error: null })
    } catch { setBackups(current => current && { root, items: [], error: 'No se pudo leer la lista de copias de seguridad.' }) }
  }
  /** Una copia se abre como dashboard nuevo (<nombre>_recuperado): nunca sustituye al original. */
  async function openBackup(entry: BackupEntry, root: WorkDirectoryHandle) {
    setBackups(null)
    await transition(async () => {
      try {
        // Tamaño y contenido, antes de crear nada: una copia que no se puede abrir no deja un UIBoard a medias.
        const source = await entry.file.getFile(), { document: copy } = await analyzeDocument(source), text = await source.text()
        const { name, file } = await createDashboardFile(root, `${entry.dashboard}_recuperado`)
        const handle = file as unknown as SaveFileHandle
        await writeTextFile(handle, text)
        // Sus imágenes, tracks, agenda y temporizadores vienen del dashboard original, si sigue en la carpeta.
        try {
          const dashboards = await root.getDirectoryHandle('dashboards')
          await copyResources(await dashboards.getDirectoryHandle(entry.dashboard), await dashboards.getDirectoryHandle(name), referencedResources(copy))
          await copyDashboardData(await dashboards.getDirectoryHandle(entry.dashboard), await dashboards.getDirectoryHandle(name))
        } catch { /* Lo que falte se verá como «no disponible». */ }
        const opened = await store.loadDocument(await file.getFile() as DocumentFile, handle)
        if (opened) notify('backupRestored', { nombre: `«${entry.dashboard}»`, fecha: formatBackupDate(entry.date, settings.formats),
          destino: `«${name}»`, hora: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) })
        return opened
      } catch { notify('backupError', { detalle: `No se pudo recuperar la copia de «${entry.dashboard}».` }); return false }
    })
  }
  async function pickLooseFile() {
    if (!store.hasOpenPicker()) { input.current?.click(); return }
    const selected = await store.pickDocument()
    if (selected) await transition(() => store.loadDocument(selected.file, selected.handle))
  }

  return <>
    <MenubarMenu>
      <MenubarTrigger asChild><Button ref={trigger} aria-busy={snapshot.documentReading}>Archivo</Button></MenubarTrigger>
      <MenubarContent align="start" onCloseAutoFocus={event => { if (naming || configuration || pending || closing || dashboards || inUse || backups) event.preventDefault() }}>
        <MenubarGroup>
          <MenubarItem disabled={!ready || fileBusy} onSelect={() => showNaming('new')} icon={<ClipboardPen aria-hidden="true" />}>Nuevo UIBoard</MenubarItem>
          <MenubarItem disabled={!ready || fileBusy} onSelect={() => { void selectFile() }} icon={<ClipboardList aria-hidden="true" />}>Abrir UIBoard</MenubarItem>
          <MenubarItem disabled={!ready || fileBusy || !getWorkFolderStore().supported()} onSelect={() => { void selectBackup() }} icon={<ClipboardList aria-hidden="true" />}>Abrir copia de seguridad</MenubarItem>
          {snapshot.documentReading && <>
            <div role="status" className={styles.saveDetails}>Abriendo UIBoard…</div>
            <MenubarItem onSelect={() => store.cancelDocumentRead()} icon={<ClipboardX aria-hidden="true" />}>Cancelar apertura</MenubarItem>
          </>}
          <MenubarItem disabled={!active || fileBusy} onSelect={() => { void store.saveDocument() }} icon={<ClipboardCheck aria-hidden="true" />}>Guardar</MenubarItem>
          <MenubarItem disabled={!active || fileBusy} onSelect={() => { void store.saveAs() }} icon={<ClipboardPlus aria-hidden="true" />}>Guardar como</MenubarItem>
          <MenubarItem disabled={!active || fileBusy} onSelect={() => showNaming('rename')} icon={<ClipboardPen aria-hidden="true" />}>Cambiar nombre</MenubarItem>
          <MenubarItem disabled={!active || fileBusy} onSelect={() => setClosing(true)} icon={<ClipboardX aria-hidden="true" />}>Cerrar UIBoard</MenubarItem>
          <MenubarSeparator />
          <MenubarItem disabled={fileBusy} onSelect={() => setConfiguration('general')} icon={<Settings aria-hidden="true" />}>Configuración</MenubarItem>
          <MenubarItem onSelect={() => { void appUpdate.update() }} icon={<RefreshCw aria-hidden="true" />}>Actualizar</MenubarItem>
          {active && <><MenubarSeparator /><div role="status" className={styles.saveDetails}><span>{labels.local}</span><span>{labels.file}</span>{snapshot.fileName && <strong>{snapshot.fileName.replace(/(?:\.uiboard)?\.json$/i, '')}</strong>}{labels.download && <span>{labels.download}</span>}</div></>}
          <MenubarSeparator />
          <div className={styles.saveDetails}>Versión {appUpdate.version}</div>
        </MenubarGroup>
      </MenubarContent>
    </MenubarMenu>
    {appUpdate.dialog}
    {workDialog}
    {configuration && <LazySurface load={loadSettingsDialog} name="Configuración" onClose={closeConfiguration} onCloseFocus={() => trigger.current?.focus()}
      componentProps={{ initialSection: configuration, onClose: closeConfiguration, onCloseFocus: () => trigger.current?.focus(), desktopViews }} />}
    {(naming || pending || closing || dashboards || inUse || backups) && <LazySurface load={loadFileMenuDialogs} name="Archivo" onClose={cancelFileDialogs} onCloseFocus={() => trigger.current?.focus()}
      componentProps={{ snapshot, nameInput,
      naming: naming ? { mode: naming, value: name, busy: namingBusy, nameError, error: dialogError,
        onChange: value => { setName(value); setDialogError(null) }, onSubmit: () => { void acceptName() },
        onClose: () => { if (!store.getSnapshot().fileBusy && !namingSubmission.current) setNaming(null) } } : null,
      pending: pending ? { title: document.document.title, onClose: () => { if (!store.getSnapshot().fileBusy) setPending(null) },
        onSave: () => { void store.saveDocument().then(async saved => {
          if (saved && pending && !store.getSnapshot().fileDirty) { const action = pending; setPending(null); await action() }
          else setDialogError(saved ? 'Hay nuevos cambios pendientes. Guarda de nuevo antes de continuar.' : store.getSnapshot().fileMessage)
        }) }, onContinue: () => { const action = pending; setPending(null); void action() } } : null,
      dashboards: dashboards ? { error: dashboards.error, onClose: () => setDashboards(null),
        items: dashboards.items?.map(entry => ({ key: entry.folder, title: entry.title ?? entry.folder,
          detail: (entry.title && entry.title !== entry.folder ? entry.folder + ' · ' : '') + formatTimelineDate(new Date(entry.modified).toISOString(), settings.formats),
          onOpen: () => { void openDashboard(entry) } })) ?? null,
        onOther: () => { setDashboards(null); void pickLooseFile() } } : null,
      backups: backups ? { error: backups.error, onClose: () => setBackups(null),
        items: backups.items?.map(entry => ({ key: entry.dashboard + '/' + entry.name, title: entry.dashboard,
          detail: formatBackupDate(entry.date, settings.formats),
          onOpen: () => { if (backups.root) void openBackup(entry, backups.root) } })) ?? null } : null,
      inUse: inUse ? { text: concurrentSessionText(inUse.entry.title ?? inUse.entry.folder, inUse.other), onClose: () => setInUse(null),
        onConfirm: () => { void openDashboard(inUse.entry, true) } } : null,
      closing: closing ? { title: document.document.title, onClose: () => setClosing(false),
        onConfirm: () => { setClosing(false); void transition(() => store.closeDocument()) } } : null,
      onCloseFocus: () => trigger.current?.focus() }} />}
    <input ref={input} type="file" accept=".json,application/json" aria-label="Abrir archivo JSON" hidden onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ''
      if (file) void transition(() => store.loadDocument(file))
    }} />
  </>
}

export interface DocumentNoticesProps {
  store?: DocumentStore
  reports?: ReportsNotice | null
  maps?: Partial<Record<'map' | 'plan', MapNotice>>
  board?: { message: string; detail?: string; busy: boolean; onChoose: () => void } | null
  clock?: { storage: boolean; audio: AlarmProblem | null; onActivate: () => void } | null
}

export function DocumentNotices({ store = getDocumentStore(), reports = null, maps = {}, board = null, clock = null }: DocumentNoticesProps) {
  const snapshot = useDocumentStore(store)
  const { settings } = useSettings()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const fileMessage = snapshot.fileMessage
  const localNotice = localCopyNotice(snapshot)
  const fileProblem = Boolean(fileMessage && !['Guardado', 'Descarga iniciada'].includes(fileMessage))
  // El aviso emergente dice el motivo real; un motivo nuevo vuelve a avisar.
  const issueKey = JSON.stringify([localNotice ? 'local:' + localNotice.text : null,
    fileProblem ? 'file:' + fileMessage : null].filter(Boolean))
  const notified = useRef(new Set<string>())
  const mapEntries = Object.entries(maps) as ['map' | 'plan', MapNotice][]
  const visibleStatus = {
    localProblem: localNotice !== null && noticeEnabled(settings.notices, 'centerLocal', 'warning', localNotice.text),
    fileProblem: fileProblem && noticeEnabled(settings.notices, 'centerFile', 'warning', fileMessage ?? ''),
  }
  const visibleReports = reports && noticeEnabled(settings.notices, 'centerReports', 'warning', reports.message) ? reports : null
  const visibleBoard = board && noticeEnabled(settings.notices, 'centerBoard', 'warning', board.message) ? board : null
  const visibleAudio = clock?.audio && noticeEnabled(settings.notices, 'centerClock', 'warning', clockNotice(clock.audio).text) ? clock.audio : null
  const visibleTimerStorage = Boolean(clock?.storage && noticeEnabled(settings.notices, 'centerClock', 'warning', clockNotice('timerStorageUnavailable').text))
  const visibleClock = clock && (visibleAudio || visibleTimerStorage) ? { ...clock, audio: visibleAudio, storage: visibleTimerStorage } : null
  const visibleMaps = Object.fromEntries(mapEntries.flatMap(([id, notice]) => {
    const noticeId = id === 'map' ? 'centerMap' : 'centerPlan'
    const cartography = notice.cartography.filter(message => noticeEnabled(settings.notices, noticeId, 'warning', message))
    const errors = notice.errors.filter(message => noticeEnabled(settings.notices, noticeId, 'warning', message))
    const missing = notice.missing.filter(file => noticeEnabled(settings.notices, noticeId, 'warning', gpxPendingNoticeMessage(file.name)))
    return cartography.length || errors.length || missing.length ? [[id, { ...notice, cartography, errors, missing }] as const] : []
  }))
  const hasNotices = Boolean(visibleStatus.localProblem || visibleStatus.fileProblem || visibleReports || Object.keys(visibleMaps).length || visibleBoard || visibleClock)
  const center = useSyncExternalStore(noticeHistoryStore.subscribe, noticeHistoryStore.getSnapshot)
  const unread = center.notifications.some(entry => entry.state === 'unread')
  // Angie (17-12): sin «Menú de avisos»; la sirena se ve siempre.
  // El centro anota todas las incidencias (también las ocultas en Configuración); el icono y «Incidencias activas» solo las visibles.
  const incidence = (key: string, title: string, notice: NoticeId, original: string, detail?: string): IncidenceInput =>
    ({ key, title, notice, original, message: noticeText(settings.notices, notice, original), ...(detail && detail !== original ? { detail } : {}) })
  const clockIncidence = (key: string, id: Parameters<typeof clockNotice>[0]) => { const { text, detalle } = clockNotice(id); return incidence(key, 'Reloj', 'centerClock', text, detalle) }
  const incidenceKey = JSON.stringify([
    ...(localNotice ? [incidence('local', 'Copia local', 'centerLocal', localNotice.text, localNotice.detalle)] : []),
    ...(fileProblem ? [incidence('file', 'Archivo', 'centerFile', fileMessage ?? '', snapshot.fileDetail ?? undefined)] : []),
    ...(reports ? [incidence('reports', 'Informes', 'centerReports', reports.message, reports.detail)] : []),
    ...(board ? [incidence('board', 'Pizarra · Imagen de fondo', 'centerBoard', board.message, board.detail)] : []),
    ...(clock?.audio ? [clockIncidence('audio', clock.audio)] : []),
    ...(clock?.storage ? [clockIncidence('timers', 'timerStorageUnavailable')] : []),
    ...mapEntries.flatMap(([source, notice]) => [...notice.cartography, ...notice.errors, ...notice.missing.map(file => gpxPendingNoticeMessage(file.name))]
      .map((message, index) => incidence(`${source}:${index}`, source === 'map' ? 'Mapa' : 'Plano operativo', source === 'map' ? 'centerMap' : 'centerPlan', message))),
  ])
  useEffect(() => { noticeHistoryStore.syncIncidences(JSON.parse(incidenceKey) as IncidenceInput[]) }, [incidenceKey])
  useEffect(() => {
    const current = JSON.parse(issueKey) as string[]
    const added = current.find(key => !notified.current.has(key))
    notified.current = new Set(current)
    if (added) notify(added.startsWith('local:') ? 'documentLocal' : 'documentOperation', { detalle: added.slice(added.indexOf(':') + 1) }, { id: 'document-notice', record: false })
  }, [issueKey])
  useEffect(() => () => { toast.dismiss('document-notice') }, [])
  const label = 'Notificaciones' + (unread ? ', sin leer' : '') + (hasNotices ? ', incidencias activas' : '')
  return <div className={styles.noticeSlot}>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button ref={trigger} className={controlStyles.base} aria-label={label} title="Notificaciones">
        <NoticeCenterIcon unread={unread} active={hasNotices} />
      </Button></PopoverTrigger>
      {open && <LazySurface load={loadDocumentNoticeDetails} name="Notificaciones" presentation="popover" onClose={() => setOpen(false)}
        componentProps={{ store, snapshot, reports: visibleReports, maps: visibleMaps, board: visibleBoard, clock: visibleClock, status: visibleStatus, hasNotices, onClose: () => setOpen(false) }} />}
    </Popover>
  </div>
}
