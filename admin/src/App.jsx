import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from '@cineverse/shared/auth'
import { Loader } from './components/Loader'
import AdminPage from './pages/AdminPage'
import { ResourcePage } from './pages/ResourcePage'

const customerUrl = import.meta.env.VITE_FRONTEND_URL || (import.meta.env.DEV ? 'http://localhost:5173' : '')

function AdminLayout() {
  const { user, loading, logout } = useAuth()
  const navigate = useNavigate()
  if (loading) return <Loader full label="Loading account…" />
  if (!user) return <Navigate to="/login" replace />
  const roles = [user.role, ...(Array.isArray(user.roles) ? user.roles : [])]
  const isAdmin = user.isAdmin === true || roles.some(role => ['admin', 'super_admin'].includes(String(role?.name || role || '').toLowerCase()))
  if (!isAdmin) return <main className="admin-login"><h1>Administrator access required</h1><button className="button button-secondary" onClick={async () => { await logout(); navigate('/login') }}>Sign out</button></main>
  return <div className="admin-shell">
    <header className="admin-header"><Link to="/dashboard" className="admin-brand">CINEVERSE <small>Admin</small></Link><div>{customerUrl && <a href={customerUrl}>Customer site</a>} <button className="button button-secondary" onClick={async () => { const result = await logout(); if (result.success) navigate('/login') }}>Sign out</button></div></header>
    <nav className="admin-nav" aria-label="Admin navigation">{[['Dashboard','/dashboard'],['Titles & TMDB','/titles'],['Users','/users'],['Import jobs','/jobs'],['Audit logs','/audit'],['System health','/health'],['Profile','/profile']].map(([label,path]) => <NavLink key={path} to={path}>{label}</NavLink>)}</nav>
    <main className="admin-content"><Outlet /></main>
  </div>
}

function Login() {
  const { adminLogin, user, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (loading) return <Loader full />
  if (user) return <Navigate to="/dashboard" replace />
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await adminLogin(email.trim(), password)
      if (!result.success) setError(result.message || 'Sign in failed.')
    } catch { setError('Unable to sign in. Please try again.') }
    finally { setBusy(false) }
  }
  return <main className="admin-login"><span className="eyebrow">Cineverse Admin</span><h1>Sign in</h1>
    <form onSubmit={submit}><label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
    <button className="button button-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    {error && <p role="alert">{error}</p>}</form></main>
}

export default function App() {
  return <AuthProvider><BrowserRouter><Routes>
    <Route path="/login" element={<Login />} />
    <Route element={<AdminLayout />}>
      <Route index element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<ResourcePage resource="dashboard" />} />
      <Route path="/titles" element={<AdminPage />} />
      {['users','jobs','audit','health','profile'].map(resource => <Route key={resource} path={'/' + resource} element={<ResourcePage resource={resource} />} />)}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Route>
  </Routes><Toaster position="top-center" /></BrowserRouter></AuthProvider>
}
