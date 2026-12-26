import type { BoardImageResult } from './boardTypes'
import { checkFileBytes, checkImageDimensions, INPUT_BUDGETS, InputBudgetError } from '../../domain/input/inputBudgets'
import { readImageDimensions } from './imageDimensions'

const TOO_LARGE = 'La imagen es demasiado grande.', UNREADABLE = 'No se pudo abrir la imagen.'

export async function loadBoardImage(file: File): Promise<BoardImageResult> {
  try { checkFileBytes(file.size, 'image') }
  catch { return { success: false, message: TOO_LARGE, detail: `Admite hasta ${INPUT_BUDGETS.imageBytes / (1024 * 1024)} MB.` } }
  if (!['image/png', 'image/jpeg'].includes(file.type)) return { success: false, message: 'La imagen debe ser JPG o PNG.' }
  try {
    const { width, height } = await readImageDimensions(file)
    checkImageDimensions(width, height)
  } catch (error) {
    return error instanceof InputBudgetError ? { success: false, message: TOO_LARGE, detail: error.message } : { success: false, message: UNREADABLE }
  }
  let source: ImageBitmap | undefined
  try {
    source = await createImageBitmap(file)
    if (source.width <= 0 || source.height <= 0) throw new Error('Dimensiones inválidas')
    let image = source
    const longest = Math.max(source.width, source.height)
    if (longest > 4096) {
      image = await createImageBitmap(source, {
        resizeWidth: Math.max(1, Math.round(source.width * 4096 / longest)),
        resizeHeight: Math.max(1, Math.round(source.height * 4096 / longest)),
        resizeQuality: 'high',
      })
      source.close()
    }
    source = undefined
    let disposed = false
    return { success: true, image, width: image.width, height: image.height,
      dispose() { if (!disposed) { disposed = true; image.close() } },
    }
  } catch {
    source?.close()
    return { success: false, message: UNREADABLE }
  }
}
