const paths = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  members: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m1.5 3a5 5 0 0 1 3.5 4.5V20" /></>,
  program: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18M7 15h4" /></>,
  activity: <path d="M3 12a9 9 0 1 1 2.5 6.2M3 5v7h7m2-5v5l3 2" />,
  analytics: <path d="M3 3v18h18M7 16l4-5 4 2 5-7" />,
  campaigns: <path d="m3 11 17-6v12L3 13zM7 14l2 6h3l-2-5M20 9l2-1m-2 5 2 1" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m10 3-.6 2.4-2 .9-2.1-1.2L3 8.9l1.8 1.7v2.8L3 15.1l2.3 3.8 2.1-1.2 2 .9L10 21h4l.6-2.4 2-.9 2.1 1.2 2.3-3.8-1.8-1.7v-2.8L21 8.9l-2.3-3.8-2.1 1.2-2-.9L14 3z" /></>,
  logout: <path d="M10 17l5-5-5-5m5 5H3m9-8h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />,
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
  dark: <path d="M20.9 13.2A9 9 0 1 1 10.8 3.1a7 7 0 0 0 10.1 10.1Z" />,
  system: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></>,
  add: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2m4-12v8m-4-4h8" /></>,
  scan: <path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M4 12h16" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  cardDone: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m8 12 3 3 5-6" /></>,
  shop: <path d="M3 10h18l-2-6H5zM5 10v10h14V10M9 20v-6h6v6" />,
  shield: <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11zM9 12l2 2 4-4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  sparkle: <path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3zM20 2v4m-2-2h4" />,
  whatsapp: <><path d="M20 11a8 8 0 0 1-8 8 9 9 0 0 1-4-.8L3 20l1.6-5A8 8 0 1 1 20 11z" /><path d="M9 8c0 4 3 6 6 6" /></>,
  telegram: <path d="M21 4 3 11l6 2.5L18 7l-7 8v5l3-3.5 4 2.5z" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />,
  memberActive: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-6 2 2 4-4" /></>,
  stamp: <path d="M8 14v-3l1-2V6a3 3 0 0 1 6 0v3l1 2v3M5 14h14v4H5zm1 7h12" />,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v9h14v-9M12 8v13m0-13C6 8 5 2.5 9 3c2 .2 3 5 3 5s1-4.8 3-5c4-.5 3 5-3 5z" /></>,
  pencil: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  up: <path d="M12 20V5m-6 6 6-6 6 6" />,
  star: <path d="M12 3l2.5 5.5L20.5 9l-4.5 4 1.2 6-5.2-3-5.2 3 1.2-6L3.5 9l6-.5z" />,
  down: <path d="m6 9 6 6 6-6" />,
  left: <path d="m15 18-6-6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /><path d="M4 4l16 16" /></>,
}
export type IconName = keyof typeof paths

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
  )
}
