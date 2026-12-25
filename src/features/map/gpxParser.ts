import type { GpxData } from './gpx'
import { INPUT_BUDGETS } from '../../domain/input/inputBudgets'
import { parseGpxDocument, toGpxData } from './gpxDocument'

/** Geometría para el mapa. Desde el paso 1 (17-12) sale del modelo completo (`gpxDocument.ts`), con el mismo resultado. */
export function parseGpx(text: string, availablePoints: number = INPUT_BUDGETS.gpxPoints): GpxData {
  return toGpxData(parseGpxDocument(text, availablePoints))
}
