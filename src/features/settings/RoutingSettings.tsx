import { useState, useSyncExternalStore } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { openRouteService, RoutingError, routingMessage } from '../map/routingProvider'
import { ORS_KEY_MAX } from './routingPreferences'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'

// Two points a few hundred metres apart in the centre of Madrid: one request of the day's quota to check the key.
const TEST_ROUTE = [{ latitude: 40.4169, longitude: -3.7035 }, { latitude: 40.4155, longitude: -3.7074 }]

/** Enrutado de tracks (paso 7 GPX, 25-12): clave de openrouteservice, guardada solo en este navegador. */
export function RoutingSettings({ store }: { store: SettingsStore }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const disabled = !snapshot.ready || snapshot.loading || snapshot.saving
  const saved = snapshot.settings.routing.orsKey
  const [draft, setDraft] = useState<string | null>(null)
  const [shown, setShown] = useState(false)
  const [status, setStatus] = useState<{ text: string; busy?: boolean } | null>(null)
  const key = draft ?? saved
  function commit() {
    if (draft === null || disabled) return
    void store.updateRouting({ orsKey: draft.trim() })
    setDraft(null)
  }
  async function test() {
    setStatus({ text: 'Probando…', busy: true })
    try {
      const result = await openRouteService(key).route(TEST_ROUTE, 'foot-walking')
      setStatus({ text: 'Clave válida' + (result.remaining !== undefined ? ` · quedan ${result.remaining.toLocaleString('es-ES')} rutas hoy` : '') + '.' })
    } catch (error) {
      setStatus({ text: error instanceof RoutingError ? routingMessage(error.reason) : 'No se pudo probar la clave.' })
    }
  }
  return <div className={styles.general}>
    <fieldset disabled={disabled}>
      <legend>Enrutado de tracks (openrouteservice)</legend>
      <label>Clave
        <Input type={shown ? 'text' : 'password'} aria-label="Clave de openrouteservice" autoComplete="off" spellCheck={false} maxLength={ORS_KEY_MAX}
          value={key} placeholder="Sin clave" onChange={event => setDraft(event.target.value.replace(/\s+/g, ''))} onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); commit() }
            if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
          }} />
        <Button aria-label={shown ? 'Ocultar la clave' : 'Mostrar la clave'} title={shown ? 'Ocultar' : 'Mostrar'} aria-pressed={shown} onClick={() => setShown(value => !value)}>
          {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</Button>
        <Button variant="text" disabled={!key.trim() || status?.busy} onClick={() => { void test() }}>Probar</Button>
      </label>
      {status && <p className={styles.routingStatus} role="status">{status.text}</p>}
      <p className={styles.routingHint}>Gratis con una cuenta de HeiGIT: 2000 rutas al día y 40 por minuto. La clave se guarda solo en este navegador.
        {' '}<a href="https://account.heigit.org/" target="_blank" rel="noreferrer">Conseguir una clave</a></p>
    </fieldset>
  </div>
}
