import type { ReactNode } from 'react'
import type { Member } from '../../lib/types'

/** A message as the customer sees it behind the bell on the card page. */
export default function Postcard({ from, to, children }: { from: string; to?: Member; children: ReactNode }) {
  return (
    <div className="campaign-card-preview"><div className="campaign-postcard">
      <div className="campaign-post-head"><div><small>Pesan dari</small><strong>{from}</strong></div><span className="campaign-post-stamp" aria-hidden="true"><span><img src={to?.face ? `/faces/${to.face}.svg` : '/logo.svg'} alt="" /></span></span></div>
      <p>{children}</p>
    </div></div>
  )
}
