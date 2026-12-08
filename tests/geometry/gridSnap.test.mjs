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
