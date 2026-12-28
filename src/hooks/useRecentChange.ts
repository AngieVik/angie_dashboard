import { useEffect, useRef, useState } from 'react'

/** `true` durante `time` ms cada vez que cambia `value`. */
export function useRecentChange(value: number, time: number) {
  const previous = useRef(value)
  const [recent, setRecent] = useState(false)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    setRecent(true)
    const timer = setTimeout(() => setRecent(false), time)
    return () => clearTimeout(timer)
  }, [value, time])
  return recent
}
