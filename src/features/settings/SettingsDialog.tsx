import type { CSSProperties } from 'react'
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { touchPointer } from '@/platform/touchInput'
import { MapPin, RefreshCw, Search, Settings } from 'lucide-react'
import { AlertDialogForm } from '@/components/ui/alert-dialog'
import { Dialog } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputGroup } from '@/components/ui/input-group'
import { Select } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetBody, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { MODULE_REGISTRY } from '@/layout/moduleRegistry'
import { GeneralSettings } from './GeneralSettings'
import { MagnetSettings } from './MagnetSettings'
import { AccessibilitySettings } from './AccessibilitySettings'
import { NoticeSettings } from './NoticeSettings'
import { InitialViewSettings } from './InitialViewSettings'
import { ZoomSettings } from './ZoomSettings'
import { CoordinateSettings } from './CoordinateSettings'
import { ModuleZoomSetting } from './ModuleZoomSetting'
import { OperationsSettings } from './OperationsSettings'
import { MapSettings } from './MapSettings'
import { RoutingSettings } from './RoutingSettings'
import { ReportSettings } from './ReportSettings'
import { ClockSettings } from './ClockSettings'
import { SolarSettings } from './SolarSettings'
import { BearingSetting, BoardBackgroundSetting, CanvasColorsSetting, BoardGridSetting, BoardScaleSetting, BoardUnitSetting, PinSetting, SelectionOpacitySetting } from './DrawingSettings'
import { SavedViewsSettings } from './SavedViewsSettings'
import type { DesktopViewsController } from './savedDesktopViews'
import { SETTINGS_MODULE_IDS } from './settingsModuleOrder'
import { timeZoneOptions } from '@/platform/timeZones'
import { useUnsavedWork } from '@/platform/unsavedWork'
import { notify, toast } from '@/components/ui/sonner'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { FileDialogContent } from '../document/FileDialog'
import { StoragePermissionsPanel } from '../document/PermissionsDialog'
import { useMapSearch } from '../map/useMapSearch'
import { createSettingsDraft, getSettingsStore } from './settingsStore'
import type { SettingsStore } from './settingsStore'
import { createLocationDraft, parseLocationDraft } from './locationDraft'
import type { LocationDraft } from './locationDraft'
import { applySettingsNumberDrafts } from './settingsNumberDrafts'
import { settingsEqual } from './settingsEquality'
import { SettingsUnsavedDialog } from './SettingsExitActions'
import { SettingsSidebarResize } from './SettingsSidebarResize'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import styles from './settings.module.css'

// Orden de Angie (17-12) en tres bloques separados por una línea: generales, comportamiento y módulos.
const settingsSections = [
  { id: 'general', label: 'General' },
  { id: 'storage', label: 'Almacenamiento y permisos' },
  { id: 'location', label: 'Ubicación' },
  { id: 'accessibility', label: 'Accesibilidad' },
  { id: 'views', label: 'Vistas' },
  { id: 'notices', label: 'Notificaciones', separatorBefore: true },
  { id: 'magnet', label: 'Imán' },
  { id: 'zoom', label: 'Zoom' },
  ...SETTINGS_MODULE_IDS
    .map((id, index) => ({ id, label: MODULE_REGISTRY[id].name, separatorBefore: index === 0 })),
] as const
export type SettingsSection = typeof settingsSections[number]['id']
const placeKinds: Record<string, string> = { city: 'Ciudad', town: 'Localidad', village: 'Localidad', hamlet: 'Núcleo de población', municipality: 'Municipio', province: 'Provincia', state: 'Región', country: 'País', suburb: 'Barrio' }
export function SettingsDialog({ initialSection = 'general', onClose, onCloseFocus, store: source = getSettingsStore(), desktopViews }: {
  initialSection?: SettingsSection; onClose: () => void; onCloseFocus: () => void; store?: SettingsStore; desktopViews?: DesktopViewsController
}) {
  const draft = useMemo(() => createSettingsDraft(source), [source])
  const store = draft.store
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [section, setSection] = useState(initialSection)
  const [sheetContainer, setSheetContainer] = useState<HTMLDivElement | null>(null)
  const panelId = useId()
  const [unsaved, setUnsaved] = useState(false)
  // Ancho del menú lateral; se puede cambiar con el separador durante la sesión de Configuración.
  const [sidebarWidth, setSidebarWidth] = useState(176)
  const base = useRef<HTMLDivElement>(null)
  const sidebarId = useId()
  const [confirmDialog, confirm] = useConfirmDialog()
  const savedSettings = draft.getSavedSettings()
  const [locationEdit, setLocationEdit] = useState(() => ({ baseline: savedSettings, value: createLocationDraft(savedSettings.location) }))
  if (locationEdit.baseline !== savedSettings) setLocationEdit({ baseline: savedSettings, value: createLocationDraft(savedSettings.location) })
  const location = locationEdit.baseline === savedSettings ? locationEdit.value : createLocationDraft(savedSettings.location)
  const [, locationNotice] = useValidationNotice()
  function hasChanges() {
    const current = store.getSnapshot(), saved = draft.getSavedSettings()
    return current.ready && (!settingsEqual(applySettingsNumberDrafts(current.settings, current.numberDrafts), saved)
      || Object.values(current.numberDrafts).some(text => !text.trim() || !Number.isFinite(Number(text)))
      || !settingsEqual(location, createLocationDraft(saved.location)))
  }
  const dirty = hasChanges()
  useUnsavedWork('settings', dirty)
  const exitActions = useRef({ save: () => {}, close: () => {} })
  const noticeId = useId()
  useEffect(() => { void store.reload() }, [store])
  // Every change shows at once in the app (Notificaciones excepted); closing without saving goes back to the saved values.
  useEffect(() => {
    if (!snapshot.ready) return
    let previewLocation = snapshot.settings.location
    try { previewLocation = parseLocationDraft(location) } catch { /* coordenadas a medio escribir: se mantiene la anterior */ }
    try { source.setPreview({ ...applySettingsNumberDrafts(snapshot.settings, snapshot.numberDrafts), location: previewLocation }) } catch { source.setPreview({ ...snapshot.settings, location: previewLocation }) }
  }, [source, snapshot.ready, snapshot.settings, snapshot.numberDrafts, location])
  useEffect(() => { source.setEditor(store); return () => { source.setEditor(null); source.setPreview(null) } }, [source, store])
  useEffect(() => { if (snapshot.error && !snapshot.loading && !snapshot.saving) notify(snapshot.error.notice, { detalle: snapshot.error.detalle }, { id: noticeId }) }, [snapshot.error, snapshot.loading, snapshot.saving, noticeId])
  useEffect(() => () => { toast.dismiss(noticeId) }, [noticeId])
  if (unsaved && snapshot.ready && !dirty) setUnsaved(false)
  useLayoutEffect(() => { exitActions.current = { save: () => { void save(true) }, close: discardAndClose } })
  function changeLocation(patch: Partial<LocationDraft>) {
    setLocationEdit(current => ({ ...current, value: { ...current.value, ...patch } }))
  }
  function resetDefaults() {
    if (store.resetToDefaults()) {
      setLocationEdit({ baseline: draft.getSavedSettings(), value: createLocationDraft(null) })
      locationNotice(null)
      setUnsaved(false)
    }
  }
  async function repair() { if (await store.repair()) notify('settingsRepaired') }
  function discardAndClose() {
    if (store.getSnapshot().saving) return
    setUnsaved(false)
    onClose()
  }
  function close() {
    if (store.getSnapshot().saving) return
    if (!hasChanges()) { discardAndClose(); return }
    setUnsaved(true)
  }
  async function save(closeAfter = false) {
    const current = store.getSnapshot()
    if (!current.ready || current.loading || current.saving) return
    try {
      const settings = applySettingsNumberDrafts({ ...current.settings, location: parseLocationDraft(location) }, current.numberDrafts)
      locationNotice(null)
      if (!await draft.commit(settings)) return
      setUnsaved(false)
      notify('settingsSaved')
      if (closeAfter) onClose()
    } catch (error) { locationNotice(error instanceof Error ? error.message : 'No se pudo guardar la ubicación.') }
  }
  return <Dialog.Root open modal={false} onOpenChange={open => { if (!open) close() }}>
    <FileDialogContent title="Configuración" icon={Settings} onClose={close} modal={false} dismissOnOutside={false} allEdges width={744} height={520} className={styles.dialog}
      onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
      <div ref={base} className={styles.base} style={{ '--settings-sidebar-width': sidebarWidth + 'px' } as CSSProperties}>
        <div className={styles.sidebarSlot}>
          <div ref={setSheetContainer} id={sidebarId} className={styles.sidebarSheet} />
          <SettingsSidebarResize width={sidebarWidth} onChange={setSidebarWidth} container={base} controls={sidebarId} />
        </div>
        {sheetContainer && <Sheet open modal={false}>
          <SheetContent container={sheetContainer} side="left" showCloseButton={false} className={styles.sidebar}
            aria-describedby={undefined} onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
            onInteractOutside={event => event.preventDefault()} onEscapeKeyDown={event => { event.preventDefault(); close() }}>
            <SheetTitle className="visually-hidden">Secciones de configuración</SheetTitle>
            <SheetBody>
              <nav className={styles.sections} aria-label="Secciones de configuración">
                {settingsSections.map(item => <Fragment key={item.id}>
                  {'separatorBefore' in item && item.separatorBefore && <Separator className={styles.sectionSeparator} />}
                  <Button appearance="integrated" disabled={snapshot.saving}
                    aria-current={section === item.id ? 'page' : undefined} aria-controls={panelId} onClick={() => setSection(item.id)}>{item.label}</Button>
                </Fragment>)}
              </nav>
            </SheetBody>
          </SheetContent>
        </Sheet>}
        <div id={panelId} className={styles.content}>
          <h2 className={styles.title}>{settingsSections.find(item => item.id === section)?.label}</h2>
          {/* Only the open section is drawn: the hidden ones re-rendered at every slider step and made it go in jerks. */}
          {section === 'zoom' && <section className={styles.panel} aria-label="Zoom">
            <ZoomSettings store={store} />
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {section === 'views' && <section className={styles.panel} aria-label="Vistas">
            <fieldset className={styles.settingsGroup}>
              <legend>Vista inicial</legend>
              <InitialViewSettings store={store} />
            </fieldset>
            <SavedViewsSettings store={store} desktopViews={desktopViews} />
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {section === 'general' && <section className={styles.panel} aria-label="General">
            <GeneralSettings store={store} onReset={() => confirm('settingsReset', resetDefaults)} onRepair={() => confirm('settingsRepair', () => { void repair() })} />
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {SETTINGS_MODULE_IDS.filter(id => id === section).map(id => <section key={id} className={styles.panel} aria-label={MODULE_REGISTRY[id].name}>
            <ModuleZoomSetting id={id} />
            {id === 'coordinates' && <CoordinateSettings store={store} />}
            {id === 'operations' && <OperationsSettings store={store} />}
            {id === 'map' && <MapSettings store={store} settings={snapshot} />}
            {id === 'map' && <RoutingSettings store={store} />}
            {id === 'reports' && <ReportSettings store={store} settings={snapshot} />}
            {id === 'clock' && <ClockSettings store={store} settings={snapshot} />}
            {id === 'solar' && <SolarSettings store={store} settings={snapshot} />}
            {id === 'board' && <BoardBackgroundSetting store={store} settings={snapshot} />}
            {id === 'board' && <BoardScaleSetting store={store} settings={snapshot} />}
            {id === 'board' && <BoardUnitSetting store={store} settings={snapshot} />}
            {id === 'board' && <BoardGridSetting store={store} settings={snapshot} />}
            {(id === 'board' || id === 'plan') && <PinSetting store={store} module={id} settings={snapshot} />}
            {(id === 'board' || id === 'plan') && <SelectionOpacitySetting store={store} module={id} settings={snapshot} />}
            {(id === 'board' || id === 'plan') && <CanvasColorsSetting store={store} settings={snapshot} />}
            {id === 'plan' && <BearingSetting store={store} settings={snapshot} />}
            {(id === 'reports' || id === 'clock' || id === 'solar' || id === 'coordinates' || id === 'operations' || id === 'map' || id === 'board' || id === 'plan') && snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>)}
          {section === 'magnet' && <section className={styles.panel} aria-label="Imán">
            <MagnetSettings store={store} />
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {section === 'notices' && <section className={styles.panel} aria-label="Notificaciones">
            <NoticeSettings store={store} />
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {section === 'accessibility' && <section className={styles.panel} aria-label="Accesibilidad">
            <AccessibilitySettings store={store} />
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {section === 'location' && <section className={styles.panel} aria-label="Ubicación predeterminada" data-minimum-scroll-content>
            {snapshot.ready ? <LocationSettings value={location} onChange={changeLocation} disabled={snapshot.saving || snapshot.loading} onSave={() => { void save() }} /> : snapshot.loading ? <p role="status">Consultando…</p> : null}
            {snapshot.error && <Button disabled={snapshot.loading || snapshot.saving} onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" />Recargar configuración</Button>}
          </section>}
          {section === 'storage' && <section className={styles.panel} aria-label="Almacenamiento y permisos">
            <StoragePermissionsPanel />
          </section>}
        </div>
        <footer className={styles.footer}>
          {/* Aplicar saves and stays; Guardar saves and closes; Cerrar closes (it warns about unsaved changes). */}
          <Button disabled={!snapshot.ready || snapshot.loading || snapshot.saving || !dirty} onClick={() => { void save() }}>Aplicar</Button>
          <Button disabled={!snapshot.ready || snapshot.loading || snapshot.saving} onClick={() => { if (dirty) void save(true); else discardAndClose() }}>Guardar</Button>
          <Button disabled={snapshot.saving} onClick={close}>Cerrar</Button>
        </footer>
      </div>
    </FileDialogContent>
    {unsaved && <SettingsUnsavedDialog store={store} onSave={() => exitActions.current.save()} onDiscard={() => exitActions.current.close()} onCancel={() => setUnsaved(false)} />}
    {confirmDialog}
  </Dialog.Root>
}

function LocationSettings({ value, onChange, disabled, onSave }: { value: LocationDraft; onChange: (patch: Partial<LocationDraft>) => void; disabled: boolean; onSave: () => void }) {
  const { coordinates, query, zone } = value
  const zones = useMemo(() => timeZoneOptions(zone), [zone])
  const search = useMapSearch('app-settings')
  const searchNotice = useId()
  useEffect(() => { if (search.state.status === 'error') notify(search.state.notice, {}, { id: searchNotice }) }, [search.state, searchNotice])
  useEffect(() => () => { toast.dismiss(searchNotice) }, [searchNotice])
  return <div className={styles.location}>
    <form className={styles.search} aria-label="Buscar localidad" onSubmit={event => { event.preventDefault(); if (!disabled && query.trim()) void search.search(query.trim()) }}>
      <InputGroup>
        <Input autoFocus={!touchPointer()} aria-label="Localidad" maxLength={160} value={query} autoComplete="off" disabled={disabled} onChange={event => { onChange({ query: event.target.value }); search.reset() }} />
        <Button type="submit" appearance="integrated" aria-label={search.state.status === 'loading' ? 'Buscando localidad' : 'Buscar localidad'} disabled={disabled || !query.trim() || search.state.status === 'loading'}><Search aria-hidden="true" /></Button>
      </InputGroup>
    </form>
    {search.state.status === 'results' && <div>
      <div className={styles.results} role="group" aria-label="Resultados de búsqueda">
        {search.state.places.map(place => <Button key={place.id} className={styles.result} disabled={disabled} onClick={() => { onChange({ query: place.name, coordinates: `${place.latitude}, ${place.longitude}` }); search.reset() }}>
          <MapPin aria-hidden="true" /><span>{place.kind && `${placeKinds[place.kind] ?? place.kind} · `}{place.label}<small className={styles.resultCoordinates}>{place.latitude.toFixed(5)}, {place.longitude.toFixed(5)}</small></span>
        </Button>)}
      </div>
      <div className={styles.attribution}><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a> · <a href="https://nominatim.org" target="_blank" rel="noopener noreferrer">Nominatim</a></div>
    </div>}
    {search.state.status === 'empty' && <p role="status">No se encontraron localidades.</p>}
    <AlertDialogForm className={styles.form} aria-label="Guardar ubicación predeterminada" onSubmit={event => { event.preventDefault(); if (!disabled) onSave() }}>
      <label>Coordenadas<Input aria-label="Coordenadas de la ubicación" value={coordinates} disabled={disabled} onChange={event => onChange({ coordinates: event.target.value })} /></label>
      <label>Zona horaria<Select sizeToOptions aria-label="Zona horaria" value={zone} onValueChange={zone => onChange({ zone })} options={zones} disabled={disabled} /></label>
    </AlertDialogForm>
  </div>
}
