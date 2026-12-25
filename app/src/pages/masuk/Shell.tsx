import type { CSSProperties, ReactNode } from 'react'
import CardFrame, { type CardFace } from '../../components/CardFrame'
import { inks, saveInk, swatches, type Ink } from './inks'
import './masuk.css'
import Ticket from './Ticket'
import Weave from './Weave'

const face = { business: 'Stampin', bio: 'Kartu loyalitas digital', reward: 'Dashboard terbuka', goal: 3, finish: 'matte', icon: 'coffee', id: '000000000001', cycle: 1, level: 'Kenalan', level_no: 1 }

/** The page around the login and sign-up tickets: the dotted ground, the 3D card with its colours, and the ticket. */
export default function Shell({ title, torn = false, long = false, theme, onTheme, earned, touched, business, onBack, children }: {
  title: string; torn?: boolean; /** Room for more fields: a smaller title. */ long?: boolean
  theme: Ink; onTheme: (ink: Ink) => void; earned: number; /** Shows the stamps. */ touched: boolean; business?: string; onBack?: () => void; children: ReactNode
}) {
  const colours = inks[theme], card: CardFace = { ...face, business: business || face.business, theme, earned }
  return (
    <main className={long ? 'masuk masuk-long' : 'masuk'} style={Object.fromEntries(colours.map((colour, i) => [i === 4 ? '--accent' : `--k${i}`, colour])) as CSSProperties}>
      <Ticket torn={torn} title={title} onBack={onBack}>{children}</Ticket>
      <Weave colours={colours} />
      <section className="masuk-scene">
        <a className="brand" href="/" aria-label="Stampin, ke halaman utama"><img src="/logo.svg" alt="" /><span>stampin</span></a>
        <CardFrame size="login" className="masuk-card" card={card} turn={{ side: touched ? 'back' : 'front', count: Number(touched) }} />
        <div className="masuk-swatches" role="group" aria-label="Pilih warna kartu">
          {swatches.map(([ink, name, stops]) => <button key={ink} type="button" aria-label={name} aria-pressed={ink === theme}
            style={{ '--swatch': `linear-gradient(130deg,${stops})` } as CSSProperties} onClick={() => { onTheme(ink); saveInk(ink) }} />)}
        </div>
        <p className="masuk-tagline">Kunjungan sederhana,<br /><span>hubungan yang bermakna.</span></p>
      </section>
    </main>
  )
}
