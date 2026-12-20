import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RouteErrorBoundary } from './RouteErrorBoundary'

describe('RouteErrorBoundary', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows friendly navigation after a route failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter([
      { path: '/', loader: () => { throw new Error('diagnostic-only test failure') }, hydrateFallbackElement: <div>Loading route</div>, element: <h1>Unreachable route</h1>, errorElement: <RouteErrorBoundary /> },
      { path: '/movies', element: <h1>Movie collection</h1> },
    ], { initialEntries: ['/'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('heading', { name: 'We couldn’t open this page.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse movies' })).toHaveAttribute('href', '/movies')
    expect(console.error).toHaveBeenCalledWith('[Cineverse] Route rendering failed', expect.objectContaining({ message: 'diagnostic-only test failure' }))
  })
})
