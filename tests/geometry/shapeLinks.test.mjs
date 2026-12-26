import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { combine, compoundOf, connected, figureName, syncCompounds, link, separate, syncLinks, unlinkNode, unlinkPoint, withRing } from '../../src/features/drawing/shapeLinks.ts'
import { projection, shape } from './helpers.mjs'
import { compoundFills, filledByCompound, ringsPath } from '../../src/features/drawing/compoundFill.ts'

const line = (points, extra) => shape({ points, ...extra })

describe('unir puntos', () => {
  test('link da el mismo id a los dos puntos', () => {
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }]), b = line([{ x: 10, y: 0 }, { x: 10, y: 10 }])
    const [na, nb] = link([a, b], { id: a.id, index: 1 }, { id: b.id, index: 0 })
    assert.ok(na.nodes[1])
    assert.equal(na.nodes[1], nb.nodes[0])
    assert.equal(na.nodes[0], null)
  })
  test('un rectángulo unido pasa a polígono', () => {
    const r = shape({ kind: 'rectangle', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] }), b = line([{ x: 0, y: 0 }, { x: -5, y: 0 }])
    assert.equal(link([r, b], { id: r.id, index: 0 }, { id: b.id, index: 0 })[0].kind, 'polygon')
  })
  test('unir con un punto ya unido junta los tres', () => {
    const a = line([{ x: 0, y: 0 }, { x: 1, y: 0 }]), b = line([{ x: 1, y: 0 }, { x: 2, y: 0 }]), c = line([{ x: 1, y: 0 }, { x: 1, y: 1 }])
    let list = link([a, b, c], { id: a.id, index: 1 }, { id: b.id, index: 0 })
    list = link(list, { id: c.id, index: 0 }, { id: a.id, index: 1 })
    assert.equal(new Set([list[0].nodes[1], list[1].nodes[0], list[2].nodes[0]]).size, 1)
  })
})

describe('syncLinks', () => {
  test('un nodo ya unido, soltado sobre otro nodo unido, se queda donde se soltó en cualquier orden', () => {
    const A = line([{ x: 0, y: 0 }, { x: 50, y: 0 }]), B = line([{ x: 0, y: 0 }, { x: 0, y: 50 }])
    const C = line([{ x: 200, y: 0 }, { x: 250, y: 0 }]), D = line([{ x: 200, y: 0 }, { x: 200, y: 50 }])
    for (const order of [[A, B, C, D], [B, A, C, D], [C, D, B, A], [B, C, A, D]]) {
      const before = link(link(order, { id: A.id, index: 0 }, { id: B.id, index: 0 }), { id: C.id, index: 0 }, { id: D.id, index: 0 })
      const dropped = before.map(s => s.id === A.id ? { ...s, points: [{ x: 200, y: 0 }, s.points[1]] } : s)
      const after = syncLinks(link(dropped, { id: A.id, index: 0 }, { id: C.id, index: 0 }), before)
      for (const s of after) assert.deepEqual(s.points[0], { x: 200, y: 0 })
    }
  })
  test('unir un punto de una circunferencia con otro nodo no lo suelta de ella', () => {
    const a = line([{ x: 10, y: 0 }, { x: 50, y: 0 }], { nodes: ['n1', null] }), b = line([{ x: 10, y: 0 }, { x: 10, y: 50 }], { nodes: ['n2', null] })
    const c = withRing(shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 10, y: 10 } }), ['n1'])
    assert.deepEqual(link([a, b, c], { id: a.id, index: 0 }, { id: b.id, index: 0 })[2].ring, ['n2'])
  })
  test('el punto unido sigue al que se movió', () => {
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }], { nodes: [null, 'n'] }), b = line([{ x: 10, y: 0 }, { x: 10, y: 10 }], { nodes: ['n', null] })
    const moved = { ...a, points: [{ x: 0, y: 0 }, { x: 12, y: 3 }] }
    const [, nb] = syncLinks([moved, b], [a, b])
    assert.deepEqual(nb.points[0], { x: 12, y: 3 })
  })
  test('un id que se queda con un solo punto desaparece', () => {
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }], { nodes: [null, 'n'] })
    assert.equal('nodes' in syncLinks([a], [a])[0], false)
  })
  test('un punto unido a la circunferencia no pierde su id', () => {
    const circle = shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 5, y: 5 }, ring: ['n'] }), a = line([{ x: 5, y: 0 }, { x: 20, y: 0 }], { nodes: ['n', null] })
    const [nc, na] = syncLinks([circle, a], [circle, a])
    assert.deepEqual(nc.ring, ['n'])
    assert.deepEqual(na.nodes, ['n', null])
  })
  test('la circunferencia sin puntos unidos pierde su id del borde', () => {
    const circle = shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 5, y: 5 }, ring: ['n'] })
    assert.equal('ring' in syncLinks([circle], [circle])[0], false)
  })
})

describe('separar', () => {
  test('unlinkNode suelta todas las líneas de ese punto y el borde', () => {
    const circle = shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 5, y: 5 }, ring: ['m'] })
    const a = line([{ x: 0, y: 0 }, { x: 1, y: 0 }], { nodes: ['n', 'm'] }), b = line([{ x: 0, y: 0 }, { x: 0, y: 1 }], { nodes: ['n', null] })
    const [nc, na, nb] = unlinkNode(unlinkNode([circle, a, b], 'n'), 'm')
    assert.equal('ring' in nc, false)
    assert.equal('nodes' in na, false)
    assert.equal('nodes' in nb, false)
  })
  test('unlinkPoint saca solo ese punto', () => {
    const a = line([{ x: 0, y: 0 }, { x: 1, y: 0 }], { nodes: ['n', 'm'] })
    assert.deepEqual(unlinkPoint([a], a.id, 0)[0].nodes, [null, 'm'])
  })
  test('withRing no repite ids y quita el campo vacío', () => {
    const circle = shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 5, y: 5 } })
    assert.deepEqual(withRing(circle, ['a', 'a', 'b']).ring, ['a', 'b'])
    assert.equal('ring' in withRing({ ...circle, ring: ['a'] }, []), false)
  })
})

describe('figuras conectadas', () => {
  test('connected sigue puntos unidos, borde de circunferencia y trazos compuestos', () => {
    const circle = shape({ kind: 'ellipse', points: [{ x: 0, y: 0 }], radii: { x: 5, y: 5 }, ring: ['r'] })
    const a = line([{ x: 5, y: 0 }, { x: 9, y: 0 }], { nodes: ['r', 'n'] }), b = line([{ x: 9, y: 0 }, { x: 9, y: 9 }], { nodes: ['n', null] })
    const c = line([{ x: 50, y: 50 }, { x: 60, y: 50 }], { compound: 'k' }), d = line([{ x: 70, y: 50 }, { x: 80, y: 50 }], { compound: 'k' })
    const list = [circle, a, b, c, d]
    assert.deepEqual([...connected(list, circle.id)].sort(), [circle.id, a.id, b.id].sort())
    assert.deepEqual([...connected(list, c.id)].sort(), [c.id, d.id].sort())
  })
  test('combinar y separar trazos compuestos', () => {
    const a = line([{ x: 0, y: 0 }, { x: 1, y: 0 }]), b = shape({ kind: 'polygon', color: '#ff0000', points: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 6, y: 6 }] })
    const combined = combine([a, b], new Set([a.id, b.id]), a)
    assert.ok(combined[0].compound)
    assert.equal(combined[0].compound, combined[1].compound)
    assert.equal(combined[1].color, a.color)
    assert.equal(figureName(combined, [a.id, b.id]), 'Trazo compuesto')
    assert.equal(separate(combined, new Set([a.id])).some(s => s.compound), false)
  })
})

describe('trazado compuesto', () => {
  const square = (o, size, extra) => shape({ kind: 'polygon', points: [{ x: o, y: o }, { x: o + size, y: o }, { x: o + size, y: o + size }, { x: o, y: o + size }], ...extra })
  test('combinar da un solo estilo (también relleno) y el Selector lo coge entero', () => {
    const a = square(0, 100, { color: '#ff0000', fill: '#00ff00', fillOpacity: .5 }), b = square(25, 50, { color: '#0000ff' })
    const combined = combine([a, b], new Set([a.id, b.id]), a)
    assert.equal(combined[1].fill, '#00ff00')
    assert.equal(combined[1].fillOpacity, .5)
    assert.deepEqual([...compoundOf(combined, b.id)].sort(), [a.id, b.id].sort())
    assert.equal(figureName(combined, [a.id, b.id]), 'Multipolígono')
  })
  test('figuras unidas por nodos sin combinar son objetos independientes', () => {
    const a = line([{ x: 0, y: 0 }, { x: 10, y: 0 }]), b = line([{ x: 10, y: 0 }, { x: 10, y: 10 }])
    const joined = link([a, b], { id: a.id, index: 1 }, { id: b.id, index: 0 })
    assert.deepEqual([...compoundOf(joined, a.id)], [a.id])
  })
  test('cambiar el estilo de una figura del compuesto lo cambia en todas', () => {
    const a = square(0, 100), b = square(25, 50)
    const combined = combine([a, b], new Set([a.id, b.id]), a)
    const edited = combined.map(s => s.id === b.id ? { ...s, color: '#123456' } : s)
    assert.equal(syncCompounds(edited, combined)[0].color, '#123456')
  })
})

describe('relleno del trazado compuesto', () => {
  test('un cuadrado dentro de otro: un relleno par-impar con dos anillos y sin relleno propio', () => {
    const square = (o, size, extra) => shape({ kind: 'polygon', points: [{ x: o, y: o }, { x: o + size, y: o }, { x: o + size, y: o + size }, { x: o, y: o + size }], ...extra })
    const a = square(0, 100, { fill: '#00ff00' }), b = square(25, 50)
    const combined = combine([a, b], new Set([a.id, b.id]), a), fills = compoundFills(combined, projection())
    assert.equal(fills.length, 1)
    assert.equal(fills[0].first, a.id)
    assert.equal(ringsPath(fills[0].rings).split('M').length - 1, 2)
    assert.ok(combined.every(s => filledByCompound(s, fills)))
    assert.equal(compoundFills([a, b], projection()).length, 0)
  })
})
