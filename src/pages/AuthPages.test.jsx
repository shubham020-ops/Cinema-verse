import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  login: vi.fn(),
  adminLogin: vi.fn(),
  signup: vi.fn(),
  requestPasswordReset: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../services/repositories/authRepository', () => ({
  authRepository: { requestPasswordReset: auth.requestPasswordReset },
}))
vi.mock('../components/common/Logo', () => ({ Logo: () => <span>Cineverse</span> }))

import AuthPages from './AuthPages'

describe('AuthPages submission handling', () => {
  beforeEach(() => {
    auth.login.mockReset()
    auth.adminLogin.mockReset()
    auth.signup.mockReset()
    auth.requestPasswordReset.mockReset()
  })

  it('sends only one signup request while a submission is pending', async () => {
    let resolveSignup
    auth.signup.mockReturnValue(new Promise((resolve) => { resolveSignup = resolve }))
    render(<MemoryRouter><AuthPages mode="signup" /></MemoryRouter>)

    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Viewer One' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'viewer@example.com' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'a-long-password-123' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'a-long-password-123' } })
    fireEvent.click(screen.getByRole('checkbox'))

    const form = screen.getByRole('button', { name: 'Create account' }).closest('form')
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(auth.signup).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveSignup({ success: false, message: 'Rate limited.' })
      await Promise.resolve()
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Rate limited.')
  })

  it('requires accepting terms before creating an account', () => {
    render(<MemoryRouter><AuthPages mode="signup" /></MemoryRouter>)

    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Viewer One' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'viewer@example.com' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'a-long-password-123' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'a-long-password-123' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form'))

    expect(screen.getByText('Accept the terms to create an account.')).toBeInTheDocument()
    expect(auth.signup).not.toHaveBeenCalled()
  })

  it('routes a successful administrator login to the admin dashboard', async () => {
    auth.adminLogin.mockResolvedValue({ success: true, data: { user: { id: 'admin-1', roles: ['SUPER_ADMIN'] } } })
    render(<MemoryRouter initialEntries={['/admin/login']}><Routes>
      <Route path="/admin/login" element={<AuthPages mode="admin-login" />} />
      <Route path="/admin/dashboard" element={<h1>Admin dashboard</h1>} />
      <Route path="/home" element={<h1>Regular home</h1>} />
    </Routes></MemoryRouter>)

    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'admin@example.com' } })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'a-long-password-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to Admin' }))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Admin dashboard' })).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Regular home' })).not.toBeInTheDocument()
    expect(auth.adminLogin).toHaveBeenCalledWith('admin@example.com', 'a-long-password-123')
  })
})
