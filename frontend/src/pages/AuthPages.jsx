import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { authRepository } from '../services/repositories/authRepository'
import { AuthLegalDialog } from '../components/auth/AuthLegalDialog'
import { AuthMovieCarousel } from '../components/auth/AuthMovieCarousel'
import { Logo } from '../components/common/Logo'

function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim()) }

export default function AuthPages({ mode = 'login' }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const pendingRef = useRef(false)
  const { login, adminLogin, signup } = useAuth()
  const navigate = useNavigate()
  const isSignup = mode === 'signup'
  const isForgot = mode === 'forgot'
  const isAdminLogin = mode === 'admin-login'
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [legalPage, setLegalPage] = useState(null)
  const title = isForgot ? 'A fresh start.' : isSignup ? 'Your story starts here.' : isAdminLogin ? 'Administrator access.' : 'Welcome back.'
  const passwordStrength = [form.password.length >= 12, /[A-Z]/.test(form.password), /[0-9]/.test(form.password), /[^A-Za-z0-9]/.test(form.password)].filter(Boolean).length
  const update = (field) => (event) => { setForm((old) => ({ ...old, [field]: event.target.value })); setErrors((old) => ({ ...old, [field]: '' })) }
  const submit = async (event) => {
    event.preventDefault()
    if (pendingRef.current) return
    const next = {}
    if (isSignup && form.name.trim().length < 2) next.name = 'Enter your name.'
    if (!validEmail(form.email)) next.email = 'Enter a valid email address.'
    if (!isForgot && form.password.length < 12) next.password = 'Use at least 12 characters.'
    if (isSignup && form.confirm !== form.password) next.confirm = 'Passwords don’t match.'
    if (isSignup && !termsAccepted) next.terms = 'Accept the terms to create an account.'
    setErrors(next)
    if (Object.keys(next).length) return

    pendingRef.current = true
    setSubmitting(true)
    setRequestError('')
    let response
    try {
      response = isForgot
        ? await authRepository.requestPasswordReset(form.email.trim())
        : isSignup
          ? await signup(form.name.trim(), form.email.trim(), form.password)
          : isAdminLogin
            ? await adminLogin(form.email.trim(), form.password)
            : await login(form.email.trim(), form.password)
    } catch {
      response = { success: false, message: 'The request could not be completed. Please try again.' }
    } finally {
      pendingRef.current = false
      setSubmitting(false)
    }
    if (!response?.success) { setRequestError(response?.message || 'The request could not be completed. Please try again.'); return }
    if (isForgot) { setSubmitted(true); return }
    toast.success(isSignup ? 'Your account was created.' : 'Signed in successfully.')
    navigate(isAdminLogin ? '/admin/dashboard' : '/home')
  }
  return <div className="auth-page"><div className="auth-panel"><Logo /><span className="eyebrow">A FRONT ROW SEAT TO EVERY STORY</span><h1>{title}</h1><p>{isForgot ? 'We’ll help you find your way back.' : isSignup ? 'One place for all the stories you love.' : isAdminLogin ? 'Use your administrator account to manage Cineverse.' : 'Your next favorite story is waiting.'}</p>
    {submitted ? <div className="form-success"><span>✓</span><h2>Request received</h2><p>If an account matches that email, the backend will send recovery instructions.</p><Link to="/login" className="button button-secondary">Back to sign in</Link></div> : <form className="auth-form" onSubmit={submit} noValidate>
      {isSignup && <label>Your name<input autoComplete="name" value={form.name} onChange={update('name')} aria-invalid={!!errors.name} />{errors.name && <small className="field-error">{errors.name}</small>}</label>}
      <label>Email address<input type="email" autoComplete="email" value={form.email} onChange={update('email')} aria-invalid={!!errors.email} />{errors.email && <small className="field-error">{errors.email}</small>}</label>
      {!isForgot && <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : 'current-password'} value={form.password} onChange={update('password')} aria-invalid={!!errors.password} /><button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>{errors.password && <small className="field-error">{errors.password}</small>}{isSignup && <small className="password-strength">{form.password.length ? form.password.length < 12 ? 'Needs 12 characters' : ['','Needs work','Fair','Good','Strong'][passwordStrength] : 'Use 12+ characters, a number, and a symbol.'}</small>}</label>}
      {isSignup && <label>Confirm password<input type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} aria-invalid={!!errors.confirm} />{errors.confirm && <small className="field-error">{errors.confirm}</small>}</label>}
      {isSignup && <div className="terms-acceptance"><label className="terms-checkbox-label"><input type="checkbox" checked={termsAccepted} onChange={(event) => { setTermsAccepted(event.target.checked); setErrors((old) => ({ ...old, terms: '' })) }} /><span>I agree to the <button type="button" className="auth-legal-link" onClick={() => setLegalPage('terms')}>Terms</button> and <button type="button" className="auth-legal-link" onClick={() => setLegalPage('privacy')}>Privacy Policy</button>.</span></label>{errors.terms && <small className="field-error">{errors.terms}</small>}</div>}
      <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? 'Connecting…' : isForgot ? 'Send recovery link' : isSignup ? 'Create account' : isAdminLogin ? 'Sign in to Admin' : 'Sign in to Cineverse'}</button>
      {requestError && <small className="field-error" role="alert">{requestError}</small>}
      {!isSignup && !isForgot && !isAdminLogin && <Link className="auth-side-link" to="/forgot-password">Forgot password?</Link>}
    </form>}
    <div className="auth-note"><ShieldCheck size={15} /><span>{isAdminLogin ? 'Administrator access is verified by the backend on every management request.' : 'Sign-in and account sessions are handled by the configured backend. Session credentials are sent with secure HTTP-only cookies.'}</span></div>
    {!isForgot && !isAdminLogin && <div className="auth-switch">{isSignup ? 'Already have an account?' : 'New to Cineverse?'} <Link to={isSignup ? '/signin' : '/signup'}>{isSignup ? 'Sign in' : 'Create an account'}</Link></div>}
    {isForgot && <div className="auth-switch"><Link to="/login">Back to sign in</Link></div>}
  </div><AuthMovieCarousel />{legalPage && <AuthLegalDialog page={legalPage} onClose={() => setLegalPage(null)} />}</div>
}

