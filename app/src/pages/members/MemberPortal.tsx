import { toDataURL } from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import Loading from '../../components/Loading'
import { Dialog } from '../../components/Dialog'
import { useDashboard } from '../../lib/dashboard'
import { portalLink, previewMessage } from '../../lib/portal'
import type { Member } from '../../lib/types'
import './portal.css'

function CopyLink({ url }: { url: string }) {
  const [label, setLabel] = useState('Salin link')
  async function copy() {
    // The clipboard is missing on plain http, for example when testing over Wi-Fi.
    try { await navigator.clipboard.writeText(url); setLabel('Link tersalin') } catch { setLabel('Salin manual') }
  }
  return <button type="button" className="btn" aria-live="polite" onClick={() => void copy()}>{label}</button>
}

export function MemberQr({ member, title, onClose }: { member: Member; title: string; onClose: () => void }) {
  const { business } = useDashboard()
  const url = portalLink(business.slug, member.portal_token)
  const [image, setImage] = useState('')
  useEffect(() => { void toDataURL(url, { width: 560, margin: 2 }).then(setImage) }, [url])
  return (
    <Dialog id="link-dialog" title={title} onClose={onClose}>
      <p className="modal-note">Minta {member.name} memindai QR ini dengan kamera HP untuk membuka kartunya. Dalam demo, QR ini menggantikan pesan WhatsApp.</p>
      <div className="link-qr">{image && <img src={image} alt={`QR link halaman ${member.name}`} />}</div>
      <p className="link-url">{url}</p>
      {new URL(url).hostname === 'localhost' && <p className="modal-note link-local">Alamat localhost hanya terbuka di komputer ini, belum bisa dari HP.</p>}
      <div className="modal-actions"><CopyLink url={url} /><button type="button" className="btn primary" onClick={onClose}>Selesai</button></div>
    </Dialog>
  )
}

/** The real customer page in preview mode: read-only and without a scannable QR. */
function Preview({ member, onClose }: { member: Member; onClose: () => void }) {
  const { levels } = useDashboard()
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [scale, setScale] = useState({ factor: 1, height: 720 })
  useEffect(() => {
    const size = () => { const factor = Math.min(1, box.current!.clientWidth / 390); setScale({ factor, height: box.current!.clientHeight / factor }) }
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.data?.type === 'stampin-portal-ready') frame.current!.contentWindow!.postMessage(previewMessage(member, levels), location.origin)
      if (event.data?.type === 'stampin-portal-shown') setReady(true)
    }
    size()
    addEventListener('resize', size)
    addEventListener('message', receive)
    return () => { removeEventListener('resize', size); removeEventListener('message', receive) }
  }, [member, levels])
  return (
    <Dialog id="portal-dialog" title={`Halaman ${member.name}`} onClose={onClose}>
      <div className="portal-frame" ref={box}>
        {!ready && <Loading inside />}
        <iframe ref={frame} className={ready ? 'ready' : undefined} src="/customer.html?preview" title={`Pratinjau halaman pelanggan ${member.name}`}
          style={{ height: scale.height, transform: `scale(${scale.factor})` }} />
      </div>
    </Dialog>
  )
}

export function PortalSection({ member }: { member: Member }) {
  const { business } = useDashboard()
  const [dialog, setDialog] = useState<'preview' | 'qr' | null>(null)
  const url = portalLink(business.slug, member.portal_token), close = () => setDialog(null)
  return (
    <section className="drawer-section portal-section"><h3>Halaman pelanggan</h3>
      <button type="button" className="portal-link" onClick={() => setDialog('preview')}>{url.replace(/^https?:\/\//, '')}</button>
      <p className="drawer-empty">{member.verified ? 'Di perangkat baru, pelanggan tetap memasukkan OTP.' : 'Pelanggan belum verifikasi, jadi akan diminta OTP saat membuka link.'}</p>
      <div className="member-manage">
        <button type="button" className="btn" onClick={() => setDialog('preview')}>Lihat halaman</button>
        <button type="button" className="btn" onClick={() => setDialog('qr')}>Tampilkan QR</button>
        <CopyLink url={url} />
      </div>
      {dialog === 'preview' && <Preview member={member} onClose={close} />}
      {dialog === 'qr' && <MemberQr member={member} title={`QR halaman ${member.name}`} onClose={close} />}
    </section>
  )
}
