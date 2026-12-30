import { useLayoutEffect, useRef } from 'react'

/** Fits the fields to their text all at once: writing, reading and writing again, so many of them take a single pass of the page's layout. */
function fit(nodes: readonly HTMLTextAreaElement[]) {
  for (const node of nodes) node.style.height = 'auto'
  const heights = nodes.map(node => {
    const style = getComputedStyle(node)
    return node.scrollHeight + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0)
  })
  nodes.forEach((node, index) => { node.style.height = `${heights[index]}px` })
}

// The fields on screen and the width each one was fitted to. One observer for all: a window that changes size reports every field together.
const widths = new Map<HTMLTextAreaElement, number | undefined>()
const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(entries => {
  const changed: HTMLTextAreaElement[] = []
  for (const { target, contentRect: { width } } of entries) {
    const node = target as HTMLTextAreaElement
    // Height changes must not feed back into another resize.
    if (widths.has(node) && widths.get(node) !== width) { widths.set(node, width); changed.push(node) }
  }
  fit(changed)
})
const fitAll = () => fit([...widths.keys()])

function watch(node: HTMLTextAreaElement) {
  if (!widths.size) document.fonts?.addEventListener('loadingdone', fitAll)
  widths.set(node, undefined)
  observer?.observe(node)
  return () => {
    widths.delete(node); observer?.unobserve(node)
    if (!widths.size) document.fonts?.removeEventListener('loadingdone', fitAll)
  }
}

export function useAutoGrowingTextarea(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { if (ref.current) fit([ref.current]) }, [value])
  useLayoutEffect(() => ref.current ? watch(ref.current) : undefined, [])
  return ref
}
