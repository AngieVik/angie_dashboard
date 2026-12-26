import { useEffect, useState } from 'react'

/** Whether `value` changed in the last `delay` ms. */
export function useMoving(value: unknown, delay = 150) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (settled === value) return
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, settled, delay])
  return settled !== value
}
