import type { DrawingImage } from '@/domain/document/types'
import { mirror, offset, turn, type Frame, type Projection } from './shapeGeometry'
import type { Position } from '@/domain/document/types'

/** What is seen of an image (its crop) on screen: the box before turning it, around its own centre. */
export function visibleFrame(image: DrawingImage, projection: Projection): Frame {
  const a = projection.screen(image.corners[0]), b = projection.screen(image.corners[1]), w = b.x - a.x, h = b.y - a.y, { crop } = image
  const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, width = w * (1 - crop.left - crop.right), height = h * (1 - crop.top - crop.bottom)
  const c = turn(offset(center, (crop.left - crop.right) / 2 * w, (crop.top - crop.bottom) / 2 * h), center, image.rotation)
  return { left: c.x - width / 2, right: c.x + width / 2, top: c.y - height / 2, bottom: c.y + height / 2 }
}
/** The image with what is seen of it in `frame`, turned `rotation` around the centre of that box. */
export function withVisibleFrame(image: DrawingImage, frame: Frame, rotation: number, projection: Projection): DrawingImage {
  const { crop } = image, w = (frame.right - frame.left) / (1 - crop.left - crop.right), h = (frame.bottom - frame.top) / (1 - crop.top - crop.bottom)
  const c = { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 }
  const center = turn(offset(c, (crop.right - crop.left) / 2 * w, (crop.bottom - crop.top) / 2 * h), c, rotation)
  return { ...image, rotation, corners: [projection.world(offset(center, -w / 2, -h / 2)), projection.world(offset(center, w / 2, h / 2))] }
}
/** Corners of what is seen of an image on screen (turned), for the centre of a selection. */
export function imageOutline(image: DrawingImage, projection: Projection): Position[] {
  const f = visibleFrame(image, projection), c = { x: (f.left + f.right) / 2, y: (f.top + f.bottom) / 2 }
  return [{ x: f.left, y: f.top }, { x: f.right, y: f.top }, { x: f.right, y: f.bottom }, { x: f.left, y: f.bottom }].map(p => turn(p, c, image.rotation))
}
const centred = (f: Frame, c: Position): Frame => { const w = (f.right - f.left) / 2, h = (f.bottom - f.top) / 2; return { left: c.x - w, right: c.x + w, top: c.y - h, bottom: c.y + h } }
const center = (f: Frame) => ({ x: (f.left + f.right) / 2, y: (f.top + f.bottom) / 2 })
const degrees = (value: number) => ((value % 360) + 360) % 360
/** Moved on screen by `delta`. */
export function movedImage(image: DrawingImage, delta: Position, projection: Projection) {
  const f = visibleFrame(image, projection)
  return withVisibleFrame(image, centred(f, offset(center(f), delta.x, delta.y)), image.rotation, projection)
}
/** Turned `deg` round a screen point (its own turn too). */
export function turnedImage(image: DrawingImage, around: Position, deg: number, projection: Projection) {
  const f = visibleFrame(image, projection)
  return withVisibleFrame(image, centred(f, turn(center(f), around, deg)), degrees(image.rotation + deg), projection)
}
/** Mirrored across the x axis (upside down) or the y axis (sideways) through a screen point: what is seen stays the same part. */
export function flippedImage(image: DrawingImage, around: Position, axis: 'x' | 'y', projection: Projection) {
  const f = visibleFrame(image, projection), { crop } = image
  const next: DrawingImage = axis === 'x' ? { ...image, flipY: !image.flipY, crop: { ...crop, top: crop.bottom, bottom: crop.top } }
    : { ...image, flipX: !image.flipX, crop: { ...crop, left: crop.right, right: crop.left } }
  return withVisibleFrame(next, centred(f, mirror(center(f), around, axis)), degrees(-image.rotation), projection)
}
