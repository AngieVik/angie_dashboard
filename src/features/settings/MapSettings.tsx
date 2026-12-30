import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { onLocationPermission, readLocationPermission, requestLocationPermission } from '@/platform/deviceLocation'
import type { PermissionStatus as LocationPermission } from '@/platform/pwaPermissions'
import { tokenColor } from '@/styles/tokenColors'
import { ColorButton, NumberField, OpacityButton, Row, Shown } from './DrawingSettings'
import { FOLLOW_SECONDS_MAX, FOLLOW_SECONDS_MIN, SCALE_SIZE_MAX, SCALE_SIZE_MIN, type MapControlShown, type MapControlSurface, type MapPreferences } from './mapPreferences'
import { blocked, type SettingsSnapshot as Snapshot, type SettingsStore } from './settingsStore'
import styles from './settings.module.css'

const SHOWN_OPTIONS = [{ value: 'always', label: 'Visible' }, { value: 'use', label: 'Solo al usar' }, { value: 'never', label: 'Oculto' }]
const PERMISSION_TEXT: Record<LocationPermission, string> = {
  granted: 'Autorizado', pending: 'Sin conceder', denied: 'Bloqueado: permítelo en el icono junto a la dirección del navegador', unavailable: 'No disponible', error: 'Error',
}

/** Permiso de ubicación: se pide aquí o al pulsar «Ver ubicación» por primera vez. */
function LocationPermissionRow() {
  const [status, setStatus] = useState<LocationPermission | null>(null), [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    void readLocationPermission().then(value => { if (active) setStatus(value) })
    const stop = onLocationPermission(setStatus)
    return () => { active = false; stop() }
  }, [])
  async function request() {
    setBusy(true)
    setStatus(await requestLocationPermission())
    setBusy(false)
  }
  return <Row title="Permiso de ubicación">
    <Button disabled={busy || status !== 'pending'} onClick={() => { void request() }}>Dar permiso</Button>
    <span role="status" className={styles.permissionState}>{busy ? 'Solicitando…' : status ? PERMISSION_TEXT[status] : 'Consultando…'}</span>
  </Row>
}

/** Ubicación y controles sobre el mapa; valen para Mapa y Plano operativo (Angie, 28-12). */
export function MapSettings({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const map = settings.settings.map, disabled = blocked(settings)
  function save<Key extends keyof MapPreferences>(key: Key, patch: Partial<MapPreferences[Key]>) {
    if (!disabled) void store.updateMap({ ...map, [key]: { ...map[key], ...patch } })
  }
  const surface = (key: 'accuracy' | 'zoomLevel' | 'zoomButtons' | 'scale' | 'search', title: string, token: string, minimum = 0) => {
    const value: MapControlSurface = map[key]
    return <>
      <ColorButton title={title} color={value.color ?? tokenColor(token)} disabled={disabled} apply={color => save(key, { color })} />
      <OpacityButton title={'Opacidad: ' + title.toLowerCase()} min={minimum} value={value.opacity} disabled={disabled} onChange={opacity => save(key, { opacity })} />
    </>
  }
  /** Fondo, opacidad y letra (con sus iconos) de un control que flota sobre el mapa. */
  const look = (key: 'zoomLevel' | 'zoomButtons' | 'scale' | 'search', name: string, token = '--color-map-control-text') => <>
    {surface(key, 'Fondo ' + name, '--color-module')}
    <ColorButton letter title={'Color de letra ' + name} color={map[key].text ?? tokenColor(token)} disabled={disabled} apply={text => save(key, { text })} />
  </>
  const shown = (key: 'zoomLevel' | 'scale', title: string) => <Select sizeToOptions aria-label={title} disabled={disabled} value={map[key].shown} options={SHOWN_OPTIONS}
    onValueChange={value => save(key, { shown: value as MapControlShown })} />
  return <>
    <Row title="Autocentrado del mapa">
      <Shown title="Autocentrado del mapa" checked={map.follow.on} disabled={disabled} change={on => save('follow', { on })} />
      <Select sizeToOptions aria-label="Cuándo se centra" disabled={disabled || !map.follow.on} value={map.follow.mode}
        options={[{ value: 'each', label: 'Normal' }, { value: 'interval', label: 'Cada' }]} onValueChange={value => save('follow', { mode: value === 'interval' ? 'interval' : 'each' })} />
      <NumberField label="Segundos entre centrados" value={map.follow.seconds} factor={1} disabled={disabled || !map.follow.on || map.follow.mode !== 'interval'}
        valid={seconds => Number.isInteger(seconds) && seconds >= FOLLOW_SECONDS_MIN && seconds <= FOLLOW_SECONDS_MAX} save={seconds => save('follow', { seconds })} />
      <span>s</span>
    </Row>
    <LocationPermissionRow />
    <Row title="Precisión">
      <Shown title="Ver la precisión" checked={map.accuracy.visible} disabled={disabled} change={visible => save('accuracy', { visible })} />
      {surface('accuracy', 'Color de la precisión', '--color-map-accuracy', 5)}
    </Row>
    <Row title="Nivel de zoom">{shown('zoomLevel', 'Nivel de zoom')}{look('zoomLevel', 'del nivel de zoom', '--color-text')}</Row>
    <Row title="Botones de zoom">
      <Select sizeToOptions aria-label="Botones de zoom" disabled={disabled} value={map.zoomButtons.visible ? 'visible' : 'hidden'}
        options={[{ value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Oculto' }]} onValueChange={value => save('zoomButtons', { visible: value === 'visible' })} />
      {look('zoomButtons', 'de los botones de zoom')}
    </Row>
    <Row title="Escala">
      {shown('scale', 'Escala')}{look('scale', 'de la escala', '--color-text')}
      <NumberField label="Tamaño de la escala" value={map.scale.size} factor={1} disabled={disabled}
        valid={size => Number.isInteger(size) && size >= SCALE_SIZE_MIN && size <= SCALE_SIZE_MAX} save={size => save('scale', { size })} />
      <span>px</span>
    </Row>
    <Row title="Barra de búsqueda">
      <Select sizeToOptions aria-label="Barra de búsqueda" disabled={disabled} value={map.search.collapsed ? 'collapsed' : 'visible'}
        options={[{ value: 'visible', label: 'Visible' }, { value: 'collapsed', label: 'Colapsada' }]} onValueChange={value => save('search', { collapsed: value === 'collapsed' })} />
      {look('search', 'de la barra de búsqueda')}
    </Row>
    <hr className={styles.settingSeparator} />
  </>
}
