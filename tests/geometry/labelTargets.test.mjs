import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { anglesAt, followFigure, labelTarget, placeLabel } from '../../src/features/drawing/labelTargets.ts'
import { liveLabel } from '../../src/features/drawing/figureMeasure.ts'
import { keepNear, touchedOwner } from '../../src/features/drawing/labelPlacement.ts'
import { flippedShape, mirror, turn, turnedShape } from '../../src/features/drawing/shapeGeometry.ts'
import { near, projection, shape } from './helpers.mjs'

const box = (x, y, side) => shape({ kind: 'rectangle', points: [{ x, y }, { x: x + side, y }, { x: x + side, y: y + side }, { x, y: y + side }] })
const big = box(0, 0, 400), small = box(150, 150, 100)
const line = shape({ points: [{ x: 0, y: 600 }, { x: 400, y: 600 }, { x: 400, y: 900 }] })
const circle = shape({ kind: 'ellipse', points: [{ x: 700, y: 200 }], radii: { x: 100, y: 100 } })
const all = [big, small, line, circle]
const at = (tool, x, y, shapes = all, prefer) => labelTarget(tool, shapes, { x, y }, projection(), prefer)
const ruler = { length: (a, b) => Math.hypot(a.x - b.x, a.y - b.y), area: () => 1, units: 'metric' }
/** La etiqueta que deja un clic en (x, y), como la hace ShapeSurface. */
const made = (tool, x, y, view = projection()) => {
  const p = { x, y }, target = labelTarget(tool, all, p, view), owner = all.find(s => s.id === target.owner)
  return { id: 'l', text: '', owner: owner.id, point: view.world(p), ...placeLabel(tool, target, owner, p, p, view) }
}

describe('de qué toma los datos una etiqueta (29-12)', () => {
  test('superficie y perímetro: cualquier sitio de dentro y 40 px por fuera', () => {
    for (const tool of ['areaLabel', 'perimeterLabel']) {
      assert.equal(at(tool, 60, 340).owner, big.id); assert.equal(at(tool, -35, 100).owner, big.id); assert.equal(at(tool, -45, 100), null)
      assert.equal(at(tool, 700, 200).owner, circle.id); assert.equal(at(tool, 200, 640), null)
    }
  })
  test('superpuestas: manda el borde más cercano', () => {
    assert.equal(at('areaLabel', 200, 200).owner, small.id); assert.equal(at('areaLabel', 152, 200).owner, small.id)
    assert.equal(at('areaLabel', 5, 200).owner, big.id); assert.equal(at('areaLabel', 60, 60).owner, big.id)
    // Fuera de la pequeña y dentro de la grande: la grande, salvo en la misma línea de la pequeña.
    assert.equal(at('areaLabel', 120, 200).owner, big.id); assert.equal(at('areaLabel', 145, 200).owner, small.id)
  })
  test('borde compartido: la figura en la que está el puntero, y al arrastrar, la suya', () => {
    const left = box(0, 0, 100), right = box(100, 0, 100)
    assert.equal(at('areaLabel', 97, 50, [left, right]).owner, left.id); assert.equal(at('areaLabel', 103, 50, [left, right]).owner, right.id)
    assert.equal(at('sideLabel', 97, 50, [left, right]).owner, left.id)
    assert.equal(at('areaLabel', 103, 50, [left, right], left.id).owner, left.id)
  })
  test('longitud: a todo lo largo, y solo en líneas abiertas', () => {
    for (const [x, y] of [[0, 600], [200, 635], [390, 880]]) assert.equal(at('lengthLabel', x, y).owner, line.id)
    assert.equal(at('lengthLabel', 200, 645), null); assert.equal(at('lengthLabel', 60, 60), null)
  })
  test('tramo: a todo lo largo de su lado', () => {
    assert.equal(at('sideLabel', 20, 10).side, 0); assert.equal(at('sideLabel', 380, 30).side, 1); assert.equal(at('sideLabel', 200, 630).owner, line.id)
    assert.equal(at('sideLabel', 100, 60), null); assert.equal(at('sideLabel', 600, 200), null)
  })
  test('ángulo: el vértice más cercano; los extremos de una línea no tienen', () => {
    assert.equal(at('angleLabel', 50, 50).vertex, 0); assert.equal(at('angleLabel', 440, 440).vertex, 2)
    assert.equal(at('angleLabel', 0, 610), null); assert.equal(at('angleLabel', 430, 560).vertex, 1)
  })
  test('nudo de varias figuras: la del ángulo en el que está el puntero, y el clic derecho las recorre', () => {
    const left = box(0, 0, 100), right = box(100, 0, 100), two = [left, right]
    assert.equal(at('angleLabel', 80, 20, two).owner, left.id); assert.equal(at('angleLabel', 120, 20, two).owner, right.id)
    assert.deepEqual(anglesAt(at('angleLabel', 80, 20, two), two, projection()).map(t => [t.owner, t.vertex]), [[left.id, 1], [right.id, 0]])
  })
})

describe('la etiqueta queda donde se pone (29-12)', () => {
  const spots = [['areaLabel', 60, 340], ['perimeterLabel', 300, 90], ['lengthLabel', 90, 570], ['sideLabel', 30, 12], ['sideLabel', 200, 630], ['angleLabel', 60, 20], ['angleLabel', -40, -30]]
  for (const [tool, x, y] of spots) test(`${tool} en ${x}, ${y}`, () => {
    for (const view of [projection(), projection(2, { x: 0, y: 0 }), projection(.5, { x: 0, y: 0 })]) {
      const p = view.screen({ x, y }), target = labelTarget(tool, all, p, view)
      if (!target) continue
      near(assert, view.screen(liveLabel(made(tool, p.x, p.y, view), all, view, ruler).point), p)
    }
  })
  test('el ángulo es el del lado del vértice en el que está', () => {
    const text = (x, y) => liveLabel(made('angleLabel', x, y), all, projection(), ruler).text
    assert.equal(text(50, 30), '∠ = 90°'); assert.equal(text(-30, 20), '∠ = 270°'); assert.equal(text(20, -30), '∠ = 270°')
  })
  test('la de tramo sigue en su sitio del lado al ampliar', () => {
    const label = made('sideLabel', 100, -10), p = projection(3)
    near(assert, p.screen(liveLabel(label, all, p, ruler).point), { x: 300, y: -10 })
  })
  test('las ya colocadas no se mueven', () => {
    const old = extra => liveLabel({ id: 'l', text: '', owner: big.id, point: { x: 0, y: 0 }, ...extra }, all, projection(), ruler)
    near(assert, old({ measure: 0 }).point, { x: 200, y: 0 }); near(assert, old({ measure: 0, shift: { x: 30, y: -10 } }).point, { x: 230, y: -10 })
    const k = 18 / Math.SQRT2
    near(assert, old({ angle: 0 }).point, { x: k, y: k }); near(assert, old({ angle: 0, angleOuter: true }).point, { x: -k, y: -k })
    assert.equal(old({ angle: 0, shift: { x: -40, y: 0 } }).text, '∠ = 90°')
  })
  test('la caja se queda a la distancia permitida', () => {
    const b = { left: 0, right: 20, top: 140, bottom: 150 }
    near(assert, keepNear([{ x: 0, y: 0 }, { x: 100, y: 0 }], b).shift, { x: 0, y: -100 })
    near(assert, keepNear([{ x: 10, y: 0 }], b, 90).shift, { x: 0, y: -50 })
  })
  test('texto: anclada en el borde, libre fuera de él', () => {
    const owner = (x, y) => touchedOwner({ left: x, right: x, top: y, bottom: y }, { shapes: all }, [], projection())?.id
    assert.equal(owner(5, 200), big.id); assert.equal(owner(60, 60), undefined)
  })
  test('al girar o voltear la figura, la de tramo y la de ángulo van con su lado y su vértice', () => {
    const wide = shape({ kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }, { x: 0, y: 100 }] }), c = { x: 150, y: 50 }, v = projection()
    const show = (l, s) => liveLabel(l, [s], v, ruler)
    const side = { id: 'l', text: '', owner: wide.id, point: c, measure: 0, along: .1, shift: { x: 0, y: -10 } }, angle = { id: 'a', text: '', owner: wide.id, point: c, angle: 1, angleOuter: true, shift: { x: 20, y: 0 } }
    const cases = [90, 180, -90, 30].map(deg => [s => turnedShape(s, c, deg, v), p => turn(p, c, deg)]).concat(['x', 'y'].map(axis => [s => flippedShape(s, c, axis, v), p => mirror(p, c, axis)]))
    for (const [figure, point] of cases) for (const l of [side, angle]) {
      const next = figure(wide), was = show(l, wide), now = show({ ...l, ...followFigure(l, wide, next, point, v) }, next)
      near(assert, now.point, point(was.point), 1e-4); assert.equal(now.text, was.text)
    }
  })
})
