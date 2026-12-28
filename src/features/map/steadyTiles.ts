import type * as L from 'leaflet'

/**
 * Leaflet, without zoom animation, throws away every tile at each zoom step and leaves the map blank until the new ones load
 * (the flicker seen on the tablet, 28-12). Without that warning the layer keeps what it shows, scaled, until its replacement is ready.
 */
export function keepTilesOnZoom<Layer extends L.GridLayer>(layer: Layer): Layer {
  const events = layer.getEvents!.bind(layer)
  layer.getEvents = () => {
    const kept = events()
    delete kept.viewprereset
    return kept
  }
  return layer
}
