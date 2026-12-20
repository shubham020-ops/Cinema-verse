import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { authRepository } from '../services/repositories/authRepository'
import { AUTH_SESSION_EXPIRED_EVENT } from '../services/api/apiClient'

const AuthContext = createContext(null)
const SESSION_MARKER = 'cineverse.authenticated'

function sessionUser(data) {
  if (data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'user')) return data.user
  return data || null
}

function rememberSession(active) {
  try {
    if (active) window.sessionStorage.setItem(SESSION_MARKER, '1')
    else window.sessionStorage.removeItem(SESSION_MARKER)
  } catch {}
}

function hadSession() {
  try { return window.sessionStorage.getItem(SESSION_MARKER) === '1' } catch { return false }
}

function logAuthenticationSuccess(user) {
  if (!import.meta.env.DEV || !user) return
  const roles = Array.isArray(user.roles) ? user.roles : []
  console.info('[Cineverse] Authentication successful', { userId: user.id, role: roles[0] || user.role || 'USER' })
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const userRef = useRef(null)
  const authOperationRef = useRef(0)

  const updateUser = useCallback((nextUser) => {
    userRef.current = nextUser
    setUser(nextUser)
  }, [])

  const invalidatePendingSessionCheck = useCallback(() => {
    authOperationRef.current += 1
    setLoading(false)
  }, [])

  useEffect(() => {
    const handleExpiredSession = () => {
      authOperationRef.current += 1
      const shouldRedirect = Boolean(userRef.current) || hadSession()
      updateUser(null)
      setLoading(false)
      rememberSession(false)
      if (shouldRedirect && window.location.pathname !== '/signin') {
        window.location.replace('/signin?reason=session-expired')
      }
    }
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleExpiredSession)
    return () => window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleExpiredSession)
  }, [updateUser])

  const refreshSession = useCallback(async () => {
    const operation = authOperationRef.current
    setLoading(true)
    const response = await authRepository.getSession()
    if (operation !== authOperationRef.current) return response
    const nextUser = response.success ? sessionUser(response.data) : null
    updateUser(nextUser)
    if (response.success) rememberSession(Boolean(nextUser))
    else if (response.status === 401) rememberSession(false)
    setLoading(false)
    return response
  }, [updateUser])

  useEffect(() => { refreshSession() }, [refreshSession])

  const login = useCallback(async (email, password) => {
    invalidatePendingSessionCheck()
    const response = await authRepository.login({ email, password })
    if (response.success) {
      const nextUser = sessionUser(response.data)
      updateUser(nextUser)
      rememberSession(Boolean(nextUser))
      logAuthenticationSuccess(nextUser)
    }
    return response
  }, [updateUser, invalidatePendingSessionCheck])
  const signup = useCallback(async (name, email, password) => {
    invalidatePendingSessionCheck()
    const response = await authRepository.signup({ name, email, password })
    if (response.success) {
      const nextUser = sessionUser(response.data)
      updateUser(nextUser)
      rememberSession(Boolean(nextUser))
      logAuthenticationSuccess(nextUser)
    }
    return response
  }, [updateUser, invalidatePendingSessionCheck])
  const logout = useCallback(async () => {
    invalidatePendingSessionCheck()
    const response = await authRepository.logout()
    if (response.success) {
      updateUser(null)
      rememberSession(false)
    }
    return response
  }, [updateUser, invalidatePendingSessionCheck])
  const adminLogin = useCallback(async (email, password) => {
    invalidatePendingSessionCheck()
    const response = await authRepository.adminLogin({ email, password })
    if (response.success) {
      const nextUser = sessionUser(response.data)
      updateUser(nextUser)
      rememberSession(Boolean(nextUser))
      logAuthenticationSuccess(nextUser)
    }
    return response
  }, [updateUser, invalidatePendingSessionCheck])
  const value = useMemo(() => ({ user, loading, login, adminLogin, signup, logout, refreshSession }), [user, loading, login, adminLogin, signup, logout, refreshSession])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
