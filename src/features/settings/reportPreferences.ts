import { DEFAULT_REPORT_PAGE } from '../document/reportPageOptions'
import type { ReportPageOptions } from '../document/reportPageOptions'
import { field, isObject } from './drawingPreferences'

/** Hoja del informe y tamaño de su vista previa; se cambian en Configuración › Informes y con el clic derecho del módulo. */
export interface ReportPreferences { orientation: ReportPageOptions['orientation']; previewScale: 'fit' | 'actual' }
export const REPORT_ORIENTATIONS: { value: ReportPreferences['orientation']; label: string }[] = [{ value: 'portrait', label: 'A4 vertical' }, { value: 'landscape', label: 'A4 horizontal' }]
export const REPORT_PREVIEW_SCALES: { value: ReportPreferences['previewScale']; label: string }[] = [{ value: 'actual', label: 'Ancho real' }, { value: 'fit', label: 'Ancho de ventana' }]

export function defaultReportPreferences(): ReportPreferences { return { orientation: DEFAULT_REPORT_PAGE.orientation, previewScale: 'fit' } }

export const isReportOrientation = (value: unknown): value is ReportPreferences['orientation'] => REPORT_ORIENTATIONS.some(option => option.value === value)
export const isReportPreviewScale = (value: unknown): value is ReportPreferences['previewScale'] => REPORT_PREVIEW_SCALES.some(option => option.value === value)

/** Lo que falta (ajustes anteriores) toma su valor inicial; un valor no válido invalida la configuración, como en el resto. */
export function validateReportPreferences(value: unknown): ReportPreferences {
  const base = defaultReportPreferences()
  const orientation = isObject(value) ? field(value, 'orientation', base.orientation, isReportOrientation) : undefined
  const previewScale = isObject(value) ? field(value, 'previewScale', base.previewScale, isReportPreviewScale) : undefined
  if (orientation === undefined || previewScale === undefined) throw new Error('La configuración de Informes no es válida.')
  return { orientation, previewScale }
}
