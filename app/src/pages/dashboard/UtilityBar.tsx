import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Dialog, FormDialog } from '../../components/Dialog'
import Icon from '../../components/Icon'
import { canOpen } from '../../lib/access'
import { useDashboard } from '../../lib/dashboard'
import { ago, initial } from '../../lib/format'
import { activityLabel } from '../../lib/members'

const commands: { label: string; type: 'Menu' | 'Aksi'; to: string; state?: object }[] = [
  { label: 'Overview', type: 'Menu', to: 'overview' }, { label: 'Members', type: 'Menu', to: 'members' }, { label: 'Loyalty Program', type: 'Menu', to: 'program' },
  { label: 'Activity', type: 'Menu', to: 'activity' }, { label: 'Analytics', type: 'Menu', to: 'analytics' }, { label: 'Campaigns', type: 'Menu', to: 'campaigns' },
  { label: 'Settings', type: 'Menu', to: 'settings' },
  { label: 'Tambah member', type: 'Aksi', to: 'members', state: { open: 'add' } }, { label: 'Scan kartu', type: 'Aksi', to: 'members', state: { open: 'scan' } },
]
const readKey = 'stampin-notifications-read'

/** Search, notifications and profile, at the top right of every page. */
export default function UtilityBar() {
  const { business, operator, staff, activities, act, switchOperator } = useDashboard(), navigate = useNavigate()
  const [open, setOpen] = useState<'search' | 'notifications' | 'profile' | 'reset' | null>(null)
  const [read, setRead] = useState(() => localStorage.getItem(readKey))
  const newest = String(activities[0]?.id ?? ''), unread = newest !== '' && read !== newest
  const role = operator.role === 'owner' ? 'Business owner' : 'Kasir · Demo', close = () => setOpen(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || document.querySelector('dialog[open]')) return
      event.preventDefault()
      setOpen('search')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="utility-bar" role="group" aria-label="Menu akun">
      <button className="utility-button" aria-label="Cari menu" title="Cari menu (⌘/Ctrl + K)" onClick={() => setOpen('search')}><Icon name="search" size={19} /></button>
      <button className="utility-button notification-button" aria-label={unread ? 'Notifikasi, ada yang baru' : 'Notifikasi'} title="Notifikasi" onClick={() => setOpen('notifications')}>
        <Icon name="bell" size={19} />{unread && <span id="notification-dot" aria-hidden="true" />}</button>
      <button className="utility-profile" aria-label={`Profil ${operator.name}`} title={`Profil ${operator.name}`} onClick={() => setOpen('profile')}>
        <span className="utility-avatar">{initial(operator.name)}</span>
        <span className="utility-profile-name"><strong>{operator.name}</strong><small>{role}</small></span>
        <Icon name="down" size={13} />
      </button>
      {open === 'search' && <Search onClose={close} />}
      {open === 'notifications' && (
        <Dialog className="notifications-dialog" title="Notifikasi" onClose={close}>
          <div className="notification-head"><button className="text-btn" hidden={!activities.length} disabled={!unread} onClick={() => { localStorage.setItem(readKey, newest); setRead(newest) }}>{unread ? 'Tandai semua dibaca' : 'Semua sudah dibaca'}</button></div>
          {!activities.length && <p className="modal-note">Belum ada notifikasi. Aktivitas member akan muncul di sini.</p>}
          {activities.slice(0, 5).map(a => (
            <div key={a.id} className="notification-row"><span className="member-avatar">{initial(a.name)}</span>
              <div><strong>{a.name} · {activityLabel(a)}</strong><p>{a.detail}</p></div><time dateTime={a.created_at}>{ago(a.created_at)}</time></div>
          ))}
        </Dialog>
      )}
      {open === 'profile' && (
        <Dialog title="Profil akun" onClose={close}>
          <div className="drawer-profile"><span className="member-avatar">{initial(operator.name)}</span>
            <div><h3>{operator.name}</h3><p>{operator.email}</p><small>{role}</small></div></div>
          <div className="modal-actions">{operator.role === 'owner' ? <>
            {business.id === 1 && <button type="button" className="btn" onClick={() => setOpen('reset')}>Reset data demo</button>}
            <button type="button" className="btn primary" onClick={() => { close(); void navigate('/dashboard/settings', { state: { tab: 'account' } }) }}>Pengaturan akun</button>
          </> : <button type="button" className="btn primary" onClick={() => { close(); switchOperator(staff.find(person => person.role === 'owner')!) }}>Kembali ke owner</button>}</div>
        </Dialog>
      )}
      {open === 'reset' && (
        <FormDialog title="Reset data demo?" submit="Reset sekarang" danger onClose={close} onSubmit={async () => {
          await act('reset_demo')
          localStorage.removeItem(readKey) // activity numbers start over
          location.assign('/dashboard/overview') // a fresh page also drops unsaved drafts
        }}>
          <p className="modal-note">Semua perubahan di akun demo ini akan dihapus, termasuk member, stamp, dan campaign yang ditambahkan orang lain. Data kembali ke contoh awal dan tidak bisa dibatalkan.</p>
        </FormDialog>
      )}
    </div>
  )
}

function Search({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate(), { operator } = useDashboard()
  const [query, setQuery] = useState('')
  const results = commands.filter(command => canOpen(operator, command.to) && command.label.toLowerCase().includes(query.trim().toLowerCase()))
  function run(command: typeof commands[number]) {
    onClose()
    void navigate(`/dashboard/${command.to}`, { state: command.state })
  }
  return (
    <Dialog bare className="command-dialog" title="Cari menu" onClose={onClose}>
      <form className="command-head" onSubmit={e => { e.preventDefault(); if (results[0]) run(results[0]) }}>
        <Icon name="search" size={17} />
        <input type="search" placeholder="Cari menu atau aksi…" autoComplete="off" aria-label="Cari menu atau aksi" autoFocus value={query} onChange={e => setQuery(e.target.value)} />
        <button className="command-close" type="button" aria-label="Tutup pencarian" onClick={onClose}><Icon name="close" size={17} /></button>
      </form>
      <div className="command-results">{results.map(command => <button key={command.label} type="button" className="command-item" onClick={() => run(command)}><span>{command.label}</span><small>{command.type}</small></button>)}</div>
      {!results.length && <p className="command-empty">Tidak ada menu yang cocok.</p>}
    </Dialog>
  )
}
