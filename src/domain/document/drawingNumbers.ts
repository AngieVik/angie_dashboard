import type { AngieDocument, DrawingNumber, DrawingObjects } from './types'

type Numbered = DrawingObjects & { strokes: { id: string; tool?: string }[]; quickNotes?: { id: string }[] }

/** Lists whose objects are numbered together («Polígono 3», «Trazo 2»…). The Pizarra's eraser strokes have no name. */
const kinds = (objects: Numbered) => [objects.images, objects.shapes, objects.strokes.filter(stroke => stroke.tool !== 'eraser'), objects.labels, objects.quickNotes]

/** Every object keeps the number it got when it was made (Angie, 25-12), whatever its place in the drawing order; a new one takes the next of
 * its kind. Those without a number (UIBoards saved before) get it by their place. The same objects when nothing changes. */
export function withNumbers<T extends Numbered>(objects: T): T {
  const saved = new Map(objects.numbers?.map(item => [item.id, item.number])), next: DrawingNumber[] = []
  for (const list of kinds(objects)) {
    const used = new Set<number>(), fresh: DrawingNumber[] = []
    for (const { id } of list ?? []) {
      const number = saved.get(id), item = { id, number: number !== undefined && !used.has(number) ? number : 0 }
      if (item.number) used.add(item.number); else fresh.push(item)
      next.push(item)
    }
    let last = Math.max(0, ...used)
    for (const item of fresh) item.number = ++last
  }
  if (next.length === (objects.numbers?.length ?? 0) && next.every(item => saved.get(item.id) === item.number)) return objects
  const result = { ...objects }
  if (next.length) result.numbers = next; else delete result.numbers
  return result
}

const sameLists = (left: Numbered, right: Numbered | undefined) => left.images === right?.images && left.shapes === right?.shapes && left.strokes === right?.strokes
  && left.labels === right?.labels && left.quickNotes === right?.quickNotes && left.numbers === right?.numbers

/** The document with its new objects numbered; only looks at the surfaces whose lists differ from `previous`. */
export function numberDrawings(document: AngieDocument, previous?: AngieDocument): AngieDocument {
  const board = previous && sameLists(document.board, previous.board) ? document.board : withNumbers(document.board)
  const plan = !document.plan || previous && sameLists(document.plan, previous.plan) ? document.plan : withNumbers(document.plan)
  return board === document.board && plan === document.plan ? document : { ...document, board, ...(plan ? { plan } : {}) }
}
