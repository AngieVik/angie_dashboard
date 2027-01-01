import { useEffect, useState, type CSSProperties, type RefObject } from 'react'
import type * as L from 'leaflet'
import { BookOpen, Opacity as OpacityIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { notify } from '@/components/ui/sonner'
import styles from './mapOverlays.module.css'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import type { MapOverlay } from '@/domain/document/types'
import { overlayLayer } from './mapOverlays'
import type { MapPoint } from './mapPointData'
import { PointsLayer } from './mapPoints'
import { MAP_BACKGROUNDS, type MapBackground } from './mapBackgrounds'
import { MAP_LEVEL_MAX, stackOpacities, type MapStack } from './mapNavigation'
import { MapInfo, ThemeInfo } from './MapLegend'
import { MapInfoPanel, type InfoPlace } from './MapInfoPanel'

/** Sin valor: no se han cargado sus teselas. */
export type LayerStatus = 'points' | 'backup' | 'loading' | 'ready'
export function ActiveOverlay({ mapRef, source, onStatus, interactive = false, selectedPoint = null, onSelectPoint }: {
  mapRef: RefObject<L.Map | null>; source: MapOverlay; onStatus: (name: string, status?: LayerStatus) => void
  /** Points of interest only: clickable, the selected one, and what a click selects. */
  interactive?: boolean; selectedPoint?: string | null; onSelectPoint?: (source: string, point: MapPoint) => void
}) {
  const { id, type, name, url, layer, matrix, style, format, opacity, minZoom, attribution, version } = source
  const [tiles, setTiles] = useState<ReturnType<typeof overlayLayer> | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const tile = overlayLayer(map, { id, name, type, url, layer, matrix, style, format, minZoom, attribution, version, opacity: 100, active: true })
    const failed = () => onStatus(name)
    const points: Record<string, () => void> = { pointserror: () => onStatus(name, 'points'), pointsbackup: () => onStatus(name, 'backup'),
      pointsloading: () => onStatus(name, 'loading'), pointsready: () => onStatus(name, 'ready') }
    tile.once('tileerror', failed).on(points).addTo(map)
    setTiles(tile)
    return () => { tile.off('tileerror', failed).off(points); tile.remove() }
  }, [mapRef, id, type, url, layer, name, matrix, style, format, minZoom, attribution, version, onStatus])
  useEffect(() => { tiles?.setOpacity(opacity / 100) }, [tiles, opacity])
  useEffect(() => {
    if (!(tiles instanceof PointsLayer)) return
    tiles.setInteractive(interactive).setSelected(selectedPoint)
    const select = (event: L.LeafletEvent) => { const { source, point } = event as unknown as { source: string; point: MapPoint }; onSelectPoint?.(source, point) }
    tiles.on('pointselect', select)
    return () => { tiles.off('pointselect', select) }
  }, [tiles, interactive, selectedPoint, onSelectPoint])
  return null
}

const NONE = 'none'
const maps = Object.keys(MAP_BACKGROUNDS) as MapBackground[]

// The opacity slider opens from a fixed button beside each control, so rows never change size.
// Same compact slider as the zoom; its percentage shows next to the pointer while it changes.
function Opacity({ label, value, onChange, disabled }: { label: string; value: number; onChange: (value: number) => void; disabled: boolean }) {
  return <Popover>
    <PopoverTrigger asChild><Button aria-label={'Abrir deslizador: Opacidad de ' + label} title="Opacidad" disabled={disabled}><OpacityIcon aria-hidden="true" /></Button></PopoverTrigger>
    <PopoverContent compact translucent hideWhenDetached side="left" aria-label={'Opacidad de ' + label} style={{ '--overlay-opacity': value + '%' } as CSSProperties}>
      <Slider label={'Opacidad de ' + label} min={0} max={100} step={1} value={value} valueText={value + ' %'} onValueChange={onChange} />
      <PointerFeedback value={value} text={value + ' %'} />
    </PopoverContent>
  </Popover>
}

/** Where a new window opens: beside the column of its book button (right if it fits, else left), inside the module. */
function infoPlace(trigger: HTMLElement): InfoPlace | null {
  const host = trigger.closest<HTMLElement>('.module-frame')
  if (!host) return null
  const frame = host.getBoundingClientRect(), button = trigger.getBoundingClientRect()
  const column = (trigger.closest('aside') ?? trigger).getBoundingClientRect()
  const width = 300 * (parseFloat(getComputedStyle(trigger).getPropertyValue('--module-zoom')) || 1)
  const right = column.right - frame.left + 8
  const top = host.querySelector<HTMLElement>('.module-content')?.offsetTop ?? 0
  return { host, top, x: right + width + 8 <= frame.width ? right : column.left - frame.left - width - 8, y: button.top - frame.top }
}

type MapSlot = 'overlayMap' | 'background' | 'underlayMap'
// Each layer has a short title above its selector and a heading for its info window (and future legends).
const SLOT_TITLES: Record<MapSlot, string> = { overlayMap: 'TopMap', background: 'CoreMap', underlayMap: 'BackgroundMap' }
const SLOT_NAMES: Record<MapSlot, string> = { overlayMap: 'Mapa de detalle', background: 'Mapa base', underlayMap: 'Mapa de apoyo' }

// Book button at the right of each selector: opens (or closes) its info window.
function InfoButton({ label, open, onToggle }: { label: string; open: boolean; onToggle: (trigger: HTMLElement) => void }) {
  return <Button className={styles.info} aria-label={'Información de ' + label} title="Información" aria-pressed={open}
    onClick={event => onToggle(event.currentTarget)}><BookOpen aria-hidden="true" /></Button>
}

// GeoView: detail, base and support maps (top to bottom) beside one level slider that fades them in from the bottom,
// then the transparent Overlays on top. Each one has a book button for its info window.
export function MapOverlaysPanel({ stack, onStack, themes, saveThemes, zoom }: {
  stack: MapStack; onStack: (patch: Partial<MapStack>) => void; themes: readonly MapOverlay[]; saveThemes: (themes: MapOverlay[]) => boolean
  zoom: number
}) {
  const [info, setInfo] = useState<{ id: string; place: InfoPlace } | null>(null)
  // One window at a time: another book button changes its content and keeps it where it is.
  const toggleInfo = (id: string, trigger: HTMLElement) => {
    if (info?.id === id) { setInfo(null); return }
    const place = info?.place ?? infoPlace(trigger)
    if (place) setInfo({ id, place })
  }
  const slotButton = (slot: MapSlot) => <InfoButton label={SLOT_NAMES[slot].toLowerCase()} open={info?.id === slot}
    onToggle={trigger => toggleInfo(slot, trigger)} />
  const information = themes.some(theme => theme.id === 'ign-toponimia' && theme.active)
  const openSlot = info && info.id in SLOT_NAMES ? info.id as MapSlot : null
  const slotMap = openSlot && stack[openSlot]
  const openTheme = info && !openSlot ? themes.find(theme => theme.id === info.id) : undefined
  const update = (id: string, patch: Partial<MapOverlay>) => saveThemes(themes.map(theme => theme.id === id ? { ...theme, ...patch } : theme))
  // Con el mapa lejos no se dibuja nada: se dice al activarla, porque su etiqueta solo sale con el ratón.
  const activate = (theme: MapOverlay, active: boolean) => {
    if (update(theme.id, { active }) && active && theme.minZoom && zoom < theme.minZoom) notify('mapThemeZoom', { nombre: theme.name, minimo: String(theme.minZoom), actual: zoom.toLocaleString('es-ES') })
  }
  // The three lists hold every map in the same order; the optional layers start with «Ninguno».
  const mapOptions = maps.map(id => ({ value: id, label: MAP_BACKGROUNDS[id].name }))
  const optional = [{ value: NONE, label: 'Ninguno' }, ...mapOptions]
  const pick = (value: string) => value === NONE ? null : value as MapBackground
  const opacities = stackOpacities(stack)
  return <div className={styles.overlays}>
    <strong className={styles.title}>GeoView</strong>
    <div className={styles.stack}>
      <Slider className={styles.level} orientation="vertical" label="Opacidad de los mapas" min={0} max={MAP_LEVEL_MAX} step={1}
        value={stack.mapLevel} onValueChange={mapLevel => onStack({ mapLevel })}
        valueText={`Mapa base ${Math.round(opacities.base * 100)} %, mapa de detalle ${Math.round(opacities.overlay * 100)} %`} />
      <div className={styles.layer}>
        <span className={styles.caption}>{SLOT_TITLES.overlayMap}</span>
        <Select aria-label={SLOT_NAMES.overlayMap} value={stack.overlayMap ?? NONE} onValueChange={value => onStack({ overlayMap: pick(value) })}
          options={optional} />
        {slotButton('overlayMap')}
      </div>
      <div className={styles.layer}>
        <span className={styles.caption}>{SLOT_TITLES.background}</span>
        <Select aria-label={SLOT_NAMES.background} value={stack.background} onValueChange={value => onStack({ background: value as MapBackground })}
          options={mapOptions} />
        {slotButton('background')}
      </div>
      <div className={styles.layer}>
        <span className={styles.caption}>{SLOT_TITLES.underlayMap}</span>
        <Select aria-label={SLOT_NAMES.underlayMap} value={stack.underlayMap ?? NONE} onValueChange={value => onStack({ underlayMap: pick(value) })}
          options={optional} />
        {slotButton('underlayMap')}
      </div>
    </div>
    <strong className={styles.title}>Overlays</strong>
    {themes.map(theme => <div className={`${styles.layer} ${styles.row}`} key={theme.id}>
      <Opacity label={theme.name} value={theme.opacity} disabled={!theme.active} onChange={opacity => update(theme.id, { opacity })} />
      <label className={styles.layerName} title={theme.minZoom ? `${theme.name}: visible desde el zoom ${theme.minZoom}` : theme.name}>
        <span>{theme.name}</span><Checkbox aria-label={theme.name} checked={theme.active} onCheckedChange={active => activate(theme, active)} /></label>
      <InfoButton label={theme.name} open={info?.id === theme.id} onToggle={trigger => toggleInfo(theme.id, trigger)} />
    </div>)}
    {info && (openSlot || openTheme) && <MapInfoPanel place={info.place} onMove={place => setInfo(current => current && { ...current, place })} onClose={() => setInfo(null)}
      title={openSlot ? `${SLOT_NAMES[openSlot]} · ${slotMap ? MAP_BACKGROUNDS[slotMap].name : 'Ninguno'}` : openTheme!.name}>
      {openSlot ? slotMap ? <MapInfo background={slotMap} information={information} zoom={zoom} /> : <p>No hay mapa elegido en esta capa.</p>
        : <ThemeInfo name={openTheme!.id} minZoom={openTheme!.minZoom} />}
    </MapInfoPanel>}
  </div>
}
