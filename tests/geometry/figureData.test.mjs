import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { planeArea } from '../../src/features/drawing/measure.ts'
import { axisAngle, boundingBox, centroid, figureData, polygonKind } from '../../src/features/drawing/figureData.ts'
import { near, projection, shape } from './helpers.mjs'

// 1 unidad = 1 m; las cifras sin unidad para comparar fácil.
const ruler = { length: (a, b) => Math.hypot(b.x - a.x, b.y - a.y), area: planeArea, units: 'metric', format: m => String(Math.round(m * 1000) / 1000), place: p => `${Math.round(p.x * 1000) / 1000}, ${Math.round(p.y * 1000) / 1000}` }
const rows = data => Object.fromEntries(data.sections.flatMap(s => s.rows.map(r => [s.title + ' · ' + r.label, r.value])))
const regular = (n, r = 10) => Array.from({ length: n }, (_, i) => ({ x: Math.cos(2 * Math.PI * i / n) * r, y: Math.sin(2 * Math.PI * i / n) * r }))

describe('datos geométricos por figura (15-12)', () => {
  test('centroide, caja girada y orientación', () => {
    near(assert, centroid([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }], true), { x: 4 / 3, y: 1 })
    near(assert, centroid([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 2 }], false), { x: 70 / 12, y: 1 / 6 }, 1e-9)
    const box = boundingBox([{ x: 0, y: 0 }, { x: 10, y: -10 }, { x: 11, y: -9 }, { x: 1, y: 1 }])
    assert.equal(box.turned, true); near(assert, box.width, Math.hypot(10, 10)); near(assert, box.height, Math.hypot(1, 1)); near(assert, axisAngle(box.axis), 45)
    assert.equal(boundingBox([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }]).turned, false)
  })
  test('clasifica polígonos', () => {
    assert.equal(polygonKind([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }]), 'square')
    assert.equal(polygonKind([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }]), 'rectangle')
    assert.equal(polygonKind(regular(6)), 'regular')
    assert.equal(polygonKind([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }]), 'polygon')
  })
  test('círculo y elipse: sin caja; radio, diámetro, ejes, excentricidad', () => {
    const circle = figureData(shape({ kind: 'ellipse', points: [{ x: 1, y: 2 }], radii: { x: 5, y: 5 } }), projection(), ruler)
    assert.equal(circle.kind, 'circle'); assert.deepEqual(rows(circle), { 'Círculo · Centro': '1, 2', 'Círculo · Radio': '5', 'Círculo · Diámetro': '10' })
    const ellipse = rows(figureData(shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 5, y: 3 } }), projection(), ruler))
    assert.equal(ellipse['Elipse · Eje mayor'], '10'); assert.equal(ellipse['Elipse · Eje menor'], '6'); assert.equal(ellipse['Elipse · Excentricidad'], '0.8')
    assert.equal(ellipse['Elipse · Relación'], '1.67 : 1'); assert.equal(ellipse['Elipse · Orientación'], undefined)
  })
  test('triángulo: base, altura y clases', () => {
    const data = rows(figureData(shape({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }] }), projection(), ruler))
    assert.equal(data['Triángulo · Base'], '5'); assert.equal(data['Triángulo · Altura'], '2.4')
    assert.equal(data['Triángulo · Por lados'], 'Escaleno'); assert.equal(data['Triángulo · Por ángulos'], 'Rectángulo')
    assert.equal(data['Triángulo · Centroide'], '1.333, 1'); assert.equal(data['Caja delimitadora · Anchura'], '4')
    const iso = rows(figureData(shape({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 5 }] }), projection(), ruler))
    assert.equal(iso['Triángulo · Por lados'], 'Isósceles'); assert.equal(iso['Triángulo · Por ángulos'], 'Acutángulo')
  })
  test('rectángulo y cuadrado: diagonal y relación, sin caja', () => {
    const data = figureData(shape({ kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] }), projection(), ruler)
    assert.deepEqual(data.sections.map(s => s.title), ['Rectángulo'])
    assert.equal(rows(data)['Rectángulo · Diagonal'], '5'); assert.equal(rows(data)['Rectángulo · Relación'], '1.33 : 1')
  })
  test('polígono regular: radio exterior, apotema y ángulo central', () => {
    const data = rows(figureData(shape({ kind: 'polygon', points: regular(6) }), projection(), ruler))
    assert.equal(data['Polígono regular (6) · Radio ext.'], '10'); assert.equal(data['Polígono regular (6) · Apotema'], '8.66'); assert.equal(data['Polígono regular (6) · Áng. central'], '60°')
  })
  test('línea abierta: extremos, diámetro y caja; un tramo: centro y orientación', () => {
    const data = rows(figureData(shape({ points: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }] }), projection(), ruler))
    assert.equal(data['Línea · Extremos'], '5'); assert.equal(data['Línea · Diámetro'], '5'); assert.equal(data['Caja delimitadora · Altura'], '4')
    const one = rows(figureData(shape({ points: [{ x: 0, y: 0 }, { x: 3, y: -3 }] }), projection(), ruler))
    assert.deepEqual(one, { 'Línea · Centro': '1.5, -1.5', 'Línea · Orientación': '45°' })
  })
  test('arco del compás: radio, ángulo y cuerda', () => {
    // Cuarto de círculo de radio 10 en Bézier (como lo guarda el Compás).
    const h = 4 / 3 * Math.tan(Math.PI / 8) * 10
    const data = figureData(shape({ kind: 'curve', points: [{ x: 10, y: 0 }, { x: 10, y: h }, { x: h, y: 10 }, { x: 0, y: 10 }] }), projection(), ruler)
    assert.equal(data.kind, 'arc'); const r = rows(data)
    assert.equal(r['Arco · Radio'], '10'); assert.equal(r['Arco · Ángulo'], '90°'); assert.equal(r['Arco · Cuerda'], '14.142'); assert.equal(r['Arco · Centro'], '0, 0')
  })
  test('Plano: rumbo de cada tramo', () => {
    const data = rows(figureData(shape({ points: [{ x: 0, y: 0 }, { x: 0, y: -2 }, { x: 2, y: -2 }] }), projection(), { ...ruler, bearing: (a, b) => (Math.atan2(b.x - a.x, a.y - b.y) * 180 / Math.PI + 360) % 360 }))
    assert.equal(data['Línea · Rumbos'], '000° G, 090° G')
  })
})
