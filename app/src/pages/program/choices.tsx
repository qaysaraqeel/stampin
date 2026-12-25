/** The choices the Loyalty Program form offers; private rules in the database accept the same values. */
export const themes = [
  { value: 'aurora', label: 'Aurora', sample: 'linear-gradient(125deg,#3449ba,#ad70ae,#e9a06b,#efcd84)' },
  { value: 'forest', label: 'Forest', sample: 'linear-gradient(125deg,#17382e,#527b56,#b6b57e)' },
  { value: 'berry', label: 'Berry', sample: 'linear-gradient(125deg,#561d49,#bc597a,#e1a5b9)' },
  { value: 'ocean', label: 'Ocean', sample: 'linear-gradient(125deg,#102858,#175789,#6ed1ed)' },
  { value: 'amber', label: 'Amber', sample: 'linear-gradient(125deg,#713a32,#b16a31,#e7b076)' },
  { value: 'graphite', label: 'Graphite', sample: 'linear-gradient(125deg,#12131a,#44474d,#777c86)' },
]
export const finishes = ['matte', 'pearl', 'prism', 'chrome']
export const goals = [5, 6, 8, 10, 12, 15, 20]

export const stampIcons = [
  { value: 'stampin', label: 'Stampin', art: <img src="/logo.svg" alt="" /> },
  { value: 'coffee', label: 'Kopi', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h14v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM18 9h2a3 3 0 0 1 0 6h-2M3 22h17M8 3l1 2m4-3 1 2"/></svg> },
  { value: 'burger', label: 'Burger', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10a9 9 0 0 1 18 0H3Zm-1 4h20M3 18h18v1a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM8 6h.1M12 5h.1M16 6h.1"/></svg> },
  { value: 'pizza', label: 'Pizza', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22 3 6a16 16 0 0 1 18 0L12 22ZM5 9a13 13 0 0 1 14 0"/><circle cx="12" cy="12" r="1.2"/><circle cx="15.8" cy="8" r=".8"/><circle cx="9" cy="8" r=".8"/></svg> },
  { value: 'boba', label: 'Boba', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3h13l-4 6M5 8h14l-2 14H7L5 8Zm-1 0h16M15 3l-3 12"/><circle cx="10" cy="18" r=".8"/><circle cx="14" cy="19" r=".8"/></svg> },
  { value: 'donut', label: 'Donat', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="3"/><path d="m6 8 1 1m7-4-.5 1.5m5 5-1.5.5m-3 6-1-1m-5 0 .5-1.5"/></svg> },
  { value: 'croissant', label: 'Pastry', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12c1-5 5-8 9-8s8 3 9 8l1 5c-3 3-6 1-8-2l-2-4-2 4c-2 3-5 5-8 2zM6 7l4 8m8-8-4 8M9 5l3 6 3-6"/></svg> },
  { value: 'ice-cream', label: 'Es krim', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12a7 7 0 0 1 14 0M4 12h16v2H4zM7 14l5 9 5-9M10 18h4"/></svg> },
  { value: 'utensils', label: 'Alat makan', art: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M4 3v7m4-7v7M2 3v5a4 4 0 0 0 8 0V3M6 12v10M20 3c-4 2-5 6-5 10h5m0-10v19"/></svg> },
]
