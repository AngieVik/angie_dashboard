import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import * as L from 'leaflet'
import { tokenColor } from '@/styles/tokenColors'
import { createPortal } from 'react-dom'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { unwrapLongitude } from '../map/longitudeGeometry'
import { useMapSurface } from '../map/MapSurfaceContext'
import { ShapeSurface, type ShapeSurfaceProps } from '../drawing/ShapeSurface'
import { liveLabel, rulerLook } from '../drawing/figureMeasure'
import { ellipseRing, ghostOpacity, groupVisible, objectOpacity, outlinePoints, placePoints, screenPoints, shapeScale, type Placed, type Projection } from '../drawing/shapeGeometry'
import { fromPlanInk, planInk } from './planInk'
import { arrowHeads, dashPattern, fillable, loopRings, trimmedForArrows } from '../drawing/shapeStyle'
import { compoundFills, filledByCompound } from '../drawing/compoundFill'
import { InkSurface, type UnplugAt } from '../drawing/InkSurface'
import { unlockedOf, withoutLocked } from '../drawing/drawingOrder'
import { isOpen } from '../drawing/curveGeometry'
import { inkAt, inkReferences, replaceInk } from '../drawing/inkGeometry'
import { useModuleZoom } from '@/layout/ModuleZoomContext'
import { DrawingImages, type ImageMode, type ImageActions } from '../drawing/DrawingImages'
import styles from '../drawing/drawing.module.css'
import type { AngieDocument, DrawingImage, DrawingObjects, DrawingShape, PlanStroke, Position } from '@/domain/document/types'

function projectMap(map: L.Map): Projection {
  return {
    // Without Leaflet's rounding to whole pixels: a point taken by a magnet keeps the exact place of the other one at any zoom.
    screen: p => { const q = map.layerPointToContainerPoint(map.project([p.y, unwrapLongitude(p.x, map.getCenter().lng)]).subtract(map.getPixelOrigin())); return { x: q.x, y: q.y } },
    world: p => { const ll = map.containerPointToLatLng([p.x, p.y]).wrap(); return { x: ll.lng, y: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, ll.lat)) } },
    pixelsPerUnit: p => {
      const at = map.project([p.y, p.x]), other = map.unproject(at.add([1, 0]))
      return 1 / Math.max(Number.EPSILON, map.distance([p.y, p.x], other))
    },
  }
}
export interface PlanSurfaceActions {
  projection: () => Projection | undefined
  drop: (p: Position) => Position | null
  center: (p: Position) => void
  fit: (ids: string[]) => void
  /** Centre of the map on screen. */
  viewCenter: () => Position | null
}
export function PlanShapes(props: Omit<ShapeSurfaceProps, 'projection' | 'native' | 'objects'> & {
  objects: NonNullable<AngieDocument['plan']>; actions: Ref<PlanSurfaceActions>; imageActions: Ref<ImageActions>; imageMode: ImageMode
  /** The plan as saved (without previews) and where the figures of a preview go (Conexión pulling a piece off). */
  saved?: DrawingObjects; previewShapes?: (shapes: DrawingShape[] | null) => void
  previewInk: (strokes: PlanStroke[] | null) => void; saveInk: (patch: Partial<NonNullable<AngieDocument['plan']>>, gone?: string[]) => boolean
  saveImages: (images: DrawingImage[]) => boolean; selectImage: (id: string) => void
  /** Figures being moved, turned or edited, drawn faded under their new version. */
  faded: string[]
}) {
  const { scale: zoom } = useModuleZoom()
  const { mapRef } = useMapSurface()
  const [located, setLocated] = useState<{ p: Position; time: number } | null>(null)
  const [imageHost, setImageHost] = useState<HTMLDivElement | null>(null), [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null)
  const [ready, setReady] = useState<L.Map | null>(null)
  useImperativeHandle(props.actions, () => ({
    projection: () => ready ? projectMap(ready) : undefined,
    drop(p) {
      if (!ready) return null
      const node = ready.getContainer(), rect = node.getBoundingClientRect()
      if (!rect.width || !rect.height || p.x < rect.left || p.x > rect.right || p.y < rect.top || p.y > rect.bottom) return null
      return projectMap(ready).world({ x: (p.x - rect.left) * node.clientWidth / rect.width, y: (p.y - rect.top) * node.clientHeight / rect.height })
    },
    viewCenter: () => ready ? { x: ready.getSize().x / 2, y: ready.getSize().y / 2 } : null,
    center(p) { if (ready) { ready.panTo([p.y, p.x], { animate: false }); setLocated({ p, time: performance.now() }) } },
    fit(ids) {
      if (!ready) return
      const group = L.featureGroup()
      for (const pin of props.objects.pins) if (ids.includes(pin.elementId)) group.addLayer(L.marker([pin.latitude, pin.longitude]))
      const projection = projectMap(ready)
      const line = (item: Placed) => L.polyline(screenPoints(item, projection).map(p => ready.containerPointToLatLng([p.x, p.y])))
      for (const stroke of props.objects.strokes) if (ids.includes(stroke.id)) group.addLayer(line(planInk(stroke)))
      for (const shape of props.objects.shapes ?? []) if (ids.includes(shape.id)) {
        if (shape.radii) {
          const c = projection.screen(shape.points[0]!), k = shapeScale(shape, projection)
          const dx = shape.radii.x * k, dy = shape.radii.y * k
          group.addLayer(L.rectangle(L.latLngBounds(ready.containerPointToLatLng([c.x - dx, c.y - dy]), ready.containerPointToLatLng([c.x + dx, c.y + dy]))))
        } else group.addLayer(line(shape))
      }
      const bounds = group.getBounds()
      if (bounds.isValid()) ready.fitBounds(bounds, { padding: [24, 24], maxZoom: ready.getMaxZoom() })
    },
  }))
  const [projection, setProjection] = useState<Projection | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    setReady(map)
    const pane = map.getPane('operational-images') ?? map.createPane('operational-images')
    pane.style.zIndex = '375'
    const host = L.DomUtil.create('div', '', pane)
    host.style.position = 'absolute'
    host.style.pointerEvents = 'none'
    L.DomEvent.disableClickPropagation(host)
    function sync() {
      const size = map!.getSize()
      host.style.width = size.x + 'px'; host.style.height = size.y + 'px'
      L.DomUtil.setPosition(host, map!.containerPointToLayerPoint([0, 0]))
      setProjection(projectMap(map!))
    }
    // The moving parts of the images go over the map's canvas (figures and tracks), under its markers (24-12).
    const top = map.getPane('operational-image-controls') ?? map.createPane('operational-image-controls')
    top.style.zIndex = '450'
    const controls = L.DomUtil.create('div', '', top)
    controls.style.position = 'absolute'
    controls.style.pointerEvents = 'none'
    L.DomEvent.disableClickPropagation(controls)
    const syncHosts = () => { sync(); controls.style.width = host.style.width; controls.style.height = host.style.height; L.DomUtil.setPosition(controls, map!.containerPointToLayerPoint([0, 0])) }
    setImageHost(host); setControlsHost(controls); syncHosts(); map.on('move zoom resize', syncHosts)
    return () => { map.off('move zoom resize', syncHosts); host.remove(); controls.remove() }
  }, [mapRef])
  const { shapes, groups, labels, pins, strokes, locked } = props.objects, { faded } = props
  const { select, mode, suspended, selected } = props
  const selectLabel = useRef(select)
  const selectedLabel = useRef(selected)
  useEffect(() => {
    selectedLabel.current = selected
    const container = mapRef.current?.getContainer()
    for (const node of container?.querySelectorAll<HTMLElement>('[data-drawing-label]') ?? []) {
      node.dataset.selected = String(node.dataset.drawingLabel === selected)
    }
  }, [mapRef, selected])
  useEffect(() => { selectLabel.current = select }, [select])
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const pane = map.getPane('operational-figures') ?? map.createPane('operational-figures')
    pane.style.zIndex = '460'
    pane.style.pointerEvents = 'none'
    const group = L.featureGroup().addTo(map), projection = projectMap(map)
    function latlng(p: Position) { return L.latLng(p.y, p.x + 360 * Math.round((map!.getCenter().lng - p.x) / 360)) }
    function paint() {
      group.clearLayers()
      // Compound paths fill as one polygon with holes (Leaflet fills even-odd), under their first figure.
      const fills = compoundFills((shapes ?? []).filter(s => groupVisible(props.objects, s.id)), projection)
      for (const s of shapes ?? []) {
        if (!groupVisible(props.objects, s.id)) continue
        for (const f of fills.filter(item => item.first === s.id)) {
          L.polygon(f.rings.map(ring => ring.map(q => map!.containerPointToLatLng([q.x, q.y]))), { pane: 'operational-figures', interactive: false, stroke: false,
            fill: true, fillColor: f.fill, fillOpacity: f.opacity * (faded.includes(s.id) ? ghostOpacity : 1) * objectOpacity(props.objects, s.id), fillRule: 'evenodd' }).addTo(group)
        }
        // A curve is drawn as its sampled path (sampled again at each zoom).
        const points = s.kind === 'curve' ? outlinePoints(s, projection).map(p => map!.containerPointToLatLng([p.x, p.y]))
          : s.anchor ? screenPoints(s, projection).map(p => map!.containerPointToLatLng([p.x, p.y])) : s.points.map(latlng)
        const at = points[0]!
        const fade = (faded.includes(s.id) ? ghostOpacity : 1) * objectOpacity(props.objects, s.id), dash = dashPattern(s.dash, s.width)
        // Lápiz regla kept as drawn (15-12): thin dashed line in the measure's colour and its hollow points.
        if (s.ruler) {
          const guide = tokenColor('--color-selection-guide'), edge = tokenColor('--color-selection-guide-outline')
          const shape = isOpen(s) ? L.polyline(points, { pane: 'operational-figures', color: edge, weight: 1, opacity: fade, interactive: false }) : L.polygon(points, { pane: 'operational-figures', color: edge, weight: 1, opacity: fade, fill: false, interactive: false })
          shape.addTo(group)
          ;(isOpen(s) ? L.polyline(points, { pane: 'operational-figures', color: guide, weight: 1, opacity: fade, dashArray: '5 3', interactive: false })
            : L.polygon(points, { pane: 'operational-figures', color: guide, weight: 1, opacity: fade, dashArray: '5 3', fill: false, interactive: false })).addTo(group)
          for (const q of points) L.circleMarker(q, { pane: 'operational-figures', radius: 3, color: edge, weight: 1, fill: true, fillColor: guide, fillOpacity: fade, opacity: fade, interactive: false }).addTo(group)
          continue
        }
        // Fill (closed figures) and dash as Leaflet draws them; the arrow heads of a line are filled triangles.
        const options = { pane: 'operational-figures', color: s.color, weight: s.width, opacity: fade * (s.strokeOpacity ?? 1), interactive: false,
          fill: Boolean(s.fill && fillable(s)) && !isOpen(s) && !filledByCompound(s, fills), fillColor: s.fill, fillOpacity: (s.fillOpacity ?? 1) * fade,
          dashArray: dash?.join(' '), lineCap: s.dash && s.dash !== 'dot' ? 'butt' as const : 'round' as const }
        // A line fills only its loops (where it comes back to one of its nodes), under its line.
        if (s.fill && isOpen(s)) {
          const loops = loopRings(s, screenPoints(s, projection)).map(ring => ring.map(q => map!.containerPointToLatLng([q.x, q.y])))
          if (loops.length) L.polygon(loops, { pane: 'operational-figures', interactive: false, stroke: false,
            fill: true, fillColor: s.fill, fillOpacity: (s.fillOpacity ?? 1) * fade, fillRule: 'evenodd' }).addTo(group)
        }
        if (isOpen(s) && s.arrows) {
          const screen = outlinePoints(s, projection), heads = arrowHeads(screen, s.arrows, s.width, s.marker), toLatLng = (q: Position) => map!.containerPointToLatLng([q.x, q.y])
          L.polyline(trimmedForArrows(screen, s.arrows, s.width, s.marker).map(toLatLng), options).addTo(group)
          for (const head of heads) L.polygon(head.map(toLatLng), { ...options, dashArray: undefined, weight: 0, fill: true, fillColor: s.color, fillOpacity: fade * (s.strokeOpacity ?? 1) }).addTo(group)
          continue
        }
        if (s.kind === 'ellipse' && s.radii) {
          if (s.radii.x === s.radii.y) {
            if (s.unit === 'world') L.circle(at, { ...options, radius: s.radii.x }).addTo(group)
            else L.circleMarker(at, { ...options, radius: s.radii.x }).addTo(group)
          } else {
            const ring = ellipseRing(s, projection, 96).map(q => map!.containerPointToLatLng([q.x, q.y]))
            L.polygon(ring, options).addTo(group)
          }
        } else if (s.kind === 'rectangle' && !s.rotation) L.rectangle(L.latLngBounds(points), options).addTo(group)
        else if (!isOpen(s)) L.polygon(points, options).addTo(group)
        else L.polyline(points, options).addTo(group)
      }
      for (const saved of labels ?? []) {
        // A label that measures its figure shows the measure as it is now.
        const label = liveLabel(saved, shapes ?? [], projection, props.ruler)
        if (!label) continue
        if (!groupVisible(props.objects, label.id) || label.owner && (!groupVisible(props.objects, label.owner) || pins.some(p => p.elementId === label.owner && !p.visible))) continue
        const content = document.createElement('span')
        content.textContent = label.text
        const interactive = mode === 'select' && !suspended && !locked?.includes(label.id)
        const look = rulerLook(label, shapes ?? [])
        // Always on the same side of its point, as in the Pizarra (drawing.module.css): Leaflet's «auto» puts it on the left or on
        // the right by the half of the map it is in, so it jumped when dropped across the middle (Angie, 28-12).
        const tip = L.tooltip({ permanent: true, interactive, direction: look === 'side' || look === 'centre' ? 'center' : 'right', className: look ? 'drawing-label drawing-ruler-label' : 'drawing-label' }).setContent(content).setLatLng(latlng(label.point)).addTo(group)
        const node = tip.getElement()
        if (node) {
          node.dataset.drawingLabel = label.id
          if (look) node.dataset.ruler = look
          if (label.size) node.style.setProperty('--label-size', label.size + 'px')
          const shown = objectOpacity(props.objects, label.id)
          if (shown < 1) node.style.opacity = String(shown)
          if (label.color) node.style.setProperty('--label-color', label.color)
          if (label.background) { node.style.setProperty('--label-background', `color-mix(in srgb, ${label.background} ${Math.round((label.backgroundOpacity ?? 1) * 100)}%, transparent)`); node.dataset.background = '' }
          node.dataset.selected = String(label.id === selectedLabel.current)
          if (interactive) {
            L.DomEvent.disableClickPropagation(node)
            node.onclick = () => selectLabel.current(label.id)
          }
        }
      }
    }
    paint()
    let frame: number | undefined
    function schedulePaint() {
      if (frame !== undefined) return
      frame = requestAnimationFrame(() => { frame = undefined; paint() })
    }
    map.on('zoomend moveend', schedulePaint)
    return () => {
      map.off('zoomend moveend', schedulePaint)
      if (frame !== undefined) cancelAnimationFrame(frame)
      group.remove()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- hidden and opacities come with props.objects
  }, [mapRef, shapes, labels, groups, pins, locked, mode, suspended, faded, props.objects.hidden, props.objects.opacities, props.ruler])
  useEffect(() => {
    if (!ready || suspended || mode !== 'select') return
    const clear = () => select(null)
    ready.on('click', clear)
    return () => { ready.off('click', clear) }
  }, [ready, mode, select, suspended])
  // Desconectar: the ink surface on top asks the figure surface for the unified point under the pointer.
  const unplugAt = useRef<UnplugAt | null>(null)
  const setUnplugAt = useCallback((unplug: UnplugAt | null) => { unplugAt.current = unplug }, [])
  const ink = useMemo(() => strokes.filter(s => groupVisible(props.objects, s.id)).map(s => ({ id: s.id, width: s.width * zoom, color: s.color, ...planInk(s) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hidden and opacities come with props.objects
    [strokes, groups, zoom, props.objects.hidden, props.objects.opacities])
  if (!ready || !projection) return null
  const placeInk = (stroke: PlanStroke, points: Position[]) => fromPlanInk(stroke, placePoints(planInk(stroke), points, projection))
  return <>
    {imageHost && createPortal(<DrawingImages images={props.objects.images ?? []} layers={props.objects} controlsHost={controlsHost} actions={props.imageActions} projection={projection} mode={props.imageMode} enabled={!suspended && props.mode === 'select'}
      selected={props.selected} select={props.selectImage} save={props.saveImages} warn={props.warn} />, imageHost)}
    {!suspended && (props.mode === 'select' || props.mode === 'eraser' || props.mode === 'unplug') && <InkSurface key={'ink-' + props.mode} mode={props.mode} eraserWidth={props.width} pointStore={props.pointStore} unplug={(client, apply) => unplugAt.current?.(client, apply) ?? null} paths={unlockedOf(locked, ink)}
      objects={withoutLocked(props.objects)} projection={projection} selected={props.selected} select={props.select} selection={props.selection} selectMany={props.selectMany} rotate={props.rotateSelection} onGhost={props.onGhost}
      // Conexión (Angie, 14-12): the piece being pulled off a figure shows while it is dragged (figures from the saved plan).
      preview={changes => { props.previewInk(replaceInk(props.objects.strokes, changes, placeInk)); if (props.mode === 'unplug') props.previewShapes?.(inkReferences(props.saved ?? props.objects, changes, projection).shapes ?? null) }}
      clear={() => { props.previewInk(null); if (props.mode === 'unplug') props.previewShapes?.(null) }}
      removeSelection={() => props.remove?.()} pins={props.pins}
      commit={(changes, delta, gone) => { props.saveInk({ strokes: replaceInk(props.objects.strokes, changes, placeInk), ...inkReferences(props.saved ?? props.objects, changes, projection, delta) }, gone); if (props.mode === 'unplug') { props.previewInk(null); props.previewShapes?.(null) } }} />}
    <ShapeSurface key={'shape-' + props.mode} {...props} onUnplug={setUnplugAt} projection={projection} native ink={ink} anchorAt={point => {
      const p = projection.screen(point)
      return props.objects.pins.findLast(pin => { const q = projection.screen({ x: pin.longitude, y: pin.latitude })
        return pin.visible && groupVisible(props.objects, pin.elementId) && Math.hypot(p.x - q.x, p.y - q.y) < 12 })?.elementId ?? inkAt(ink, projection, point)
    }} />
    {located && <span key={located.time} className={styles.locate} onAnimationEnd={() => setLocated(null)}
      style={{ left: projection.screen(located.p).x, top: projection.screen(located.p).y }} />}
  </>
}
