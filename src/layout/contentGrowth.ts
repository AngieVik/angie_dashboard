import type { Size } from './layoutTypes'

/** What a window has grown by itself, and the size that left it with. */
export interface ContentGrowth { by: Size; at: Size }
/** A window with its opening size: all of it came from its content. */
export const NATURAL_GROWTH: Size = { width: 1e5, height: 1e5 }

/**
 * The window follows its content: it grows with it, and when it goes, it only loses what it had grown by itself (chosen by Angie, 1-1).
 * A side with another size than the one left here was set by hand, and it is kept.
 */
export function followContent(size: Size, growth: ContentGrowth | null, change: Size): ContentGrowth {
  const side = (key: keyof Size) => {
    const grown = growth && Math.abs(growth.at[key] - size[key]) <= 1 ? growth.by[key] : 0
    const moved = Math.max(change[key], -grown)
    return { at: size[key] + moved, by: grown + moved }
  }
  const width = side('width'), height = side('height')
  return { at: { width: width.at, height: height.at }, by: { width: width.by, height: height.by } }
}
