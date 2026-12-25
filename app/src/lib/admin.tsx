import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import Loading from '../components/Loading'
import { supabase } from './supabase'
import type { Choice } from './plan'

/** Numbers only: the database never sends names or phone numbers of customers here. */
export type Shop = {
  id: number; name: string; category: string; plan: Choice['plan']; member_limit: number; status: 'active' | 'suspended'; sample: boolean
  created_at: string; plan_renews: string; owner: string | null; email: string | null; members: number; stamps: number; last_active: string | null
}
export type Payment = Choice & { id: number; business_id: number; amount: number; method: 'qris' | 'transfer'; created_at: string }
export type Log = { id: number; action: string; business: string | null; created_at: string }
type AdminData = { signup_open: boolean; max_businesses: number; businesses: Shop[]; payments: Payment[]; log: Log[] }
type Admin = AdminData & {
  /** Does something as Super Admin, then reloads. Throws an Error with a message to show. */
  act: (action: 'suspend' | 'activate' | 'plan' | 'delete' | 'signup' | 'samples', p?: Record<string, unknown>) => Promise<void>
  toast: (message: string) => void
}
/** Cumi Hitam Pak Kris, which the database protects. */
export const isDemo = (shop: Shop) => shop.id === 1
export const planOf = (shop: Shop): Choice => ({ plan: shop.plan, members: shop.member_limit })

const Context = createContext<Admin | null>(null)
export function useAdmin() {
  const value = useContext(Context)
  if (!value) throw new Error('useAdmin dipakai di luar AdminProvider')
  return value
}

export function AdminProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AdminData>(), [failed, setFailed] = useState(false), [refused, setRefused] = useState(false), [message, setMessage] = useState<{ text: string }>()
  const load = useCallback(async () => {
    const result = await supabase.rpc('admin_load')
    setRefused(result.error?.code === 'P0001') // the database says this account is not a Super Admin
    setFailed(Boolean(result.error))
    if (!result.error) setData(result.data as AdminData)
  }, [])
  useEffect(() => {
    void load()
    const onVisible = () => { if (!document.hidden) void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), 3000)
    return () => clearTimeout(timer)
  }, [message])

  const value = useMemo<Admin | null>(() => data ? {
    ...data, toast: text => setMessage({ text }),
    async act(action, p = {}) {
      const { error } = await supabase.rpc('admin_do', { p_action: action, p })
      await load()
      if (error) throw new Error(error.code === 'P0001' ? error.message : 'Belum pasti tersimpan. Periksa koneksi dan datanya sebelum mencoba lagi.')
    },
  } : null, [data, load])

  if (refused) return <Navigate to="/dashboard" replace />
  if (!value && !failed) return <Loading />
  if (!value) return (
    <div className="logged-out" role="status"><div>
      <p>Data belum bisa dimuat. Periksa koneksi internet.</p>
      <button className="btn primary" onClick={() => void load()}>Coba lagi</button>
    </div></div>
  )
  return (
    <Context value={value}>
      {children}
      <div className="toast" role="status" hidden={!message && !failed}>{message?.text || 'Data terbaru belum bisa dimuat. Yang tampil adalah data terakhir.'}</div>
    </Context>
  )
}
