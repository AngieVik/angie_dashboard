import { listKeyDown } from '@/hooks/listKeys'
import { touchPointer } from '@/platform/touchInput'
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ComponentProps } from 'react'
import { addDays, addMonths, format, isSameDay, parseISO, startOfWeek } from 'date-fns'
import { es } from 'date-fns/locale'
import { MonthCaption } from 'react-day-picker'
import type { DayButtonProps } from 'react-day-picker'
import { Check, ChevronLeft, ChevronRight, NotepadText, PenLine, RefreshCw, Trash, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Calendar, CalendarDayButton } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { useViewportInteraction } from '@/layout/ViewportContext'
import { ModuleSizeContext } from '@/layout/ModuleSizeContext'
import { ModuleZoomContext } from '@/layout/ModuleZoomContext'
import { syncCalendarAgendaLayout } from '@/layout/windowContentSize'
import { calendarDateKey as dateKey, createCalendarEvent, eventsOnDate } from './calendarEvents'
import type { CalendarEvent, CalendarEventInput } from './calendarEvents'
import type { CalendarStore } from './calendarStore'
import styles from './calendar.module.css'
import { MoonPhase } from '../astronomy/MoonPhase'
import { useSettings } from '../settings/useSettings'
import { ColorButton } from '../settings/DrawingSettings'
import { formatClockTime, formatDateKey } from '@/platform/formatting'
import { tokenColor } from '@/styles/tokenColors'

const EventsContext = createContext<readonly CalendarEvent[]>([])
const dayLabel = (date: Date) => format(date, 'EEEE d MMMM', { locale: es })
function HiddenMonthCaption(props: ComponentProps<typeof MonthCaption>) { return <MonthCaption {...props} className="visually-hidden" /> }
function EventDayButton(props: DayButtonProps) {
  const events = eventsOnDate(useContext(EventsContext), dateKey(props.day.date))
  return <CalendarDayButton {...props} className={`${props.className ?? ''} ${styles.day}`} aria-label={`${props['aria-label']}${events.length ? `, ${events.length} eventos` : ''}`}>
    {props.children}
    {events.length > 0 && <span className={styles.dots} aria-hidden="true">{events.slice(0, 3).map(event => <i key={event.id} style={{ backgroundColor: event.color }} />)}</span>}
  </CalendarDayButton>
}

/** Date field: the browser's picker opens from the whole field, with a click or with Enter or space. */
function DateInput(props: ComponentProps<typeof Input>) {
  const { blockedRef } = useViewportInteraction()
  return <Input {...props} type="date"
    onKeyDown={event => {
      if ((event.key === 'Enter' || event.key === ' ') && !blockedRef.current && event.currentTarget.showPicker) {
        event.preventDefault()
        if (!event.repeat) event.currentTarget.showPicker()
      }
    }}
    onClick={event => { if (!props.disabled && !blockedRef.current && typeof event.currentTarget.showPicker === 'function') { event.preventDefault(); event.currentTarget.showPicker() } }} />
}

/** The line of a day in the week: initial, number, one dot per event and their titles. Writing on the titles adds an event, without time, on that day. */
function WeekRow({ date, initial, events, selected, disabled, writable, onChoose, onWrite }: {
  date: Date; initial: string; events: readonly CalendarEvent[]; selected: boolean; disabled: boolean; writable: boolean
  onChoose: (date: Date) => void; onWrite: (day: string, title: string) => Promise<boolean>
}) {
  const { settings } = useSettings()
  const [draft, setDraft] = useState<string | null>(null)
  const saving = useRef(false), refocus = useRef(false)
  const day = dateKey(date)
  const titles = events.map(event => [event.time && formatClockTime(event.time, settings.formats.time), event.title].filter(Boolean).join(' ')).join(' · ')
  function close(keyboard: boolean) { refocus.current = keyboard; setDraft(null) }
  async function commit(keyboard: boolean) {
    if (draft === null || saving.current) return
    if (!draft.trim()) { close(keyboard); return }
    saving.current = true
    // If it cannot be saved, the text stays in the field.
    if (await onWrite(day, draft)) close(keyboard)
    else saving.current = false
  }
  return <div className={styles.weekRow} data-day={day} data-selected={selected}>
    <Button appearance="integrated" className={styles.weekDay} disabled={disabled} aria-label={`${dayLabel(date)}${events.length ? `, ${events.length} eventos` : ''}`} aria-pressed={selected}
      data-today={isSameDay(date, new Date())} onClick={() => onChoose(date)}>
      <span className={styles.weekInitial}>{initial}</span><time dateTime={day}>{format(date, 'd')}</time>
      <span className={styles.weekDots} aria-hidden="true">{events.slice(0, 3).map(event => <i key={event.id} style={{ backgroundColor: event.color }} />)}</span>
    </Button>
    {draft === null
      ? <Button ref={node => { if (node && refocus.current) { refocus.current = false; node.focus() } }} appearance="integrated" variant="text" className={styles.weekEvents} disabled={disabled || !writable} title={titles || 'Escribir evento'}
        onClick={() => { saving.current = false; onChoose(date); setDraft('') }}>
        <span>{titles}</span>
      </Button>
      : <Input autoFocus className={styles.weekInput} aria-label={`Título del evento, ${dayLabel(date)}`} maxLength={120} value={draft} onChange={event => setDraft(event.target.value)}
        onContextMenu={event => event.stopPropagation()}
        // Leaving the field keeps what was written; switching to another window or tab leaves it open.
        onBlur={event => { if (document.activeElement !== event.currentTarget) void commit(false) }}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void commit(true) }
          else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!saving.current) close(true) }
        }} />}
  </div>
}

export function CalendarModule({ store }: { store: CalendarStore }) {
  const { events, selectedDate, ready, busy, error } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const { settings } = useSettings()
  const { blocked, blockedRef } = useViewportInteraction()
  const requestSpace = useContext(ModuleSizeContext)
  const { scale } = useContext(ModuleZoomContext)
  const calendarRef = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<HTMLDivElement>(null)
  const datesRef = useRef<HTMLElement>(null)
  const agendaRef = useRef<HTMLElement>(null)
  const toggleSize = useRef<{ side: boolean; width: number; height: number } | null>(null)
  const closedCalendar = useRef<{ side: boolean; width: number; height: number } | null>(null)
  const selected = useMemo(() => parseISO(selectedDate), [selectedDate])
  const [month, setMonth] = useState(() => parseISO(store.getSnapshot().selectedDate))
  const [view, setView] = useState<'month' | 'week'>('month')
  const [showEvents, setShowEvents] = useState(false)
  const [editing, setEditing] = useState<{ original: CalendarEvent | null; input: CalendarEventInput } | null>(null)
  const [deleteDialog, confirmDelete] = useConfirmDialog()
  const [, notice] = useValidationNotice()
  const disabled = blocked || !ready || busy
  // Moving around does not wait for a save: leaving a field of the week saves, and the click that left it must still work.
  const navigationDisabled = blocked || !ready
  const selectedKey = dateKey(selected), daily = eventsOnDate(events, selectedKey)
  const editorOpen = editing !== null
  useLayoutEffect(() => {
    const calendar = calendarRef.current
    if (!calendar) return
    const synchronize = () => {
      syncCalendarAgendaLayout(calendar)
      requestSpace('minimum')
    }
    const toggle = toggleSize.current
    const agenda = agendaRef.current, layout = layoutRef.current
    if (toggle && layout && agenda) {
      toggleSize.current = null
      const style = getComputedStyle(layout)
      const gap = parseFloat(toggle.side ? style.columnGap : style.rowGap) || 0
      if (showEvents) agenda.dataset.measurePosition = toggle.side ? 'right' : 'below'
      const width = toggle.width + (showEvents && toggle.side ? agenda.offsetWidth + gap : 0)
      const height = toggle.height + (showEvents && !toggle.side ? agenda.offsetHeight + gap : 0)
      delete agenda.dataset.measurePosition
      requestSpace({ agendaDelta: { width: width - calendar.clientWidth, height: height - calendar.clientHeight } })
      if (!showEvents) closedCalendar.current = { side: toggle.side, width, height }
    } else synchronize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(synchronize)
    observer.observe(calendar)
    return () => observer.disconnect()
  }, [requestSpace, events, selectedDate, month, view, showEvents, editorOpen, blocked, scale])
  function toggleEvents(open: boolean) {
    const calendar = calendarRef.current, layout = layoutRef.current, dates = datesRef.current
    if (blockedRef.current || !calendar || !layout || !dates) return
    const style = getComputedStyle(calendar)
    const previous = closedCalendar.current
    const sameSize = previous && Math.abs(previous.width - calendar.clientWidth) <= 1 && Math.abs(previous.height - calendar.clientHeight) <= 1
    const side = open && sameSize ? previous.side : getComputedStyle(layout).getPropertyValue('--calendar-agenda-position').trim() === 'right'
    const agendaHeight = showEvents && !side
      ? (agendaRef.current?.offsetHeight ?? 0) + parseFloat(getComputedStyle(layout).rowGap)
      : 0
    const height = layout.offsetHeight - agendaHeight
    toggleSize.current = { side, width: dates.offsetWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
      height: height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) }
    setShowEvents(open)
  }
  function choose(date: Date) { if (!blockedRef.current) { store.selectDate(dateKey(date)); setMonth(date) } }
  function navigate(direction: number) {
    if (view === 'week') choose(addDays(selected, direction * 7))
    else { const next = addMonths(month, direction); setMonth(next); store.selectDate(dateKey(next)) }
  }
  // `day`: Nuevo evento from the context menu of a day (otherwise the selected day).
  function edit(event?: CalendarEvent, day = selectedKey) {
    setEditing({ original: event ?? null, input: event ? { ...event } : { title: '', startDate: day, endDate: day, time: null, color: tokenColor('--color-default-event') } })
  }
  function removeEvent(event: CalendarEvent) {
    if (disabled || error || blockedRef.current) return
    confirmDelete('calendarEventDelete', () => { if (!blockedRef.current) void store.remove(event.id) }, { evento: event.title })
  }
  // Context menu of a day (month or week): Nuevo evento on that day, showing the agenda if it is hidden.
  const [menuDay, setMenuDay] = useState<string | null>(null)
  function newEventOn(day: string) {
    if (blockedRef.current) return
    choose(parseISO(day))
    if (!showEvents) toggleEvents(true)
    edit(undefined, day)
  }
  function change(patch: Partial<CalendarEventInput>) { setEditing(current => current ? { ...current, input: { ...current.input, ...patch } } : null) }
  async function save() {
    if (!editing || disabled || blockedRef.current) return
    try {
      const original = editing.original
      if (original && JSON.stringify(store.getSnapshot().events.find(event => event.id === original.id)) !== JSON.stringify(original)) throw new Error('El evento ha cambiado en otra pestaña. Vuelve a abrirlo.')
      const event = createCalendarEvent(editing.input, original?.id)
      if (await store.save(event)) { choose(parseISO(event.startDate)); setEditing(null); notice(null) }
    } catch (error) { notice(error instanceof Error ? error.message : 'No se pudo guardar el evento.') }
  }
  async function write(day: string, title: string) {
    try { return await store.save(createCalendarEvent({ title, startDate: day, endDate: day, time: null, color: tokenColor('--color-default-event') })) }
    catch (error) { notice(error instanceof Error ? error.message : 'No se pudo guardar el evento.'); return false }
  }
  const when = (event: CalendarEvent) => [event.time && formatClockTime(event.time, settings.formats.time),
    event.endDate !== event.startDate && `${formatDateKey(event.startDate, settings.formats.date)}–${formatDateKey(event.endDate, settings.formats.date)}`].filter(Boolean).join(' · ')
  const week = Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(selected, { weekStartsOn: 1 }), index))
  return <div ref={calendarRef} className={styles.base} data-slot="calendar-module">
    <div ref={layoutRef} className={styles.layout} data-slot="calendar-layout" data-minimum-scroll-content data-events-open={showEvents}>
      <header className={styles.toolbar}>
        <div className={styles.selectedDate}>
          <DateInput aria-label="Fecha seleccionada" value={selectedKey} disabled={disabled}
            onChange={event => { if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) choose(parseISO(event.target.value)) }} />
          <span aria-hidden="true" data-disabled={disabled}>{formatDateKey(selectedDate, settings.formats.date)}</span>
        </div>
        <Button appearance="integrated" disabled={blocked} aria-label="Mostrar eventos" aria-pressed={showEvents}
          onClick={() => toggleEvents(!showEvents)}><NotepadText aria-hidden="true" /></Button>
        {error && <Button disabled={busy} aria-label="Recargar" onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" /></Button>}
      </header>
      <div className={styles.views} role="group" aria-label="Navegación y vista del calendario">
        <Button appearance="integrated" disabled={navigationDisabled} aria-label={view === 'month' ? 'Mes anterior' : 'Semana anterior'} onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" /></Button>
        <Button appearance="integrated" disabled={navigationDisabled} onClick={() => choose(new Date())}>Hoy</Button>
        <Button appearance="integrated" disabled={navigationDisabled} aria-pressed={view === 'week'} onClick={() => setView('week')}>Semana</Button>
        <Button appearance="integrated" disabled={navigationDisabled} aria-pressed={view === 'month'} onClick={() => setView('month')}>Mes</Button>
        <Button appearance="integrated" disabled={navigationDisabled} aria-label={view === 'month' ? 'Mes siguiente' : 'Semana siguiente'} onClick={() => navigate(1)}><ChevronRight aria-hidden="true" /></Button>
      </div>
      <ContextMenu><ContextMenuTrigger asChild disabled={disabled || Boolean(error)}>
      <section ref={datesRef} className={styles.dates} aria-label={view === 'month' ? 'Calendario mensual' : 'Calendario semanal'} onContextMenu={event => {
        // The month grid gives the day's instant (ISO with time); the week rows, the day key.
        const raw = (event.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day
        const day = !raw ? null : /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : Number.isNaN(Date.parse(raw)) ? null : dateKey(new Date(raw))
        setMenuDay(day)
        // Off a day there is nothing to offer: no menu.
        if (!day) event.preventDefault()
      }}>
        {view === 'month' ? <EventsContext value={events}>
          <Calendar mode="single" required selected={selected} onSelect={choose} month={month} onMonthChange={setMonth} hideNavigation fixedWeeks
            components={{ MonthCaption: HiddenMonthCaption, DayButton: EventDayButton }} disabled={disabled} />
        </EventsContext> : <div className={styles.week}>
          {week.map((date, index) => <WeekRow key={dateKey(date)} date={date} initial={'LMXJVSD'.charAt(index)} events={eventsOnDate(events, dateKey(date))} selected={isSameDay(date, selected)}
            disabled={navigationDisabled} writable={!error} onChoose={choose} onWrite={write} />)}
        </div>}
      </section>
      </ContextMenuTrigger>
        <ContextMenuContent aria-label="Día">{menuDay && <ContextMenuItem onSelect={() => newEventOn(menuDay)}>Nuevo evento</ContextMenuItem>}</ContextMenuContent>
      </ContextMenu>
      <section ref={agendaRef} className={styles.agenda} aria-label="Eventos del día" hidden={!showEvents}>
        <header className={styles.agendaHeader}><h3>{dayLabel(selected)}</h3></header>
        <MoonPhase day={selectedKey} />
        {editing ? <form className={styles.form} aria-label={editing.original ? 'Editar evento' : 'Nuevo evento'} onSubmit={event => { event.preventDefault(); void save() }}
          onKeyDown={event => { if (event.key === 'Escape' && !busy && event.currentTarget.contains(event.target as Node)) { event.preventDefault(); event.stopPropagation(); setEditing(null) } }}>
          <div className={styles.fields}>
            <ColorButton title="Color del evento" color={editing.input.color} disabled={disabled || Boolean(error)} apply={color => change({ color })} />
            <label className={styles.title}>Título<Input autoFocus={!touchPointer()} aria-label="Título del evento" required maxLength={120} value={editing.input.title} disabled={disabled || Boolean(error)} onChange={event => change({ title: event.target.value })} /></label>
            <label className={styles.time}>Hora<Input type="time" aria-label="Hora opcional" value={editing.input.time ?? ''} disabled={disabled || Boolean(error)} onChange={event => change({ time: event.target.value || null })} /></label>
          </div>
          <div className={styles.fields}>
            <label>Desde<DateInput aria-label="Fecha inicial" required value={editing.input.startDate} disabled={disabled || Boolean(error)} onChange={event => change({ startDate: event.target.value, ...(event.target.value > editing.input.endDate ? { endDate: event.target.value } : {}) })} /></label>
            <label>Hasta<DateInput aria-label="Fecha final" required min={editing.input.startDate} value={editing.input.endDate} disabled={disabled || Boolean(error)} onChange={event => change({ endDate: event.target.value })} /></label>
          </div>
          <div className={styles.actions}><Button type="submit" disabled={disabled || Boolean(error)}><Check aria-hidden="true" />Guardar</Button><Button disabled={busy || blocked} onClick={() => setEditing(null)}><X aria-hidden="true" />Cancelar</Button></div>
        </form> : <>
          <ol className={styles.events}>{daily.map(event => <ContextMenu key={event.id}><ContextMenuTrigger asChild disabled={disabled || Boolean(error)}><li className={styles.event} style={{ borderLeftColor: event.color }} onKeyDown={key => listKeyDown(key, { remove: () => removeEvent(event) })}>
            <div className={styles.eventText}><span className={styles.eventTitle}>{event.title}</span>
              {/* Only what the event has (Angie, 24-12: no «Sin hora»). */}
              {when(event) && <span className={styles.eventTime}>{when(event)}</span>}
            </div>
            <div className={styles.actions}>
              <Button disabled={disabled || Boolean(error)} aria-label={'Editar ' + event.title} onClick={() => edit(event)}><PenLine aria-hidden="true" /></Button>
              <Button disabled={disabled || Boolean(error)} aria-label={'Eliminar ' + event.title} onClick={() => removeEvent(event)}><Trash aria-hidden="true" /></Button>
            </div>
          </li></ContextMenuTrigger>
            <ContextMenuContent aria-label={event.title}>
              <ContextMenuItem onSelect={() => edit(event)}>Editar</ContextMenuItem>
              <ContextMenuItem onSelect={() => removeEvent(event)}>Eliminar</ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>)}</ol>
          {/* Angie (17-12): sin botón +; «Nuevo evento» queda siempre al final de la agenda del día. */}
          <Button appearance="integrated" className={styles.newEvent} disabled={disabled || Boolean(error)} onClick={() => edit()}>Nuevo evento</Button>
        </>}
      </section>
    </div>
    {deleteDialog}
  </div>
}
