import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { authRepository } from '../services/repositories/authRepository'
import { Logo } from '../components/common/Logo'

export default function AuthTokenPages({ mode = 'reset' }) {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const navigate = useNavigate()
  const verifyStarted = useRef(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState(mode === 'verify' ? 'checking' : 'ready')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [token])

  useEffect(() => {
    if (mode !== 'verify' || verifyStarted.current) return undefined
    verifyStarted.current = true
    if (!token) { setStatus('invalid'); return undefined }
    let alive = true
    authRepository.verifyEmail(token).then((response) => {
      if (alive) setStatus(response.success ? 'verified' : 'invalid')
    })
    return () => { alive = false }
  }, [mode, token])

  const resetPassword = async (event) => {
    event.preventDefault()
    setError('')
    if (password.length < 12) { setError('Use at least 12 characters.'); return }
    if (password !== confirm) { setError('Passwords don’t match.'); return }
    if (!token) { setError('This reset link is missing its token. Request a new one.'); return }
    setSubmitting(true)
    const response = await authRepository.resetPassword({ token, password })
    setSubmitting(false)
    if (!response.success) { setError(response.message); return }
    setStatus('reset')
  }

  const resendVerification = async (event) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    const response = await authRepository.requestVerification(email.trim())
    setSubmitting(false)
    setStatus(response.success ? 'resent' : 'invalid')
    if (!response.success) setError(response.message)
  }

  const isVerify = mode === 'verify'
  return <div className="auth-page"><div className="auth-panel"><Logo /><span className="eyebrow">A FRONT ROW SEAT TO EVERY STORY</span>
    <h1>{isVerify ? 'Confirm your email.' : status === 'reset' ? 'Password updated.' : 'Choose a new password.'}</h1>
    <p>{isVerify ? 'Email verification keeps your Cineverse account protected.' : 'Use a fresh password with at least 12 characters.'}</p>
    {isVerify && status === 'checking' && <p role="status">Checking your one-time link…</p>}
    {isVerify && status === 'verified' && <div className="form-success"><span>✓</span><h2>Email verified</h2><p>Your email address is confirmed.</p><Link to="/login" className="button button-primary">Sign in</Link></div>}
    {isVerify && status === 'resent' && <div className="form-success"><span>✓</span><h2>Request received</h2><p>If the address needs verification, a fresh link will be sent.</p><Link to="/login" className="button button-secondary">Back to sign in</Link></div>}
    {!isVerify && status === 'reset' && <div className="form-success"><span>✓</span><h2>Password changed</h2><p>Sign in with your new password.</p><button className="button button-primary" onClick={() => navigate('/login', { replace: true })}>Continue to sign in</button></div>}
    {isVerify && status === 'invalid' && <form className="auth-form" onSubmit={resendVerification}>
      <p>This verification link is missing, expired, or already used. You can request another one.</p>
      <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <button className="button button-primary auth-submit" disabled={submitting}>{submitting ? 'Sending…' : 'Resend verification link'}</button>
      {error && <small className="field-error" role="alert">{error}</small>}
    </form>}
    {!isVerify && status !== 'reset' && <form className="auth-form" onSubmit={resetPassword} noValidate>
      <label>New password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} required /></label>
      <label>Confirm password<input type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} minLength={12} required /></label>
      <button className="button button-primary auth-submit" disabled={submitting}>{submitting ? 'Updating…' : 'Update password'}</button>
      {error && <small className="field-error" role="alert">{error}</small>}
    </form>}
    <div className="auth-note"><ShieldCheck size={15} /><span>One-time account links expire. If a link no longer works, request another from the sign-in page.</span></div>
    <div className="auth-switch"><Link to="/login">Back to sign in</Link></div>
  </div><div className="auth-art"><span className="auth-art-orbit" /><div><span className="eyebrow">CINEVERSE ACCOUNT</span><strong>Keep every<br />story yours.</strong><span className="auth-art-caption">SECURE ACCOUNT ACCESS</span></div></div></div>
}
