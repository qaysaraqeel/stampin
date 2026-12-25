import { useState } from 'react'
import CardFrame, { themeGradients } from '../../components/CardFrame'
import { Dialog } from '../../components/Dialog'
import { useDashboard } from '../../lib/dashboard'
import { ago, cardId, date, phone } from '../../lib/format'
import MemberAvatar from '../../components/MemberAvatar'
import { activityLabel, rewardAvailable, rewardState } from '../../lib/members'
import type { Member } from '../../lib/types'
import { CorrectStamp, EditMember } from './MemberDialogs'
import { PortalSection } from './MemberPortal'
import { Verified } from './Members'

export default function MemberDrawer({ member, onClose, onDelete }: { member: Member; onClose: () => void; onDelete: () => void }) {
  const { act, toast, activities, levels, operator } = useDashboard()
  const [cardChoice, setCardChoice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'edit' | 'fix' | null>(null)
  const [savingConsent, setSavingConsent] = useState(false)
  const card = member.history.find(c => c.id === cardChoice) ?? member.active, isActive = card === member.active
  const at = Math.max(0, levels.findIndex(level => level.id === member.level)), next = levels[at + 1]
  const log = activities.filter(a => a.member_id === member.id)
  const isOwner = operator.role === 'owner'

  async function saveConsent(marketing: boolean) {
    setSavingConsent(true)
    try {
      await act('update_member', { p_member: member.id, p_name: member.name, p_phone: member.phone, p_marketing: marketing })
    } catch (error) {
      toast((error as Error).message)
    }
    setSavingConsent(false)
  }

  return (
    <>
      <Dialog drawer id="member-detail" title="Detail member" onClose={onClose}>
        <div className="drawer-body">
          <div className="drawer-profile">
            <MemberAvatar member={member} />
            <div><h3>{member.name}</h3><p>{phone(member.phone)}</p><Verified member={member} /></div>
          </div>
          <div className="detail-level">
            <i aria-hidden="true" style={{ background: themeGradients[member.active.theme] }} />
            <div><strong>Level {at + 1} · {levels[at]!.name}</strong>
              <small>{next ? `${member.active.goal - member.active.earned} stamp lagi ke Level ${at + 2}, ${next.name}` : 'Level tertinggi'}</small></div>
          </div>
          <PortalSection member={member} />
          <label className="consent campaign-permission"><input type="checkbox" checked={member.marketing_consent} disabled={savingConsent}
            onChange={e => void saveConsent(e.target.checked)} /> Pelanggan setuju menerima promo di kartunya</label>
          <section className="drawer-section">
            <div className="drawer-section-head"><h3>{isActive ? 'Kartu aktif' : 'Kartu selesai'} · {card.level}</h3>
              {!isActive && <button className="text-btn" onClick={() => setCardChoice(null)}>Kembali ke kartu aktif</button>}</div>
            <CardFrame card={{ ...card, face: member.face }} />
            <div className="drawer-card-meta"><span>{cardId(card.id)}</span>
              <span>{isActive ? 'Aktif' : card.redeemed ? 'Reward sudah ditukar' : rewardAvailable(card) ? 'Reward siap ditukar' : 'Reward kedaluwarsa'}</span></div>
          </section>
          <section className="drawer-section">
            <div className="drawer-section-head"><h3>Riwayat kartu</h3><small>{member.history.length} kartu</small></div>
            <div className="history-list">
              {member.history.map(c => (
                <button key={c.id} type="button" className="history-item" aria-pressed={c === card} onClick={() => setCardChoice(c.id)}>
                  <span className="history-mini" style={{ background: themeGradients[c.theme] }} />
                  <div><strong>Level {c.level_no} · {c.level}</strong><small>{c.earned}/{c.goal} stamp, selesai {date(c.completed_at!)}</small></div>
                  <span className={rewardAvailable(c) ? 'reward-pill' : 'member-none'}>{rewardState(c)}</span>
                </button>
              ))}
              {!member.history.length && <p className="drawer-empty">Belum ada kartu yang selesai.</p>}
            </div>
          </section>
          <section className="drawer-section"><h3>Aktivitas member</h3>
            <div className="drawer-log">
              {log.map(a => <div key={a.id} className="drawer-log-row"><div><strong>{activityLabel(a)}</strong><small>{a.detail}</small></div><time dateTime={a.created_at}>{ago(a.created_at)}</time></div>)}
              {!log.length && <p className="drawer-empty">Belum ada aktivitas terbaru.</p>}
            </div>
          </section>
          <section className="drawer-section"><h3>Kelola member</h3>
            <div className="member-manage">
              <button type="button" className="btn" onClick={() => setDialog('edit')}>Edit data</button>
              {isOwner && <button type="button" className="btn" disabled={member.active.earned < 1} onClick={() => setDialog('fix')}>Koreksi stamp</button>}
              {isOwner && <button type="button" className="btn danger-text" onClick={onDelete}>Hapus member</button>}
            </div>
          </section>
        </div>
      </Dialog>
      {dialog === 'edit' && <EditMember member={member} onClose={() => setDialog(null)} />}
      {dialog === 'fix' && <CorrectStamp member={member} onClose={() => setDialog(null)} />}
    </>
  )
}
