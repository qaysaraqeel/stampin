import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import { useAppearance, type Appearance } from '../lib/appearance'
import { operatorKey } from '../lib/dashboard'
import { supabase } from '../lib/supabase'
import '../pages/dashboard/dashboard.css'
import { Dialog } from './Dialog'
import Icon, { type IconName } from './Icon'

const looks: [Appearance, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'System — ikuti perangkat']]
export type MenuItem = { to: string; label: string; icon: IconName }

function Item({ to, label, icon }: MenuItem) {
  return (
    <NavLink to={to} className={({ isActive }) => isActive ? 'nav-item selected' : 'nav-item'} style={{ textDecoration: 'none' }} aria-label={label} title={label}>
      <Icon name={icon} /><span>{label}</span>
    </NavLink>
  )
}

/** The sidebar around every signed-in page, for a business and for the Super Admin. */
export default function Frame({ label, groups, settings, children }: { label: string; groups: { heading?: string; items: MenuItem[] }[]; settings?: MenuItem; children: ReactNode }) {
  const [look, setLook] = useAppearance()
  const [leaving, setLeaving] = useState(false)
  return (
    <div className="layout collapsed" id="dashboard-layout">
      <aside className="sidebar">
        <div className="brand"><img src="/logo.svg" alt="" /><span>stampin</span></div>
        <nav className="nav" aria-label={label}>{groups.map(({ heading, items }, i) => (
          <div key={i} className="nav-group">{heading && <div className="nav-heading">{heading}</div>}{items.map(item => <Item key={item.to} {...item} />)}</div>
        ))}</nav>
        <div className="side-bottom">
          <div className="appearance-switch" role="group" aria-label="Tampilan dashboard">
            {looks.map(([mode, name]) => (
              <button key={mode} type="button" aria-label={name} title={name} aria-pressed={look === mode} onClick={() => setLook(mode)}><Icon name={mode} /></button>
            ))}
          </div>
          {settings && <Item {...settings} />}
          <button className="nav-item logout-button" aria-label="Log out" title="Log out" onClick={() => setLeaving(true)}><Icon name="logout" size={19} /><span>Log out</span></button>
        </div>
      </aside>
      <div className="workarea">{children}</div>
      {leaving && (
        <Dialog title="Keluar dari akun?" onClose={() => setLeaving(false)}>
          <p className="modal-note">Data kamu tetap tersimpan. Kamu bisa masuk lagi kapan saja.</p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setLeaving(false)}>Batal</button>
            <button className="btn primary" onClick={() => void leave()}>Log out</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

export async function leave() {
  sessionStorage.removeItem(operatorKey)
  await supabase.auth.signOut({ scope: 'local' })
  location.assign('/masuk') // a fresh page: nothing of this business, such as an unsaved draft, stays for the next account
}
