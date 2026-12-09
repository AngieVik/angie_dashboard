import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { gridLayout, snapToGrid } from '../../src/features/board/boardGrid.ts'

describe('imán a la malla', () => {
  const layout = { columns: [0, 50, 100], rows: [0, 50, 100] }
  test('cada eje se pega a su línea más cercana a ≤ 8 px', () => {
    assert.deepEqual(snapToGrid({ x: 47, y: 30 }, layout), { x: 50, y: 30 })
    assert.deepEqual(snapToGrid({ x: 47, y: 96 }, layout), { x: 50, y: 100 })
    assert.equal(snapToGrid({ x: 25, y: 25 }, layout), null)
  })
  test('las líneas salen de la malla de la Pizarra (1 cm a escala real)', () => {
    const metres = 127 / 480 / 1000, layout = gridLayout({ scale: 1, offsetX: 0, offsetY: 0 }, { width: 200, height: 200 }, metres, { x: .01, y: .01 }, 20)
    const gap = .01 / metres
    assert.ok(Math.abs(layout.columns[1] - gap) < 1e-9)
    assert.deepEqual(snapToGrid({ x: gap + 3, y: 2 }, layout), { x: gap, y: 0 })
  })
})

describe('cadencia de la malla', () => {
  const metres = 127 / 480 / 1000
  test('sin cadencia: 1 mm a 100 % se ven todas las líneas (3,8 px)', () => {
    const layout = gridLayout({ scale: 1, offsetX: 0, offsetY: 0 }, { width: 40, height: 40 }, metres, { x: .001, y: .001 }, 0)
    assert.equal(layout.columns.length, 11)
    assert.deepEqual(layout.majorColumns, [])
  })
  test('elegir solo 1/N o solo el modo no cambia nada', () => {
    const view = { scale: 1, offsetX: 0, offsetY: 0 }, size = { width: 100, height: 100 }
    assert.equal(gridLayout(view, size, 1, { x: 10, y: 10 }, 0, { step: 5, mode: null }).columns.length, 11)
    assert.equal(gridLayout(view, size, 1, { x: 10, y: 10 }, 0, { step: null, mode: 'hide' }).columns.length, 11)
  })
  test('Ocultar 1/N deja solo cada N-ésima línea, desde 0,0', () => {
    const layout = gridLayout({ scale: 1, offsetX: 0, offsetY: 0 }, { width: 100, height: 100 }, 1, { x: 10, y: 10 }, 0, { step: 5, mode: 'hide' })
    assert.deepEqual(layout.columns, [0, 50, 100])
    assert.deepEqual(layout.majorColumns, [])
  })
  test('más densas que 2 px: queda 1 de cada 10 (o de N), contando desde 0,0', () => {
    const view = { scale: .25, offsetX: 0, offsetY: 0 }
    const none = gridLayout(view, { width: 100, height: 10 }, metres, { x: .001, y: .001 }, 0)
    assert.ok(Math.abs(none.columns[1] - 10 * .001 / metres * .25) < 1e-9)
    const five = gridLayout(view, { width: 100, height: 10 }, metres, { x: .001, y: .001 }, 0, { step: 5, mode: 'mark' })
    assert.ok(Math.abs(five.columns[1] - 5 * .001 / metres * .25) < 1e-9)
  })
  test('dos cadencias: Ocultar 1/2 y Remarcar 1/10 a la vez, cada una con sus líneas', () => {
    const layout = gridLayout({ scale: 1, offsetX: 0, offsetY: 0 }, { width: 100, height: 100 }, 1, { x: 5, y: 5 }, 0, [{ step: 2, mode: 'hide' }, { step: 10, mode: 'mark' }])
    assert.deepEqual(layout.columns, [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100])
    assert.deepEqual(layout.marked[0].columns, [])
    assert.deepEqual(layout.marked[1].columns, [0, 50, 100])
  })
  test('Remarcar marca cada N-ésima línea y deja todas', () => {
    const layout = gridLayout({ scale: 1, offsetX: 0, offsetY: 0 }, { width: 100, height: 100 }, 1, { x: 10, y: 10 }, 0, { step: 5, mode: 'mark' })
    assert.deepEqual(layout.majorColumns, [0, 50, 100])
    assert.equal(layout.columns.length, 11)
  })
})
