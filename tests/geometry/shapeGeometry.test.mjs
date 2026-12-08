import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { angleSnap, cornerSnap, flippedShape, placePoints, refit, refitTilted, screenPoints, setAnchored, squared, tiltedFrame, turn, turnedShape, withRotation, withUnit } from '../../src/features/drawing/shapeGeometry.ts'
import { near, projection, shape } from './helpers.mjs'

describe('giros', () => {
  test('turn gira en el sentido de las agujas del reloj en pantalla', () => {
    near(assert, turn({ x: 10, y: 0 }, { x: 0, y: 0 }, 90), { x: 0, y: 10 })
    near(assert, turn({ x: 10, y: 0 }, { x: 0, y: 0 }, -90), { x: 0, y: -10 })
  })
  test('withRotation deja el giro entre 0 y 360 y lo quita si es 0', () => {
    assert.equal(withRotation({}, 370).rotation, 10)
    assert.equal(withRotation({}, -90).rotation, 270)
    assert.equal('rotation' in withRotation({ rotation: 30 }, 360), false)
  })
  test('turnedShape gira una circunferencia: su centro y su giro', () => {
    const p = projection()
    const circle = turnedShape(shape({ kind: 'ellipse', points: [{ x: 10, y: 0 }], radii: { x: 5, y: 2 }, rotation: 10 }), { x: 0, y: 0 }, 90, p)
    near(assert, circle.points[0], { x: 0, y: 10 })
    assert.equal(circle.rotation, 100)
  })
})

describe('metros y píxeles', () => {
  test('una figura en px conserva su tamaño en pantalla al cambiar el zoom', () => {
    const p1 = projection(1), p2 = projection(2)
    const line = placePoints(shape({ points: [], anchor: { x: 0, y: 0 } }), [{ x: 0, y: 0 }, { x: 30, y: 40 }], p1)
    const [a, b] = screenPoints(line, p2)
    near(assert, Math.hypot(b.x - a.x, b.y - a.y), 50)
  })
  test('una figura en metros escala con el zoom', () => {
    const line = shape({ points: [{ x: 0, y: 0 }, { x: 30, y: 40 }] })
    const [a, b] = screenPoints(line, projection(2))
    near(assert, Math.hypot(b.x - a.x, b.y - a.y), 100)
  })
  test('setAnchored cambia de unidad sin mover los puntos en pantalla', () => {
    const p = projection(3, { x: 5, y: -7 }), line = shape({ points: [{ x: 1, y: 2 }, { x: 4, y: 6 }, { x: -2, y: 0 }] })
    const fixed = setAnchored(line, true, p), back = setAnchored(fixed, false, p)
    screenPoints(fixed, p).forEach((q, i) => near(assert, q, screenPoints(line, p)[i]))
    back.points.forEach((q, i) => near(assert, q, line.points[i]))
    assert.equal('anchor' in back, false)
  })
  test('withUnit en una circunferencia conserva el radio visible', () => {
    const p = projection(4), circle = shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 10, y: 5 } })
    const fixed = withUnit(circle, true, p)
    assert.equal(fixed.unit, 'screen')
    near(assert, fixed.radii, { x: 40, y: 20 })
    near(assert, withUnit(fixed, false, p).radii, { x: 10, y: 5 })
  })
  test('withUnit no pasa a px una figura con puntos unidos', () => {
    const line = shape({ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], nodes: ['n', null] })
    assert.equal(withUnit(line, true, projection()), line)
  })
})

describe('voltear', () => {
  test('flippedShape refleja la circunferencia y sus puntos del borde', () => {
    const p = projection(), circle = shape({ kind: 'ellipse', points: [{ x: 10, y: 5 }], radii: { x: 4, y: 4 }, rotation: 30, marks: [0, 45, -90] })
    const vertical = flippedShape(circle, { x: 0, y: 0 }, 'x', p), horizontal = flippedShape(circle, { x: 0, y: 0 }, 'y', p)
    near(assert, vertical.points[0], { x: 10, y: -5 })
    assert.deepEqual(vertical.marks, [-0, -45, 90])
    assert.equal(vertical.rotation, 330)
    near(assert, horizontal.points[0], { x: -10, y: 5 })
    assert.deepEqual(horizontal.marks, [180, 135, 270])
  })
})

describe('marcos', () => {
  test('refit estira de un marco a otro y respeta los lados planos', () => {
    const from = { left: 0, top: 0, right: 10, bottom: 0 }, to = { left: 0, top: 0, right: 20, bottom: 5 }
    assert.deepEqual(refit([{ x: 5, y: 0 }], from, to), [{ x: 10, y: 0 }])
  })
  test('refitTilted al mismo marco girado deja los puntos donde estaban', () => {
    const points = [{ x: 0, y: 0 }, { x: 40, y: 10 }, { x: 30, y: 50 }], frame = tiltedFrame(points, 25)
    refitTilted(points, 25, frame, frame).forEach((q, i) => near(assert, q, points[i], 1e-9))
  })
  test('refitTilted al doble de ancho alarga a lo largo de su propio eje', () => {
    const points = [{ x: 0, y: 0 }, turn({ x: 10, y: 0 }, { x: 0, y: 0 }, 30)], frame = tiltedFrame(points, 30)
    const wide = { ...frame, left: frame.left - 5, right: frame.right + 5 }
    const [a, b] = refitTilted(points, 30, frame, wide)
    near(assert, Math.hypot(b.x - a.x, b.y - a.y), 20, 1e-9)
  })
})

describe('Mayús', () => {
  test('angleSnap lleva el punto al múltiplo de 15° más cercano', () => {
    near(assert, angleSnap({ x: 0, y: 0 }, { x: 10, y: 1 }), { y: 0 }, 1e-9)
    const q = angleSnap({ x: 0, y: 0 }, { x: 10, y: 9 })
    near(assert, Math.atan2(q.y, q.x) * 180 / Math.PI, 45, 1e-9)
  })
  test('cornerSnap fija el ángulo del vértice y lo lleva a la esquina recta', () => {
    const a = { x: 0, y: 0 }, b = { x: 100, y: 100 }, q = cornerSnap(a, b, { x: 3, y: 97 })
    near(assert, q, { x: 0, y: 100 }, 1e-9)
  })
})

describe('rectángulos', () => {
  const p = projection()
  test('un polígono de 4 lados rectos vuelve a ser rectángulo', () => {
    const square = squared(shape({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }] }), p)
    assert.equal(square.kind, 'rectangle')
  })
  test('con puntos unidos o inclinado sigue siendo polígono', () => {
    const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }]
    assert.equal(squared(shape({ kind: 'polygon', points, nodes: ['n', null, null, null] }), p).kind, 'polygon')
    assert.equal(squared(shape({ kind: 'polygon', points: [...points.slice(0, 3), { x: 1, y: 5 }] }), p).kind, 'polygon')
  })
})
