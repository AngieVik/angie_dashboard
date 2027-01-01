import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { measureWork } from '../../platform/workMetrics'
import type { GpxData, GpxPoint, LoadedGpx, GpxWaypointView } from './gpx'
import type { GpxLocation } from './gpxMetrics'
import { getGpxProfile, nearestProfileSample } from './gpxProfile'
import { getGpxSlopes, SLOPE_WINDOW } from './gpxSlope'
import { getGpxStats } from './gpxStats'
import type { GpxTimeQuality } from './gpxStats'
import type { GpxProfile, GpxProfileSample } from './gpxProfile'
import { buildGpxProfilePaths } from './gpxProfilePaths'
import { useSettings } from '../settings/useSettings'
import { distanceInUnits, elevationInUnits, formatDistance, formatElevation, formatInstant } from '@/platform/formatting'
import styles from './GpxElevationProfile.module.css'

type ProfileTab = 'distancia' | 'altitud' | 'tiempos' | 'waypoints'
const TABS: { id: ProfileTab; label: string }[] = [{ id: 'distancia', label: 'Distancia' }, { id: 'altitud', label: 'Altitud GPX' }, { id: 'tiempos', label: 'Tiempos' }, { id: 'waypoints', label: 'Waypoints' }]
const MIN_HEIGHT = 80, MAX_HEIGHT = 480
// Kept while the app is open: the profile remounts for every track.
let chartHeight = 150
let openTab: ProfileTab | null = 'distancia'

/**
 * Perfil GPX (24-12): se abre y se cierra con su botón del panel GPX y sigue abierto al elegir otro track.
 * Datos en pestañas plegables (Distancia, Altitud GPX, Tiempos, Waypoints); la barra de arriba cambia la altura del gráfico.
 */
export function GpxElevationProfile({ file, before, selected, disabled, open, onClose, onSelect, onCopy }: {
  file: LoadedGpx
  /** The track before correcting its elevations, drawn dashed under the new ones until it is saved (Angie, 1-1). */
  before?: GpxData
  selected?: GpxLocation
  disabled: boolean
  open: boolean
  onClose: () => void
  onSelect: (sample: GpxProfileSample | null) => void
  /** Copies a point's coordinates in the app's format (right click on a waypoint card). */
  onCopy: (point: GpxPoint) => void
}) {
  return open ? <section className={`map-profile ${styles.base}`} aria-label={'Perfil GPX de ' + file.name}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() }
    }}><ProfileContent file={file} before={before} selected={selected} disabled={disabled} onSelect={onSelect} onCopy={onCopy} /></section> : null
}

const TIME_LABELS: Record<GpxTimeQuality, string> = { sinHoras: 'sin horas', reales: '', inventadas: 'horas inventadas', desordenadas: 'horas desordenadas', incoherentes: 'horas incompletas' }
function durationText(seconds: number) {
  const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60)
  return hours ? `${hours} h ${String(minutes % 60).padStart(2, '0')} min` : `${minutes} min`
}
function speedText(metersPerSecond: number, units: 'metric' | 'imperial') {
  const value = units === 'metric' ? metersPerSecond * 3.6 : metersPerSecond * 2.236936
  return `${value.toLocaleString('es-ES', { maximumFractionDigits: 1 })} ${units === 'metric' ? 'km/h' : 'mph'}`
}

const slopeText = (value: number | undefined) => value === undefined ? undefined : `${value.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`

/** Waypoints placed on the track: nearest profile sample and how far from it they are (flat approximation, enough for metres). */
const NEAR_TRACK = 250
interface PlacedWaypoint { point: GpxWaypointView; sample: GpxProfileSample; offsetMeters: number }
function placeWaypoints(profile: GpxProfile, waypoints: GpxWaypointView[]): PlacedWaypoint[] {
  if (!profile.samples.length) return []
  return waypoints.map(point => {
    const cos = Math.cos(point.latitude * Math.PI / 180)
    let best = 0, bestDistance = Infinity
    profile.samples.forEach((sample, index) => {
      const dx = (sample.point.longitude - point.longitude) * cos, dy = sample.point.latitude - point.latitude
      const distance = dx * dx + dy * dy
      if (distance < bestDistance) { bestDistance = distance; best = index }
    })
    return { point, sample: profile.samples[best]!, offsetMeters: Math.sqrt(bestDistance) * 111_195 }
  }).sort((a, b) => a.sample.distanceMeters - b.sample.distanceMeters)
}

/** The waypoint cards on one line, without a scrollbar: the chevrons, always there, bring the hidden ones one by one (Angie, 1-1). */
function WaypointStrip({ children }: { children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState({ left: false, right: false })
  useLayoutEffect(() => {
    const node = strip.current
    if (!node) return
    const check = () => {
      const left = node.scrollLeft > 1, right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1
      setHidden(current => current.left === left && current.right === right ? current : { left, right })
    }
    check()
    node.addEventListener('scroll', check, { passive: true })
    const observer = new ResizeObserver(check)
    for (const item of [node, ...node.children]) observer.observe(item)
    return () => { node.removeEventListener('scroll', check); observer.disconnect() }
  }, [children])
  function move(direction: -1 | 1) {
    const node = strip.current
    if (!node) return
    const view = node.getBoundingClientRect(), cards = [...node.children]
    const card = direction > 0 ? cards.find(item => item.getBoundingClientRect().right > view.right + 1)
      : cards.findLast(item => item.getBoundingClientRect().left < view.left - 1)
    card?.scrollIntoView({ block: 'nearest', inline: direction > 0 ? 'end' : 'start' })
  }
  return <>
    <Button appearance="integrated" aria-label="Waypoints anteriores" disabled={!hidden.left} onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></Button>
    <div ref={strip} className="map-profile-waypoints" role="group" aria-label="Inicio, waypoints y final del track">{children}</div>
    <Button appearance="integrated" aria-label="Waypoints siguientes" disabled={!hidden.right} onClick={() => move(1)}><ChevronRight aria-hidden="true" /></Button>
  </>
}

function ProfileContent({ file, before, selected, disabled, onSelect, onCopy }: {
  file: LoadedGpx
  before?: GpxData
  selected?: GpxLocation
  disabled: boolean
  onSelect: (sample: GpxProfileSample | null) => void
  onCopy: (point: GpxPoint) => void
}) {
  const { scale } = useModuleZoom()
  const { settings } = useSettings()
  const formats = settings.formats, units = formats.units
  const positionLabel = units === 'metric' ? 'PK' : 'Distancia'
  const elevationText = (value: number | undefined) => value === undefined ? 'Sin datos' : formatElevation(value, units)
  const distanceText = (value: number) => formatDistance(value, units)
  const profile = useMemo(() => measureWork('gpx.profile-read', () => getGpxProfile(file.data), { points: file.data.pointCount }), [file.data])
  const stats = useMemo(() => measureWork('gpx.stats', () => getGpxStats(file.data), { points: file.data.pointCount }), [file.data])
  const slopes = useMemo(() => measureWork('gpx.slopes', () => getGpxSlopes(profile), { samples: profile.samples.length }), [profile])
  const waypoints = useMemo(() => placeWaypoints(profile, file.data.waypoints), [profile, file.data.waypoints])
  const time = stats.time
  const chart = useRef<SVGSVGElement>(null)
  const drag = useRef<{ id: number; frame: number; x: number } | null>(null)
  const [size, setSize] = useState({ width: 600, height: 150 })
  const [height, setHeight] = useState(chartHeight)
  const [tab, setTab] = useState(openTab)
  const tabsId = useId()
  useEffect(() => { chartHeight = height }, [height])
  useEffect(() => { openTab = tab }, [tab])
  useEffect(() => {
    const node = chart.current
    if (!node) return
    const observer = new ResizeObserver(entries => {
      const bounds = entries[0]?.contentRect
      if (bounds && bounds.width > 0 && bounds.height > 0) setSize({ width: bounds.width, height: bounds.height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => () => { if (drag.current) cancelAnimationFrame(drag.current.frame) }, [])

  const left = 55 * scale, right = size.width - 16 * scale, top = 23 * scale, bottom = size.height - 32 * scale
  const width = Math.max(1, right - left), plotHeight = Math.max(1, bottom - top)
  const old = useMemo(() => before && getGpxProfile(before), [before]), compared = old?.minimum !== undefined
  const minimum = Math.min(profile.minimum ?? 0, old?.minimum ?? Infinity), maximum = Math.max(profile.maximum ?? 1, old?.maximum ?? -Infinity)
  const low = minimum === maximum ? minimum - 1 : minimum, high = minimum === maximum ? maximum + 1 : maximum
  const x = (distance: number) => left + (profile.totalMeters ? distance / profile.totalMeters : .5) * width
  const y = (elevation: number) => bottom - (elevation - low) / (high - low) * plotHeight
  const selectedIndex = useMemo(() => measureWork('gpx.profile-selected', () => {
    if (selected?.distanceMeters === undefined) return -1
    const exact = profile.samples.findIndex(sample => sample.point === selected.point)
    return exact >= 0 ? exact : nearestProfileSample(profile, selected.distanceMeters, selected.point.elevation)
  }, { samples: profile.samples.length, hasSelection: selected?.distanceMeters !== undefined }), [profile, selected])
  const sample = selectedIndex >= 0 ? profile.samples[selectedIndex] : undefined
  const paths = useMemo(() => measureWork('gpx.profile-paths', () =>
    buildGpxProfilePaths(profile, { left, top, bottom, width, height: plotHeight, low, high }),
  { samples: profile.samples.length, segments: profile.segments.length, gaps: profile.gaps.length, cuts: profile.cuts.length, width, height: plotHeight }),
  [profile, left, top, bottom, width, plotHeight, low, high])
  const oldTrace = useMemo(() => old && compared ? buildGpxProfilePaths(old, { left, top, bottom, width, height: plotHeight, low, high }).trace : undefined,
    [old, compared, left, top, bottom, width, plotHeight, low, high])
  const patternId = useId()
  const valueText = sample ? `${positionLabel} ${distanceText(sample.distanceMeters)} · Altitud GPX ${elevationText(sample.point.elevation)} · Segmento ${sample.segmentIndex + 1}` : 'Sin posición seleccionada'
  const xTicks = profile.totalMeters > 0 ? [0, profile.totalMeters / 2, profile.totalMeters] : [0]
  const yTicks = profile.minimum !== undefined ? [low, (low + high) / 2, high] : []
  const realTimes = time.quality === 'reales'
  const pointTime = realTimes && sample?.point.time ? formatInstant(sample.point.time, formats) : undefined

  /** Sample under a pointer position; while dragging only the distance counts, so the marker follows the track. */
  function sampleAt(clientX: number, clientY: number | undefined, node: SVGSVGElement) {
    const bounds = node.getBoundingClientRect()
    if (!bounds.width || !bounds.height || !profile.samples.length) return undefined
    const positionX = Math.max(left, Math.min(right, (clientX - bounds.left) / bounds.width * size.width))
    const distance = (positionX - left) / width * profile.totalMeters
    const elevation = clientY === undefined ? undefined : high - ((clientY - bounds.top) / bounds.height * size.height - top) / plotHeight * (high - low)
    return profile.samples[measureWork('gpx.profile-nearest', () => nearestProfileSample(profile, distance, elevation), { samples: profile.samples.length })]
  }
  function resize(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    const node = event.currentTarget, startY = event.clientY, start = height
    node.setPointerCapture(event.pointerId)
    const move = (next: PointerEvent) => setHeight(Math.round(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, start + (startY - next.clientY) / scale))))
    const cancel = () => setHeight(start)
    const end = () => { node.removeEventListener('pointermove', move); node.removeEventListener('pointercancel', cancel); node.removeEventListener('lostpointercapture', end) }
    node.addEventListener('pointermove', move); node.addEventListener('pointercancel', cancel); node.addEventListener('lostpointercapture', end)
  }
  const cell = (label: string, value: string | undefined, title?: string) =>
    <div className="map-profile-cell" title={title}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>
  const notes = (items: (string | false | undefined | null)[], title?: string) => {
    const text = items.filter(Boolean)
    return text.length ? <span className="map-profile-notes" title={title}>{text.join(' · ')}</span> : null
  }
  const startSample = profile.samples[0], endSample = profile.samples.at(-1)
  const nearWaypoints = waypoints.filter(item => item.offsetMeters <= NEAR_TRACK)
  // One line per card: |Inicio PK 0 km|. The coordinates, with the right click (Angie, 1-1).
  const waypointCard = (key: string, title: string, point: GpxWaypointView, target: GpxProfileSample, offsetMeters = 0) =>
    <ContextMenu key={key}><ContextMenuTrigger asChild disabled={disabled}><span className="map-profile-waypoint-card" data-selected={sample === target || undefined}>
      <button type="button" disabled={disabled} aria-pressed={sample === target} title={`Ir a ${title}` + (offsetMeters > NEAR_TRACK ? ` (a ${distanceText(offsetMeters)} del track)` : '')}
        onClick={() => onSelect(sample === target ? null : target)}><strong>{title}</strong> <span>{positionLabel} {distanceText(target.distanceMeters)}</span></button>
    </span></ContextMenuTrigger>
      <ContextMenuContent aria-label={title}><ContextMenuItem onSelect={() => onCopy(point)}>Copiar coordenadas</ContextMenuItem></ContextMenuContent>
    </ContextMenu>
  const panels: Record<ProfileTab, () => ReactNode> = {
    distancia: () => <><dl className="map-profile-cells">
      {cell('Total', distanceText(profile.totalMeters))}
      {cell(positionLabel, sample && distanceText(sample.distanceMeters))}
      {cell('Restan', sample && distanceText(Math.max(0, profile.totalMeters - sample.distanceMeters)))}
      {cell('Segmento', sample ? `${sample.segmentIndex + 1} de ${profile.segments.length}` : String(profile.segments.length))}
      {cell('Puntos', profile.samples.length.toLocaleString('es-ES'))}
    </dl>{notes([!sample && 'Sin posición seleccionada', sample?.point.name && `Punto ${sample.point.name}`, profile.cuts.length > 0 && `${profile.segments.length} segmentos · cortes discontinuos`])}</>,
    altitud: () => <><dl className="map-profile-cells">
      {cell('Altitud', sample && elevationText(sample.point.elevation))}
      {cell('Mínima', elevationText(profile.minimum))}
      {cell('Máxima', elevationText(profile.maximum))}
      {cell('D+', elevationText(stats.ascent))}
      {cell('D−', elevationText(stats.descent))}
      {cell('Pendiente', slopeText(slopes.values[selectedIndex]), `Media de los ${SLOPE_WINDOW} m alrededor del punto`)}
      {cell('Subida máx.', slopeText(slopes.steepestClimb), `Tramo de ${SLOPE_WINDOW} m con más subida`)}
      {cell('Bajada máx.', slopeText(slopes.steepestDescent), `Tramo de ${SLOPE_WINDOW} m con más bajada`)}
    </dl>{notes([profile.minimum === undefined && 'Sin alturas GPX', profile.missingPoints > 0 && `Tramos sin altura · ${profile.ascent === undefined ? 'sin datos de desnivel' : 'desniveles parciales'}`])}</>,
    tiempos: () => <><dl className="map-profile-cells">
      {cell('GPX', pointTime)}
      {cell('Tiempo', realTimes ? durationText(time.totalSeconds!) : undefined)}
      {cell('En movimiento', realTimes ? durationText(time.movingSeconds!) : undefined)}
      {cell('Vel. media', realTimes && time.movingSpeed !== undefined ? speedText(time.movingSpeed, units) : undefined)}
    </dl>{notes([time.reason && `Sin tiempos · ${TIME_LABELS[time.quality]}`], time.reason)}</>,
    waypoints: () => <>
      <WaypointStrip>
        {startSample && waypointCard('inicio', 'Inicio', startSample.point, startSample)}
        {waypoints.map((item, index) => waypointCard('w' + index, item.point.name || `Waypoint ${index + 1}`, item.point, item.sample, item.offsetMeters))}
        {endSample && endSample !== startSample && waypointCard('final', 'Final', endSample.point, endSample)}
      </WaypointStrip>
      {notes([waypoints.length ? `${waypoints.length} ${waypoints.length === 1 ? 'waypoint' : 'waypoints'}` : 'Sin waypoints',
        waypoints.length > nearWaypoints.length && `${waypoints.length - nearWaypoints.length} a más de ${distanceText(NEAR_TRACK)} del track (no salen en el perfil)`])}
    </>,
  }
  return <>
    <div className="map-profile-resize" role="separator" aria-orientation="horizontal" aria-label="Cambiar altura del perfil GPX" tabIndex={disabled ? -1 : 0}
      aria-valuemin={MIN_HEIGHT} aria-valuemax={MAX_HEIGHT} aria-valuenow={height} onPointerDown={resize}
      onKeyDown={event => {
        const step = event.key === 'ArrowUp' ? 10 : event.key === 'ArrowDown' ? -10 : 0
        if (!step || disabled) return
        event.preventDefault(); setHeight(value => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, value + step)))
      }} />
    <div className="map-profile-body">
      <svg ref={chart} className="map-profile-chart" style={{ height: `calc(${height}px * var(--module-zoom, 1))` }} viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="none" role="slider" tabIndex={disabled ? -1 : 0}
        aria-label="Posición en el perfil GPX" aria-orientation="horizontal" aria-disabled={disabled}
        aria-valuemin={0} aria-valuemax={Math.max(0, profile.samples.length - 1)} aria-valuenow={Math.max(0, selectedIndex)} aria-valuetext={valueText}
        onKeyDown={event => {
          if (disabled || !profile.samples.length) return
          const index = Math.max(0, selectedIndex), page = Math.max(1, Math.floor(profile.samples.length / 10))
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? profile.samples.length - 1 :
            ['ArrowRight', 'ArrowUp'].includes(event.key) ? index + 1 : ['ArrowLeft', 'ArrowDown'].includes(event.key) ? index - 1 :
              event.key === 'PageUp' ? index + page : event.key === 'PageDown' ? index - page : null
          if (next === null) return
          event.preventDefault(); event.stopPropagation()
          onSelect(profile.samples[Math.max(0, Math.min(profile.samples.length - 1, next))]!)
        }}
        onPointerDown={event => {
          if (disabled || !event.isPrimary || event.button !== 0) return
          const target = sampleAt(event.clientX, event.clientY, event.currentTarget)
          if (!target) return
          // No text selection or native drag; focus by hand so the arrow keys keep working after a click.
          event.preventDefault(); event.currentTarget.focus({ preventScroll: true })
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, frame: 0, x: event.clientX }
          onSelect(target)
        }}
        onPointerMove={event => {
          const current = drag.current
          if (!current || current.id !== event.pointerId) return
          current.x = event.clientX
          if (current.frame) return
          const node = event.currentTarget
          // One selection per frame: the marker on the map follows without flooding the module with updates.
          current.frame = requestAnimationFrame(() => {
            if (drag.current !== current) return
            current.frame = 0
            const target = sampleAt(current.x, undefined, node)
            if (target) onSelect(target)
          })
        }}
        onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
        onLostPointerCapture={() => { if (drag.current) cancelAnimationFrame(drag.current.frame); drag.current = null }}>
        <defs><pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" className="map-profile-hatching" /></pattern></defs>
        <path d={paths.gaps} fill={`url(#${patternId})`} />
        {yTicks.map((tick, index) => <g key={index}>
          <path d={`M${left} ${y(tick)}H${right}`} className="map-profile-gridline" />
          <text x={left - 5 * scale} y={y(tick)} textAnchor="end" dominantBaseline="middle">{elevationInUnits(tick, units).toLocaleString('es-ES', { maximumFractionDigits: 1 })}</text>
        </g>)}
        <path d={`M${left} ${top}V${bottom}H${right}`} className="map-profile-axis" />
        <text x={left} y={13 * scale}>Altitud GPX ({units === 'metric' ? 'm' : 'ft'})</text>
        {xTicks.map((tick, index) => <text key={index} x={x(tick)} y={bottom + 14 * scale} textAnchor={index > 0 && index === xTicks.length - 1 ? 'end' : 'middle'}>{distanceInUnits(tick, units).toLocaleString('es-ES', { maximumFractionDigits: 2 })}</text>)}
        <text x={left + width / 2} y={size.height - 3 * scale} textAnchor="middle">Distancia ({units === 'metric' ? 'km' : 'mi'})</text>
        <path d={paths.cuts} className="map-profile-cut" />
        {oldTrace && <>
          <path d={oldTrace} className="map-profile-trace map-profile-before" />
          <path d={`M${right - 54 * scale} ${9 * scale}h${14 * scale}`} className="map-profile-trace map-profile-before" />
          <text x={right} y={13 * scale} textAnchor="end">Antes</text>
        </>}
        <path d={paths.trace} className="map-profile-trace" stroke={file.color} />
        {profile.minimum === undefined && <text x={left + width / 2} y={top + plotHeight / 2} textAnchor="middle">Sin alturas GPX</text>}
        {nearWaypoints.map((item, index) => {
          const elevation = item.sample.point.elevation ?? item.point.elevation
          const cx = x(item.sample.distanceMeters), cy = elevation === undefined ? bottom : y(elevation), r = 3.5 * scale
          return <path key={index} className="map-profile-waypoint" d={`M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`}>
            <title>{[item.point.name || 'Waypoint', item.point.text].filter(Boolean).join('\n')}</title>
          </path>
        })}
        {sample && <g className="map-profile-selection">
          <path d={`M${x(sample.distanceMeters)} ${top}V${bottom}`} />
          {sample.point.elevation !== undefined && <circle cx={x(sample.distanceMeters)} cy={y(sample.point.elevation)} r={3 * scale} />}
        </g>}
      </svg>
      {/* Tabs under the chart (Angie, 24-12). */}
      <div className="map-profile-tabs" role="tablist" aria-label="Datos del perfil GPX">
        {TABS.map(item => <button key={item.id} type="button" role="tab" id={`${tabsId}-${item.id}`} aria-selected={tab === item.id} aria-expanded={tab === item.id}
          aria-controls={tab === item.id ? `${tabsId}-panel` : undefined} onClick={() => setTab(value => value === item.id ? null : item.id)}>
          <span>{item.label}</span>{tab === item.id ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        </button>)}
      </div>
      {/* Each tab is one row of the same height (its notes at the end, scrolling sideways if they do not fit): the chart does not jump. */}
      {tab && <div className="map-profile-panel" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`}>{panels[tab]()}</div>}
    </div>
  </>
}
