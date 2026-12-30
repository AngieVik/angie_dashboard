import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendLine, breakLine, changeKind, joinBackwards, moveLine, pasteTasks, readSheet, removeLine, searchSheet, setLineText, setTaskChecked, stepTarget, writeSheet } from '../../src/features/notebook/notebookSheet.ts'

const id = number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const note = (number, text, title = 'Nota') => ({ id: id(number), type: 'note', title, text })
const list = (number, items, title = 'Checklist') => ({ id: id(number), type: 'checklist', title, items: items.map(([text, checked = false], index) => ({ id: id(number * 100 + index), text, checked })) })
const fresh = blocks => JSON.parse(JSON.stringify(blocks))
const show = lines => lines.map(line => `${line.kind === 'title' ? '# ' : line.kind === 'task' ? (line.checked ? '[x] ' : '[ ] ') : ''}${line.text}`)
const old = () => [note(1, 'Salida 08:00\nCanal 3'), note(2, 'Otra nota'), list(3, [['DEA', true], ['Emisoras']]), list(4, [['Mantas']]), list(5, [])]
/** Writes the lines, saves the blocks and reads them again as a UIBoard just opened. */
const reopen = (lines, previous = []) => readSheet(fresh(writeSheet(lines, previous)))

test('un Cuaderno anterior se lee entero y, sin cambios, se guarda igual', () => {
  const blocks = old(), lines = readSheet(blocks)
  assert.deepEqual(show(lines), ['Salida 08:00\nCanal 3', 'Otra nota', '[x] DEA', '[ ] Emisoras', '[ ] Mantas'])
  assert.deepEqual(writeSheet(lines, blocks), blocks.slice(0, 4))
})
test('cambiar una línea deja los demás bloques como estaban, también los objetos', () => {
  const blocks = old(), next = writeSheet(setLineText(readSheet(blocks), id(2), 'Cambiada'), blocks)
  assert.equal(next[1].text, 'Cambiada')
  assert.equal(next[0], blocks[0]); assert.equal(next[2], blocks[2]); assert.equal(next[3], blocks[3])
})
test('los títulos se conservan al guardar y abrir, vacíos, repetidos o con el nombre inicial', () => {
  for (const names of [['Briefing', 'Material'], ['', ''], ['Nota', 'Checklist'], ['Checklist', 'Nota'], ['Igual', 'Igual']]) {
    let lines = readSheet([])
    for (const name of names) {
      const added = appendLine(lines, 'title')
      lines = setLineText(added.lines, added.focus.id, name)
      lines = appendLine(lines, 'text').lines
      lines = appendLine(setLineText(lines, lines.at(-1).id, 'texto'), 'task').lines
    }
    lines = appendLine(lines, 'title').lines
    assert.deepEqual(show(reopen(lines)), show(lines))
  }
})
test('un título delante de tareas o de otro título no pierde nada', () => {
  const lines = [{ id: 'title:a', kind: 'title', text: 'Uno' }, { id: 'title:b', kind: 'title', text: 'Checklist' }, { id: id(1), kind: 'task', text: 'x', checked: true }, { id: id(2), kind: 'text', text: '' }, { id: id(3), kind: 'task', text: 'y', checked: false }]
  assert.deepEqual(show(reopen(lines)), show(lines))
})
test('los identificadores no se repiten nunca', () => {
  const blocks = old()
  let lines = readSheet(blocks), previous = blocks
  const run = edit => { if (!edit) return; lines = edit.lines ?? edit; previous = writeSheet(lines, previous); lines = readSheet(previous)
    const ids = previous.flatMap(block => [block.id, ...(block.items ?? []).map(item => item.id)])
    assert.equal(new Set(ids).size, ids.length); assert.deepEqual(ids.filter(value => !/^[0-9a-f-]{36}$/.test(value)), [])
    assert.deepEqual(show(readSheet(fresh(previous))), show(lines)) }
  run(changeKind(lines, id(1), 'task', 0)); run(changeKind(lines, id(301), 'title', 0)); run(changeKind(lines, id(300), 'task', 0))
  run(moveLine(lines, lines[0].id, lines[3].id)); run(joinBackwards(lines, lines[1].id)); run(moveLine(lines, lines.at(-1).id, lines[0].id))
  run(removeLine(lines, lines[1].id)); run(breakLine(lines, lines.find(line => line.kind === 'task').id, 1))
})
test('mil cambios al azar: nada escrito se pierde, se repite ni cambia de orden sin moverlo', () => {
  let seed = 7
  const random = limit => (seed = seed * 48271 % 2147483647) % limit
  let blocks = old(), lines = readSheet(blocks)
  const letters = () => lines.map(line => line.text).join('').replace(/\s/g, '')
  for (let step = 0; step < 1000; step++) {
    const line = lines[random(lines.length)], at = random(line.text.length + 1), before = letters(), kind = random(6)
    const edit = kind === 0 ? changeKind(lines, line.id, 'task', at) : kind === 1 ? changeKind(lines, line.id, 'title', at) : kind === 2 ? breakLine(lines, line.id, at)
      : kind === 3 ? joinBackwards(lines, line.id) : kind === 4 ? appendLine(lines, ['text', 'task', 'title'][random(3)]) : { lines: moveLine(lines, line.id, stepTarget(lines, line.id, random(2) ? 1 : -1) ?? null) }
    if (!edit?.lines) continue
    if (edit.focus) { const target = edit.lines.find(item => item.id === edit.focus.id); assert.ok(target); assert.ok(edit.focus.at <= target.text.length) }
    blocks = writeSheet(edit.lines, blocks); lines = readSheet(blocks)
    if (kind < 5) assert.equal(letters(), before); else assert.deepEqual([...letters()].sort(), [...before].sort())
    assert.deepEqual(show(readSheet(fresh(blocks))), show(lines))
  }
})
test('Tarea actúa sobre la fila del cursor y vuelve a texto sin partir la nota', () => {
  const blocks = [note(1, 'a\nb\nc')], made = changeKind(readSheet(blocks), id(1), 'task', 2)
  assert.deepEqual(show(made.lines), ['a', '[ ] b', 'c'])
  assert.deepEqual(show(changeKind(made.lines, made.focus.id, 'task', 0).lines), ['a\nb\nc'])
})
test('Intro en una tarea crea la siguiente y en una vacía sale de la lista', () => {
  const lines = readSheet([list(1, [['DEA', true]])]), split = breakLine(lines, id(100), 3)
  assert.deepEqual(show(split.lines), ['[x] DEA', '[ ] '])
  assert.deepEqual(show(breakLine(split.lines, split.focus.id, 0).lines), ['[x] DEA', ''])
  assert.deepEqual(show(breakLine(lines, id(100), 0).lines), ['[ ] ', '[x] DEA'])
})
test('pegar varias filas en una tarea crea una por fila', () => {
  const edit = pasteTasks(readSheet([list(1, [['']])]), id(100), 0, 0, 'uno\r\n\r\n dos\ntres')
  assert.deepEqual(show(edit.lines), ['[ ] uno', '[ ] dos', '[ ] tres'])
  assert.equal(pasteTasks(edit.lines, id(100), 0, 0, 'sola'), null)
})
test('un título se mueve y se elimina con su sección', () => {
  const lines = readSheet([note(1, 'x', 'A'), list(2, [['y']], 'B')])
  assert.deepEqual(show(moveLine(lines, `title:${id(2)}`, `title:${id(1)}`)), ['# B', '[ ] y', '# A', 'x'])
  assert.deepEqual(show(removeLine(lines, `title:${id(1)}`).lines), ['# B', '[ ] y'])
  assert.deepEqual(writeSheet(removeLine([lines[1]], id(1)).lines, []), [])
})
test('buscar no distingue tildes ni mayúsculas y enseña el título de la sección', () => {
  const lines = readSheet([note(1, 'Aviso a Protección Civil', 'Durante'), list(2, [['Mantas'], ['DEA']], 'Material')])
  assert.deepEqual([...searchSheet(lines, 'proteccion').shown], [`title:${id(1)}`, id(1)].reverse())
  assert.equal(searchSheet(lines, 'MATERIAL').shown.size, 3)
  assert.equal(searchSheet(setTaskChecked(lines, id(201), true), 'zzz').matches, 0)
})
