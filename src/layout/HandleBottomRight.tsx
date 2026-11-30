import { createLucideIcon } from 'lucide-react'
import type { LucideProps } from 'lucide-react'

// Based on Lucide handle-bottom-right (ISC), not exported by the installed version.
// https://github.com/lucide-icons/lucide/blob/main/icons/handle-bottom-right.svg
const ResizeHandleIcon = createLucideIcon('HandleBottomRight', [
  // Drawn up to the corner of the box, so the handle sits flush with the window corner.
  ['path', { d: 'M23 7 7 23', key: 'diagonal' }],
  ['path', { d: 'm23 15-8 8', key: 'corner' }],
])

export function HandleBottomRight(props: LucideProps) {
  return <ResizeHandleIcon {...props} />
}
