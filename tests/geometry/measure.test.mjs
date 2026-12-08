import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { formatArea, geographicArea, measureOutline, planeArea } from '../../src/features/drawing/measure.ts'
import { describeFigure } from '../../src/features/drawing/figureMeasure.ts'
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
  test('measureOutline: tramos, total y área solo si es cerrada', () => {
    const points = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }]
    assert.deepEqual(measureOutline(points, false, plane), { segments: [3, 4], total: 7 })
    const closed = measureOutline(points, true, plane)
    assert.deepEqual(closed.segments, [3, 4, 5]); assert.equal(closed.total, 12); assert.equal(closed.area, 6)
  })
  test('describeFigure de una línea, un rectángulo y una circunferencia', () => {
    const ruler = { ...plane, format: m => m + ' m', formatArea: m => m + ' m²' }
    const line = describeFigure(shape({ points: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }] }), projection(2), ruler)
    assert.deepEqual(line.rows.map(r => r.name), ['Tramo 1', 'Tramo 2', 'Total']); assert.equal(line.label, '7 m')
    const rect = describeFigure(shape({ kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] }), projection(), ruler)
    assert.equal(rect.label, 'Área 12 m² · Perímetro 14 m'); assert.deepEqual(rect.at, { x: 2, y: 1.5 })
    const circle = describeFigure(shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 10, y: 10 } }), projection(), { ...plane, format: m => String(m), formatArea: m => String(m) })
    near(assert, Number(circle.rows[0].value), 2 * Math.PI * 10, .1); near(assert, Number(circle.rows[1].value), Math.PI * 100, .3)
  })
})
