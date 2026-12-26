import { useEffect, useRef, useState } from 'react'
import { Trash } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { INPUT_BUDGETS } from '../../domain/input/inputBudgets'
import { ICON_CATALOG } from '../elements/iconCatalog'
import type { GpxWaypoint } from './gpxDocument'
import { WAYPOINT_DESCRIPTION_CHARACTERS, WAYPOINT_ICONS, waypointIcon, waypointText, withWaypointIcon, withWaypointName, withWaypointText } from './gpxWaypoints'
import styles from './map.module.css'

/** Filas a la vista; el resto se elige en el mapa. */
const MAX_ROWS = 200

/** Waypoints del track que se edita: icono, nombre y, en el elegido, su descripción. Cada cambio es un paso de deshacer. */
export function WaypointList({ waypoints, selected, disabled, onSelect, onChange, onRemove }: {
  waypoints: readonly GpxWaypoint[]
  selected: number | null
  disabled: boolean
  onSelect: (index: number) => void
  onChange: (index: number, change: (point: GpxWaypoint) => GpxWaypoint) => void
  onRemove: (index: number) => void
}) {
  const list = useRef<HTMLDivElement>(null)
  const [iconsOpen, setIconsOpen] = useState<number | null>(null)
  useEffect(() => {
    if (selected !== null) list.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const blurOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }
  return <div ref={list} className="map-track-waypoints" role="group" aria-label="Waypoints">
    <span className="map-track-label">Waypoints</span>
    {waypoints.map((point, index) => {
      if (index >= MAX_ROWS && index !== selected) return null
      const icon = waypointIcon(point), label = point.name ?? 'waypoint', chosen = index === selected
      return <div key={index} className="map-track-waypoint" data-selected={chosen || undefined}>
        <Popover open={iconsOpen === index} onOpenChange={open => { if (open) onSelect(index); setIconsOpen(open ? index : null) }}>
          <PopoverTrigger asChild><Button className={`${styles.panelTool} map-waypoint-icon`} aria-label={`Icono de ${label}: ${ICON_CATALOG[icon].name}`} title="Icono" disabled={disabled}>
            <img src={ICON_CATALOG[icon].path} alt="" draggable={false} /></Button></PopoverTrigger>
          <PopoverContent className={styles.waypointIcons} align="start" aria-label={'Icono de ' + label}>
            {WAYPOINT_ICONS.map(id => <Button key={id} className="map-waypoint-icon" aria-label={ICON_CATALOG[id].name} title={ICON_CATALOG[id].name} aria-pressed={id === icon}
              onClick={() => { setIconsOpen(null); if (id !== icon) onChange(index, item => withWaypointIcon(item, id)) }}>
              <img src={ICON_CATALOG[id].path} alt="" draggable={false} /></Button>)}
          </PopoverContent>
        </Popover>
        <Input key={'name-' + (point.name ?? '')} aria-label="Nombre del waypoint" placeholder="Nombre" maxLength={INPUT_BUDGETS.gpxNameCharacters} defaultValue={point.name ?? ''} disabled={disabled}
          onFocus={() => { if (!chosen) onSelect(index) }} onKeyDown={blurOnEnter}
          onBlur={event => { const name = event.target.value; if (name.trim() !== (point.name ?? '')) onChange(index, item => withWaypointName(item, name)) }} />
        <Button className={styles.panelTool} aria-label={'Quitar ' + label} title="Quitar" disabled={disabled} onClick={() => onRemove(index)}><Trash aria-hidden="true" /></Button>
        {chosen && <Textarea key={'text-' + (waypointText(point) ?? '')} aria-label={'Descripción de ' + label} placeholder="Descripción" rows={2} maxLength={WAYPOINT_DESCRIPTION_CHARACTERS}
          defaultValue={waypointText(point) ?? ''} disabled={disabled}
          onBlur={event => { const text = event.target.value; if (text.trim() !== (waypointText(point) ?? '')) onChange(index, item => withWaypointText(item, text)) }} />}
      </div>
    })}
    {waypoints.length > MAX_ROWS && <small className="map-track-note">Se ven {MAX_ROWS} de {waypoints.length.toLocaleString('es-ES')}. Elige los demás en el mapa.</small>}
  </div>
}
