import { createPortal } from 'react-dom'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import controlStyles from '@/layout/controlButton.module.css'

// Map attribution in the module's bottom bar (Mapa and Plano): one line, the most important credits first,
// cut with «…»; the fixed «i» button at the right opens every credit.
export function MapAttribution({ html, slot, disabled }: { html: string; slot: HTMLElement | null | undefined; disabled: boolean }) {
  if (!slot || !html) return null
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
  return createPortal(<>
    <span className="map-attribution" title={text} dangerouslySetInnerHTML={{ __html: html }} />
    <Popover>
      <PopoverTrigger asChild>
        <Button className={controlStyles.base} aria-label="Ver atribución del mapa" title="Atribución del mapa" disabled={disabled}><Info aria-hidden="true" /></Button>
      </PopoverTrigger>
      <PopoverContent hideWhenDetached side="top" align="end" aria-label="Atribución del mapa">
        <p className="map-attribution-full" dangerouslySetInnerHTML={{ __html: html }} />
      </PopoverContent>
    </Popover>
  </>, slot)
}
