import { Select } from '@/components/ui/select'
import { blocked } from './settingsStore'
import type { SettingsSnapshot, SettingsStore } from './settingsStore'
import { REPORT_ORIENTATIONS, REPORT_PREVIEW_SCALES, isReportOrientation, isReportPreviewScale } from './reportPreferences'
import styles from './settings.module.css'

// Same options as the module's right-click menu.
export function ReportSettings({ store, settings }: { store: SettingsStore; settings: SettingsSnapshot }) {
  const { orientation, previewScale } = settings.settings.reports
  const disabled = blocked(settings)
  return <>
    <label className={styles.drawingOption}>Orientación<Select sizeToOptions aria-label="Orientación del informe" disabled={disabled} value={orientation} options={REPORT_ORIENTATIONS}
      onValueChange={value => { if (!disabled && isReportOrientation(value)) void store.updateReports({ orientation: value }) }} /></label>
    <label className={styles.drawingOption}>Vista previa<Select sizeToOptions aria-label="Tamaño de la vista previa" disabled={disabled} value={previewScale} options={REPORT_PREVIEW_SCALES}
      onValueChange={value => { if (!disabled && isReportPreviewScale(value)) void store.updateReports({ previewScale: value }) }} /></label>
  </>
}
