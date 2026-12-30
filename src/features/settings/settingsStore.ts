import { emptySettings, validateSettings } from './appSettings'
import type { AppSettings } from './appSettings'
import { isAppError } from '../notices/notificaciones'
import { SettingsConflictError, SettingsDataError, SettingsRepository } from './settingsRepository'
import type { SettingsStorage } from './settingsRepository'
import type { ModuleId } from '@/layout/layoutTypes'
import { SETTINGS_MODULE_IDS } from './settingsModuleOrder'
import type { DesktopViewState } from './savedDesktopViews'
import { applySettingsNumberDrafts } from './settingsNumberDrafts'
import type { SettingsNumberDrafts, SettingsNumberKey } from './settingsNumberDrafts'

/** Aviso del catálogo; `detalle` rellena el genérico (`settingsError`). */
export interface SettingsProblem { notice: 'settingsError' | 'settingsLoadError' | 'settingsSaveError' | 'settingsDamaged' | 'settingsConflict' | 'settingsRepairError'; detalle: string }
/** Lleva al borrador de Configuración el problema del almacén de origen. */
class SettingsProblemError extends Error {
  constructor(readonly problem: SettingsProblem) { super(problem.notice); this.name = 'SettingsProblemError' }
}
function problemOf(error: unknown, fallback: SettingsProblem['notice']): SettingsProblem {
  if (error instanceof SettingsProblemError) return error.problem
  if (error instanceof SettingsConflictError) return { notice: 'settingsConflict', detalle: '' }
  if (error instanceof SettingsDataError) return { notice: 'settingsDamaged', detalle: '' }
  return isAppError(error) ? { notice: 'settingsError', detalle: error.message } : { notice: fallback, detalle: '' }
}

/** Ajustes que también se cambian desde su módulo. */
type ModuleSetting = 'reports' | 'clock' | 'solar' | 'calendar' | 'formats'

/** `editing()`: true while a change only edits the draft (nothing is written), so it applies at once without the saving round. */
function createSettingsStore(repository: SettingsStorage, editing?: () => boolean) {
  let state = { settings: emptySettings(), numberDrafts: {} as SettingsNumberDrafts, revision: null as number | null, ready: false, loading: false, saving: false, error: null as SettingsProblem | null }
  const listeners = new Set<() => void>()
  // While Configuración is open, the app shows its unsaved values (except Notificaciones); Save keeps them, closing without saving drops them.
  let preview: AppSettings | null = null, shown = state
  // The draft of Configuración while it is open: what the app changes meanwhile joins it, so both show the same and it is saved with the rest.
  let editor: { updateFromModule<K extends ModuleSetting>(key: K, patch: Partial<AppSettings[K]>): Promise<boolean> } | null = null
  function refresh() {
    shown = preview ? { ...state, settings: { ...preview, notices: state.settings.notices, noticesAlwaysVisible: state.settings.noticesAlwaysVisible } } : state
    listeners.forEach(listener => listener())
  }
  function update(patch: Partial<typeof state>) { state = { ...state, ...patch }; refresh() }
  return {
    getSnapshot: () => shown,
    /** Configuración está abierta: sus valores sin guardar son los que se ven. */
    previewing: () => preview !== null,
    setPreview(settings: AppSettings | null) { if (settings !== preview) { preview = settings; refresh() } },
    setEditor(draft: typeof editor) { editor = draft },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    async reload() {
      if (state.loading || state.saving) return
      update({ loading: true })
      try { update({ ...await repository.load(), numberDrafts: {}, ready: true, error: null }) }
      catch (error) { update({ ready: false, error: problemOf(error, 'settingsLoadError') }) }
      finally { update({ loading: false }) }
    },
    /** Solo con los ajustes guardados dañados: los guarda aparte y vuelve a los predeterminados. */
    async repair() {
      if (!repository.repair || state.loading || state.saving) return false
      update({ saving: true })
      try { await repository.repair() }
      catch { update({ error: { notice: 'settingsRepairError', detalle: '' } }); return false }
      finally { update({ saving: false }) }
      await this.reload()
      return state.ready
    },
    // Transient editors used by the configuration draft; save remains the persistence boundary.
    setNumberDraft(key: SettingsNumberKey, value: string | null) {
      if (!state.ready || state.loading || state.saving) return
      const numberDrafts = { ...state.numberDrafts }
      if (value === null) delete numberDrafts[key]
      else numberDrafts[key] = value
      update({ numberDrafts })
    },
    commitNumberDraft(key: SettingsNumberKey) {
      if (!state.ready || state.loading || state.saving || state.numberDrafts[key] === undefined) return
      const settings = applySettingsNumberDrafts(state.settings, { [key]: state.numberDrafts[key] })
      const numberDrafts = { ...state.numberDrafts }
      delete numberDrafts[key]
      update({ settings, numberDrafts })
    },
    resetToDefaults() {
      if (!state.ready || state.loading || state.saving) return false
      update({ settings: { ...emptySettings(), savedDesktopViews: state.settings.savedDesktopViews }, numberDrafts: {}, error: null })
      return true
    },
    async save(settings: AppSettings, expectedRevision: number | null) {
      if (!state.ready || state.loading || state.saving) return false
      // A draft edit (a slider being dragged, for one) is one update, so none is dropped and the app follows it smoothly.
      if (editing?.()) {
        try { update({ settings: validateSettings(settings), error: null }); return true } catch (error) { update({ error: problemOf(error, 'settingsSaveError') }); return false }
      }
      update({ saving: true })
      try {
        const copy = validateSettings(settings), revision = await repository.save(copy, expectedRevision)
        update({ settings: copy, revision, error: null })
        return true
      } catch (error) { update({ error: problemOf(error, 'settingsSaveError') }); return false }
      finally { update({ saving: false }) }
    },
    async updateGeneral(patch: Partial<Pick<AppSettings, 'noticesAlwaysVisible'>>) {
      return this.save({ ...state.settings, ...patch }, state.revision)
    },
    async updateNotices(patch: Partial<AppSettings['notices']>) {
      return this.save({ ...state.settings, notices: { ...state.settings.notices, ...patch } }, state.revision)
    },
    async setInitialModule(id: ModuleId, checked: boolean) {
      const selected = state.settings.initialModules ?? []
      const initialModules = SETTINGS_MODULE_IDS.filter(module => module === id ? checked : selected.includes(module))
      return this.save({ ...state.settings, initialModules }, state.revision)
    },
    async updateInitialView(patch: Partial<Pick<AppSettings, 'initialArrangement'>>) {
      return this.save({ ...state.settings, ...patch }, state.revision)
    },
    async updateZoom(patch: Partial<Pick<AppSettings, 'initialZoom' | 'zoomStep'>>) {
      return this.save({ ...state.settings, ...patch }, state.revision)
    },
    async updateMagnet(patch: Partial<Pick<AppSettings, 'magnetByDefault' | 'magnetDistance' | 'magnetAlignEdges'>>) {
      return this.save({ ...state.settings, ...patch }, state.revision)
    },
    async updateAccessibility(patch: Partial<AppSettings['accessibility']>) {
      return this.save({ ...state.settings, accessibility: { ...state.settings.accessibility, ...patch } }, state.revision)
    },
    async updateFormats(patch: Partial<AppSettings['formats']>) {
      return this.updateFromModule('formats', patch)
    },
    async updateCoordinates(coordinates: AppSettings['coordinates']) {
      return this.save({ ...state.settings, coordinates }, state.revision)
    },
    async updateOperations(operations: AppSettings['operations']) {
      return this.save({ ...state.settings, operations }, state.revision)
    },
    async updateRouting(routing: AppSettings['routing']) {
      return this.save({ ...state.settings, routing }, state.revision)
    },
    async updateDrawing(drawing: AppSettings['drawing']) {
      return this.save({ ...state.settings, drawing }, state.revision)
    },
    async updateMap(map: AppSettings['map']) {
      return this.save({ ...state.settings, map }, state.revision)
    },
    async updateClock(patch: Partial<AppSettings['clock']>) {
      return this.updateFromModule('clock', patch)
    },
    async updateSolar(patch: Partial<AppSettings['solar']>) {
      return this.updateFromModule('solar', patch)
    },
    async updateCalendar(patch: Partial<AppSettings['calendar']>) {
      return this.updateFromModule('calendar', patch)
    },
    async updateReports(patch: Partial<AppSettings['reports']>) {
      return this.updateFromModule('reports', patch)
    },
    /** También desde Informes, el Reloj, el Calendario y Sol y crepúsculos: con Configuración abierta va a su borrador. Si otra pestaña ha guardado entretanto, parte de lo suyo. */
    async updateFromModule<K extends ModuleSetting>(key: K, patch: Partial<AppSettings[K]>): Promise<boolean> {
      if (editor) return editor.updateFromModule(key, patch)
      const save = () => this.save({ ...state.settings, [key]: { ...state.settings[key], ...patch } }, state.revision)
      if (await save()) return true
      if (state.error?.notice !== 'settingsConflict') return false
      await this.reload()
      return save()
    },
    async saveDesktopView(name: string, desktop: DesktopViewState) {
      if (!state.ready || state.loading || state.saving) return null
      const id = crypto.randomUUID()
      const saved = await this.save({ ...state.settings, savedDesktopViews: [...state.settings.savedDesktopViews, { id, name, desktop }] }, state.revision)
      return saved ? id : null
    },
  }
}
export type SettingsStore = ReturnType<typeof createSettingsStore>
export type SettingsSnapshot = ReturnType<SettingsStore['getSnapshot']>
/** The controls of Configuración wait while the settings load or save. */
export const blocked = (settings: SettingsSnapshot) => !settings.ready || settings.loading || settings.saving

// Reuse validation and editing operations without writing preferences until Save.
export function createSettingsDraft(source: SettingsStore) {
  let baseRevision: number | null = null
  let savedSettings = emptySettings()
  let committing = false
  const store = createSettingsStore({
    async load() {
      await source.reload()
      const current = source.getSnapshot()
      if (!current.ready || current.error) throw new SettingsProblemError(current.error ?? { notice: 'settingsLoadError', detalle: '' })
      baseRevision = current.revision
      savedSettings = current.settings
      return { settings: current.settings, revision: baseRevision }
    },
    async repair() {
      if (!await source.repair()) throw new SettingsProblemError({ notice: 'settingsRepairError', detalle: '' })
    },
    async save(settings, revision) {
      if (!committing) return revision ?? 0
      if (!await source.save(settings, baseRevision)) throw new SettingsProblemError(source.getSnapshot().error ?? { notice: 'settingsSaveError', detalle: '' })
      baseRevision = source.getSnapshot().revision
      // Lo guardado, no lo que se ve: con la vista previa activa, el snapshot lleva la ubicación anterior y vaciaba el campo de Ubicación.
      savedSettings = validateSettings(settings)
      return baseRevision ?? 0
    },
  }, () => !committing)
  return {
    store,
    getSavedSettings: () => savedSettings,
    async commit(settings: AppSettings) {
      if (store.getSnapshot().saving || committing) return false
      committing = true
      try {
        const saved = await store.save(settings, store.getSnapshot().revision)
        if (saved) for (const key of Object.keys(store.getSnapshot().numberDrafts) as SettingsNumberKey[]) store.setNumberDraft(key, null)
        return saved
      }
      finally { committing = false }
    },
  }
}
let browserSettings: SettingsStore | undefined, browserRepository: SettingsRepository | undefined
export function getSettingsRepository() { return browserRepository ??= new SettingsRepository() }
export function getSettingsStore() { browserSettings ??= createSettingsStore(getSettingsRepository()); return browserSettings }
