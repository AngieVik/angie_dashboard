import { memo, type ReactNode } from 'react'

/** The side column stays as it was while `hold`: moving the canvas does not change it, and redoing the list of Grupos on every
 *  frame was what slowed the Pizarra most (measured 25-12). It catches up as soon as the movement ends. */
export const HeldPanel = memo(function HeldPanel({ children }: { hold: boolean; children: ReactNode }) { return children },
  (_, next) => next.hold)
