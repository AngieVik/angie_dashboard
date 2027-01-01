type Wheel = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'altKey' | 'ctrlKey' | 'shiftKey'>

/** Size change of a wheel event: one notch (100 px) is a tenth more or less (Angie, 26-12: it jumped 22 %). `page`: height of what scrolls. */
export function wheelFactor(event: Wheel, page = 400): number {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? page : 1
  // With Shift some browsers give the wheel as horizontal.
  return 1.1 ** (-(event.deltaY || event.deltaX) * unit / 100)
}

/** Cuaderno and Informes: Shift + wheel changes the size. Alone it scrolls, with Alt it is the desktop's and with Ctrl the browser's. */
export function sizesWithWheel(event: Wheel): boolean {
  return event.shiftKey && !event.altKey && !event.ctrlKey
}
