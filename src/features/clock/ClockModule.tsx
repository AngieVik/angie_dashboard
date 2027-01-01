import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Watch, RotateCcwClock, AlarmClock, Play, Pause } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_TIMER_COUNT, referenceClock } from './timerEngine'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { DEFAULT_TIME_ZONE, utcOffsetLabel, utcOffsetLabels } from '@/platform/timeZones'
import { useSettings } from '../settings/useSettings'
import { changeClock, changeTimeFormat } from './clockSettings'
import { TIME_FORMATS, type FormatPreferences } from '../settings/formatPreferences'
import type { ClockPreferences } from '../settings/clockPreferences'
import { FitText } from './FitText'
import { placeLabels } from './placeLabels'
import { TimerRow } from './TimerRow'
import { ModuleSizeContext } from '../../layout/ModuleSizeContext'
import type { TimerKind } from './timerTypes'
import type { TimerStore } from './timerStore'
import styles from './clock.module.css'

const FORMAT_LABELS: Record<FormatPreferences['time'], string> = { '24h': '24 horas', '12h': '12 horas (AM/PM)' }

// Implementation parameter; the V1 exposes no frequency setting.
export function ClockModule({ store }: { store: TimerStore }) {
  const { timers, ready } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const { settings, ready: settingsReady, loading, saving } = useSettings()
  const timeZone = settings.location?.timeZone ?? DEFAULT_TIME_ZONE
  const places = useMemo(() => placeLabels(settings.location, timeZone), [settings.location, timeZone])
  const numberedTimers = useMemo(() => {
    const counts: Record<TimerKind, number> = { tzero: 0, tminus: 0, advisory: 0 }
    return timers.map(timer => ({ timer, index: ++counts[timer.kind] }))
  }, [timers])
  const list = useRef<HTMLDivElement>(null)
  const previousList = useRef<{ count: number; height: number; free: number } | null>(null)
  const requestSpace = useContext(ModuleSizeContext)
  function addTimer(kind: TimerKind) {
    if (timers.length >= MAX_TIMER_COUNT) return
    store.add(kind)
  }
  useLayoutEffect(() => {
    const node = list.current
    if (!ready || !node) return
    const previous = previousList.current
    const count = timers.length
    const height = node.scrollHeight, face = root.current?.querySelector<HTMLElement>('.clock-face')
    // Height left under the hour: a new timer takes it before the window grows.
    const free = () => Math.max(0, (face?.offsetHeight ?? 0) - ((face?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0))
    previousList.current = { count, height, free: free() }
    if (previous && previous.count !== count) {
      const change = height - previous.height
      requestSpace({ contentDelta: { width: 0, height: change > 0 ? Math.max(0, change - previous.free) : change } })
    }
    // Track the rendered rows at the current width, font size and zoom.
    const observer = new ResizeObserver(() => {
      previousList.current = { count, height: node.scrollHeight, free: free() }
    })
    observer.observe(node)
    if (face) observer.observe(face)
    return () => observer.disconnect()
  }, [timers.length, ready, requestSpace])
  useEffect(() => () => store.alarm.stopPreview(), [store])
  // A ringing timer: blinking white layer and glow over the whole clock window, title bar included.
  const ringing = timers.filter(timer => timer.alertActive)
  const root = useRef<HTMLDivElement>(null)
  const ringingIds = ringing.map(timer => timer.id).join(' ')
  // Any click on the clock window, title bar included, silences and clears the alarm (and does nothing else).
  useEffect(() => {
    const frame = root.current?.closest('[data-slot="module-frame"]')
    if (!frame || !ringingIds) return
    const silence = (event: Event) => { event.preventDefault(); event.stopPropagation(); ringingIds.split(' ').forEach(id => store.acknowledge(id)) }
    frame.addEventListener('click', silence, true)
    return () => frame.removeEventListener('click', silence, true)
  }, [ringingIds, store])
  return <div ref={root} data-slot="clock-module" data-time-format={settings.formats.time} className={`${styles.base} clock-module`} data-alarm={ringing.length > 0 || undefined}>
    <ClockDisplay store={store} timeZone={timeZone} places={places} timeFormat={settings.formats.time} preferences={settings.clock} settingsDisabled={!settingsReady || loading || saving}
      disabled={timers.length >= MAX_TIMER_COUNT} addTimer={addTimer} />
    <div ref={list} className="timer-list">{numberedTimers.map(({ timer, index }) => <TimerRow key={timer.id} timer={timer}
      index={index} store={store} hideName={settings.clock.hideTimerNames} />)}</div>
  </div>
}

function ClockDisplay({ store, timeZone, places, timeFormat, preferences, settingsDisabled, disabled, addTimer }: {
  store: TimerStore; timeZone: string; places: readonly string[]; timeFormat: FormatPreferences['time']; preferences: ClockPreferences; settingsDisabled: boolean; disabled: boolean; addTimer: (kind: TimerKind) => void
}) {
  const now = useSyncExternalStore(store.subscribeTime, store.getReferenceSecond)
  const alarm = useSyncExternalStore(store.alarm.subscribe, store.alarm.getSnapshot)
  const clock = referenceClock(now, timeZone, timeFormat), offset = utcOffsetLabel(now, timeZone)
  const { hideZulu, hideFormat, hideOffset, hideCity, hideTimerNames } = preferences
  function changeFormat(value: string) {
    const time = TIME_FORMATS.find(format => format === value)
    if (time && time !== timeFormat) changeTimeFormat(time)
  }
  return <ContextMenu><ContextMenuTrigger asChild><div className="clock-display">
      {!(hideOffset && hideFormat && hideCity) && <div className="clock-reference">{!hideOffset && <span role="img" aria-label={offset}><FitText texts={utcOffsetLabels(offset)} /></span>}
        {/* «24/12», the active one highlighted. */}
        {!hideFormat && <span className="clock-format" role="group" aria-label="Formato de hora">{TIME_FORMATS.map((format, index) => <span key={format}>{index > 0 && '/'}<button type="button" aria-pressed={timeFormat === format} disabled={settingsDisabled}
          aria-label={FORMAT_LABELS[format]} onClick={() => changeFormat(format)}>{format.slice(0, 2)}</button></span>)}</span>}
        {!hideCity && <span role="img" aria-label={places[0]} title={places[0]}><FitText texts={places} /></span>}</div>}
      <div className="clock-body" data-hide-zulu={hideZulu || undefined}>
        <div className="clock-face technical-data">
          <output className="clock-esp" aria-label="Hora de referencia"><ClockDigits time={clock.local} /></output>
        </div>
        <div className="clock-add-controls">
          <Button appearance="integrated" aria-label="T-Zero" disabled={disabled} onClick={() => addTimer('tzero')}><Watch aria-hidden="true" /></Button>
          <Button appearance="integrated" aria-label="T-Minus" disabled={disabled} onClick={() => addTimer('tminus')}><RotateCcwClock aria-hidden="true" /></Button>
          <div className="clock-zulu technical-data">{!hideZulu && <><span className="clock-zulu-label" aria-label="Zulu Time"><span className="clock-label-full" aria-hidden="true">ZULU TIME</span><span className="clock-label-short" aria-hidden="true">ZT</span></span>
            <output aria-label="Hora Zulu"><ClockDigits time={clock.zulu} /></output></>}
          </div>
          <Button appearance="integrated" aria-label="Advisories" disabled={disabled} onClick={() => addTimer('advisory')}><AlarmClock aria-hidden="true" /></Button>
          <Button appearance="integrated" variant="icon" aria-label={alarm.preview ? 'Detener prueba de sonido' : 'Reproducir prueba de sonido'} className="clock-preview" disabled={alarm.activeCount > 0} aria-pressed={alarm.preview}
            onClick={() => { if (alarm.preview) store.alarm.stopPreview(); else void store.alarm.startPreview() }}>
            {alarm.preview ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </Button>
        </div>
      </div>
    </div></ContextMenuTrigger>
    <ContextMenuContent aria-label="Reloj">
      <ContextMenuRadioGroup value={timeFormat} onValueChange={changeFormat}>{TIME_FORMATS.map(format => <ContextMenuRadioItem key={format} value={format} disabled={settingsDisabled}>{FORMAT_LABELS[format]}</ContextMenuRadioItem>)}</ContextMenuRadioGroup>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => changeClock({ hideZulu: !hideZulu })}>{hideZulu ? 'Mostrar Zulu' : 'Ocultar Zulu'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => changeClock({ hideFormat: !hideFormat })}>{hideFormat ? 'Mostrar 24/12' : 'Ocultar 24/12'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => changeClock({ hideOffset: !hideOffset })}>{hideOffset ? 'Mostrar huso horario' : 'Ocultar huso horario'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => changeClock({ hideCity: !hideCity })}>{hideCity ? 'Mostrar ciudad' : 'Ocultar ciudad'}</ContextMenuItem>
      <ContextMenuItem disabled={settingsDisabled} onSelect={() => changeClock({ hideTimerNames: !hideTimerNames })}>{hideTimerNames ? 'Mostrar nombre' : 'Ocultar nombre'}</ContextMenuItem>
    </ContextMenuContent>
  </ContextMenu>
}

/** «13:42:28», with a small AM/PM that takes no width of its own. */
function ClockDigits({ time }: { time: string }) {
  return <>{time.slice(0, 8)}{time.length > 8 && <span className="clock-period">{time.slice(9)}</span>}</>
}
