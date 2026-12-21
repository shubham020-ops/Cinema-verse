import { Link } from 'react-router-dom'
import { Clapperboard } from 'lucide-react'

export function Logo({ compact = false, onClick }) {
  return <Link to="/" className={`brand ${compact ? 'brand-compact' : ''}`} aria-label="Cineverse home" onClick={onClick}>
    <span className="brand-mark"><Clapperboard size={19} strokeWidth={2.2} /></span>
    <span className="brand-word">CINE<span>VERSE</span></span>
  </Link>
}
