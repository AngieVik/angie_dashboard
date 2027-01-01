import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import type { DrawingImage, DrawingObjects, Position } from '@/domain/document/types'
import { setGrabbing } from '@/components/iconCursors'
import { useWorkFolderReady } from '../document/useWorkFolderAccess'
import { loadBoardImage } from '../board/imageLoader'
import { loadImageBlob, registerImage, releaseRemovedImages } from '@/storage/imageResources'
import { groupVisible, objectOpacity, type Projection } from './shapeGeometry'
import { visibleFrame, withVisibleFrame } from './imageFrame'
import { RotateHandle, ScaleFrame, type Turn } from './SelectionBox'
import styles from './drawing.module.css'

/** Mover y redimensionar (marco de selección) o Recortar (botón de Transformación, 24-12). */
export type ImageMode = 'move' | 'crop'
export interface ImageActions { insert: (file: File) => void }
const pixels = new WeakMap<DrawingImage['source'], Blob>()
/** Width / height of each original, known once its pixels load (Ctrl + Mayús goes back to it). */
const naturalRatio = new WeakMap<DrawingImage['source'], number>()
const corners = ['nw', 'ne', 'se', 'sw'] as const

/** Píxeles de la imagen: de esta sesión o, al reabrir, de la carpeta del dashboard (imagenes/). Si faltan, se indica. */
function ImagePixels({ source }: { source: DrawingImage['source'] }) {
  const element = useRef<HTMLImageElement>(null)
  const [missing, setMissing] = useState<DrawingImage['source'] | null>(null)
  const folderReady = useWorkFolderReady(), lost = missing === source
  // Al recuperar el permiso de la carpeta se vuelve a pedir la imagen que faltaba.
  useEffect(() => {
    if (!lost || !folderReady || !source.resourceId) return
    let active = true
    void loadImageBlob(source.resourceId).then(blob => { if (blob && active) { pixels.set(source, blob); setMissing(null) } })
    return () => { active = false }
  }, [lost, folderReady, source])
  useEffect(() => {
    if (lost) return
    let url: string | null = null, active = true
    const show = (blob: Blob | null | undefined) => {
      const node = element.current
      if (!active) return
      if (!blob) { setMissing(source); return }
      if (!node) return
      url = URL.createObjectURL(blob); node.src = url
    }
    const known = pixels.get(source)
    if (known) show(known)
    else if (source.resourceId) void loadImageBlob(source.resourceId).then(blob => { if (blob) pixels.set(source, blob); show(blob) })
    else show(null)
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [source, lost])
  if (lost) return <span className={styles.imageMissing} role="img" aria-label={`Imagen no disponible: ${source.name}`}>Imagen no disponible</span>
  return <img draggable={false} ref={element} alt={source.name}
    onLoad={e => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; if (w && h) naturalRatio.set(source, w / h) }} />
}
export function DrawingImages({ images, layers, selected, select, enabled, mode, actions, projection, save, warn, controlsHost }: {
  images: DrawingImage[]; selected: string | null; select: (id: string) => void; enabled: boolean; mode: ImageMode
  /** Grupos: hidden, translucent and locked images, as every other object of the surface. */
  layers: DrawingObjects
  /** Plano (24-12): the map draws its figures and tracks on a canvas over the images, which took their pointer. The pixels stay
   * under that canvas and the moving parts (a clear copy, the frame and the crop handles) go in this layer above it. */
  controlsHost?: HTMLElement | null
  actions: Ref<ImageActions>; projection: Projection; save: (items: DrawingImage[]) => boolean; warn: (message: string, detail?: string) => void
}) {
  const root = useRef<HTMLDivElement>(null), pending = useRef(false)
  const latest = useRef({ images, save, select, projection })
  useEffect(() => { latest.current = { images, save, select, projection } }, [images, save, select, projection])
  const [preview, setPreview] = useState<DrawingImage | null>(null)
  const drag = useRef<{ id: number; image: DrawingImage; start: Position; action: string; next: DrawingImage } | null>(null)
  useImperativeHandle(actions, () => ({ async insert(file) {
    if (pending.current) return
    pending.current = true
    try {
      const decoded = await loadBoardImage(file)
      if (!decoded.success) { if (root.current) warn(decoded.message, decoded.detail); return }
      decoded.dispose()
      // The original as it is (24-12): re-encoding it as PNG made its file several times heavier. A copy in memory, so it does
      // not depend on the chosen file staying where it was.
      const blob = new File([await file.arrayBuffer()], file.name, { type: file.type })
      const node = root.current
      if (!node) return
      const { projection, images, save, select } = latest.current
      const factor = Math.min(1, node.clientWidth / decoded.width, node.clientHeight / decoded.height) * .8
      if (factor <= 0) return
      const dx = factor * decoded.width / 2, dy = factor * decoded.height / 2, x = node.clientWidth / 2, y = node.clientHeight / 2
      // La huella identifica el original: con ella se guarda en la carpeta del dashboard y se recupera al reabrir.
      const resourceId = await registerImage(blob)
      const item: DrawingImage = { id: crypto.randomUUID(), source: { name: file.name, resourceId }, rotation: 0, flipX: false, flipY: false,
        corners: [projection.world({ x: x - dx, y: y - dy }), projection.world({ x: x + dx, y: y + dy })], crop: { left: 0, top: 0, right: 0, bottom: 0 } }
      pixels.set(item.source, blob)
      if (save([...images, item])) select(item.id)
      else releaseRemovedImages([resourceId])
    } catch { if (root.current) warn('No se pudo insertar la imagen.') }
    finally { pending.current = false }
  } }))
  function local(e: React.PointerEvent) {
    const node = root.current!, rect = node.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * node.clientWidth / rect.width, y: (e.clientY - rect.top) * node.clientHeight / rect.height }
  }
  function move(e: React.PointerEvent) {
    const g = drag.current
    if (!g || g.id !== e.pointerId || !enabled) return
    const p = local(e), dx = p.x - g.start.x, dy = p.y - g.start.y
    const base = g.image, a = projection.screen(base.corners[0]), b = projection.screen(base.corners[1])
    const item = { ...base }, action = g.action
    if (action === 'move') item.corners = [projection.world({ x: a.x + dx, y: a.y + dy }), projection.world({ x: b.x + dx, y: b.y + dy })]
    else {
      const angle = base.rotation * Math.PI / 180
      const x = dx * Math.cos(angle) + dy * Math.sin(angle), y = dy * Math.cos(angle) - dx * Math.sin(angle)
      const west = action.includes('w'), north = action.includes('n'), w = Math.max(1, b.x - a.x), h = Math.max(1, b.y - a.y)
      const crop = { ...base.crop }
      if (west) crop.left = Math.max(0, Math.min(.98 - crop.right, crop.left + x / w))
      else crop.right = Math.max(0, Math.min(.98 - crop.left, crop.right - x / w))
      if (north) crop.top = Math.max(0, Math.min(.98 - crop.bottom, crop.top + y / h))
      else crop.bottom = Math.max(0, Math.min(.98 - crop.top, crop.bottom - y / h))
      item.crop = crop
    }
    g.next = item; setPreview(item)
  }
  // «Mover y redimensionar» (Angie, 24-12): the frame of any selected object. Handles on corners and sides, Ctrl to keep the
  // proportions, and the turning arcs at its corners.
  const [turning, setTurning] = useState<Turn | null>(null)
  const locked = new Set(layers.locked ?? [])
  const chosen = enabled && mode === 'move' && selected && !locked.has(selected) ? images.find(image => image.id === selected) : undefined
  const frame = chosen && visibleFrame(preview?.id === chosen.id ? preview : chosen, projection)
  // Around the centre of the frame, which stays where it is.
  const rotated = (image: DrawingImage, deg: number) => withVisibleFrame(image, visibleFrame(image, projection), (((image.rotation + deg) % 360) + 360) % 360, projection)
  // Ctrl + Mayús: the proportions of the original, with its crop.
  const originalRatio = (image: DrawingImage) => {
    const ratio = naturalRatio.get(image.source), { crop } = image
    return ratio && ratio * (1 - crop.left - crop.right) / (1 - crop.top - crop.bottom)
  }
  const store = (next: DrawingImage) => { setPreview(null); if (enabled) save(images.map(image => image.id === next.id ? next : image)) }
  // Each image whole (Pizarra), or only its pixels or only its moving parts (Plano, see `controlsHost`).
  const split = controlsHost !== undefined
  const shown = images.filter(base => groupVisible(layers, base.id))
  const draw = (part: 'all' | 'pixels' | 'controls') => shown.map(base => {
    const item = enabled && preview?.id === base.id ? preview : base
    const a = projection.screen(item.corners[0]), b = projection.screen(item.corners[1]), crop = item.crop
    const free = enabled && !locked.has(base.id), active = selected === item.id && free
    const opacity = objectOpacity(layers, base.id)
    return <div key={base.id} data-drawing-image={part === 'pixels' ? undefined : ''} data-selected={part === 'pixels' ? undefined : active} data-framed={(part !== 'pixels' && active && mode === 'move') || undefined} className={styles.image} style={{ left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y,
      transform: 'rotate(' + item.rotation + 'deg)', pointerEvents: free && part !== 'pixels' ? 'auto' : 'none', ...(opacity < 1 && part !== 'controls' ? { opacity } : {}) }} onPointerDown={e => {
      if (part === 'pixels' || !free || !e.isPrimary || e.button !== 0) return
      e.preventDefault(); e.stopPropagation(); select(item.id)
      const action = (e.target as HTMLElement).dataset.action ?? 'move'
      // Recortar: only the corner handles act; the image stays where it is.
      if (action === 'move' && active && mode === 'crop') return
      drag.current = { id: e.pointerId, image: base, start: local(e), action, next: base }; e.currentTarget.setPointerCapture(e.pointerId)
      setGrabbing(true)
    }} onPointerMove={move} onPointerUp={e => {
      const g = drag.current
      if (g?.id !== e.pointerId) return
      e.stopPropagation(); drag.current = null; setPreview(null); setGrabbing(false)
      if (enabled && g.image !== g.next) save(images.map(image => image === base ? g.next : image))
    }} onLostPointerCapture={() => { drag.current = null; setPreview(null); setGrabbing(false) }}>
      {part !== 'controls' && <div className={styles.imagePixels} style={{ clipPath: 'inset(' + [crop.top, crop.right, crop.bottom, crop.left].map(n => n * 100 + '%').join(' ') + ')' }}>
        <div style={{ transform: 'scale(' + (item.flipX ? -1 : 1) + ',' + (item.flipY ? -1 : 1) + ')' }}><ImagePixels source={item.source} /></div>
      </div>}
      {part !== 'pixels' && active && mode === 'crop' && corners.map(c => <button type="button" key={c} className={styles.handle} data-action={c}
        aria-label={'Recortar ' + c}
        style={{ left: (c.includes('w') ? crop.left : 1 - crop.right) * 100 + '%', top: (c.includes('n') ? crop.top : 1 - crop.bottom) * 100 + '%' }} />)}
    </div>
  })
  const frameLayer = chosen && frame && <svg className={styles.imageFrame}>
      {!turning && <ScaleFrame frame={frame} angle={chosen.rotation} padding={0} shiftCorner="ratio" original={originalRatio(chosen)}
        onScale={next => setPreview(next && withVisibleFrame(chosen, next, chosen.rotation, projection))}
        onCommit={next => store(withVisibleFrame(chosen, next, chosen.rotation, projection))} />}
      <RotateHandle points={[{ x: frame.left, y: frame.top }, { x: frame.right, y: frame.bottom }]} padding={0} base={chosen.rotation} tilt={chosen.rotation}
        onTurn={next => { setTurning(next); setPreview(next && rotated(chosen, next.angle)) }} onRotate={(_center, deg) => store(rotated(chosen, deg))} />
    </svg>
  if (!split) return <div className={styles.images} ref={root}>{draw('all')}{frameLayer}</div>
  return <>
    <div className={styles.images}>{draw('pixels')}</div>
    {controlsHost && createPortal(<div className={styles.images} ref={root}>{draw('controls')}{frameLayer}</div>, controlsHost)}
  </>
}

