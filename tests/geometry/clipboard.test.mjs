import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { copyObjects, pasteObjects } from '../../src/features/drawing/drawingClipboard.ts'
import { near, projection, shape } from './helpers.mjs'

const line = (points, extra) => shape({ points, ...extra })

describe('copiar y pegar', () => {
  test('pegar desplaza la copia y le da ids nuevos', () => {
    const p = projection(2)
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }])
    const clip = copyObjects('board', [a], [], [], p)
    near(assert, clip.centre, { x: 5, y: 0 }) // centro en pantalla (10, 0): pegar en (20, 10) = +10 px
    const { shapes } = pasteObjects(clip, { x: 20, y: 10 }, p)
    assert.notEqual(shapes[0].id, a.id)
    near(assert, shapes[0].points[0], { x: 5, y: 5 })
    near(assert, shapes[0].points[1], { x: 15, y: 5 })
  })
  test('las uniones internas siguen juntas con id nuevo y las externas se sueltan', () => {
    const p = projection()
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }], { nodes: [null, 'n1'] })
    const b = line([{ x: 10, y: 0 }, { x: 10, y: 10 }], { nodes: ['n1', 'n2'] })
    const { shapes } = pasteObjects(copyObjects('board', [a, b], [], [], p), { x: 0, y: 0 }, p)
    assert.ok(shapes[0].nodes[1])
    assert.notEqual(shapes[0].nodes[1], 'n1')
    assert.equal(shapes[0].nodes[1], shapes[1].nodes[0])
    assert.equal(shapes[1].nodes[1], null)
  })
  test('solo se copian las etiquetas de lo copiado', () => {
    const p = projection()
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }])
    const labels = [{ id: 'l1', text: 'a', owner: a.id, point: { x: 5, y: 0 } }, { id: 'l2', text: 'b', owner: 'otra', point: { x: 0, y: 0 } }]
    const out = pasteObjects(copyObjects('board', [a], [], labels, p), { x: 5, y: 0 }, p)
    assert.equal(out.labels.length, 1)
    assert.equal(out.labels[0].owner, out.shapes[0].id)
  })
})
