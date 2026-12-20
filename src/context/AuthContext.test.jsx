import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const authRepository = vi.hoisted(() => ({
  getSession: vi.fn(),
  login: vi.fn(),
  adminLogin: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('../services/repositories/authRepository', () => ({ authRepository }))

import { AuthProvider, useAuth } from './AuthContext'

function AuthState() {
  const { user, adminLogin } = useAuth()
  return <div>
    <span>{user?.roles?.[0] || 'guest'}</span>
    <button onClick={() => adminLogin('admin@example.com', 'a-long-password-123')}>Admin sign in</button>
  </div>
}

describe('AuthContext session restoration', () => {
  beforeEach(() => {
    authRepository.getSession.mockReset()
    authRepository.login.mockReset()
    authRepository.adminLogin.mockReset()
    authRepository.signup.mockReset()
    authRepository.logout.mockReset()
    window.sessionStorage.clear()
  })

  it('does not let a stale session check replace a successful admin login', async () => {
    let resolveSession
    authRepository.getSession.mockReturnValue(new Promise((resolve) => { resolveSession = resolve }))
    authRepository.adminLogin.mockResolvedValue({ success: true, data: { user: { id: 'admin-1', roles: ['SUPER_ADMIN'] } } })
    render(<AuthProvider><AuthState /></AuthProvider>)

    fireEvent.click(screen.getByRole('button', { name: 'Admin sign in' }))
    await waitFor(() => expect(screen.getByText('SUPER_ADMIN')).toBeInTheDocument())

    resolveSession({ success: true, data: { user: null } })
    await waitFor(() => expect(screen.getByText('SUPER_ADMIN')).toBeInTheDocument())
  })
})
