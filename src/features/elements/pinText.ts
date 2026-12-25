const MAX_PIN_TEXT_LENGTH = 10
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** Maximum length of a pin's name (Angie, 24-12); the TXT drawn as a pin keeps its own, shorter one. */
export const PIN_NAME_LENGTH = 20

function measurePinText(value: string, max = MAX_PIN_TEXT_LENGTH) {
  let length = 0
  for (const { index } of characters.segment(value)) {
    if (length === max) return { length, end: index }
    length++
  }
  return { length, end: value.length }
}

export function limitPinText(value: string, max?: number) {
  return value.slice(0, measurePinText(value, max).end)
}

export function pinTextLength(value: string) {
  return measurePinText(value).length
}

export function pinTextFontSize(value: string) {
  return Math.min(48, 64 / Math.max(1, pinTextLength(value)))
}
