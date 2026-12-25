import { FormDialog } from '../../components/Dialog'
import { useDashboard } from '../../lib/dashboard'
import { phone } from '../../lib/format'
import { readyRewards } from '../../lib/members'
import type { Member } from '../../lib/types'

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim()

export function AddMember({ onClose, onAdded }: { onClose: () => void; onAdded: (id: number) => void }) {
  const { act, toast } = useDashboard()
  return (
    <FormDialog id="member-dialog" title="Tambah member" submit="Daftarkan" onClose={onClose} onSubmit={async form => {
      const added = await act<{ member_id: number }>('register_member', { p_name: text(form, 'name'), p_phone: text(form, 'phone'), p_consent: form.has('consent'), p_marketing: form.has('marketing') })
      toast('Member dan kartu berhasil dibuat.')
      onAdded(added.member_id)
    }}>
      <label className="field">Nama pelanggan<input name="name" maxLength={60} autoComplete="off" required placeholder="Nama pelanggan" /></label>
      <label className="field">Nomor WhatsApp<input type="tel" name="phone" autoComplete="off" required placeholder="+62 812 3456 7890" /></label>
      <label className="consent"><input type="checkbox" name="consent" required /> Pelanggan setuju mendaftar dan membuka kartunya lewat link pribadi.</label>
      <label className="consent"><input type="checkbox" name="marketing" /> Pelanggan secara terpisah setuju menerima promo di kartunya (opsional).</label>
      <p className="modal-note">Ini demo lomba. Jangan masukkan nomor asli orang lain.</p>
    </FormDialog>
  )
}

export function EditMember({ member, onClose }: { member: Member; onClose: () => void }) {
  const { act, toast, operator } = useDashboard()
  const isOwner = operator.role === 'owner'
  return (
    <FormDialog id="edit-dialog" title="Edit data member" submit="Simpan" onClose={onClose} onSubmit={async form => {
      await act('update_member', { p_member: member.id, p_name: text(form, 'name'), p_phone: isOwner ? text(form, 'phone') : member.phone, p_marketing: member.marketing_consent })
      toast('Data member diperbarui.')
    }}>
      <label className="field">Nama pelanggan<input name="name" maxLength={60} autoComplete="off" required defaultValue={member.name} /></label>
      <label className="field">Nomor WhatsApp<input type="tel" name="phone" required aria-describedby="edit-note" defaultValue={phone(member.phone)} disabled={!isOwner} /></label>
      <p className="modal-note" id="edit-note">{isOwner
        ? 'Jika nomor diganti, status kembali Belum verifikasi sampai pelanggan memasukkan OTP baru, dan link halamannya ikut berganti.'
        : 'Nomor WhatsApp hanya bisa diganti oleh owner.'}</p>
    </FormDialog>
  )
}

export function CorrectStamp({ member, onClose }: { member: Member; onClose: () => void }) {
  const { act, toast } = useDashboard()
  const { earned, goal } = member.active
  return (
    <FormDialog id="fix-dialog" title="Koreksi stamp" submit="Kurangi stamp" onClose={onClose} onSubmit={async form => {
      await act('correct_stamp', { p_member: member.id, p_count: Number(form.get('count')), p_reason: text(form, 'reason') })
      toast('Stamp dikoreksi.')
    }}>
      <p className="modal-note">{member.name} punya {earned}/{goal} stamp di kartu aktif. Koreksi akan tercatat di Activity.</p>
      <label className="field">Stamp yang dikurangi<input type="number" inputMode="numeric" name="count" min={1} max={earned} step={1} required defaultValue={1} /></label>
      <label className="field">Alasan<input name="reason" maxLength={120} autoComplete="off" required placeholder="Contoh: stamp tercatat dua kali" /></label>
    </FormDialog>
  )
}

export function DeleteMembers({ members, onClose, onDone }: { members: Member[]; onClose: () => void; onDone: () => void }) {
  const { act, toast } = useDashboard()
  const many = members.length > 1, label = many ? `Hapus ${members.length} member` : 'Hapus member'
  const names = members.slice(0, 5).map(member => member.name).join(', ') + (members.length > 5 ? `, dan ${members.length - 5} lainnya` : '')
  const stamps = members.reduce((n, member) => n + member.active.earned, 0), rewards = members.reduce((n, member) => n + readyRewards(member), 0)
  return (
    <FormDialog id="delete-dialog" title={`${label}?`} submit={label} danger onClose={onClose} onSubmit={async () => {
      const count = await act<number>('delete_members', { p_members: members.map(member => member.id) })
      onDone()
      toast(`${count} member dihapus.`)
    }}>
      <p className="modal-note">{names} akan kehilangan {many && 'total '}{stamps} stamp di kartu aktif dan {rewards} reward yang siap ditukar. Riwayatnya tetap tersimpan tanpa nama dan nomor. Tindakan ini tidak dapat dibatalkan.</p>
    </FormDialog>
  )
}
