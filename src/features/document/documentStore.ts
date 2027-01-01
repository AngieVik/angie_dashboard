import { useSyncExternalStore } from 'react'
import { createEmptyDocument } from '../../domain/document/defaultDocument'
import { documentNameError } from '../../domain/document/documentName'
import { numberDrawings } from '../../domain/document/drawingNumbers'
import { latestDocumentTime } from '../../domain/document/documentTime'
import { captureUIBoard, openUIBoard, sameUIBoardContent } from '../../domain/document/uiBoardData'
import { serializeDocument } from '../../domain/document/serializeDocument'
import { checkDocumentBudget, checkFileBytes } from '../../domain/input/inputBudgets'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import type { AngieDocument, DocumentModuleId, MapGpxReference, UIBoardData } from '../../domain/document/types'
import { FileChangedError, createBrowserFilePlatform, isFileCancellation, loadVisibleDocument, suggestFilename, textFingerprint, writeTextFile } from '../../platform/files/fileAccess'
import type { FilePlatform } from '../../platform/files/fileAccess'
import type { DocumentFile, SaveFileHandle } from '../../platform/files/fileHandleTypes'
import { RecoveryConflictError, UIBoardRecoveryRepository } from '../../storage/uiBoardRecovery'
import type { RecoverySnapshot, UIBoardRecovery } from '../../storage/uiBoardRecovery'
import { gpxResource, releaseGpxOriginals, releaseRemovedGpx, retainGpx, setGpxCopied } from '../../storage/gpxResources'
import { resetNavigation } from '../../layout/navigationStorage'
import { resetMapViews } from '../map/mapNavigation'
import { releaseImages, releaseRemovedImages, setImageLoader } from '../../storage/imageResources'
import { renameDocument } from './documentEdits'
import type { createDocumentReport } from './documentReport'
import type { ReportSelection } from './reportSections'
import { DEFAULT_REPORT_PAGE } from './reportPageOptions'
import type { ReportPageOptions } from './reportPageOptions'
import type { TimerRecord } from '../clock/timerTypes'
import { measureWork } from '../../platform/workMetrics'
import { unsavedWork } from '../../platform/unsavedWork'
import type { DashboardDataTarget } from './dashboardDataSync'
import { createDashboardFile, DASHBOARDS_FOLDER, dashboardFolderOf, nextDefaultDashboardName } from '../../platform/files/workFolder'
import type { WorkDirectoryHandle } from '../../platform/files/workFolder'
import { getWorkFolderStore } from '../../storage/workFolderStore'
import type { WorkFolderStore } from '../../storage/workFolderStore'
import { PendingOriginalsRepository } from '../../storage/pendingOriginals'
import type { PendingOriginals } from '../../storage/pendingOriginals'
import { createDocumentOriginals } from './documentOriginals'
import { confirmedOthers, getDashboardSessions } from './dashboardLock'
import type { DashboardSessions, OtherSession } from './dashboardLock'
import { sessionLabel } from '../../platform/files/workFolder'
import { backupBeforeSave } from '../../platform/files/workFolderBackups'
import { notify } from '@/components/ui/sonner'
import { appReason, NOTIFICACIONES, textoNotificacion } from '../notices/notificaciones'
import { workFolderNotice } from './documentNoticeMessages'
import type { WorkFileHandle } from '../../platform/files/workFolder'

export interface DocumentSnapshot {
  document: AngieDocument
  documentGeneration: number
  active: boolean
  ready: boolean
  openModules: DocumentModuleId[]
  autosaveUnavailable: boolean
  /** Problema de la copia local (la que guarda el navegador), por su entrada del catálogo. */
  localProblem: 'localConflict' | 'localNotUpdated' | 'localUnreadable' | null
  autosaveSaving: boolean
  localSavedAt: string | null
  storageConflict: boolean
  replacing: boolean
  fileBusy: boolean
  documentReading: boolean
  fileDirty: boolean
  fileSavedAt: string | null
  downloadStartedAt: string | null
  fileMessage: string | null
  /** Texto ampliado del aviso de archivo, para el panel de incidencias; `fileMessage` es el aviso corto. */
  fileDetail: string | null
  fileName: string | null
}
/** What reloading the page would lose of the open UIBoard. */
export type ReloadLoss = 'busy' | 'board' | 'note' | 'resources'
interface GeneratedReport { report: ReturnType<typeof createDocumentReport> }
interface StoreContext { platform: FilePlatform; now?: () => Date; pending: PendingOriginals; workFolder?: Pick<WorkFolderStore, 'supported' | 'ensure' | 'pickAndAdopt' | 'check' | 'getSnapshot' | 'readyFolder' | 'refresh' | 'subscribe'>; sessions?: Pick<DashboardSessions, 'open' | 'close' | 'onChange' | 'whoSaved' | 'saved'> }

const RECOVERY_DELAY_MS = 1000
const RECOVERY_MAX_WAIT_MS = 5000
/** Espera máxima al comparar la copia local con su archivo al arrancar. */
const FILE_CHECK_MS = 5000
const RELOAD_BUSY_WAIT_MS = 10_000
/** Lo que Guardar y cerrar esperan a que se copien las imágenes y los tracks. */
const ORIGINALS_WAIT_MS = 10_000

const sameImages = (a: AngieDocument, b: AngieDocument) => a.board.images === b.board.images && a.plan?.images === b.plan?.images
  && a.board.backgroundImage === b.board.backgroundImage
function imagesOf({ board, plan }: AngieDocument) {
  return new Set([board.backgroundImage?.resourceId, ...[...board.images ?? [], ...plan?.images ?? []].map(image => image.source.resourceId)].filter(id => id !== undefined))
}
function createDocumentStore(repository: UIBoardRecovery, context: StoreContext) {
  let state: DocumentSnapshot = {
    document: createEmptyDocument(), documentGeneration: 0, active: false, ready: false, openModules: [],
    autosaveUnavailable: false, localProblem: null, autosaveSaving: false, localSavedAt: null, storageConflict: false,
    replacing: false, fileBusy: false, documentReading: false, fileDirty: false, fileSavedAt: null,
    downloadStartedAt: null, fileMessage: null, fileDetail: null, fileName: null,
  }
  let data: UIBoardData | null = null
  let dataText = ''
  let revision = 0
  let fileHandle: SaveFileHandle | undefined
  let fileFingerprint: string | null = null
  let initialization: Promise<void> | undefined
  let pendingRead: AbortController | null = null
  let recoveryPending = false
  let reloadAllowed = false
  let recoverySave: Promise<boolean> | null = null
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined
  let recoveryDeadline: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()
  // Pending quick-note text belongs to this session, never to the portable data.
  const quickNoteDrafts = new Map<string, string>()
  const now = () => (context.now?.() ?? new Date()).toISOString()
  /** Carpeta de trabajo si el navegador la admite; si no, se guarda en archivo suelto como siempre. */
  const workFolder = context.workFolder?.supported() ? context.workFolder : null
  /** C5: sin soporte de carpetas (Firefox, Safari, iPad) se guarda como siempre; se avisa una vez por sesión. */
  let unsupportedNoticeShown = false
  function noticeUnsupportedFolder() {
    if (!context.workFolder || workFolder || unsupportedNoticeShown) return
    unsupportedNoticeShown = true
    notify('workFolderUnsupported')
  }
  /** Si no se pudo preparar la carpeta, su motivo (si el usuario canceló, ninguno). */
  function workFolderFailure() {
    const notice = workFolder?.getSnapshot().message
    if (!notice?.alert) return
    const { text, detalle } = workFolderNotice(notice)
    update({ fileMessage: text, fileDetail: detalle })
  }
  /** Registro de sesión del dashboard abierto (C3). Los archivos sueltos, fuera de la carpeta, no llevan registro. */
  function openSession(handle: SaveFileHandle | undefined) {
    void context.sessions?.open(workFolder && handle ? handle as unknown as WorkFileHandle : null)
  }
  /** Imágenes y tracks: en la carpeta del dashboard o, mientras no se pueda, en el navegador. */
  let originalsNoticeGeneration = -1
  const originals = createDocumentOriginals({ workFolder, pending: context.pending, session: () => ({ data, file: fileHandle }),
    onFailure: () => {
      if (originalsNoticeGeneration === state.documentGeneration) return
      originalsNoticeGeneration = state.documentGeneration; notify('resourceStoreFailed')
    } })
  setImageLoader(originals.image)
  setGpxCopied(originals.copied)
  /** Con el permiso de la carpeta recién dado, el archivo se vuelve a tomar desde ella: así hereda su permiso. */
  let rebinding: Promise<void> | null = null
  function rebindFile() {
    return rebinding ??= (async () => {
      const root = workFolder?.readyFolder(), file = fileHandle
      if (!root || !file) return
      try {
        const folder = await dashboardFolderOf(root, file as unknown as WorkFileHandle)
        const fresh = folder && file.name ? await folder.getFileHandle(file.name) as unknown as SaveFileHandle : null
        if (fresh && file === fileHandle) { originals.rebound(file, fresh); fileHandle = fresh }
      } catch { /* Sigue con el que tenía. */ }
    })().finally(() => { rebinding = null })
  }
  /** Guardar pide el permiso de la carpeta de trabajo, no solo el del archivo, si el archivo es de ella. */
  async function requestFolderPermission() {
    if (!workFolder || !fileHandle) return
    await workFolder.refresh()
    const { status, folder } = workFolder.getSnapshot()
    if (status !== 'permission' || !folder || !await folder.handle.resolve(fileHandle as unknown as WorkFileHandle).catch(() => null)) return
    if (await workFolder.ensure()) await rebindFile()
  }
  /** Dónde van la agenda y los temporizadores del dashboard abierto. Dos dashboards pueden llevar el mismo documento (Guardar como)
   * y un nombre de carpeta puede volver a usarse: los distinguen la carpeta de trabajo, la del dashboard y el documento. */
  async function dataTarget(): Promise<DashboardDataTarget | null> {
    if (!state.active) return null
    const id = state.document.document.id, file = fileHandle as unknown as WorkFileHandle | undefined
    if (workFolder && file) {
      if (workFolder.getSnapshot().status === 'checking') await workFolder.check()
      const known = workFolder.getSnapshot().folder
      const path = await known?.handle.resolve(file).catch(() => null)
      if (known && path?.length === 3 && path[0] === DASHBOARDS_FOLDER) {
        const root = workFolder.readyFolder()
        return { scope: `f:${known.id}/${path[1]}/${id}`, folder: root && await dashboardFolderOf(root, file).catch(() => null) }
      }
    }
    return { scope: 'd:' + id, folder: null }
  }
  /** Al volver la carpeta con un UIBoard abierto: vuelve su registro de sesión y se guardan los originales pendientes. */
  let folderStatus = workFolder?.getSnapshot().status
  workFolder?.subscribe(() => {
    const previous = folderStatus
    folderStatus = workFolder.getSnapshot().status
    if (previous === folderStatus || folderStatus !== 'ready' || !state.active) return
    if (previous === 'checking') { void originals.sync(); return }
    // A mitad de Guardar, el archivo lo cambia Guardar.
    void (state.fileBusy ? Promise.resolve() : rebindFile()).then(refreshFromFile).then(() => { openSession(fileHandle); void originals.sync() })
  })
  /** Control de escritura, aparte del de concurrencia: una vez el archivo cambió fuera, Guardar queda bloqueado
   * hasta Guardar como, Cambiar nombre (copia independiente) o volver a abrirlo. Que otra sesión se cierre no lo levanta. */
  let writeBlock: { fileMessage: string; fileDetail: string } | null = null
  const CONCURRENT = NOTIFICACIONES.sessionConcurrent.text
  context.sessions?.onChange((others: OtherSession[]) => {
    if (!state.active || writeBlock) return
    const [first] = confirmedOthers(others)
    if (first) update({ fileMessage: CONCURRENT, fileDetail: concurrentSessionText(state.document.document.title, first) })
    else if (state.fileMessage === CONCURRENT) update({ fileMessage: null })
  })
  async function blockNotice(target: SaveFileHandle, error: FileChangedError) {
    const writer = error.current ? await context.sessions?.whoSaved(target as unknown as WorkFileHandle, error.current) : null
    const tail = ' La sesión actual ya no admite escritura sobre el archivo original. Guarda una copia con otro nombre.'
    if (writer?.savedAt) return { fileMessage: NOTIFICACIONES.writeBlockedConcurrent.text as string,
      fileDetail: `El archivo ha sido guardado desde la sesión ${sessionLabel(writer.session)} a las ${clockTime(writer.savedAt)}.` + tail }
    return { fileMessage: NOTIFICACIONES.writeBlockedExternal.text as string,
      fileDetail: `El archivo ha sido modificado externamente${error.modified ? ' a las ' + clockTime(error.modified) : ''}.` + tail }
  }
  function update(patch: Partial<DocumentSnapshot>) {
    if (patch.document) {
      if (patch.document.board.quickNotes !== state.document.board.quickNotes || patch.document.plan?.quickNotes !== state.document.plan?.quickNotes) {
        const notes = new Set([...patch.document.board.quickNotes, ...patch.document.plan?.quickNotes ?? []].map(note => note.id))
        for (const id of quickNoteDrafts.keys()) if (!notes.has(id)) quickNoteDrafts.delete(id)
      }
      const next = new Set(patch.document.map?.gpx.map(item => item.fingerprint) ?? [])
      releaseRemovedGpx((state.document.map?.gpx ?? []).filter(item => !next.has(item.fingerprint)).map(item => item.fingerprint),
        () => new Set(state.document.map?.gpx.map(item => item.fingerprint) ?? []))
      const images = sameImages(state.document, patch.document) ? null : imagesOf(patch.document)
      releaseRemovedImages(images ? [...imagesOf(state.document)].filter(id => !images.has(id)) : [], () => imagesOf(state.document))
    }
    if ('fileMessage' in patch && !('fileDetail' in patch)) patch = { ...patch, fileDetail: null }
    state = { ...state, ...patch }
    listeners.forEach(listener => listener())
  }
  function cancelDocumentRead() {
    pendingRead?.abort(); pendingRead = null
    if (state.documentReading) update({ documentReading: false })
  }
  function clearRecoveryTimers() {
    clearTimeout(recoveryTimer); clearTimeout(recoveryDeadline)
    recoveryTimer = undefined; recoveryDeadline = undefined
  }
  function recoverySnapshot(): RecoverySnapshot {
    if (!data) throw new Error('No hay un UIBoard activo.')
    return { data, savedAt: now(), fileHandle, fileFingerprint, fileName: state.fileName, fileSavedAt: state.fileSavedAt, fileDirty: state.fileDirty }
  }
  function scheduleRecovery() {
    if (!state.active) return
    recoveryPending = true
    update({ autosaveSaving: true })
    clearTimeout(recoveryTimer)
    recoveryTimer = setTimeout(() => { void flushLocalSave() }, RECOVERY_DELAY_MS)
    recoveryDeadline ??= setTimeout(() => { void flushLocalSave() }, RECOVERY_MAX_WAIT_MS)
  }
  async function flushLocalSave(): Promise<boolean> {
    clearRecoveryTimers()
    if (recoverySave) {
      const saved = await recoverySave
      return recoveryPending && saved ? flushLocalSave() : saved
    }
    if (!state.active || !recoveryPending) return !state.autosaveUnavailable
    if (state.storageConflict) { update({ autosaveSaving: false }); return false }
    const snapshot = recoverySnapshot(), generation = state.documentGeneration
    recoveryPending = false
    const operation = repository.save(snapshot).then(() => {
      if (generation === state.documentGeneration) update({ localSavedAt: snapshot.savedAt, autosaveUnavailable: false, localProblem: null })
      return true
    }).catch((error: unknown) => {
      if (generation === state.documentGeneration) {
        recoveryPending = true
        const conflict = error instanceof RecoveryConflictError
        update({ autosaveUnavailable: true, storageConflict: conflict, localProblem: conflict ? 'localConflict' : 'localNotUpdated' })
      }
      return false
    })
    recoverySave = operation
    const saved = await operation
    recoverySave = null
    if (generation === state.documentGeneration) update({ autosaveSaving: recoveryPending && saved })
    return saved
  }
  /** Antes de dejar el UIBoard: termina de copiar sus originales y quita del navegador los que no llegó a guardar. */
  async function leaveOriginals() { await originals.settle(ORIGINALS_WAIT_MS); await originals.discard() }
  async function settleRecovery() {
    clearRecoveryTimers()
    if (recoverySave) await recoverySave
    recoveryPending = false
  }
  function activate(next: UIBoardData, access?: RecoverySnapshot) {
    // Fully prepare the candidate before releasing the active session.
    const document = openUIBoard(next)
    const canonical = captureUIBoard(document, next.openModules)
    const text = serializeDocument(canonical)
    cancelDocumentRead()
    resetNavigation()
    resetMapViews(); releaseImages()
    const previousGpx = state.document.map?.gpx.map(item => item.fingerprint) ?? []
    releaseGpxOriginals(previousGpx)
    quickNoteDrafts.clear()
    data = canonical; dataText = text; revision++
    fileHandle = access?.fileHandle; fileFingerprint = access?.fileFingerprint ?? null; writeBlock = null
    originals.opened(access?.fileDirty === false ? canonical : null)
    update({ document, openModules: [...canonical.openModules], documentGeneration: state.documentGeneration + 1,
      ready: true, active: true, replacing: false, fileBusy: false, documentReading: false,
      fileDirty: access?.fileDirty ?? true, fileSavedAt: access?.fileSavedAt ?? null, fileName: access?.fileName ?? null,
      fileMessage: null, downloadStartedAt: null, localSavedAt: access?.savedAt || null, autosaveSaving: false })
  }
  /** La copia local puede ser anterior al archivo: se guardó después desde otra pestaña, otro navegador u otro equipo. Sin cambios
   * propios se toma el archivo; seguir con lo antiguo bloquearía Guardar. Si ya tiene lo mismo, solo se anota. Con cambios propios
   * distintos no se toca nada. Ante cualquier fallo o espera larga, vale la copia local. */
  async function upToDate(saved: RecoverySnapshot): Promise<RecoverySnapshot> {
    const handle = saved.fileHandle
    if (!handle?.getFile || !saved.fileFingerprint) return saved
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async (): Promise<RecoverySnapshot> => {
      if (await handle.queryPermission({ mode: 'read' }) !== 'granted') return saved
      const file = await handle.getFile!()
      checkFileBytes(file.size, 'json')
      const fingerprint = await textFingerprint(await file.text())
      if (fingerprint === saved.fileFingerprint) return saved
      if (fingerprint === await textFingerprint(serializeDocument(saved.data))) return { ...saved, fileFingerprint: fingerprint, fileDirty: false }
      if (saved.fileDirty) return saved
      const loaded = await loadVisibleDocument(file, { documentGeneration: state.documentGeneration, signal: controller.signal })
      return loaded.status === 'loaded' ? { ...saved, data: loaded.data, fileFingerprint: loaded.fingerprint, fileSavedAt: null } : saved
    }
    try { return await Promise.race([check(), new Promise<RecoverySnapshot>(resolve => { timer = setTimeout(() => resolve(saved), FILE_CHECK_MS) })]) }
    catch { return saved }
    finally { clearTimeout(timer); controller.abort() }
  }
  /** Con el permiso recién dado ya se puede comparar con el archivo; solo se cambia lo que se ve si no hay nada a medias. */
  async function refreshFromFile() {
    const generation = state.documentGeneration, started = revision
    const untouched = () => state.active && !state.fileDirty && !state.fileBusy && !state.replacing && !writeBlock && !quickNoteDrafts.size && !unsavedWork().length
      && generation === state.documentGeneration && started === revision
    if (!untouched()) return
    const saved = recoverySnapshot(), fresh = await upToDate(saved)
    if (fresh === saved || !untouched()) return
    activate(fresh.data, fresh); scheduleRecovery()
  }
  async function initialize() {
    update({ ready: false, fileBusy: true })
    try {
      const local = await repository.load(), saved = local && await upToDate(local)
      if (saved) { activate(saved.data, saved); openSession(saved.fileHandle); void originals.sync(); if (saved !== local) scheduleRecovery() }
      else update({ ready: true, autosaveUnavailable: false, localProblem: null })
    } catch {
      update({ ready: true, autosaveUnavailable: true, localProblem: 'localUnreadable' })
    } finally { update({ fileBusy: false }) }
  }
  // Only the lists the UIBoard keeps: other changes (images, GPX, view) skip the capture.
  function sameDrawingLists(left: AngieDocument, right: AngieDocument) {
    const keys = ['images', 'strokes', 'shapes', 'labels', 'groups', 'locked', 'hidden', 'opacities', 'names', 'numbers', 'stack'] as const
    return keys.every(key => left.board[key] === right.board[key] && left.plan?.[key] === right.plan?.[key])
      && left.board.backgroundImage === right.board.backgroundImage
      && left.plan?.pins === right.plan?.pins && left.map?.markers === right.map?.markers && left.map?.gpx === right.map?.gpx
  }
  function commitDocument(document: AngieDocument) {
    const budget = measureWork('document.budget', () => checkDocumentBudget(document))
    if (budget) { update({ fileMessage: budget.message }); return false }
    const candidate = { ...document, document: { ...document.document, id: state.document.document.id,
      createdAt: state.document.document.createdAt, updatedAt: state.document.document.updatedAt } }
    if (candidate.document.title === state.document.document.title && candidate.elements === state.document.elements &&
      candidate.notebook === state.document.notebook && candidate.timeline === state.document.timeline && candidate.board.quickNotes === state.document.board.quickNotes && candidate.plan?.quickNotes === state.document.plan?.quickNotes
      && sameDrawingLists(candidate, state.document)) {
      update({ document: candidate }); return true
    }
    const captured = measureWork('document.capture', () => captureUIBoard(candidate, state.openModules, data ? { document: state.document, data } : undefined))
    if (data && sameUIBoardContent(captured, data)) { update({ document: candidate }); return true }
    candidate.document.updatedAt = latestDocumentTime(candidate.document.updatedAt, now())
    captured.document.updatedAt = candidate.document.updatedAt
    let text: string
    try { text = serializeDocument(captured) }
    catch (error) { update({ fileMessage: appReason(error, 'documentEditFailed') }); return false }
    data = captured; dataText = text; revision++
    cancelDocumentRead()
    update({ document: candidate, fileDirty: true, fileMessage: null })
    scheduleRecovery()
    void originals.sync()
    return true
  }
  function applyDocumentCommand(command: DocumentCommand) {
    if (!state.ready || !state.active || state.replacing) return false
    return measureWork('document.edit', () => {
      const result = command(state.document)
      return !result.changed || commitDocument(numberDrawings(result.document, state.document))
    })
  }
  /** `copy`: Cambiar nombre con la escritura bloqueada; guarda una copia independiente en la carpeta de trabajo actual. */
  async function saveDocument(saveAs = false, copy = false): Promise<boolean> {
    if (!state.active || state.fileBusy || state.replacing || !data) return false
    if (!saveAs && !copy && fileHandle && writeBlock) { update(writeBlock); return false }
    noticeUnsupportedFolder()
    cancelDocumentRead()
    const generation = state.documentGeneration, capturedRevision = revision, text = dataText, captured = data
    update({ fileBusy: true, fileMessage: null })
    const previousName = state.fileName ?? data.document.title
    const ownFile = !saveAs && !copy && fileHandle !== undefined
    try {
      const title = data.document.title, filename = suggestFilename(title)
      // Picker or permission request starts directly inside the user's gesture.
      let target: SaveFileHandle
      if (workFolder && (saveAs || copy || !fileHandle)) {
        // Sin archivo aún, Guardar como (N2) o copia por cambio de nombre: dashboards/<nombre>/<nombre>.uiboard.json.
        const root: WorkDirectoryHandle | null = saveAs ? await workFolder.pickAndAdopt() : await workFolder.ensure()
        if (!root) { workFolderFailure(); return false }
        target = (await createDashboardFile(root, title)).file
      } else if (saveAs || copy || !fileHandle) {
        if (!context.platform.pickSave) {
          context.platform.download(text, filename)
          update({ downloadStartedAt: now(), fileMessage: 'Descarga iniciada' })
          return false // A download cannot confirm that a file was saved.
        }
        target = await context.platform.pickSave(filename)
      } else {
        await rebinding
        await requestFolderPermission()
        target = fileHandle
        // Ya concedido con el de la carpeta, no vuelve a preguntar.
        const permission = await (target.requestPermission ? target.requestPermission({ mode: 'readwrite' }) : target.queryPermission({ mode: 'readwrite' })).catch(() => 'denied')
        if (permission !== 'granted') throw new Error(textoNotificacion('fileNoPermission'))
        // C4: copia de la versión anterior antes de sobrescribirla. Si falla, se avisa y el guardado sigue.
        const root = workFolder?.readyFolder()
        if (root) {
          try { await backupBeforeSave(root as WorkDirectoryHandle, target as unknown as WorkFileHandle, new Date()) }
          catch { notify('backupFailed', { nombre: target.name ?? filename, hora: clockTime(new Date()) }) }
        }
      }
      if (generation !== state.documentGeneration) return false
      const sameFile = target === fileHandle || Boolean(fileHandle && target.isSameEntry && await target.isSameEntry(fileHandle))
      const fingerprint = await writeTextFile(target, text, sameFile ? fileFingerprint : null)
      if (generation !== state.documentGeneration) return false
      const newFile = fileHandle !== target
      // Guardar como: se anota la carpeta actual para copiar de ella los originales al dashboard nuevo.
      if (newFile) await originals.folder()
      if (newFile) { openSession(target); writeBlock = null }
      fileHandle = target; fileFingerprint = fingerprint
      if (workFolder) void context.sessions?.saved(fingerprint)
      originals.saved(captured)
      const name = target.name ?? filename, time = clockTime(new Date())
      update({ fileSavedAt: now(), fileName: name, fileDirty: capturedRevision !== revision, downloadStartedAt: null, fileMessage: 'Guardado' })
      scheduleRecovery()
      await flushLocalSave()
      // El archivo ya está guardado; el aviso espera a las imágenes y los tracks para decir la verdad.
      await originals.settle(ORIGINALS_WAIT_MS)
      if (generation !== state.documentGeneration) return true
      if (originals.uncopied()) notify('documentSavedPartial', { nombre: name, hora: time })
      else if (saveAs || copy) notify('documentSavedAs', { original: previousName, nuevo: name, hora: time })
      else notify('documentSaved', { nombre: name, hora: time })
      return true // The file and the local copy have independent outcomes.
    } catch (error) {
      if (generation === state.documentGeneration && !isFileCancellation(error)) {
        if (error instanceof FileChangedError && fileHandle) { writeBlock = await blockNotice(fileHandle, error); update(writeBlock) }
        else update({ fileMessage: saveFailure(error, ownFile) })
      }
      return false
    } finally { if (generation === state.documentGeneration) update({ fileBusy: false }) }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    dataTarget,
    initialize() { return initialization ??= initialize() },
    applyDocumentCommand,
    getQuickNoteDraft(id: string, generation: number) {
      return generation === state.documentGeneration ? quickNoteDrafts.get(id) : undefined
    },
    setQuickNoteDraft(id: string, text: string | null, generation: number) {
      if (!state.active || generation !== state.documentGeneration) return
      if (text === null) quickNoteDrafts.delete(id)
      else if (state.document.board.quickNotes.some(note => note.id === id) || state.document.plan?.quickNotes?.some(note => note.id === id)) quickNoteDrafts.set(id, text)
    },
    /** Cambia el título. Con la escritura bloqueada, además guarda una copia independiente con el nombre nuevo. */
    async setTitle(title: string) {
      const error = documentNameError(title)
      if (error) { update({ fileMessage: error }); return false }
      const previous = state.document.document.title, next = title.trim()
      if (!applyDocumentCommand(document => renameDocument(document, next))) return false
      if (writeBlock && fileHandle) return saveDocument(false, true)
      if (previous !== next) notify('documentRenamed', { anterior: previous, nuevo: next, hora: clockTime(new Date()) })
      return true
    },
    /** `byApp`: los abre o recoloca la app, no Angie; se guardan con el siguiente cambio, pero no cuentan como uno. */
    setOpenModules(ids: DocumentModuleId[], generation = state.documentGeneration, byApp = false) {
      if (!state.ready || !state.active || state.replacing || generation !== state.documentGeneration) return
      const openModules = [...new Set(ids)]
      if (openModules.length === state.openModules.length && openModules.every((id, index) => id === state.openModules[index])) return
      // El orden solo es el sitio de las ventanas.
      const silent = byApp || openModules.length === state.openModules.length && openModules.every(id => state.openModules.includes(id))
      const next = captureUIBoard(state.document, openModules, data ? { document: state.document, data } : undefined)
      if (!silent) next.document.updatedAt = latestDocumentTime(state.document.document.updatedAt, now())
      let text: string
      try { text = serializeDocument(next) } catch (error) { update({ fileMessage: appReason(error, 'documentEditFailed') }); return }
      data = next; dataText = text
      if (silent) { update({ openModules: next.openModules }); return }
      revision++
      cancelDocumentRead()
      update({ openModules: next.openModules, document: { ...state.document, document: next.document }, fileDirty: true })
      scheduleRecovery()
    },
    /** Sin nombre = `dashboard_N` (N1). Con carpeta de trabajo, se crea y se guarda dentro al momento. */
    async newDocument(title: string) {
      if (!state.ready || state.fileBusy || state.replacing) return false
      noticeUnsupportedFolder()
      const requested = title.trim()
      const error = requested ? documentNameError(requested) : null
      if (error) { update({ fileMessage: error }); return false }
      // El permiso o el selector de carpeta van primero, dentro del clic.
      const root = workFolder ? await workFolder.ensure() : null
      if (workFolder && !root) { workFolderFailure(); if (!state.fileMessage) update({ fileMessage: 'Elige la carpeta de trabajo para crear el UIBoard.' }); return false }
      cancelDocumentRead(); update({ replacing: true, fileBusy: true, fileMessage: null })
      try {
        const name = requested || (root ? await nextDefaultDashboardName(root) : 'dashboard_1')
        await leaveOriginals()
        await settleRecovery()
        activate(captureUIBoard(createEmptyDocument(name), []))
        openSession(undefined)
        if (root) {
          const generation = state.documentGeneration, capturedRevision = revision, text = dataText
          try {
            const { file } = await createDashboardFile(root, name)
            const fingerprint = await writeTextFile(file, text)
            if (generation === state.documentGeneration) {
              fileHandle = file; fileFingerprint = fingerprint; originals.saved(JSON.parse(text))
              openSession(file)
              update({ fileSavedAt: now(), fileName: file.name, fileDirty: capturedRevision !== revision, fileMessage: 'Guardado' })
            }
          } catch (error) {
            // El UIBoard queda abierto y en la copia de recuperación; Guardar lo vuelve a intentar.
            if (generation === state.documentGeneration) update({ fileMessage: appReason(error, 'documentSaveFailed') })
          }
        }
        scheduleRecovery(); await flushLocalSave()
        return true
      } catch (error) { update({ fileMessage: appReason(error, 'documentCreateFailed') }); scheduleRecovery(); return false }
      finally { update({ replacing: false, fileBusy: false }) }
    },
    saveDocument: () => saveDocument(),
    saveAs: () => saveDocument(true),
    async loadDocument(file: DocumentFile, handle?: SaveFileHandle) {
      if (!state.ready || state.fileBusy || state.replacing) return false
      cancelDocumentRead()
      const controller = new AbortController(), generation = state.documentGeneration, capturedRevision = revision
      let replacingThisRead = false
      pendingRead = controller
      update({ documentReading: true, fileMessage: null })
      try {
        // The picker may predate Save and continue. Read the selected handle afresh.
        const source = handle?.getFile ? await handle.getFile() : file
        if (controller.signal.aborted) return false
        const loaded = await loadVisibleDocument(source, { documentGeneration: generation, signal: controller.signal })
        if (controller.signal.aborted || generation !== state.documentGeneration || capturedRevision !== revision) return false
        if (loaded.status === 'cancelled') return false
        if (loaded.status === 'error') { update({ fileMessage: loaded.message }); return false }
        pendingRead = null; replacingThisRead = true
        update({ replacing: true, fileBusy: true })
        await leaveOriginals()
        await settleRecovery()
        activate(loaded.data, { data: loaded.data, savedAt: '', fileHandle: handle,
          fileFingerprint: handle ? loaded.fingerprint : null, fileName: handle?.name ?? source.name ?? null, fileSavedAt: null, fileDirty: false })
        openSession(handle)
        void originals.sync()
        scheduleRecovery(); await flushLocalSave()
        return true
      } catch (error) {
        if (!controller.signal.aborted && generation === state.documentGeneration) {
          update({ fileMessage: appReason(error, replacingThisRead ? 'documentOpenFailed' : 'fileUnreadable') })
          if (replacingThisRead) scheduleRecovery()
        }
        return false
      } finally {
        if (pendingRead === controller) { pendingRead = null; update({ documentReading: false }) }
        if (replacingThisRead && generation === state.documentGeneration) update({ documentReading: false, replacing: false, fileBusy: false })
      }
    },
    cancelDocumentRead,
    hasOpenPicker: () => Boolean(context.platform.pickOpen),
    async pickDocument() {
      if (state.fileBusy) return null
      cancelDocumentRead()
      try { return await context.platform.pickOpen?.() ?? null }
      catch (error) { if (!isFileCancellation(error)) update({ fileMessage: appReason(error, 'documentOpenFailed') }); return null }
    },
    async closeDocument() {
      if (!state.active || state.fileBusy) return false
      cancelDocumentRead(); update({ replacing: true, fileBusy: true })
      try {
        await leaveOriginals()
        await settleRecovery(); await repository.clear()
        void context.sessions?.close()
        resetNavigation(); resetMapViews(); releaseImages(); releaseGpxOriginals(state.document.map?.gpx.map(item => item.fingerprint) ?? [])
        quickNoteDrafts.clear()
        data = null; dataText = ''; fileHandle = undefined; fileFingerprint = null; revision++
        originals.opened(null)
        update({ document: createEmptyDocument(), active: false, documentGeneration: state.documentGeneration + 1, openModules: [],
          fileDirty: false, fileSavedAt: null, fileName: null, localSavedAt: null, fileMessage: null, downloadStartedAt: null,
          autosaveSaving: false, autosaveUnavailable: false, localProblem: null, storageConflict: false })
        return true
      } catch (error) { update({ fileMessage: appReason(error, 'documentCloseFailed') }); scheduleRecovery(); return false }
      finally { update({ replacing: false, fileBusy: false }) }
    },
    async retryAutosave() {
      if (!state.ready || state.fileBusy) return
      if (!state.active) { await initialize(); return }
      recoveryPending = true; await flushLocalSave()
    },
    flushLocalSave,
    /** UIBoard de la copia local, al día, de todas las pestañas. */
    async localData() { await flushLocalSave(); return repository.allData() },
    /** Leaves the local copy and the originals of the folder up to date before a reload and says what would still be lost. */
    async prepareReload(): Promise<ReloadLoss[]> {
      const deadline = Date.now() + RELOAD_BUSY_WAIT_MS
      while ((state.fileBusy || state.replacing) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100))
      const losses: ReloadLoss[] = state.fileBusy || state.replacing ? ['busy'] : []
      if (!state.active || !data) return losses
      if (!await flushLocalSave() && state.fileDirty) losses.push('board')
      if (quickNoteDrafts.size) losses.push('note')
      await originals.settle(ORIGINALS_WAIT_MS)
      if (originals.unsafe()) losses.push('resources')
      return losses
    },
    /** The person has already accepted the reload: the browser does not ask again. */
    allowReload() { reloadAllowed = true },
    async readGpx(reference: MapGpxReference) {
      const generation = state.documentGeneration
      try {
        let blob = gpxResource(reference.fingerprint)?.blob
        if (!blob) {
          // Al reabrir, el original está en tracks/ del dashboard o pendiente de copiar en el navegador.
          blob = await originals.track(reference.fingerprint) ?? undefined
          if (blob && generation === state.documentGeneration) { try { retainGpx({ fingerprint: reference.fingerprint, blob }) } catch { /* Solo memoria: el original sigue donde estaba. */ } }
        }
        if (!blob || generation !== state.documentGeneration) return null
        return new File([blob], reference.name, { type: 'application/gpx+xml' })
      } catch { return null }
    },
    async generateReport(selection?: ReportSelection, timerRecords?: readonly TimerRecord[] | null, pageOptions: ReportPageOptions = DEFAULT_REPORT_PAGE): Promise<GeneratedReport | null> {
      if (!state.active || state.replacing || !data) return null
      const generation = state.documentGeneration, snapshot = openUIBoard(data)
      const fields = selection ? structuredClone(selection) : undefined
      const timers = timerRecords ? structuredClone(timerRecords) : timerRecords
      const page = { ...pageOptions }, generatedAt = context.now?.() ?? new Date()
      const { createDocumentReport, paginateReport, prepareReportTypography } = await import('./reportEngine')
      const fontStyles = await prepareReportTypography()
      if (!state.active || state.replacing || generation !== state.documentGeneration) return null
      const report = await paginateReport(createDocumentReport(snapshot, generatedAt, fontStyles, fields, timers, page), page)
      return state.active && !state.replacing && generation === state.documentGeneration ? { report } : null
    },
    async saveGeneratedReport(report: GeneratedReport['report']) {
      if (!state.active || state.replacing) return false
      if (!context.platform.pickSave) { context.platform.download(report.html, report.filename, 'text/html'); return true }
      try {
        const handle = await context.platform.pickSave(report.filename, 'text/html')
        if (fileHandle && (handle === fileHandle || await handle.isSameEntry?.(fileHandle))) throw new Error('Elige un archivo HTML distinto del UIBoard.')
        await writeTextFile(handle, report.html)
        return true
      } catch (error) { if (isFileCancellation(error)) return false; throw error }
    },
    connectLocalAutosave() {
      const flush = () => { void flushLocalSave() }
      const visibility = () => { if (document.visibilityState === 'hidden') flush() }
      const beforeUnload = (event: BeforeUnloadEvent) => {
        if (!reloadAllowed && (unsavedWork().length > 0 || state.active && (state.fileDirty || state.fileBusy || state.autosaveUnavailable || recoveryPending || recoverySave || originals.unsafe()))) {
          flush(); event.preventDefault(); event.returnValue = ''
        }
      }
      document.addEventListener('visibilitychange', visibility)
      window.addEventListener('pagehide', flush)
      window.addEventListener('beforeunload', beforeUnload)
      return () => {
        document.removeEventListener('visibilitychange', visibility)
        window.removeEventListener('pagehide', flush)
        window.removeEventListener('beforeunload', beforeUnload)
      }
    },
  }
}

function clockTime(value: string | number | Date) { return new Date(value).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) }
/** Texto ampliado de «Sesión concurrente» (también en el aviso al abrir). «Última actividad» solo si no está Activa. */
export function concurrentSessionText(title: string, other: OtherSession) {
  return `Este UIBoard «${title}» también está abierto en otra sesión desde las ${clockTime(other.record.openedAt)}.\n\n`
    + `Identificador de sesión: ${sessionLabel(other.record.session)}\nEstado: ${other.state}`
    + (other.state === 'Activa' ? '' : `\nÚltima actividad: ${clockTime(other.record.lastInteraction)}`)
}
/** `ownFile`: se guardaba en el archivo ya abierto; solo entonces ayuda proponer Guardar como. */
function saveFailure(error: unknown, ownFile: boolean) {
  const name = ownFile && error instanceof Error ? error.name : ''
  return appReason(error, name === 'NotFoundError' ? 'fileNotFound' : name === 'NotAllowedError' ? 'fileNoPermission' : 'documentSaveFailed')
}
export type DocumentStore = ReturnType<typeof createDocumentStore>
let browserStore: DocumentStore | undefined
export function getDocumentStore(): DocumentStore {
  return browserStore ??= createDocumentStore(new UIBoardRecoveryRepository(), { platform: createBrowserFilePlatform(), pending: new PendingOriginalsRepository(), workFolder: getWorkFolderStore(), sessions: getDashboardSessions() })
}
export function useDocumentStore(store: DocumentStore = getDocumentStore()) { return useSyncExternalStore(store.subscribe, store.getSnapshot) }
