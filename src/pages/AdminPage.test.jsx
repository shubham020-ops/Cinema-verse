import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository } = vi.hoisted(() => ({ repository: {
  getTitles: vi.fn(), getCategories: vi.fn(), searchTMDB: vi.fn(), previewTMDB: vi.fn(), importTMDB: vi.fn(), getImportJob: vi.fn(),
} }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin', roles: ['ADMIN'] }, loading: false }) }))
vi.mock('../services/repositories/adminRepository', () => ({ adminRepository: repository }))
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }))
import AdminPage from './AdminPage'

describe('admin TMDB category selection', () => {
  beforeEach(() => {
    repository.getTitles.mockResolvedValue({ success: true, data: [] })
    repository.getCategories.mockResolvedValue({ success: true, data: [{ id: 'action', name: 'Action' }, { id: 'adventure', name: 'Adventure' }] })
    repository.searchTMDB.mockResolvedValue({ success: true, data: { items: [{ tmdbId: 42, mediaType: 'tv', title: 'A series' }] } })
    repository.previewTMDB.mockResolvedValue({ success: true, data: { tmdbId: 42, type: 'SERIES', title: 'A series', genres: ['Drama'] } })
    repository.importTMDB.mockResolvedValue({ success: true, data: { id: 'job', status: 'COMPLETED' } })
  })
  it('sends the selected site categories for a TV import without changing TMDB genres', async () => {
    render(<AdminPage />)
    fireEvent.change(screen.getByPlaceholderText('Search movies or TV shows'), { target: { value: 'A series' } })
    fireEvent.change(within(screen.getByRole('region', { name: 'Search and import' })).getByRole('combobox', { name: 'Type' }), { target: { value: 'tv' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search TMDB' }))
    fireEvent.click(await screen.findByRole('button', { name: /A series/ }))
    const action = await screen.findByRole('button', { name: 'Action' })
    fireEvent.click(action)
    expect(action).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Adventure' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mark ready to publish' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to Cineverse' }))
    await waitFor(() => expect(repository.importTMDB).toHaveBeenCalledWith(42, 'tv', ['action', 'adventure']))
    expect(screen.getByText('Drama', { exact: false })).toBeInTheDocument()
  })
})
