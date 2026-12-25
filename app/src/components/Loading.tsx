/** Only the logo, breathing softly. Fills the screen, or the box around it with `inside`. */
export default function Loading({ inside = false }: { inside?: boolean }) {
  return <div className={inside ? 'loading inside' : 'loading'} role="status" aria-label="Memuat"><img src="/logo.svg" alt="" /></div>
}
