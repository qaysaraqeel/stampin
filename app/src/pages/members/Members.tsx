import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Icon from '../../components/Icon'
import Pagination from '../../components/Pagination'
import ScanDialog from '../../components/ScanDialog'
import { useDashboard } from '../../lib/dashboard'
import { number, phone } from '../../lib/format'
import MemberAvatar from '../../components/MemberAvatar'
import { filterMembers, noFilter, readyRewards, type MemberFilter } from '../../lib/members'
import type { Member } from '../../lib/types'
import UtilityBar from '../dashboard/UtilityBar'
import MemberDrawer from './MemberDrawer'
import { MemberQr } from './MemberPortal'
import { AddMember, DeleteMembers } from './MemberDialogs'

const pageSize = 20

export function Verified({ member }: { member: Member }) {
  return <div className={member.verified ? 'member-verified' : 'member-verified pending'}><i />{member.verified ? 'Terverifikasi' : 'Belum verifikasi'}</div>
}

export default function Members() {
  const { business, members, levels, program, operator, toast } = useDashboard()
  const [filter, setFilter] = useState(noFilter)
  const [wantedPage, setPage] = useState(1)
  // null when not selecting. The selection survives paging, but a new filter clears it so no hidden member stays selected.
  const [selected, setSelected] = useState<ReadonlySet<number> | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [addedId, setAddedId] = useState<number | null>(null)
  const [scanning, setScanning] = useState(false)
  const [deleting, setDeleting] = useState<Member[]>([])
  const pageBox = useRef<HTMLInputElement>(null)

  const list = filterMembers(members, filter)
  const pages = Math.max(1, Math.ceil(list.length / pageSize)), page = Math.min(wantedPage, pages)
  const start = (page - 1) * pageSize, visible = list.slice(start, start + pageSize)
  const chosen = members.filter(member => selected?.has(member.id))
  const checkedHere = visible.filter(member => selected?.has(member.id)).length
  const opened = members.find(member => member.id === openId)
  const added = members.find(member => member.id === addedId)
  const isOwner = operator.role === 'owner'

  useEffect(() => { if (pageBox.current) pageBox.current.indeterminate = checkedHere > 0 && checkedHere < visible.length })

  function change(next: Partial<MemberFilter>) {
    setFilter({ ...filter, ...next })
    setPage(1)
    if (selected) setSelected(new Set())
  }
  function select(ids: number[], on: boolean) {
    const next = new Set(selected)
    for (const id of ids) if (on) next.add(id); else next.delete(id)
    setSelected(next)
  }
  function add() {
    if (program.status === 'paused') toast('Program sedang dijeda. Aktifkan kembali untuk mendaftarkan member.')
    else setAdding(true)
  }

  // Other pages open this one with a wish: a dialog from the search menu, or the reward filter from Overview.
  const wish = useLocation().state as { open?: 'add' | 'scan'; reward?: 'ready' } | null, navigate = useNavigate()
  useEffect(() => {
    if (!wish) return
    if (wish.open === 'scan') setScanning(true)
    if (wish.open === 'add') add()
    if (wish.reward) { setFilter({ ...noFilter, reward: wish.reward }); setPage(1); setSelected(null) }
    void navigate('.', { replace: true, state: null }) // so that reloading the page does not repeat it
  }, [wish])

  return (
    <main className="main" id="members-page">
      <div className="hero member-hero" id="members-hero">
        <div><h1>Members</h1><p>Kelola pelanggan dan kartu loyalitas {business.name}.</p></div>
        <div className="actions">
          <button className="btn" onClick={() => setScanning(true)}><Icon name="scan" size={18} /> Scan kartu</button>
          <button className="btn primary" onClick={add}><Icon name="add" size={16} /> Tambah member</button>
        </div>
        <UtilityBar />
      </div>
      <section className="panel members-panel">
        <div className="members-toolbar">
          <h2>Daftar member <span className="member-count">{number(members.length)}</span></h2>
          <div className="member-filters">
            <label className="member-search"><Icon name="search" size={16} />
              <input type="search" id="members-search" placeholder="Cari nama atau WhatsApp" aria-label="Cari member" value={filter.query} onChange={e => change({ query: e.target.value })} />
            </label>
            <select className="select" id="members-reward" aria-label="Filter reward" value={filter.reward} onChange={e => change({ reward: e.target.value as MemberFilter['reward'] })}>
              <option value="all">Semua reward</option><option value="ready">Siap ditukar</option><option value="none">Belum tersedia</option>
            </select>
            <select className="select" id="members-verified" aria-label="Filter verifikasi" value={filter.verified} onChange={e => change({ verified: e.target.value as MemberFilter['verified'] })}>
              <option value="all">Semua status</option><option value="yes">Terverifikasi</option><option value="no">Belum verifikasi</option>
            </select>
            <select className="select" id="members-level" aria-label="Filter level" value={filter.level} onChange={e => change({ level: e.target.value })}>
              <option value="all">Semua level</option>
              {levels.map(level => <option key={level.id} value={level.id}>Level {level.no} · {level.name}</option>)}
            </select>
            {isOwner && !selected && <button type="button" className="btn" id="members-select" onClick={() => setSelected(new Set())}>Pilih</button>}
          </div>
        </div>
        {selected && (
          <div className="select-bar" id="members-select-bar" role="group" aria-label="Aksi member terpilih">
            <label><input ref={pageBox} type="checkbox" autoFocus checked={visible.length > 0 && checkedHere === visible.length}
              onChange={e => select(visible.map(member => member.id), e.target.checked)} /> Pilih semua di halaman ini</label>
            <span id="members-selected-count" role="status">{chosen.length} dipilih</span>
            <button type="button" className="btn danger-text" disabled={!chosen.length} onClick={() => setDeleting(chosen)}>Hapus</button>
            <button type="button" className="btn" onClick={() => setSelected(null)}>Batal</button>
          </div>
        )}
        <div className="table-wrap">
          <table className="members-table">
            <thead><tr><th>Member</th><th>Level</th><th>Progres kartu aktif</th><th>Reward tersedia</th><th>Status akun</th><th aria-label="Detail" /></tr></thead>
            <tbody id="members-rows" className={selected ? 'selecting' : undefined}>
              {visible.map(member => {
                const level = levels.find(l => l.id === member.level) ?? levels[0]!, ready = readyRewards(member), checked = selected?.has(member.id) ?? false
                return (
                  <tr key={member.id} onClick={() => selected ? select([member.id], !checked) : setOpenId(member.id)}>
                    <td><div className="member-cell">
                      {selected && <input type="checkbox" aria-label={`Pilih ${member.name}`} checked={checked} onClick={e => e.stopPropagation()} onChange={e => select([member.id], e.target.checked)} />}
                      <MemberAvatar member={member} />
                      <div><span className="member-name">{member.name}</span><span className="member-phone">{phone(member.phone)}</span></div>
                    </div></td>
                    <td className="member-tier"><strong>{level.name}</strong><small>Level {level.no}</small></td>
                    <td><div className="member-progress"><span>{member.active.earned}/{member.active.goal} Stamp</span><div className="progress-track"><i style={{ width: `${member.active.earned / member.active.goal * 100}%` }} /></div></div></td>
                    <td><span className={ready ? 'reward-pill' : 'member-none'}>{ready ? `${ready} reward` : '—'}</span></td>
                    <td><Verified member={member} /></td>
                    <td><button type="button" className="row-open" aria-label={`Lihat detail ${member.name}`}><Icon name="right" size={16} /></button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!list.length && <div className="member-empty">{members.length ? 'Tidak ada member yang cocok.' : 'Belum ada member. Daftarkan pelanggan pertama lewat tombol Tambah member.'}</div>}
        </div>
        <div className="log-footer">
          <span id="members-footer">{list.length ? `Menampilkan ${start + 1}–${start + visible.length} dari ${number(list.length)} member` : '0 member'}</span>
          <Pagination page={page} pages={pages} onChange={setPage} />
        </div>
      </section>
      {opened && <MemberDrawer key={opened.id} member={opened} onClose={() => setOpenId(null)} onDelete={() => setDeleting([opened])} />}
      {scanning && <ScanDialog onClose={() => setScanning(false)} />}
      {adding && <AddMember onClose={() => setAdding(false)} onAdded={setAddedId} />}
      {added && <MemberQr member={added} title="Member terdaftar" onClose={() => setAddedId(null)} />}
      {deleting.length > 0 && <DeleteMembers members={deleting} onClose={() => setDeleting([])} onDone={() => { setOpenId(null); setSelected(null) }} />}
    </main>
  )
}
