import type { DrawingLabel } from '@/domain/document/types'

/** Which surface a label is on: each one remembers its own style, as with the line's colour and width. */
export type LabelSurface = 'board' | 'plan'
const styleKeys = ['size', 'color', 'background', 'backgroundOpacity'] as const
type LabelStyle = Partial<Pick<DrawingLabel, typeof styleKeys[number]>>

// Style of the last label changed (Angie, 28-12): new ones start with it until the app is closed or reloaded; it is not saved.
const last: Record<LabelSurface, LabelStyle> = { board: {}, plan: {} }

export function lastLabelStyle(surface: LabelSurface): LabelStyle { return last[surface] }
/** Keeps the style of `label` when `patch` changed it (its text or its figure are not style). */
export function rememberLabelStyle(surface: LabelSurface, label: DrawingLabel, patch: Partial<DrawingLabel>) {
  if (!styleKeys.some(key => key in patch)) return
  last[surface] = Object.fromEntries(styleKeys.filter(key => label[key] !== undefined).map(key => [key, label[key]]))
}
