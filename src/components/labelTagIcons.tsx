import type { SVGProps } from 'react'

// Label icons drawn by Angie (public/assets/label_tag, 20 × 20): one tag for the six, each with its text. The files write the text in
// black; here it takes the colour of the tag, so it shows on the dark buttons. Impact comes with Windows; elsewhere the interface font.
function labelTag(name: string, text: string, tag: [x: number, y: number], at: [x: number, y: number]) {
  function LabelTag(props: SVGProps<SVGSVGElement>) {
    return <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <g transform={`matrix(.5871236 -.59356491 .59356491 .5871236 ${tag.join(' ')})`}>
        <path d="M12.746 2.044a2.14 2.14 0 0 0-1.513-.627H3.556a2.14 2.14 0 0 0-2.14 2.14v7.677a2.14 2.14 0 0 0 .627 1.513l9.316 9.316a2.597 2.597 0 0 0 3.66 0l7.043-7.042a2.597 2.597 0 0 0 0-3.661z" />
        <circle cx="3.306" cy="3.4" r="1.112" />
      </g>
      <text x={at[0]} y={at[1]} fill="currentColor" stroke="none" fontFamily="Impact, 'Roboto Condensed', sans-serif" fontSize="8" letterSpacing="1.74">{text}</text>
    </svg>
  }
  LabelTag.displayName = name
  return LabelTag
}

export const LabelTagText = labelTag('LabelTagText', 'TXT', [-2.15, 10.397], [4.155, 13.412])
export const LabelTagArea = labelTag('LabelTagArea', 'S²=', [-2.164, 10.397], [4.544, 13.497])
export const LabelTagPerimeter = labelTag('LabelTagPerimeter', 'P=', [-2.146, 10.376], [4.88, 13.461])
export const LabelTagLength = labelTag('LabelTagLength', 'L=', [-2.182, 10.688], [6.431, 13.162])
export const LabelTagSide = labelTag('LabelTagSide', 'l=', [-2.182, 9.621], [7.435, 13.162])
export const LabelTagAngle = labelTag('LabelTagAngle', '∠=', [-2.182, 9.621], [4.056, 12.916])
