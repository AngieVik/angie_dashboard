import { useRef } from 'react'
import type { ChangeEventHandler, ClipboardEventHandler } from 'react'
import { notify } from './sonner/toast'
import { INPUT_BUDGETS, TEXT_LIMIT_DETAIL, textLimitMessage } from '../../domain/input/inputBudgets'

export interface TextInputBudget { limit: number; onReject?: (message: string, detail: string) => void }
type Field = HTMLInputElement | HTMLTextAreaElement

/** Reject a whole edit/paste, including drafts, before a consumer stores it. */
export function useTextInputBudget<T extends Field>({ value, defaultValue, maxLength, inputBudget, onChange, onPaste }: {
  value?: string | number | readonly string[]; defaultValue?: string | number | readonly string[]
  maxLength?: number; inputBudget?: TextInputBudget
  onChange?: ChangeEventHandler<T>; onPaste?: ClipboardEventHandler<T>
}) {
  const previous = useRef(String(value ?? defaultValue ?? ''))
  const limit = Math.min(INPUT_BUDGETS.textCharacters, inputBudget?.limit ?? Infinity, maxLength !== undefined && maxLength >= 0 ? maxLength : Infinity)
  function reject(length: number) {
    if (length <= limit) return false
    const message = textLimitMessage(limit)
    if (inputBudget?.onReject) inputBudget.onReject(message, TEXT_LIMIT_DETAIL)
    else notify('inputBudget', { detalle: message, ampliado: TEXT_LIMIT_DETAIL }, { id: 'input-budget' })
    return true
  }
  return {
    onChange: ((event) => {
      if (reject(event.currentTarget.value.length)) {
        event.currentTarget.value = String(value ?? previous.current)
        return
      }
      previous.current = event.currentTarget.value
      onChange?.(event)
    }) as ChangeEventHandler<T>,
    onPaste: ((event) => {
      const field = event.currentTarget
      const pasted = event.clipboardData.getData('text/plain')
      const selected = (field.selectionEnd ?? field.value.length) - (field.selectionStart ?? 0)
      if (reject(field.value.length - selected + pasted.length)) { event.preventDefault(); return }
      onPaste?.(event)
    }) as ClipboardEventHandler<T>,
  }
}
