import { useEffect, useState } from 'react'

export type Appearance = 'light' | 'dark' | 'system'
const key = 'stampin-business-appearance'
const systemDark = matchMedia('(prefers-color-scheme: dark)')

export function useAppearance() {
  const [mode, setMode] = useState<Appearance>(() => {
    const saved = localStorage.getItem(key)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  })
  useEffect(() => {
    localStorage.setItem(key, mode)
    const apply = () => { document.documentElement.dataset.theme = mode === 'dark' || (mode === 'system' && systemDark.matches) ? 'dark' : 'light' }
    apply()
    systemDark.addEventListener('change', apply)
    return () => systemDark.removeEventListener('change', apply)
  }, [mode])
  return [mode, setMode] as const
}
