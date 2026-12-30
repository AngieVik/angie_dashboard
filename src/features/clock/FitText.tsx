/**
 * The first of the texts, from longest to shortest, that fits in the width there is (CSS only: .clock-fit).
 * They are piled up: each one covers the next while it fits, and wraps out of its line when it does not.
 */
export function FitText({ texts }: { texts: readonly string[] }) {
  return <span className="clock-fit" aria-hidden="true">{[...texts].reverse().map(text => <span key={text}><span>{text}</span></span>)}</span>
}
