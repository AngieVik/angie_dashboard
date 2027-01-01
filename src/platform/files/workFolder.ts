/**
 * Carpeta de trabajo (paso C1): la carpeta del disco donde viven los UIBoard, sus tracks e imágenes.
 * La web no puede fijar la ruta: el usuario elige una ubicación y aquí se reconoce o se crea
 * `angie_dashboard` con su marca y sus subcarpetas. Un solo modo (17-12): no hay carpeta de pruebas aparte.
 * Nunca se borra ni se sobrescribe nada existente: la marca solo se escribe donde no hay otra.
 */

export interface WorkFolderMarker {
  format: typeof MARKER_FORMAT
  version: number
  id: string
  createdAt: string
}

/** Lo mínimo de FileSystemFileHandle que se usa; así se puede probar con dobles. */
export interface WorkFileHandle {
  readonly kind: 'file'
  readonly name: string
  getFile(): Promise<Pick<File, 'size' | 'text' | 'lastModified' | 'slice'>>
  createWritable(options?: { mode?: 'exclusive' }): Promise<{ write(data: string | Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}

/** Lo mínimo de FileSystemDirectoryHandle que se usa. */
export interface WorkDirectoryHandle {
  readonly kind: 'directory'
  readonly name: string
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<WorkDirectoryHandle>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<WorkFileHandle>
  values(): AsyncIterableIterator<WorkDirectoryHandle | WorkFileHandle>
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>
  isSameEntry?(other: WorkDirectoryHandle): Promise<boolean>
  resolve(descendant: WorkDirectoryHandle | WorkFileHandle): Promise<string[] | null>
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}

export const MARKER_FILE = 'angie_dashboard.json'
export const MARKER_FORMAT = 'angie-carpeta-trabajo'
export const MARKER_VERSION = 1
const MARKER_MAX_BYTES = 64 * 1024
/** Subcarpetas de la estructura acordada (E1): una carpeta por dashboard dentro de `dashboards/`. */
export const WORK_FOLDER_LAYOUT = [['dashboards'], ['biblioteca', 'tracks'], ['copias']] as const

export const WORK_FOLDER_NAME = 'angie_dashboard'

export class WorkFolderError extends Error {
  constructor(message: string) { super(message); this.name = 'WorkFolderError' }
}
/** `angie_dashboard.json` existe, pero no se puede usar. */
export class DamagedMarkerError extends WorkFolderError {
  constructor() { super('La carpeta de trabajo está dañada.') }
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}

/** Valida la marca. Campos desconocidos se toleran (versiones futuras pueden añadir ajustes, E5). */
export function parseMarker(text: string): WorkFolderMarker {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new DamagedMarkerError() }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new DamagedMarkerError()
  const value = data as Record<string, unknown>
  if (value.format !== MARKER_FORMAT) throw new DamagedMarkerError()
  if (!Number.isSafeInteger(value.version) || (value.version as number) < 1) throw new DamagedMarkerError()
  if ((value.version as number) > MARKER_VERSION) throw new WorkFolderError('Esta carpeta de trabajo se creó con una versión más nueva de Angie. Actualiza la app antes de usarla.')
  if (typeof value.id !== 'string' || !/^[\w-]{8,100}$/.test(value.id)) throw new DamagedMarkerError()
  if (!isTimestamp(value.createdAt)) throw new DamagedMarkerError()
  return { format: MARKER_FORMAT, version: value.version as number, id: value.id, createdAt: value.createdAt }
}

export function createMarker(id: string, now: Date): WorkFolderMarker {
  return { format: MARKER_FORMAT, version: MARKER_VERSION, id, createdAt: now.toISOString() }
}

function isNotFound(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
}

/** Lee la marca de una carpeta. `null` si no tiene; error si existe pero no es válida. */
export async function readMarker(folder: WorkDirectoryHandle): Promise<WorkFolderMarker | null> {
  let handle: WorkFileHandle
  try { handle = await folder.getFileHandle(MARKER_FILE) } catch (error) { if (isNotFound(error)) return null; throw error }
  const file = await handle.getFile()
  if (file.size > MARKER_MAX_BYTES) throw new DamagedMarkerError()
  return parseMarker(await file.text())
}

async function childFolder(parent: WorkDirectoryHandle, name: string): Promise<WorkDirectoryHandle | null> {
  try { return await parent.getDirectoryHandle(name) } catch (error) { if (isNotFound(error)) return null; throw error }
}

/** Crea las subcarpetas que falten. `getDirectoryHandle(create)` no toca las existentes. */
export async function ensureLayout(folder: WorkDirectoryHandle) {
  for (const path of WORK_FOLDER_LAYOUT) {
    let current = folder
    for (const name of path) current = await current.getDirectoryHandle(name, { create: true })
  }
}

async function writeMarker(folder: WorkDirectoryHandle, marker: WorkFolderMarker) {
  const handle = await folder.getFileHandle(MARKER_FILE, { create: true })
  // Escritura en archivo temporal que sustituye al real al cerrar: un corte no deja la marca a medias.
  const stream = await handle.createWritable({ mode: 'exclusive' })
  try {
    await stream.write(JSON.stringify(marker, null, 2) + '\n')
    await stream.close()
  } catch (error) {
    try { await stream.abort() } catch { /* Conserva el error original. */ }
    throw error
  }
}

export interface OpenedWorkFolder { folder: WorkDirectoryHandle; marker: WorkFolderMarker; created: boolean }

/**
 * Decide qué hacer con la carpeta elegida, sin borrar ni sobrescribir nada:
 * 1. Si ya es una carpeta de trabajo (tiene la marca), la reconoce.
 * 2. Si contiene `angie_dashboard` con marca, reconoce esa.
 * 3. Si esa subcarpeta existe sin marca, o la elegida se llama así, la adopta: añade la marca y las subcarpetas que falten.
 * 4. Si no, crea la subcarpeta. Una marca dañada o de una versión más nueva se rechaza (no se sobrescribe).
 */
export async function openOrCreateWorkFolder(picked: WorkDirectoryHandle, newId: () => string, now = () => new Date()): Promise<OpenedWorkFolder> {
  const own = await readMarker(picked)
  if (own) { await ensureLayout(picked); return { folder: picked, marker: own, created: false } }
  const name = WORK_FOLDER_NAME
  const child = await childFolder(picked, name)
  if (child) {
    const marker = await readMarker(child)
    if (marker) { await ensureLayout(child); return { folder: child, marker, created: false } }
    // Sin marca: se adopta. Se añaden la marca y las subcarpetas que falten; lo que ya hay no se toca.
    return initialize(child)
  }
  if (picked.name === name) return initialize(picked)
  return initialize(await picked.getDirectoryHandle(name, { create: true }))

  async function initialize(folder: WorkDirectoryHandle): Promise<OpenedWorkFolder> {
    const marker = createMarker(newId(), now())
    await writeMarker(folder, marker)
    await ensureLayout(folder)
    return { folder, marker, created: true }
  }
}

export function workFolderSupported(target: object = globalThis) {
  return 'showDirectoryPicker' in target && typeof (target as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
}

/** Abre el selector de carpetas. Debe llamarse desde un clic (gesto del usuario). */
export async function pickDirectory(): Promise<WorkDirectoryHandle> {
  const picker = (window as Window & { showDirectoryPicker?: (options: { id: string; mode: 'readwrite'; startIn: 'documents' }) => Promise<WorkDirectoryHandle> }).showDirectoryPicker
  if (!picker) throw new WorkFolderError('Este navegador no permite elegir carpetas.')
  return picker.call(window, { id: 'angie-carpeta-trabajo', mode: 'readwrite', startIn: 'documents' })
}

// ── Dashboards dentro de la carpeta (paso C2) ──

export const DASHBOARDS_FOLDER = 'dashboards'
export const UIBOARD_EXTENSION = '.uiboard.json'
const DEFAULT_DASHBOARD = /^dashboard_(\d{1,9})$/i
const RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i
const NAME_LIMIT = 80

/** Nombre válido en Windows para la carpeta y el archivo de un dashboard; vacío si no queda nada usable. */
export function cleanDashboardName(title: string) {
  const base = [...title.trim()].filter(character => {
    const code = character.charCodeAt(0)
    return code > 31 && !(code >= 127 && code <= 159) && !'<>:"/\\|?*'.includes(character)
  }).join('').replace(/\s+/g, ' ').slice(0, NAME_LIMIT).replace(/[ .]+$/, '').replace(/^[ .]+/, '')
  return RESERVED_NAME.test(base) ? '' : base
}

/**
 * Nombre de carpeta para un dashboard nuevo (N1, N3): el título limpio o, si no hay, `dashboard_N`
 * con el siguiente número al más alto. Si ya existe, se añade `_2`, `_3`… (sin distinguir mayúsculas).
 */
export function nextDashboardName(title: string, existing: readonly string[]) {
  const taken = new Set(existing.map(name => name.toLocaleLowerCase('es')))
  let base = cleanDashboardName(title)
  if (!base) {
    const highest = existing.reduce((max, name) => Math.max(max, Number(DEFAULT_DASHBOARD.exec(name)?.[1] ?? 0)), 0)
    base = `dashboard_${highest + 1}`
  }
  if (!taken.has(base.toLocaleLowerCase('es'))) return base
  for (let index = 2; ; index++) {
    const candidate = `${base}_${index}`
    if (!taken.has(candidate.toLocaleLowerCase('es'))) return candidate
  }
}

/** Espera máxima al turno de otra pestaña: guardar nunca se queda parado por ella. */
const TURN_WAIT_MS = 5_000
/**
 * Elegir un nombre libre y crear el archivo van juntos, de uno en uno entre todas las pestañas: a la vez, dos elegirían el
 * mismo. `alone` es false si no hay turnos en este navegador o la otra pestaña no lo suelta: se sigue igualmente.
 */
export async function takeName<T>(folder: string, run: (alone: boolean) => Promise<T>): Promise<T> {
  if (!navigator.locks) return run(false)
  let started = false
  try {
    return await navigator.locks.request(`angie.nombres:${folder}`, { signal: AbortSignal.timeout(TURN_WAIT_MS) }, () => { started = true; return run(true) })
  } catch (error) {
    if (started) throw error
    return run(false)
  }
}

async function childNames(folder: WorkDirectoryHandle) {
  const names: string[] = []
  for await (const entry of folder.values()) names.push(entry.name)
  return names
}

/** Crea `dashboards/<nombre>/<nombre>.uiboard.json` (vacío) y devuelve el archivo y el nombre elegido. */
export async function createDashboardFile(root: WorkDirectoryHandle, title: string) {
  const dashboards = await root.getDirectoryHandle(DASHBOARDS_FOLDER, { create: true })
  return takeName(DASHBOARDS_FOLDER, async () => {
    const name = nextDashboardName(title, await childNames(dashboards))
    const folder = await dashboards.getDirectoryHandle(name, { create: true })
    const file = await folder.getFileHandle(name + UIBOARD_EXTENSION, { create: true })
    return { name, file }
  })
}

/** Primer dashboard libre: el nombre que tendría un UIBoard nuevo sin título. */
export async function nextDefaultDashboardName(root: WorkDirectoryHandle) {
  const dashboards = await root.getDirectoryHandle(DASHBOARDS_FOLDER, { create: true })
  return nextDashboardName('', await childNames(dashboards))
}

export interface DashboardEntry { folder: string; title: string | null; modified: number; file: WorkFileHandle }

/** Lee el título del principio del archivo sin cargar el documento entero. */
export function titleFromStart(text: string): string | null {
  const match = /"document"\s*:\s*\{[^{}]*?"title"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text)
  if (!match?.[1]) return null
  try { const title = JSON.parse(match[1]) as unknown; return typeof title === 'string' && title.trim() ? title : null } catch { return null }
}

/** Lista los dashboards: cada subcarpeta de `dashboards/` con un `*.uiboard.json` (el de su mismo nombre, si existe). */
export async function listDashboards(root: WorkDirectoryHandle): Promise<DashboardEntry[]> {
  const dashboards = await childFolder(root, DASHBOARDS_FOLDER)
  if (!dashboards) return []
  const entries: DashboardEntry[] = []
  for await (const folder of dashboards.values()) {
    if (folder.kind !== 'directory') continue
    let file: WorkFileHandle | null = null
    for await (const item of folder.values()) {
      if (item.kind !== 'file' || !item.name.toLowerCase().endsWith(UIBOARD_EXTENSION)) continue
      if (!file || item.name === folder.name + UIBOARD_EXTENSION) file = item
    }
    if (!file) continue
    const content = await file.getFile()
    if (content.size === 0) continue
    entries.push({ folder: folder.name, title: titleFromStart(await content.slice(0, 4096).text()), modified: content.lastModified, file })
  }
  return entries.sort((left, right) => right.modified - left.modified)
}

// ── Registro de sesiones (paso C3) ──

/**
 * Cada sesión (pestaña o ventana) que abre un dashboard escribe solo su propio archivo en
 * `dashboards/<nombre>/sesiones/<id>.json`. No se borra ni caduca: una sesión sin señal pasa a «Sin respuesta».
 * Es control de concurrencia (avisar); el control de escritura es la huella del archivo, aparte.
 */
export const SESSIONS_FOLDER = 'sesiones'
export const SESSION_BEAT_MS = 60_000
export const SESSION_SILENT_MS = 5 * 60_000
export interface SessionRecord {
  session: string
  origin: string
  /** Navegador que lo escribió: desde él se puede saber si la pestaña sigue viva. No está en los registros antiguos. */
  browser?: string
  openedAt: string
  lastInteraction: string
  lastSignal: string
  visible: boolean
  focused: boolean
  closedAt: string | null
  savedAt: string | null
  savedFingerprint: string | null
}
export type SessionState = 'Activa' | 'Sin foco' | 'Oculta' | 'Sin respuesta' | 'Cerrada'

function optionalTimestamp(value: unknown) { return isTimestamp(value) ? value : null }
export function parseSession(text: string): SessionRecord | null {
  try {
    const value = JSON.parse(text) as Partial<SessionRecord>
    if (!value || typeof value.session !== 'string' || !/^[\w-]{1,100}$/.test(value.session) || typeof value.origin !== 'string'
      || !isTimestamp(value.openedAt) || !isTimestamp(value.lastSignal)) return null
    return { session: value.session, origin: value.origin.slice(0, 200), openedAt: value.openedAt, lastSignal: value.lastSignal,
      ...(typeof value.browser === 'string' && /^[\w-]{1,100}$/.test(value.browser) ? { browser: value.browser } : {}),
      lastInteraction: isTimestamp(value.lastInteraction) ? value.lastInteraction : value.openedAt,
      visible: value.visible !== false, focused: value.focused === true, closedAt: optionalTimestamp(value.closedAt),
      savedAt: optionalTimestamp(value.savedAt),
      savedFingerprint: typeof value.savedFingerprint === 'string' && /^[0-9a-f]{64}$/.test(value.savedFingerprint) ? value.savedFingerprint : null }
  } catch { return null }
}
export function sessionState(record: SessionRecord, now: number): SessionState {
  if (record.closedAt) return 'Cerrada'
  if (now - Date.parse(record.lastSignal) >= SESSION_SILENT_MS) return 'Sin respuesta'
  return !record.visible ? 'Oculta' : record.focused ? 'Activa' : 'Sin foco'
}
/** Presencia confirmada: ha dado señal en los últimos 5 minutos y no se ha cerrado. */
export function sessionConfirmed(state: SessionState) { return state === 'Activa' || state === 'Sin foco' || state === 'Oculta' }
/** Identificador corto y legible de una sesión. */
export function sessionLabel(session: string) { return session.replace(/[^0-9a-z]/gi, '').slice(0, 8).toUpperCase() }

export const SESSION_FILE_LIMIT = 4096
const SESSION_COUNT_LIMIT = 500
export async function readSessions(dashboard: WorkDirectoryHandle): Promise<SessionRecord[]> {
  const folder = await childFolder(dashboard, SESSIONS_FOLDER)
  if (!folder) return []
  const records: SessionRecord[] = []
  for await (const entry of folder.values()) {
    if (records.length >= SESSION_COUNT_LIMIT) break
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
    try {
      const file = await entry.getFile()
      const record = file.size <= SESSION_FILE_LIMIT ? parseSession(await file.text()) : null
      if (record) records.push(record)
    } catch { /* Un registro ilegible no impide leer los demás. */ }
  }
  return records
}
export async function writeSession(dashboard: WorkDirectoryHandle, record: SessionRecord) {
  const folder = await dashboard.getDirectoryHandle(SESSIONS_FOLDER, { create: true })
  const handle = await folder.getFileHandle(`${record.session}.json`, { create: true })
  const stream = await handle.createWritable()
  try { await stream.write(JSON.stringify(record) + '\n'); await stream.close() }
  catch (error) { try { await stream.abort() } catch { /* Conserva el error original. */ } throw error }
}
/** Carpeta del dashboard al que pertenece un archivo, si está dentro de `dashboards/` de la carpeta de trabajo. */
export async function dashboardFolderOf(root: WorkDirectoryHandle, file: WorkFileHandle): Promise<WorkDirectoryHandle | null> {
  const path = await root.resolve(file)
  if (!path || path.length !== 3 || path[0] !== DASHBOARDS_FOLDER || !path[1]) return null
  const dashboards = await childFolder(root, DASHBOARDS_FOLDER)
  return dashboards && childFolder(dashboards, path[1])
}
