import { Link } from 'react-router-dom'
import { Logo } from '../common/Logo'
import { Instagram, Youtube } from 'lucide-react'

export function Footer() {
  return <footer className="site-footer"><div className="footer-main section-shell"><div className="footer-brand"><Logo /><p>Stories that move you.<br />Worlds worth staying in for.</p><div className="social-links"><a href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram size={17} /></a><a href="https://www.youtube.com/" target="_blank" rel="noreferrer" aria-label="YouTube"><Youtube size={18} /></a></div></div><div className="footer-col"><h3>Explore</h3><Link to="/movies">Movies</Link><Link to="/series">Series</Link><Link to="/genres">Genres</Link><Link to="/my-list">My List</Link></div><div className="footer-col"><h3>Cineverse</h3><Link to="/about">About us</Link><Link to="/contact">Contact</Link><Link to="/notifications">What's new</Link></div><div className="footer-col"><h3>Need a hand?</h3><Link to="/help">Help center</Link><Link to="/faq">FAQs</Link><Link to="/profile">Your account</Link></div></div><div className="footer-bottom section-shell"><span>© 2026 Cineverse. Stories for every screen.</span><div><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><span>Made for the love of the story.</span></div></div></footer>
}
