import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { joinMembers } from './members'
import Loading from '../components/Loading'
import { supabase } from './supabase'
import type { DashboardData, Member, Staff } from './types'

type Dashboard = Omit<DashboardData, 'members' | 'cards'> & {
  members: Member[]
  /** Who is working now: the owner, or a cashier in Mode kasir. */
  operator: Staff
  switchOperator: (person: Staff) => void
  /** Runs a database function as the current operator, then reloads. Throws an Error with a message to show. */
  act: <T>(name: string, args?: Record<string, unknown>) => Promise<T>
  /** Loads the newest data and returns its members, or null when loading failed. */
  reload: () => Promise<Member[] | null>
  toast: (message: string) => void
}
/** Kept for this browser tab, so refreshing does not leave Mode kasir. */
export const operatorKey = 'stampin-operator'
const Context = createContext<Dashboard | null>(null)
export function useDashboard() {
  const value = useContext(Context)
  if (!value) throw new Error('useDashboard dipakai di luar DashboardProvider')
  return value
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DashboardData>()
  const [without, setWithout] = useState<'admin' | 'suspended' | 'unpaid'>() // why this account has no business to show
  const [failed, setFailed] = useState(false)
  const [message, setMessage] = useState<{ text: string }>() // an object, so the same text twice restarts the timer
  const [operatorId, setOperatorId] = useState(() => Number(sessionStorage.getItem(operatorKey)))
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const turn = ++latest.current
    const result = await supabase.rpc('load_dashboard')
    const account = result.error || result.data.business ? undefined : await supabase.rpc('signup_state')
    if (turn === latest.current) { // Otherwise a newer request is already running.
      setFailed(Boolean(result.error || account?.error))
      if (!result.error && result.data.business) setData({ proposals: [], ...result.data } as DashboardData) // a database without migration 0013 has no proposals yet
      if (!result.error && !account?.error) setWithout(!account ? undefined : account.data.admin ? 'admin' : account.data.suspended ? 'suspended' : 'unpaid')
    }
    return result.error || !result.data.business ? null : joinMembers(result.data as DashboardData)
  }, [])

  useEffect(() => {
    void reload()
    const onVisible = () => { if (!document.hidden) void reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), 3000)
    return () => clearTimeout(timer)
  }, [message])

  const theme = data?.program.theme
  useEffect(() => { if (theme) document.documentElement.dataset.card = theme }, [theme])

  const value = useMemo<Dashboard | null>(() => {
    if (!data) return null
    const operator = data.staff.find(person => person.id === operatorId && person.status === 'active') ?? data.staff.find(person => person.role === 'owner')!
    return {
      ...data, members: joinMembers(data), operator, reload, toast: text => setMessage({ text }),
      switchOperator(person) {
        sessionStorage.setItem(operatorKey, String(person.id))
        setOperatorId(person.id)
        setMessage({ text: person.role === 'cashier' ? `Mode kasir aktif sebagai ${person.name}. Buka profil untuk kembali ke owner.` : 'Kembali ke owner.' })
      },
      async act<T>(name: string, args: Record<string, unknown> = {}) {
        const result = await supabase.rpc(name, { p_operator: operator.id, ...args })
        if (result.error) {
          void reload() // Another device may have changed the data, or the answer got lost after it was saved.
          // P0001 is raised by private.fail, so its text is written for people.
          throw new Error(result.error.code === 'P0001' ? result.error.message : 'Belum pasti tersimpan. Periksa koneksi dan datanya sebelum mencoba lagi.')
        }
        await reload()
        return result.data as T
      },
    }
  }, [data, reload, operatorId])

  if (without === 'admin') return <Navigate to="/admin" replace />
  if (without === 'unpaid') return <Navigate to="/daftar" replace />
  if (without === 'suspended') return (
    <div className="logged-out" role="status"><div>
      <p>Bisnismu sedang ditangguhkan oleh Stampin. Kartu pelangganmu tetap bisa dibuka.</p>
      <button className="btn primary" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Keluar</button>
    </div></div>
  )
  if (!value && !failed) return <Loading />
  if (!value) return (
    <div className="logged-out" role="status"><div>
      <p>Data belum bisa dimuat. Periksa koneksi internet.</p>
      <button className="btn primary" onClick={() => void reload()}>Coba lagi</button>
    </div></div>
  )
  return (
    <Context value={value}>
      {children}
      <div className="toast" role="status" hidden={!message && !failed}>{message?.text || 'Data terbaru belum bisa dimuat. Yang tampil adalah data terakhir.'}</div>
    </Context>
  )
}
