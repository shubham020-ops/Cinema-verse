const adminUrl = import.meta.env.VITE_ADMIN_URL || (import.meta.env.DEV ? 'http://localhost:5174' : '')
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Bell, ChevronDown, Menu, Search, X } from 'lucide-react'
import { UserAvatar } from '../common/UserAvatar'
import { Logo } from '../common/Logo'
import { useAuth } from '../../context/AuthContext'
import { useWatchlist } from '../../context/WatchlistContext'
import toast from 'react-hot-toast'

const links = [['Home', '/'], ['Movies', '/movies'], ['TV Shows', '/tv-shows'], ['Series', '/series'], ['Genres', '/genres']]

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const { items } = useWatchlist()
  useEffect(() => { const onScroll = () => setScrolled(window.scrollY > 28); onScroll(); window.addEventListener('scroll', onScroll, { passive: true }); return () => window.removeEventListener('scroll', onScroll) }, [])
  useEffect(() => { setMobileOpen(false); setProfileOpen(false); setSearchOpen(false) }, [location.pathname])
  const submit = (event) => { event.preventDefault(); const q = query.trim(); if (q) navigate(`/search?q=${encodeURIComponent(q)}`); else navigate('/search'); setSearchOpen(false) }
  return <>
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="nav-inner"><button className="icon-button mobile-menu-trigger" onClick={() => setMobileOpen((v) => !v)} aria-label={mobileOpen ? 'Close menu' : 'Open menu'}>{mobileOpen ? <X /> : <Menu />}</button>
        <Logo />
        <nav className="desktop-nav" aria-label="Main navigation">{links.map(([label, path]) => <NavLink key={path} to={path} end={path === '/'} className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{label}</NavLink>)}<NavLink to="/my-list" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>My List{items.length > 0 && <span className="nav-count">{items.length}</span>}</NavLink></nav>
        <div className="nav-actions"><button className="icon-button" onClick={() => setSearchOpen((v) => !v)} aria-label="Search"><Search size={19} /></button><Link className="icon-button notification-link" to="/notifications" aria-label="Notifications"><Bell size={18} /><i /></Link>
          <div className="profile-menu-wrap"><button className="profile-trigger" onClick={() => setProfileOpen((v) => !v)} aria-expanded={profileOpen} aria-label="Open profile menu"><UserAvatar user={user} /><ChevronDown size={14} /></button>{profileOpen && <div className="profile-dropdown"><span className="dropdown-greeting">{user ? `Hello, ${user.name || user.displayName}` : 'Your Cineverse'}</span><Link to="/profile">Profile & settings</Link><Link to="/my-list">My List <span>{items.length}</span></Link>{adminUrl && (user?.isAdmin === true || [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])].some((role) => String(role?.name || role || '').toLowerCase() === 'admin')) && <a href={adminUrl}>Admin</a>}{user ? <button onClick={async () => { const response = await logout(); setProfileOpen(false); if (!response.success) toast.error(response.message) }}>Sign out</button> : <Link to="/login">Sign in</Link>}</div>}</div>
        </div>
      </div>
      {searchOpen && <form className="nav-search" onSubmit={submit}><Search size={17} /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Titles, people, genres..." aria-label="Search titles" /><button type="button" className="search-close" onClick={() => setSearchOpen(false)} aria-label="Close search"><X size={17} /></button><button type="submit" className="search-submit">Search</button></form>}
    </header>
    <div className={`mobile-drawer ${mobileOpen ? 'open' : ''}`} aria-hidden={!mobileOpen} inert={mobileOpen ? undefined : ''}><nav aria-label="Mobile navigation">{links.map(([label, path]) => <NavLink key={path} to={path} end={path === '/'}>{label}</NavLink>)}<NavLink to="/my-list">My List</NavLink><NavLink to="/profile">Profile & settings</NavLink>{(user?.isAdmin === true || [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])].some((role) => ['admin', 'super_admin'].includes(String(role?.name || role || '').toLowerCase()))) && <a href={adminUrl}>Admin</a>}<NavLink to="/notifications">Notifications</NavLink></nav><div className="drawer-note">Stories worth staying in for.</div></div>
  </>
}

