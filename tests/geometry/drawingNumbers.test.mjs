import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { withNumbers } from '../../src/domain/document/drawingNumbers.ts'
import { drawingMembers } from '../../src/features/drawing/shapeGeometry.ts'

const shape = id => ({ id, kind: 'polygon', points: [], color: '#000000', width: 1, unit: 'world' })
const drawing = (...ids) => withNumbers({ strokes: [], shapes: ids.map(shape) })
const names = objects => drawingMembers(objects).map(member => member.id + ' ' + member.name)

describe('número fijo', () => {
  test('al cambiar el orden cada figura conserva su número', () => {
    const objects = drawing('a', 'b', 'c')
    const moved = withNumbers({ ...objects, shapes: [objects.shapes[1], objects.shapes[0], objects.shapes[2]] })
    assert.deepEqual(names(moved), ['b Polígono 2', 'a Polígono 1', 'c Polígono 3'])
  })
  test('borrar no renumera y lo nuevo toma el siguiente, aunque entre en medio', () => {
    const objects = drawing('a', 'b', 'c')
    const left = withNumbers({ ...objects, shapes: objects.shapes.slice(1) })
    assert.deepEqual(names(left), ['b Polígono 2', 'c Polígono 3'])
    assert.deepEqual(names(withNumbers({ ...left, shapes: [left.shapes[0], shape('d'), left.shapes[1]] })), ['b Polígono 2', 'd Polígono 4', 'c Polígono 3'])
  })
  test('cada clase lleva su cuenta y los trazos de goma no cuentan', () => {
    const objects = withNumbers({ shapes: [shape('a')], strokes: [{ id: 'e', tool: 'eraser' }, { id: 's', tool: 'pen' }] })
    assert.deepEqual(names(objects), ['a Polígono 1', 's Trazo 1'])
  })
  test('sin cambios devuelve lo mismo; un número repetido se corrige; vacío no guarda nada', () => {
    const objects = drawing('a', 'b')
    assert.equal(withNumbers(objects), objects)
    assert.deepEqual(names(withNumbers({ ...objects, numbers: [{ id: 'a', number: 1 }, { id: 'b', number: 1 }] })), ['a Polígono 1', 'b Polígono 2'])
    assert.equal('numbers' in withNumbers({ ...objects, shapes: [] }), false)
  })
  test('las notas salen en el orden en que se dibujan', () => {
    const note = id => ({ id, title: '', text: '' })
    assert.deepEqual(names(withNumbers({ strokes: [], quickNotes: [note('n'), note('m')], stack: ['m', 'n'] })), ['m Nota 2', 'n Nota 1'])
  })
})
