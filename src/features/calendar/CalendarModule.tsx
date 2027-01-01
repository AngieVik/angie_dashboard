import { listKeyDown } from '@/hooks/listKeys'
import { touchPointer } from '@/platform/touchInput'
import { listUnsavedWork, useUnsavedWork } from '@/platform/unsavedWork'
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ComponentProps, CSSProperties } from 'react'
import { addDays, addMonths, format, isSameMonth, isSameWeek, parseISO, startOfWeek } from 'date-fns'
import { es } from 'date-fns/locale'
import { MonthCaption } from 'react-day-picker'
import type { DayButtonProps } from 'react-day-picker'
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, NotepadText, PenLine, RefreshCw, StairsArrowDownLeft, StairsArrowUpRight, Trash, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Calendar, CalendarDayButton } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useValidationNotice } from '@/hooks/useValidationNotice'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { useViewportInteraction } from '@/layout/ViewportContext'
import { ModuleSizeContext } from '@/layout/ModuleSizeContext'
import { ModuleZoomContext } from '@/layout/ModuleZoomContext'
import { calendarDateKey as dateKey, createCalendarEvent, eventLine, eventsOnDate } from './calendarEvents'
import type { CalendarEvent, CalendarEventInput } from './calendarEvents'
import type { CalendarStore } from './calendarStore'
import styles from './calendar.module.css'
import { MoonPhase } from '../astronomy/MoonPhase'
import { useSettings } from '../settings/useSettings'
import { ColorButton } from '../settings/DrawingSettings'
import { EVENTS_WIDTH_MIN } from '../settings/calendarPreferences'
import type { CalendarPreferences } from '../settings/calendarPreferences'
import { getSettingsStore } from '../settings/settingsStore'
import { ReportSelectionResize } from '../document/ReportSelectionResize'
import { useAutoGrowingTextarea } from '../notebook/useAutoGrowingTextarea'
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

/** Date or time field: the browser's picker opens from the whole field, with a click or with Enter or space. */
function PickerInput(props: ComponentProps<typeof Input> & { type: 'date' | 'time' }) {
  const { blockedRef } = useViewportInteraction()
  return <Input {...props}
    onKeyDown={event => {
      props.onKeyDown?.(event)
      if ((event.key === 'Enter' || event.key === ' ') && !blockedRef.current && event.currentTarget.showPicker) {
        event.preventDefault()
        if (!event.repeat) event.currentTarget.showPicker()
      }
    }}
    onClick={event => { if (!props.disabled && !blockedRef.current && typeof event.currentTarget.showPicker === 'function') { event.preventDefault(); event.currentTarget.showPicker() } }} />
}

/** Title of the event: Enter starts another line and the field grows with them. */
function TitleInput(props: ComponentProps<typeof Textarea> & { value: string }) {
  const ref = useAutoGrowingTextarea(props.value)
  return <Textarea ref={ref} {...props} />
}

/** Smallest width of the month and the week, and of the bar with its gaps, without zoom (calendar.module.css). */
const DATES_WIDTH_MIN = 136, BAR_WIDTH = 5
// Size of the month in the opening window (calendar.module.css, data-opening).
const DATES_OPENING = { width: 146, height: 150 }

/** The line of a day in the week: initial, number, one dot per event and their titles. Writing on the titles adds an event, without time, on that day. */
function WeekRow({ date, today, initial, events, selected, disabled, writable, onPress, onChoose, onWrite, onWriting }: {
  date: Date; today: string; initial: string; events: readonly CalendarEvent[]; selected: boolean; disabled: boolean; writable: boolean
  onPress: (date: Date) => void; onChoose: (date: Date) => void; onWrite: (day: string, title: string) => Promise<boolean>; onWriting: () => () => void
}) {
  const { settings } = useSettings()
  const [draft, setDraft] = useState<string | null>(null)
  const saving = useRef(false), refocus = useRef(false)
  const writing = draft !== null
  useEffect(() => writing ? onWriting() : undefined, [writing, onWriting])
  // Cerrar la ventana saca del campo, y eso ya lo guarda: solo se pierde al recargar.
  useUnsavedWork('event', Boolean(draft?.trim()))
  const day = dateKey(date)
  const titles = events.map(event => [event.time && formatClockTime(event.time, settings.formats.time), eventLine(event.title)].filter(Boolean).join(' ')).join(' · ')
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
      data-today={day === today} onClick={() => onPress(date)}>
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
  const { events, chosenDate, selectedDate, today, ready, busy, error } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const { settings } = useSettings()
  const { blocked, blockedRef } = useViewportInteraction()
  const requestSpace = useContext(ModuleSizeContext)
  const { scale } = useContext(ModuleZoomContext)
  const calendarRef = useRef<HTMLDivElement>(null)
  const layoutRef = useRef<HTMLDivElement>(null)
  const datesRef = useRef<HTMLElement>(null)
  const agendaRef = useRef<HTMLElement>(null)
  const agendaId = useId()
  // Size of the calendar without its events, taken just before they are shown, hidden or moved.
  const toggleSize = useRef<{ width: number; height: number; eventsWidth: number; spare: { width: number; height: number } } | null>(null)
  // What was just chosen applies at once and is saved behind; if it cannot be saved, it stays while the module is open.
  const [chosen, setChosen] = useState<Partial<CalendarPreferences>>({})
  const { eventsPosition, eventsWidth } = { ...settings.calendar, ...chosen }
  const right = eventsPosition === 'right'
  // Width the events really have, which a narrow window can make smaller than the chosen one.
  const [shownWidth, setShownWidth] = useState(eventsWidth)
  useEffect(() => {
    if (!Object.keys(chosen).length) return
    const timer = setTimeout(() => {
      void getSettingsStore().updateCalendar(chosen).then(saved => { if (saved) setChosen(current => current === chosen ? {} : current) })
    }, 300)
    return () => clearTimeout(timer)
  }, [chosen])
  const selected = useMemo(() => parseISO(selectedDate), [selectedDate])
  const [month, setMonth] = useState(() => parseISO(store.getSnapshot().selectedDate))
  const [view, setView] = useState<'month' | 'week'>('month')
  // At 00:00 the day can move to another month or week: the one in view goes with it. `month`: a day of what is in view.
  const [shownDate, setShownDate] = useState(selectedDate)
  if (shownDate !== selectedDate) {
    setShownDate(selectedDate)
    const before = parseISO(shownDate)
    if (view === 'week' ? isSameWeek(month, before, { weekStartsOn: 1 }) : isSameMonth(month, before)) setMonth(selected)
  }
  const [showEvents, setShowEvents] = useState(false)
  const [editing, setEditing] = useState<{ original: CalendarEvent | null; input: CalendarEventInput } | null>(null)
  const eventUnsaved = editing !== null && (editing.original ? JSON.stringify(editing.input) !== JSON.stringify(editing.original) : Boolean(editing.input.title.trim()))
  useUnsavedWork('event', eventUnsaved, 'calendar')
  const [deleteDialog, confirmDelete] = useConfirmDialog()
  const [, notice] = useValidationNotice()
  const disabled = blocked || !ready || busy
  // Moving around does not wait for a save: leaving a field of the week saves, and the click that left it must still work.
  const navigationDisabled = blocked || !ready
  // Nor does the form: coming back to the app reads the events again, and the field being written must keep the cursor.
  const fieldsDisabled = navigationDisabled || Boolean(error)
  const selectedKey = dateKey(selected), daily = eventsOnDate(events, selectedKey)
  const editorOpen = editing !== null
  useLayoutEffect(() => {
    const calendar = calendarRef.current, layout = layoutRef.current, agenda = agendaRef.current
    if (!calendar || !layout || !agenda) return
    const synchronize = () => {
      if (agenda.offsetWidth) setShownWidth(Math.round(agenda.offsetWidth / scale))
      requestSpace('minimum')
    }
    const toggle = toggleSize.current
    if (toggle) {
      toggleSize.current = null
      let { width, height } = toggle
      if (showEvents && right) width += (toggle.eventsWidth + BAR_WIDTH) * scale
      else if (showEvents) {
        // Its height at the width the window is about to have.
        const style = getComputedStyle(calendar)
        agenda.style.width = `${width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`
        height += agenda.offsetHeight + (parseFloat(getComputedStyle(layout).rowGap) || 0)
        agenda.style.width = ''
      }
      // The events first take what the calendar has over its opening size; the window only grows with the rest.
      const change = (next: number, now: number, spare: number) => Math.round(next > now ? Math.max(0, next - now - spare) : next - now)
      requestSpace({ contentDelta: { width: change(width, calendar.clientWidth, toggle.spare.width), height: change(height, calendar.clientHeight, toggle.spare.height) } })
    } else requestSpace('minimum')
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(synchronize)
    observer.observe(calendar); observer.observe(agenda)
    return () => observer.disconnect()
  }, [requestSpace, events, selectedDate, month, view, showEvents, right, editorOpen, blocked, scale])
  /** The calendar keeps its size: the window gains, loses or moves the room of the events. */
  function holdCalendarSize() {
    const calendar = calendarRef.current, layout = layoutRef.current, dates = datesRef.current
    if (blockedRef.current || !calendar || !layout || !dates) return false
    const style = getComputedStyle(calendar)
    const agendaHeight = showEvents && !right ? (agendaRef.current?.offsetHeight ?? 0) + (parseFloat(getComputedStyle(layout).rowGap) || 0) : 0
    toggleSize.current = { eventsWidth, spare: { width: Math.max(0, dates.offsetWidth - DATES_OPENING.width * scale), height: Math.max(0, dates.offsetHeight - DATES_OPENING.height * scale) },
      width: dates.offsetWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
      height: layout.offsetHeight - agendaHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) }
    return true
  }
  function toggleEvents(open: boolean) { if (holdCalendarSize()) setShowEvents(open) }
  function moveEvents() { if (holdCalendarSize()) setChosen(current => ({ ...current, eventsPosition: right ? 'below' : 'right' })) }
  // Stable: the bar drops the drag when its handler changes.
  const resizeEvents = useCallback((width: number) => {
    const room = (layoutRef.current?.offsetWidth ?? 0) / scale - DATES_WIDTH_MIN - BAR_WIDTH
    setChosen(current => ({ ...current, eventsWidth: Math.round(Math.max(EVENTS_WIDTH_MIN, Math.min(room, width))) }))
  }, [scale])
  function choose(date: Date) { if (!blockedRef.current) { store.selectDate(dateKey(date)); setMonth(date) } }
  /** A day pressed: the chosen one stops being it, and what is in view stays. */
  function press(date: Date) {
    if (blockedRef.current) return
    if (dateKey(date) !== chosenDate) { choose(date); return }
    setShownDate(today); store.selectDate(null)
  }
  function goToday() { if (!blockedRef.current) { setShownDate(today); store.selectDate(null); setMonth(parseISO(today)) } }
  /** With a day chosen it moves too; with none, only what is in view. */
  function navigate(direction: number) {
    const next = view === 'week' ? addDays(month, direction * 7) : addMonths(month, direction)
    if (chosenDate) choose(next)
    else setMonth(next)
  }
  /** Below, the window grows with the form, so that Guardar stays in view, and shrinks back when it closes. */
  function holdForForm() { if (!right) holdCalendarSize() }
  function closeForm() { holdForForm(); setEditing(null) }
  // `day`: Nuevo evento from the context menu of a day (otherwise the selected day).
  function edit(event?: CalendarEvent, day = selectedKey) {
    holdForForm()
    setEditing({ original: event ?? null, input: event ? { ...event } : { title: '', startDate: day, endDate: day, time: null, color: tokenColor('--color-default-event') } })
  }
  function removeEvent(event: CalendarEvent) {
    if (disabled || error || blockedRef.current) return
    confirmDelete('calendarEventDelete', () => { if (!blockedRef.current) void store.remove(event.id) }, { evento: eventLine(event.title) })
  }
  // Context menu of a day (month or week): Nuevo evento on that day, showing the agenda if it is hidden.
  const [menuDay, setMenuDay] = useState<string | null>(null)
  function newEventOn(day: string, discard = false) {
    if (blockedRef.current) return
    if (eventUnsaved && !discard) { confirmDelete('workLost', () => newEventOn(day, true), { perdido: listUnsavedWork(['event']) }); return }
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
      if (await store.save(event)) { choose(parseISO(event.startDate)); closeForm(); notice(null) }
    } catch (error) { notice(error instanceof Error ? error.message : 'No se pudo guardar el evento.') }
  }
  async function write(day: string, title: string) {
    try { return await store.save(createCalendarEvent({ title, startDate: day, endDate: day, time: null, color: tokenColor('--color-default-event') })) }
    catch (error) { notice(error instanceof Error ? error.message : 'No se pudo guardar el evento.'); return false }
  }
  const when = (event: CalendarEvent) => [event.time && formatClockTime(event.time, settings.formats.time),
    event.endDate !== event.startDate && `${formatDateKey(event.startDate, settings.formats.date)}–${formatDateKey(event.endDate, settings.formats.date)}`].filter(Boolean).join(' · ')
  const week = Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(month, { weekStartsOn: 1 }), index))
  return <div ref={calendarRef} className={styles.base} data-slot="calendar-module">
    <div ref={layoutRef} className={styles.layout} data-slot="calendar-layout" data-minimum-scroll-content data-events={!showEvents ? undefined : eventsPosition}
      style={{ '--calendar-events-width': `${eventsWidth}px` } as CSSProperties}>
      <header className={styles.toolbar}>
        <div className={styles.selectedDate}>
          <PickerInput type="date" aria-label="Fecha seleccionada" value={selectedKey} disabled={disabled}
            onChange={event => { if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) choose(parseISO(event.target.value)) }} />
          <span aria-hidden="true" data-disabled={disabled}>{formatDateKey(selectedDate, settings.formats.date)}</span>
        </div>
        <Button appearance="integrated" disabled={blocked} aria-label="Mostrar eventos" aria-pressed={showEvents}
          onClick={() => toggleEvents(!showEvents)}><NotepadText aria-hidden="true" /></Button>
        {error && <Button disabled={busy} aria-label="Recargar" onClick={() => { void store.reload() }}><RefreshCw aria-hidden="true" /></Button>}
      </header>
      <div className={styles.views} role="group" aria-label="Navegación y vista del calendario">
        <Button appearance="integrated" disabled={navigationDisabled} aria-label={view === 'month' ? 'Mes anterior' : 'Semana anterior'} onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" /></Button>
        <Button appearance="integrated" disabled={navigationDisabled} onClick={goToday}>Hoy</Button>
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
          <Calendar mode="single" today={parseISO(today)} selected={chosenDate ? selected : undefined} onSelect={(_, date) => press(date)} month={month} onMonthChange={setMonth} hideNavigation fixedWeeks
            components={{ MonthCaption: HiddenMonthCaption, DayButton: EventDayButton }} disabled={disabled} />
        </EventsContext> : <div className={styles.week}>
          {week.map((date, index) => <WeekRow key={dateKey(date)} date={date} today={today} initial={'LMXJVSD'.charAt(index)} events={eventsOnDate(events, dateKey(date))} selected={dateKey(date) === chosenDate}
            disabled={navigationDisabled} writable={!error} onPress={press} onChoose={choose} onWrite={write} onWriting={store.holdWeek} />)}
        </div>}
      </section>
      </ContextMenuTrigger>
        <ContextMenuContent aria-label="Día">{menuDay && <ContextMenuItem onSelect={() => newEventOn(menuDay)}>Nuevo evento</ContextMenuItem>}</ContextMenuContent>
      </ContextMenu>
      {showEvents && right && <ReportSelectionResize pixels keep={EVENTS_WIDTH_MIN} className={styles.bar} label="Cambiar ancho de los eventos" value={shownWidth} onChange={resizeEvents}
        container={layoutRef} controls={agendaId} disabled={blocked} />}
      <section ref={agendaRef} id={agendaId} className={styles.agenda} aria-label="Eventos del día" hidden={!showEvents}>
        <header className={styles.agendaHeader}><h3>{dayLabel(selected)}</h3></header>
        <MoonPhase day={selectedKey} />
        {editing ? <form className={styles.form} aria-label={editing.original ? 'Editar evento' : 'Nuevo evento'} noValidate onSubmit={event => {
          event.preventDefault()
          // No browser message: the cursor goes to the field that is missing or wrong and nothing is saved.
          const wrong = event.currentTarget.querySelector<HTMLElement>('input:invalid, textarea:invalid')
          if (wrong) wrong.focus()
          else void save()
        }}
          onKeyDown={event => { if (event.key === 'Escape' && !busy && event.currentTarget.contains(event.target as Node)) { event.preventDefault(); event.stopPropagation(); closeForm() } }}>
          <div className={styles.fields}>
            <TitleInput autoFocus={!touchPointer()} className={styles.title} aria-label="Título del evento" placeholder="Título" required maxLength={120} value={editing.input.title} disabled={fieldsDisabled} onChange={event => change({ title: event.target.value })} />
            <label><span className={styles.word}>Hora</span><PickerInput type="time" aria-label="Hora opcional" value={editing.input.time ?? ''} disabled={fieldsDisabled} onChange={event => change({ time: event.target.value || null })}
              // The browser's clock has no way to leave the event without time.
              onKeyDown={event => { if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.currentTarget.value = ''; change({ time: null }) } }} /></label>
            <ColorButton title="Color del evento" color={editing.input.color} disabled={fieldsDisabled} apply={color => change({ color })} />
          </div>
          <div className={styles.range}>
            <label className={styles.start}><span className={styles.word}>Desde</span><PickerInput type="date" aria-label="Fecha inicial" required value={editing.input.startDate} disabled={fieldsDisabled} onChange={event => change({ startDate: event.target.value, ...(event.target.value > editing.input.endDate ? { endDate: event.target.value } : {}) })} /></label>
            <ArrowRight aria-hidden="true" />
            <ArrowLeft className={styles.back} aria-hidden="true" />
            <label className={styles.end}><span className={styles.word}>Hasta</span><PickerInput type="date" aria-label="Fecha final" required min={editing.input.startDate} value={editing.input.endDate} disabled={fieldsDisabled} onChange={event => change({ endDate: event.target.value })} /></label>
          </div>
          <div className={styles.actions}><Button type="submit" disabled={disabled || Boolean(error) || !editing.input.title.trim()}><Check aria-hidden="true" />Guardar</Button><Button disabled={busy || blocked} onClick={closeForm}><X aria-hidden="true" />Cancelar</Button></div>
        </form> : <>
          <ol className={styles.events}>{daily.map(event => <ContextMenu key={event.id}><ContextMenuTrigger asChild disabled={disabled || Boolean(error)}><li className={styles.event} style={{ borderLeftColor: event.color }} onKeyDown={key => listKeyDown(key, { remove: () => removeEvent(event) })}>
            <div className={styles.eventText}><span className={styles.eventTitle}>{event.title}</span>
              {/* Only what the event has (Angie, 24-12: no «Sin hora»). */}
              {when(event) && <span className={styles.eventTime}>{when(event)}</span>}
            </div>
            <div className={styles.actions}>
              <Button disabled={disabled || Boolean(error)} aria-label={'Editar ' + eventLine(event.title)} onClick={() => edit(event)}><PenLine aria-hidden="true" /></Button>
              <Button disabled={disabled || Boolean(error)} aria-label={'Eliminar ' + eventLine(event.title)} onClick={() => removeEvent(event)}><Trash aria-hidden="true" /></Button>
            </div>
          </li></ContextMenuTrigger>
            <ContextMenuContent aria-label={eventLine(event.title)}>
              <ContextMenuItem onSelect={() => edit(event)}>Editar</ContextMenuItem>
              <ContextMenuItem onSelect={() => removeEvent(event)}>Eliminar</ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>)}</ol>
          {/* Angie (17-12): sin botón +; «Nuevo evento» queda siempre al final de la agenda del día. */}
          <div className={styles.agendaFooter}>
            <Button appearance="integrated" className={styles.newEvent} disabled={disabled || Boolean(error)} onClick={() => edit()}>Nuevo evento</Button>
            <Button appearance="integrated" disabled={blocked} aria-label={right ? 'Mover eventos abajo' : 'Mover eventos a la derecha'} onClick={moveEvents}>
              {right ? <StairsArrowDownLeft aria-hidden="true" /> : <StairsArrowUpRight aria-hidden="true" />}</Button>
          </div>
        </>}
      </section>
    </div>
    {deleteDialog}
  </div>
}
