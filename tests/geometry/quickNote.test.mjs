import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { fitNoteFont, noteFromCorner, resizeQuickNote, NOTE_FONT } from '../../src/features/board/noteGeometry.ts'

describe('nota rápida', () => {
  const note = { id: 'n', title: '', text: '', scale: 1, position: { x: 100, y: 50 }, width: 180, height: 60 }
  test('se redimensiona desde su esquina superior izquierda', () => {
    const next = resizeQuickNote(note, { width: 200, height: 100 })
    assert.deepEqual([next.position.x - next.width / 2, next.position.y - next.height / 2], [10, 20])
    assert.deepEqual(noteFromCorner({ x: 10, y: 20 }, { width: 180, height: 60 }), { x: 100, y: 50 })
  })
  test('la letra es la mayor que cabe, entre el mínimo y el máximo', () => {
    assert.equal(fitNoteFont(size => size <= 23), 23)
    assert.equal(fitNoteFont(() => true, 40), 40)
    assert.equal(fitNoteFont(() => false), NOTE_FONT.min)
  })
})
