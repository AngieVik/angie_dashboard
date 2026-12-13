import { memo, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { X, Play, Pause, Square, BellRing } from 'lucide-react'
import { DurationInput } from './DurationInput'
import { calculateTimerValue, formatDuration, normalizeDuration } from './timerEngine'
import type { TimerRecord } from './timerTypes'
import type { TimerStore } from './timerStore'
import styles from './TimerRow.module.css'

const TIMER_LABELS = { tzero: 'T-Zero', tminus: 'T-Minus', advisory: 'Advisory' }
const STATUS_LABELS = { idle: 'Inactivo', running: 'En marcha', paused: 'Pausado', completed: 'Finalizado' }
const subscribeToNothing = () => () => {}

export const TimerRow = memo(function TimerRow({ timer, index, store, disabled = false }: { timer: TimerRecord; index: number; store: TimerStore; disabled?: boolean }) {
  // Keep the snapshot stable between visible seconds and state transitions.
  // Idle, paused and completed rows do not subscribe to the engine's pulse.
  const getSnapshot = useMemo(() => {
    let snapshot = calculateTimerValue(timer, store.getTimeSnapshot().monotonic)
    return () => {
      const next = calculateTimerValue(timer, store.getTimeSnapshot().monotonic)
      if (next.valueSeconds !== snapshot.valueSeconds || next.status !== snapshot.status || next.alertActive !== snapshot.alertActive) snapshot = next
      return snapshot
    }
  }, [timer, store])
  const snapshot = useSyncExternalStore(timer.status === 'running' ? store.subscribeTime : subscribeToNothing, getSnapshot)
  const row = useRef<HTMLDivElement>(null)
  const savedDuration = formatDuration(timer.kind === 'tzero' ? 0 : timer.durationSeconds)
  const [durationDraft, setDurationDraft] = useState({ saved: savedDuration, text: savedDuration })
  if (durationDraft.saved !== savedDuration) {
    // A remote refresh updates untouched fields without discarding a local draft.
    setDurationDraft({ saved: savedDuration, text: durationDraft.text === durationDraft.saved ? savedDuration : durationDraft.text })
  }
  const durationText = durationDraft.text
  function setDurationText(text: string) { setDurationDraft({ saved: savedDuration, text }) }
  const name = `${TIMER_LABELS[timer.kind]} ${index}`
  function enteredDuration() {
    const fields = durationText.includes(':') ? durationText.split(':') : durationText.padStart(6, '0').match(/.{2}/g)!
    return normalizeDuration(fields[0] ?? '', fields[1] ?? '', fields[2] ?? '')
  }
  function normalize() {
    if (disabled) return
    const duration = enteredDuration()
    setDurationText(formatDuration(duration))
    store.setDuration(timer.id, duration)
  }
  function start() { if (timer.kind !== 'tzero' && timer.status === 'idle') normalize(); store.start(timer.id) }
  // Stop always leaves the timer at 00:00:00, also its initial duration.
  function stop() {
    if (timer.kind !== 'tzero') setDurationText(formatDuration(0))
    store.clear(timer.id)
  }
  function close() {
    const sibling = row.current?.nextElementSibling ?? row.current?.previousElementSibling
    const next = sibling?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? row.current?.closest('.clock-module')?.querySelector<HTMLButtonElement>('.clock-add-controls button')
    store.close(timer.id)
    next?.focus()
  }
  const time = <output className="technical-data timer-value" aria-label="Tiempo">{formatDuration(snapshot.valueSeconds)}</output>
  // One row: field, play, stop, name (with the bell while ringing) and close.
  return <div ref={row} className={`${styles.base} timer-row`} role="group" aria-label={name} aria-description={STATUS_LABELS[snapshot.status]} data-alarm={snapshot.alertActive || undefined}>
    <div className="timer-field">{timer.kind !== 'tzero' && snapshot.status === 'idle'
      ? <DurationInput className="technical-data timer-value" disabled={disabled} value={durationText} onBlur={normalize} onChange={setDurationText}
        onEnter={() => { if (!disabled && enteredDuration() > 0) start() }} />
      : snapshot.alertActive ? <span className="timer-alarm" role="alert">{time}</span> : time}</div>
    <div className="timer-controls">
      <Button appearance="integrated" aria-label={snapshot.status === 'running' ? 'Pausar' : 'Iniciar'}
        disabled={disabled || snapshot.status === 'completed' || timer.kind !== 'tzero' && timer.status === 'idle' && enteredDuration() === 0} onClick={() => { if (snapshot.status === 'running') store.pause(timer.id); else start() }}>
        {snapshot.status === 'running' ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </Button>
      <Button appearance="integrated" aria-label="Poner a cero" disabled={disabled} onClick={stop}><Square aria-hidden="true" /></Button>
    </div>
    <div className="timer-heading"><span>{TIMER_LABELS[timer.kind]}</span>{snapshot.alertActive && <BellRing className="timer-alarm-icon" role="img" aria-label="Alarma sonando" />}</div>
    <Button appearance="integrated" className="timer-close" aria-label="Cerrar temporizador" disabled={disabled} onClick={close}><X aria-hidden="true" /></Button>
  </div>
})
