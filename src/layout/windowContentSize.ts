import type { ModuleSizeMode } from './moduleRegistry'
import { moduleAutoHeightLimit, moduleBaseSize, MODULE_REGISTRY } from './moduleRegistry'
import type { ModuleId, Size } from './layoutTypes'

function contentHeightLimit(content: HTMLElement, limit: number): number {
  // The pin editor must include its preview; the list's automatic cap would crop it.
  return content.querySelector('.element-editor') ? Infinity : limit
}

function holdTimelineViewport(content: HTMLElement) {
  const viewport = content.querySelector<HTMLElement>('.timeline-entries:not([hidden])')
  const height = viewport?.offsetHeight ?? 0
  const previousHeight = content.style.getPropertyValue('--timeline-measure-height')
  // Expanding the live scrollport for measurement clamps scrollTop to zero.
  // Keep its box intact and count the full list separately instead.
  if (viewport && height > 0) {
    content.style.setProperty('--timeline-measure-height', `${height}px`)
  }
  // The list with its top line, and the padding of the viewport.
  const fullHeight = () => {
    const list = viewport!.firstElementChild as HTMLElement | null, style = getComputedStyle(viewport!)
    return (list ? list.scrollHeight + list.offsetHeight - list.clientHeight : 0) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
  }
  return {
    contentHeight: () => content.scrollHeight + (viewport && height > 0 ? fullHeight() - viewport.clientHeight : 0),
    restore: () => {
      if (previousHeight) content.style.setProperty('--timeline-measure-height', previousHeight)
      else content.style.removeProperty('--timeline-measure-height')
    },
  }
}

/** `atWidth`: measure the whole content at that width, without the opening size or the automatic cap. */
export function measureModuleBaseSize(frame: HTMLElement | null, id: ModuleId, atWidth?: number): Size {
  const size = atWidth === undefined ? moduleBaseSize(id) : { width: atWidth, height: 0 }
  if (!frame || MODULE_REGISTRY[id].baseHeight === 'fixed') return size
  const content = frame.querySelector<HTMLElement>('.module-content')
  const body = frame.querySelector<HTMLElement>('.module-scaled-content')
  const controls = frame.querySelector<HTMLElement>('.module-controls')
  if (!content || !body) return size
  const width = frame.style.width, height = frame.style.height
  const collapsed = frame.getAttribute('data-collapsed'), iconOnly = frame.getAttribute('data-icon-only')
  const measuring = body.getAttribute('data-measuring')
  const clock = body.querySelector<HTMLElement>('.clock-module'), clockSizing = clock?.getAttribute('data-sizing')
  const contentHidden = content.hidden, controlsHidden = controls?.hidden
  const scrolls = [frame, ...frame.querySelectorAll<HTMLElement>('*')]
    .filter(node => node.scrollTop || node.scrollLeft)
    .map(node => ({ node, top: node.scrollTop, left: node.scrollLeft }))
  const timeline = holdTimelineViewport(body)
  try {
    frame.style.width = size.width + 'px'; frame.style.height = 'auto'
    frame.setAttribute('data-collapsed', 'false'); frame.setAttribute('data-icon-only', 'false')
    content.hidden = false
    if (controls) controls.hidden = false
    body.setAttribute('data-measuring', 'true')
    // Opening size, not the minimum: the Calculadora opens with larger keys than it can shrink to.
    body.setAttribute('data-opening', '')
    clock?.setAttribute('data-sizing', 'true')
    const style = getComputedStyle(frame)
    const chrome = (frame.querySelector<HTMLElement>('.module-header')?.offsetHeight ?? 27)
      + (controls?.offsetHeight ?? 0) + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0)
    const limit = atWidth === undefined ? contentHeightLimit(body, moduleAutoHeightLimit(id)) : Infinity
    return { width: size.width, height: Math.min(limit, Math.max(size.height, Math.ceil(timeline.contentHeight() + chrome))) }
  } finally {
    frame.style.width = width; frame.style.height = height
    if (collapsed === null) frame.removeAttribute('data-collapsed'); else frame.setAttribute('data-collapsed', collapsed)
    if (iconOnly === null) frame.removeAttribute('data-icon-only'); else frame.setAttribute('data-icon-only', iconOnly)
    if (measuring === null) body.removeAttribute('data-measuring'); else body.setAttribute('data-measuring', measuring)
    body.removeAttribute('data-opening')
    if (clockSizing == null) clock?.removeAttribute('data-sizing'); else clock?.setAttribute('data-sizing', clockSizing)
    content.hidden = contentHidden
    if (controls) controls.hidden = controlsHidden ?? false
    timeline.restore()
    for (const { node, top, left } of scrolls) { node.scrollTop = top; node.scrollLeft = left }
  }
}

export function constrainWindowContentSize(frame: HTMLElement | null | undefined, size: Size, sizeMode: ModuleSizeMode = 'standard', minimumHeightLimit = Infinity): Size {
  if (!frame) return size
  let w = size.width
  const h = size.height
  const content = frame.querySelector<HTMLElement>('.module-scaled-content')
  if (!content) return size
  const heightLimit = contentHeightLimit(content, minimumHeightLimit)
  const measuring = content.getAttribute('data-measuring'), width = content.style.width
  const clock = content.querySelector<HTMLElement>('.clock-module'), clockSizing = clock?.getAttribute('data-sizing')
  const header = frame.querySelector<HTMLElement>('.module-header')
  const scrollbar = frame.querySelector<HTMLElement>('.module-content')
  const scrollbarWidth = scrollbar ? scrollbar.offsetWidth - scrollbar.clientWidth : 0
  const scrolls = [frame, ...frame.querySelectorAll<HTMLElement>('*')]
    .filter(node => node.scrollTop || node.scrollLeft)
    .map(node => ({ node, top: node.scrollTop, left: node.scrollLeft }))
  const timeline = holdTimelineViewport(content)
  try {
    clock?.setAttribute('data-sizing', 'true')
    content.setAttribute('data-measuring', 'minimum-width')
    let headerWidth = 0
    if (header) {
      const style = getComputedStyle(header)
      headerWidth = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
        + (parseFloat(style.columnGap) || 0) * Math.max(0, header.children.length - 1)
      for (const child of Array.from(header.children)) {
        if (!(child instanceof HTMLElement)) continue
        const childStyle = getComputedStyle(child)
        headerWidth += (child.tagName === 'H2' ? 0 : child.offsetWidth)
          + (parseFloat(childStyle.marginLeft) || 0) + (parseFloat(childStyle.marginRight) || 0)
      }
    }
    w = Math.max(w, Math.ceil(Math.max(content.scrollWidth + scrollbarWidth, headerWidth) + 2))
    content.setAttribute('data-measuring', 'true'); content.style.width = Math.max(0, w - 2 - scrollbarWidth) + 'px'
    const chrome = (header?.offsetHeight ?? 27)
      + (frame.querySelector<HTMLElement>('.module-controls')?.offsetHeight ?? 0) + 2
    let minimumHeight = timeline.contentHeight()
    // Forms and the calendar can scroll; their first control block defines the minimum viewport.
    const scrollContent = content.querySelector<HTMLElement>('[data-minimum-scroll-content]')
    const firstBlock = scrollContent?.firstElementChild
    if (scrollContent && firstBlock instanceof HTMLElement) {
      const style = getComputedStyle(scrollContent), blockStyle = getComputedStyle(firstBlock)
      const firstBlockHeight = firstBlock.offsetHeight
        + (parseFloat(blockStyle.marginTop) || 0) + (parseFloat(blockStyle.marginBottom) || 0)
        + (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
      minimumHeight += firstBlockHeight - scrollContent.offsetHeight
    }
    // Operativo's states are permanent content: its window always shows every card.
    if (!Number.isFinite(heightLimit) && (sizeMode === 'editable' || sizeMode === 'feed')) {
      const viewport = content.querySelector<HTMLElement>('.elements-list,.information-module,.timeline-entries,.notebook-list,.timer-list')
      const row = viewport?.querySelector<HTMLElement>('.element-row,.information-card,.timeline-entries li,.notebook-block,.timer-row')
      if (viewport && row && (!clock || viewport.matches('.timer-list'))) {
        const style = getComputedStyle(viewport), rowStyle = getComputedStyle(row)
        const firstRowHeight = row.offsetHeight + (parseFloat(rowStyle.marginTop) || 0) + (parseFloat(rowStyle.marginBottom) || 0)
          + (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
          + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0)
        const viewportHeight = viewport.classList.contains('timeline-entries')
          ? viewport.firstElementChild?.scrollHeight ?? viewport.offsetHeight : viewport.offsetHeight
        // Generated lists do not count: their windows shrink to the permanent chrome and scroll.
        const keptHeight = viewport.matches('.elements-list,.information-module,.timeline-entries,.timer-list')
          ? firstRowHeight - row.offsetHeight - (parseFloat(rowStyle.marginTop) || 0) - (parseFloat(rowStyle.marginBottom) || 0)
          : firstRowHeight
        minimumHeight -= Math.max(0, viewportHeight - keptHeight)
      }
      minimumHeight = Math.ceil(minimumHeight + chrome)
    } else minimumHeight = Math.ceil(minimumHeight + chrome)
    const height = Math.max(h, Math.min(heightLimit, minimumHeight))
    return { width: w, height }
  } finally {
    if (measuring === null) content.removeAttribute('data-measuring')
    else content.setAttribute('data-measuring', measuring)
    content.style.width = width
    if (clockSizing == null) clock?.removeAttribute('data-sizing')
    else clock?.setAttribute('data-sizing', clockSizing)
    timeline.restore()
    for (const { node, top, left } of scrolls) { node.scrollTop = top; node.scrollLeft = left }
  }
}

/**
 * `constrainWindowContentSize` for a whole resize. Measuring lays the window out several times, which at every step of the pointer
 * made it jerky (1-1). The narrowest width does not change meanwhile; the height only goes one way with the width, so two
 * measured widths that share it give the ones in between. Only the rest is measured.
 */
export function createContentSizeLimit(frame: HTMLElement | null | undefined, start: Size, widest: number, sizeMode: ModuleSizeMode) {
  const measure = (width: number) => constrainWindowContentSize(frame, { width, height: 0 }, sizeMode)
  const narrowest = measure(0)
  const known = [narrowest]
  function learn(width: number) {
    const size = { width, height: measure(width).height }, at = known.findIndex(other => other.width > width)
    known.splice(at < 0 ? known.length : at, 0, size)
    return size.height
  }
  if (start.width > narrowest.width) learn(start.width)
  if (widest > Math.max(start.width, narrowest.width)) learn(widest)
  return (size: Size): Size => {
    const width = Math.max(size.width, narrowest.width)
    const over = known.findIndex(other => other.width >= width), above = known[over], below = known[over - 1]
    const height = above && (above.width === width || above.height === below?.height) ? above.height : learn(width)
    return { width, height: Math.max(size.height, height) }
  }
}

export function measureModuleAutoSize(frame: HTMLElement, id?: ModuleId): Size {
  const minimum = id ? moduleBaseSize(id) : { width: 27, height: 30 }
  const sizeMode = id ? MODULE_REGISTRY[id].sizeMode : 'specific'
  return constrainWindowContentSize(frame, minimum, sizeMode, moduleAutoHeightLimit(id))
}

/**
 * Size at which a generated list, or content of a fixed height (data-content-fit), fits exactly at the given width, for the magnet resistance.
 * Width only applies to fixed-width cards; Registro rows follow the window width.
 */
export function measureModuleContentFit(frame: HTMLElement | null, id: ModuleId, width: number): Partial<Size> | null {
  const list = frame?.querySelector<HTMLElement>('.elements-list,.information-module,.timeline-entries:not([hidden]),.timer-list')
  if (!frame) return null
  if (!list) return frame.querySelector('[data-content-fit]') ? { height: measureModuleBaseSize(frame, id, width).height } : null
  const height = measureModuleBaseSize(frame, id, width).height
  const card = list.querySelector<HTMLElement>('.element-row,.information-card')
  const scroller = list.classList.contains('information-module') ? frame.querySelector<HTMLElement>('.module-content') : list
  if (!card || !scroller) return { height }
  const scrollerBox = scroller.getBoundingClientRect(), cardBox = card.getBoundingClientRect()
  // Client rectangles include the desktop zoom; layout sizes do not.
  const ratio = scroller.offsetWidth ? scrollerBox.width / scroller.offsetWidth : 1
  const style = getComputedStyle(list)
  const contentRight = (cardBox.right - scrollerBox.left) / ratio + scroller.scrollLeft + (parseFloat(style.paddingRight) || 0)
  return { width: Math.ceil(frame.offsetWidth - scroller.clientWidth + contentRight), height }
}
