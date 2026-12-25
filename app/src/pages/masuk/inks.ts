/** The landing page's card colours (INKS there), darkest first, then its accent for text on white. */
export const inks = {
  aurora: ['#2b369a', '#8450bd', '#d27cae', '#f2a35c', '#6b45a8'],
  forest: ['#123a31', '#3c7454', '#7fa572', '#d3d99f', '#2f6247'],
  berry: ['#5e2253', '#a63f7c', '#da6f8b', '#f5a57f', '#963668'],
  ocean: ['#1f2f96', '#2174bb', '#3db1d6', '#a3e9ef', '#1c5f9e'],
  amber: ['#743520', '#b3642c', '#df9a50', '#f6d3a1', '#8f4d20'],
  graphite: ['#15161b', '#434853', '#7d828d', '#c0c3ca', '#434853'],
}
export type Ink = keyof typeof inks

/** The landing page's swatches: name on screen and gradient. */
export const swatches: [Ink, string, string][] = [
  ['aurora', 'Aurora', '#344db0,#bf75b4,#efab68'],
  ['forest', 'Forest', '#193d32,#54845d,#d0ce9a'],
  ['berry', 'Berry', '#63204b,#b35c80,#e7abbc'],
  ['ocean', 'Ocean', '#17366a,#227db0,#77d0dd'],
  ['amber', 'Amber', '#713a32,#b16a31,#e9b263'],
  ['graphite', 'Graphite', '#161820,#4c505a,#a7a9b2'],
]

// The landing page reads and writes the same key, so both pages show the same colour.
const key = 'stampin-ink'
/** The colour last picked here or on the landing page, or the default purple. */
export function savedInk(): Ink {
  let saved: string | null = null
  try { saved = localStorage.getItem(key) } catch { /* storage is blocked: use the default */ }
  return saved !== null && Object.hasOwn(inks, saved) ? saved as Ink : 'aurora'
}
export function saveInk(ink: Ink) {
  try { localStorage.setItem(key, ink) } catch { /* storage is blocked: the choice lasts until the page closes */ }
}
