import { Checkbox } from '@/components/ui/checkbox'
import { ContextMenu, ContextMenuContent, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { ListFilter, Printer, RefreshCw, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { ReportSelectionResize } from './ReportSelectionResize'
import { notify, toast } from '@/components/ui/sonner'
import { isAppError, NOTIFICACIONES } from '@/features/notices/notificaciones'
import { REPORT_SECTIONS, defaultReportSelection } from './reportSections'
import type { ReportSection, ReportSelection } from './reportSections'
import type { DocumentStore } from './documentStore'
import type { TimerRecord } from '../clock/timerTypes'
import type { ReportPageOptions } from './reportPageOptions'
import { forwardPreviewContextMenu } from './previewContextMenu'
import { REPORT_ORIENTATIONS, REPORT_PREVIEW_SCALES, isReportOrientation, isReportPreviewScale } from '../settings/reportPreferences'
import type { ReportPreferences } from '../settings/reportPreferences'
import { getSettingsStore } from '../settings/settingsStore'
import { useSettings } from '../settings/useSettings'
import { VIEWPORT_ZOOM_MAX, VIEWPORT_ZOOM_MIN } from '@/layout/viewportMath'
import { sizesWithWheel, wheelFactor } from '@/layout/wheelSize'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import { useViewportInteraction } from '@/layout/ViewportContext'
import styles from './reports.module.css'
import toolbarStyles from '@/layout/moduleToolbar.module.css'
import { passEscape } from '@/layout/escapeKey'

export interface ReportsNotice {
  message: string
  detail: string
  busy: boolean
  onRetry: () => Promise<void>
}

// The preview iframe is its own document: give it the app scrollbar and the black canvas around the sheets (preview only; the exported and printed report is untouched).
function applyPreviewLook(node: HTMLIFrameElement, doc: Document) {
  const token = (name: string) => getComputedStyle(node).getPropertyValue(name).trim()
  const style = doc.createElement('style')
  const thumb = '::-webkit-scrollbar-thumb'
  style.textContent = `@media screen { html, body { background: ${token('--color-field')} !important; } }
::-webkit-scrollbar { width: ${token('--scrollbar-size')}; height: ${token('--scrollbar-size')}; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-track:vertical { margin-block: ${token('--scrollbar-handle-clearance')}; }
::-webkit-scrollbar-track:horizontal { margin-inline: ${token('--scrollbar-handle-clearance')}; }
::-webkit-scrollbar-corner { background: transparent; }
${thumb} { border: ${token('--scrollbar-thumb-inset')} solid transparent; border-radius: ${token('--radius-control')}; background: ${token('--color-scrollbar-thumb')}; background-clip: padding-box; }
${thumb}:hover, ${thumb}:active { border-width: ${token('--scrollbar-thumb-inset-hover')}; background-color: ${token('--color-scrollbar-thumb-hover')}; }`
  doc.head.append(style)
}

export function ReportsModule({ store, getTimerRecords, onNoticesChange }: { store: DocumentStore; getTimerRecords: () => readonly TimerRecord[] | null; onNoticesChange: (notice: ReportsNotice | null) => void }) {
  // A group is in the report while any of its fields is on.
  const [selection, setSelection] = useState<ReportSelection>(defaultReportSelection)
  // Changed in Configuración › Informes and in the right-click menu. Only another orientation is a new page: other settings must not redo the report.
  const { orientation, previewScale } = useSettings().settings.reports
  // Size given with Shift + wheel, until another one is chosen in the menu or in Configuración.
  const [previewZoom, setPreviewZoom] = useState<{ scale: number; from: typeof previewScale } | null>(null)
  if (previewZoom && previewZoom.from !== previewScale) setPreviewZoom(null)
  const zoomed = previewZoom?.scale ?? null
  const [shownScale, setShownScale] = useState(1)
  const pageOptions = useMemo<ReportPageOptions>(() => ({ orientation }), [orientation])
  const { blocked } = useViewportInteraction()
  const [preview, setPreview] = useState<Awaited<ReturnType<DocumentStore['generateReport']>>>(null)
  const [previewSettings, setPreviewSettings] = useState<{ selection: ReportSelection; pageOptions: ReportPageOptions } | null>(null)
  const [selectionOpen, setSelectionOpen] = useState(true)
  const [selectionWidth, setSelectionWidth] = useState(42)
  const workspace = useRef<HTMLDivElement>(null)
  const [sheetContainer, setSheetContainer] = useState<HTMLDivElement | null>(null)
  const [saveError, setSaveError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [previewReady, setPreviewReady] = useState(false)
  const saveRequest = useRef(false)
  const generationRequest = useRef(false)
  const selectionButton = useRef<HTMLButtonElement>(null)
  const selectionPanel = useRef<HTMLDivElement>(null)
  const mounted = useRef(false)
  const [generation] = useState(() => store.getSnapshot().documentGeneration)
  const noticeId = 'report-' + generation
  const isCurrent = useCallback(() => {
    const snapshot = store.getSnapshot()
    return mounted.current && snapshot.active && !snapshot.replacing && snapshot.documentGeneration === generation
  }, [store, generation])
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; toast.dismiss(noticeId) }
  }, [noticeId])
  const frame = useRef<HTMLIFrameElement>(null)
  const previewDocument = useRef<Document | null>(null)
  const fitPreview = useCallback(() => {
    const node = frame.current, doc = node?.contentDocument, main = doc?.querySelector<HTMLElement>('main.report-pages')
    const page = main?.querySelector<HTMLElement>('.report-page')
    if (!doc || doc !== previewDocument.current || !main || !page?.offsetWidth) return
    let wrapper = doc.querySelector<HTMLElement>('.report-preview')
    if (!wrapper) {
      wrapper = doc.createElement('div'); wrapper.className = 'report-preview'
      main.before(wrapper); wrapper.append(main)
    }
    const width = page.offsetWidth
    const scale = zoomed ?? (previewScale === 'actual' ? 1 : Math.min(1, Math.max(1, doc.documentElement.clientWidth) / width))
    wrapper.style.setProperty('--preview-width', width + 'px')
    wrapper.style.setProperty('--preview-scale', String(scale))
    wrapper.style.setProperty('--preview-height', main.scrollHeight * scale + 'px')
  }, [previewScale, zoomed])
  // What is under the pointer stays under it.
  const sizePreview = useRef<(event: WheelEvent) => void>(() => {})
  useEffect(() => {
    sizePreview.current = event => {
      const doc = previewDocument.current, wrapper = doc?.querySelector<HTMLElement>('.report-preview'), view = doc?.scrollingElement
      const before = Number(wrapper?.style.getPropertyValue('--preview-scale'))
      if (!wrapper || !view || !before || blocked) return
      const scale = Math.min(VIEWPORT_ZOOM_MAX, Math.max(VIEWPORT_ZOOM_MIN, before * wheelFactor(event, view.clientHeight))), ratio = scale / before
      const left = (view.scrollLeft + event.clientX) * ratio - event.clientX, top = (view.scrollTop + event.clientY) * ratio - event.clientY
      wrapper.style.setProperty('--preview-height', parseFloat(wrapper.style.getPropertyValue('--preview-height')) * ratio + 'px')
      wrapper.style.setProperty('--preview-scale', String(scale))
      view.scrollTo({ left, top, behavior: 'instant' })
      setPreviewZoom({ scale, from: previewScale }); setShownScale(scale)
    }
  }, [blocked, previewScale])
  useEffect(() => {
    const node = frame.current
    if (!node) return
    const observer = new ResizeObserver(fitPreview)
    observer.observe(node)
    fitPreview()
    return () => observer.disconnect()
  }, [preview?.report.filename, fitPreview])
  async function loadPreview(node: HTMLIFrameElement) {
    const doc = node.contentDocument
    if (!doc) return
    applyPreviewLook(node, doc)
    forwardPreviewContextMenu(node, doc)
    doc.addEventListener('wheel', event => {
      if (sizesWithWheel(event)) { event.preventDefault(); sizePreview.current(event) }
    }, { passive: false })
    try {
      const { waitForReportFonts } = await import('./reportEngine')
      if (frame.current !== node || node.contentDocument !== doc) return
      await waitForReportFonts(doc)
      if (frame.current !== node || node.contentDocument !== doc) return
      previewDocument.current = doc
      fitPreview(); setPreviewReady(true)
    } catch {
      if (frame.current !== node || node.contentDocument !== doc) return
      previewDocument.current = null
      setPreviewReady(false)
      if (isCurrent()) notify('reportPreview', {}, { id: noticeId })
    }
  }
  const any = Object.values(selection).some(fields => fields && fields.length)
  const previewCurrent = Boolean(preview && previewSettings?.selection === selection && previewSettings.pageOptions === pageOptions)
  function toggleField(section: ReportSection, field: string, checked: boolean) {
    setSelection(current => ({ ...current, [section]: checked ? [...(current[section] ?? []), field] : (current[section] ?? []).filter(value => value !== field) }))
  }
  const generate = useCallback(async () => {
    if (!any || !isCurrent() || generationRequest.current || saveRequest.current) return
    generationRequest.current = true
    setGenerating(true)
    try {
      const timerRecords = selection.timers?.length ? getTimerRecords() : undefined
      const generated = await store.generateReport(selection, timerRecords, pageOptions)
      if (!generated || !isCurrent()) return
      setPreviewReady(false); setPreview(generated); setSaveError(false)
      setPreviewSettings({ selection, pageOptions })
    } catch (error) {
      if (isCurrent()) notify('reportGenerate', { detalle: isAppError(error) ? error.message : '' }, { id: noticeId })
    }
    finally { generationRequest.current = false; setGenerating(false) }
  }, [any, store, isCurrent, selection, pageOptions, getTimerRecords, noticeId])
  // Selection changes refresh an existing report; document edits remain explicit.
  useEffect(() => {
    if (!preview || previewCurrent || !any || saving) return
    const timer = setTimeout(() => { void generate() }, 200)
    return () => clearTimeout(timer)
  }, [preview, previewCurrent, any, saving, generate])
  useEffect(() => {
    if (selectionOpen) selectionPanel.current?.focus()
  }, [selectionOpen, sheetContainer])
  const save = useCallback(async () => {
    if (!preview || !previewCurrent || !isCurrent() || saveRequest.current || generationRequest.current) return
    saveRequest.current = true
    setSaving(true)
    try {
      await store.saveGeneratedReport(preview.report)
      if (isCurrent()) setSaveError(false)
    } catch {
      if (isCurrent()) { setSaveError(true); notify('reportSave', {}, { id: noticeId }) }
    }
    finally { saveRequest.current = false; setSaving(false) }
  }, [preview, previewCurrent, store, isCurrent, noticeId])
  useEffect(() => {
    onNoticesChange(saveError ? { message: NOTIFICACIONES.reportSave.text, detail: NOTIFICACIONES.reportSave.detalle, busy: generating || saving, onRetry: save } : null)
  }, [saveError, generating, saving, save, onNoticesChange])
  useEffect(() => () => onNoticesChange(null), [onNoticesChange])
  async function changeSettings(patch: Partial<ReportPreferences>) {
    if (!await getSettingsStore().updateReports(patch) && isCurrent()) notify('settingsError', { detalle: 'No se pudo guardar el ajuste de Informes.' }, { id: noticeId })
  }
  return <ContextMenu><ContextMenuTrigger asChild disabled={blocked}><div className={`reports-module ${styles.base}`} data-minimum-scroll-content style={{ '--report-selection-width': selectionWidth + 'cqi' } as CSSProperties}>
    <header className={`${toolbarStyles.base} ${styles.toolbar}`} aria-label="Acciones del informe">
      <Button ref={selectionButton} aria-label="Contenido del informe" title="Contenido del informe" aria-expanded={selectionOpen} aria-controls={`report-selection-${generation}`} onClick={() => setSelectionOpen(open => !open)}><ListFilter aria-hidden="true" /></Button>
      <Button disabled={!any || saving || generating} aria-label="Actualizar informe" title="Actualizar informe" aria-busy={generating} onClick={() => { void generate() }}><RefreshCw aria-hidden="true" /></Button>
      <Button disabled={!previewCurrent || saving || generating} aria-label="Guardar informe" title="Guardar informe" aria-busy={saving} onClick={() => { void save() }}><Save aria-hidden="true" /></Button>
      <Button disabled={!previewCurrent || !previewReady || saving || generating} aria-label="Imprimir / PDF" title="Imprimir / PDF" onClick={() => {
        try {
          const target = frame.current?.contentWindow
          if (!target) throw new Error('Vista previa no disponible.')
          target.print()
        } catch { notify('reportPrint', {}, { id: noticeId }) }
      }}><Printer aria-hidden="true" /></Button>
    </header>
    <div ref={workspace} className={styles.workspace} data-selection-open={selectionOpen}>
      <div ref={setSheetContainer} className={styles.selectionSlot} />
      {sheetContainer && <Sheet open={selectionOpen} onOpenChange={open => {
        setSelectionOpen(open)
        if (!open && selectionOpen) selectionButton.current?.focus()
      }} modal={false}>
        <SheetContent ref={selectionPanel} id={`report-selection-${generation}`} container={sheetContainer} side="left" forceMount showCloseButton={false} className={styles.selectionSheet}
          inert={!selectionOpen} aria-hidden={!selectionOpen || undefined} aria-describedby={undefined}
          onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
          onInteractOutside={event => event.preventDefault()}
          // Docked in the window: Esc only closes it from inside Informes, not from another window.
          onEscapeKeyDown={event => { if (!workspace.current?.closest('.module-frame')?.contains(document.activeElement)) passEscape(event) }}>
          <SheetBody className={styles.selectionBody}>
            <SheetHeader className="visually-hidden"><SheetTitle>Contenido del informe</SheetTitle></SheetHeader>
            <div className="reports-sections">
              {(Object.entries(REPORT_SECTIONS) as [ReportSection, typeof REPORT_SECTIONS[ReportSection]][]).map(([id, section]) => <fieldset key={id} disabled={generating || saving}>
                <legend>{section.title}</legend>
                <div className={styles.fields}>
                  {Object.entries(section.fields).map(([field, label]) => <label key={field}><Checkbox disabled={generating || saving} checked={selection[id]?.includes(field) ?? false} onCheckedChange={nextChecked => toggleField(id, field, nextChecked)} />{label}</label>)}
                </div>
              </fieldset>)}
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>}
      <ReportSelectionResize value={selectionWidth} onChange={setSelectionWidth} container={workspace} controls={`report-selection-${generation}`} disabled={!selectionOpen || generating || saving} className={styles.resizeHandle} />
      <section className={styles.preview} aria-label="Vista previa del informe" aria-busy={generating}>
        {preview && <iframe key={preview.report.filename} ref={frame} title="Vista previa del informe" hidden={!previewCurrent} sandbox="allow-same-origin allow-modals" srcDoc={preview.report.html} onLoad={event => { void loadPreview(event.currentTarget) }} />}
        {!previewCurrent && <p className={styles.empty} role="status">{generating ? 'Actualizando informe…' : !any ? 'Selecciona el contenido del informe.' : preview ? 'Actualiza el informe para ver la selección.' : 'Vista previa'}</p>}
      </section>
    </div>
    <PointerFeedback value={shownScale} text={Math.round(shownScale * 100) + ' %'} />
  </div></ContextMenuTrigger>
    <ContextMenuContent aria-label="Informes">
      <ContextMenuRadioGroup aria-label="Orientación del informe" value={orientation} onValueChange={value => { if (isReportOrientation(value)) void changeSettings({ orientation: value }) }}>
        {REPORT_ORIENTATIONS.map(option => <ContextMenuRadioItem key={option.value} value={option.value}>{option.label}</ContextMenuRadioItem>)}
      </ContextMenuRadioGroup>
      <ContextMenuSeparator />
      <ContextMenuRadioGroup aria-label="Tamaño de la vista previa" value={zoomed === null ? previewScale : ''} onValueChange={value => { setPreviewZoom(null); if (isReportPreviewScale(value)) void changeSettings({ previewScale: value }) }}>
        {REPORT_PREVIEW_SCALES.map(option => <ContextMenuRadioItem key={option.value} value={option.value}>{option.label}</ContextMenuRadioItem>)}
      </ContextMenuRadioGroup>
    </ContextMenuContent>
  </ContextMenu>
}
