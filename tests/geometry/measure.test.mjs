import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { formatArea, formatLengths, geographicArea, measureOutline, planeArea } from '../../src/features/drawing/measure.ts'
import { describeFigure, liveLabel, syncRulerLabels } from '../../src/features/drawing/figureMeasure.ts'
import { near, projection, shape } from './helpers.mjs'

const plane = { length: (a, b) => Math.hypot(b.x - a.x, b.y - a.y), area: planeArea, units: 'metric' }
describe('área, perímetro y distancia', () => {
  test('planeArea de un rectángulo y de un triángulo', () => {
    assert.equal(planeArea([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }]), 12)
    assert.equal(planeArea([{ x: 0, y: 0 }, { x: 0, y: 3 }, { x: 4, y: 0 }]), 6)
  })
  test('geographicArea de 0,01° × 0,01° en el ecuador ≈ 1,239 km² (esfera)', () => {
    const area = geographicArea([{ x: 0, y: 0 }, { x: .01, y: 0 }, { x: .01, y: .01 }, { x: 0, y: .01 }])
    near(assert, area / 1e6, 1.2392, .001)
  })
  test('formatArea elige la unidad según el tamaño', () => {
    assert.equal(formatArea(12, 'metric'), '12 m²')
    assert.equal(formatArea(25000, 'metric'), '2,5 ha')
    assert.equal(formatArea(3.5e6, 'metric'), '3,5 km²')
  })
  test('formatLengths: todos los tramos en una línea con la unidad del más largo', () => {
    assert.equal(formatLengths([.5, .25], { units: 'metric' }), '50, 25 cm')
    assert.equal(formatLengths([.5, 88.84], { units: 'metric' }), '0.5, 88.8 m')
    assert.equal(formatLengths([1500, 250], { units: 'metric' }), '1.5, 0.25 km')
    assert.equal(formatLengths([.3, .2], { units: 'metric', unit: { name: 'mm', size: .001 } }), '300, 200 mm')
    assert.equal(formatLengths([12345.6], { units: 'metric', unit: { name: 'm', size: 1 } }), '12345.6 m')
    assert.equal(formatLengths([], { units: 'metric' }), '')
  })
  test('measureOutline: tramos, total y área solo si es cerrada', () => {
    const points = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }]
    assert.deepEqual(measureOutline(points, false, plane), { segments: [3, 4], total: 7 })
    const closed = measureOutline(points, true, plane)
    assert.deepEqual(closed.segments, [3, 4, 5]); assert.equal(closed.total, 12); assert.equal(closed.area, 6)
  })
  test('describeFigure de una línea, un rectángulo y una circunferencia', () => {
    const ruler = { ...plane, format: m => m + ' m', formatArea: m => m + ' m²' }
    const line = describeFigure(shape({ points: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }] }), projection(2), ruler)
    assert.equal(line.sides, '3, 4 m'); assert.equal(line.closed, false); assert.equal(line.area, ''); assert.equal(line.label, 'Total 7 m')
    const rect = describeFigure(shape({ kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] }), projection(), ruler)
    assert.equal(rect.label, 'Área 12 m² · Perímetro 14 m'); assert.equal(rect.sides, '4, 3, 4, 3 m'); assert.equal(rect.closed, true); assert.deepEqual(rect.at, { x: 2, y: 1.5 })
    const circle = describeFigure(shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 10, y: 10 } }), projection(), { ...plane, format: m => String(m), formatArea: m => String(m) })
    const curve = describeFigure(shape({ kind: 'curve', points: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 4 }] }), projection(), ruler)
    assert.equal(curve.sides, '3, 4 m'); assert.equal(curve.label, 'Total 7 m')
    assert.equal(circle.sides, ''); near(assert, Number(circle.total), 2 * Math.PI * 10, .1); near(assert, Number(circle.area), Math.PI * 100, .3)
  })
  test('liveLabel: las etiquetas de medida siguen a su figura', () => {
    const ruler = { ...plane, format: m => m + ' m', formatArea: m => m + ' m²' }
    const square = shape({ id: 'f', kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] })
    const side = liveLabel({ id: 'a', text: 'viejo', point: { x: 0, y: 0 }, owner: 'f', measure: 3 }, [square], projection(), ruler)
    // With its prefix (24-12): l = for a side, ∠ = for an angle, S =, P = and L = for the whole figure.
    assert.equal(side.text, 'l = 3 m'); assert.deepEqual(side.point, { x: 0, y: 1.5 })
    const moved = liveLabel({ id: 'a', text: 'viejo', point: { x: 0, y: 0 }, owner: 'f', measure: 3, shift: { x: 12, y: -8 } }, [square], projection(), ruler)
    const from = projection().screen(side.point), to = projection().screen(moved.point)
    assert.deepEqual([Math.round(to.x - from.x), Math.round(to.y - from.y)], [12, -8])
    assert.equal(liveLabel({ id: 'b', text: 'viejo', point: { x: 0, y: 0 }, owner: 'f', measure: 4 }, [square], projection(), ruler), null)
    assert.equal(liveLabel({ id: 'c', text: 'x', point: { x: 0, y: 0 }, owner: 'f', measure: 'figure' }, [square], projection(), ruler).text, 'Área 12 m² · Perímetro 14 m')
    const kind = measure => liveLabel({ id: 'k', text: '', point: { x: 0, y: 0 }, owner: 'f', measure }, [square], projection(), ruler)
    assert.equal(kind('area').text, 'S = 12 m²'); assert.equal(kind('perimeter').text, 'P = 14 m')
    // Longitud is for open figures: a closed one does not show it.
    assert.equal(kind('length'), null)
    const free = { id: 'd', text: 'mío', point: { x: 0, y: 0 }, owner: 'f' }
    assert.equal(liveLabel(free, [square], projection(), ruler), free)
  })
})

describe('ángulos de los vértices (15-12)', () => {
  test('vertexAngles de un triángulo rectángulo cerrado y de una línea abierta', async () => {
    const { vertexAngles, formatAngles } = await import('../../src/features/drawing/measure.ts')
    const triangle = vertexAngles([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }], true)
    assert.deepEqual(triangle.map(Math.round), [90, 45, 45])
    assert.equal(formatAngles(triangle), '90, 45, 45°')
    // An open line only measures its inner vertices; a reflex turn gives the angle under 180°.
    assert.deepEqual(vertexAngles([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }], false).map(Math.round), [90])
  })
  test('la etiqueta de ángulo sigue a su vértice', () => {
    const triangle = shape({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 0, y: 40 }] })
    const shown = liveLabel({ id: 'l', text: '', point: { x: 0, y: 0 }, owner: triangle.id, angle: 0 }, [triangle], projection(), plane)
    assert.equal(shown.text, '∠ = 90°')
    assert.ok(shown.point.x > 0 && shown.point.y > 0)
  })
})

test('syncRulerLabels: una medida nueva, un punto más, un punto menos y cerrada', () => {
  const p = projection(), ruler = { ...plane, format: m => m + ' m', formatArea: m => m + ' m²' }
  const one = shape({ ruler: true, points: [{ x: 0, y: 0 }, { x: 3, y: 0 }] })
  const first = syncRulerLabels([one], [], [], p, ruler)
  assert.deepEqual(first.map(l => [l.measure, l.text]), [[0, 'l = 3 m']])
  const two = { ...one, points: [...one.points, { x: 3, y: 4 }] }, second = syncRulerLabels([two], [one], first, p, ruler)
  assert.deepEqual(second.map(l => l.measure), [0, 1, 'figure'])
  // El total sigue al último punto; al cerrar pasa al centro con área y perímetro.
  const moved = { ...two, points: [...one.points, { x: 3, y: 8 }] }, third = syncRulerLabels([moved], [two], second, p, ruler)
  assert.deepEqual(third.at(-1).point, { x: 3, y: 8 })
  const closed = syncRulerLabels([{ ...two, kind: 'polygon' }], [two], second, p, ruler)
  assert.deepEqual(closed.map(l => l.measure), [0, 1, 'figure', 2])
  assert.deepEqual(syncRulerLabels([one], [two], second, p, ruler).map(l => l.measure), [0])
  assert.equal(syncRulerLabels([two], [two], second, p, ruler), null)
})
