import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../context/AuthContext'
import { WatchlistProvider } from '../../context/WatchlistContext'
import { MovieCard } from './MovieCard'

const { watchlistRepository, authRepository } = vi.hoisted(() => ({
  watchlistRepository: { getAll: vi.fn(), add: vi.fn(), remove: vi.fn() },
  authRepository: { getSession: vi.fn() },
}))
vi.mock('../../services/repositories/watchlistRepository.js', () => ({ watchlistRepository }))
vi.mock('../../services/repositories/authRepository.js', () => ({ authRepository }))

const item = { id: 'api-film', title: 'API Film', type: 'Movie', year: 2026, duration: 100, rating: 8, genre: 'Drama' }
function setup(movie = item) { return render(<MemoryRouter><AuthProvider><WatchlistProvider><MovieCard item={movie} /></WatchlistProvider></AuthProvider></MemoryRouter>) }

describe('MovieCard', () => {
  beforeEach(() => {
    authRepository.getSession.mockReset().mockResolvedValue({ success: true, data: { user: { id: 'viewer-id', roles: ['USER'] } } })
    watchlistRepository.getAll.mockReset().mockResolvedValue({ success: true, data: [] })
    watchlistRepository.add.mockReset().mockResolvedValue({ success: true, data: item })
    watchlistRepository.remove.mockReset().mockResolvedValue({ success: true, data: null })
  })

  it('links to its title details', () => {
    setup()
    expect(screen.getByRole('link', { name: 'View API Film' })).toHaveAttribute('href', '/movie/api-film')
  })

  it('renders object and array genre metadata by its display names', () => {
    setup({ id: 'genre-film', title: 'Genre Film', type: 'Movie', genre: { id: 'g1', name: 'Drama', slug: 'drama' }, categories: [{ id: 'g2', name: 'Mystery', slug: 'mystery' }] })
    expect(document.querySelector('.card-copy p')).toHaveTextContent('Drama, Mystery')
  })

  it('renders a card when optional metadata is missing or malformed', () => {
    setup({ id: 'sparse-film', title: 'Sparse Film', genre: { id: 'bad-genre' } })
    expect(screen.getByRole('link', { name: 'View Sparse Film' })).toBeInTheDocument()
    expect(document.querySelector('.card-copy p')).toHaveTextContent('— · — · Feature')
  })

  it('adds and removes a title through the watchlist API', async () => {
    setup()
    await waitFor(() => expect(watchlistRepository.getAll).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Add API Film to My List' }))
    expect(await screen.findByRole('button', { name: 'Remove API Film from My List' })).toBeInTheDocument()
    await waitFor(() => expect(watchlistRepository.add).toHaveBeenCalledWith('api-film'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove API Film from My List' }))
    await waitFor(() => expect(watchlistRepository.remove).toHaveBeenCalledWith('api-film'))
    expect(screen.getByRole('button', { name: 'Add API Film to My List' })).toBeInTheDocument()
  })

  it('does not call the watchlist API for an anonymous visitor', async () => {
    authRepository.getSession.mockResolvedValue({ success: true, data: { user: null } })
    setup()
    await waitFor(() => expect(authRepository.getSession).toHaveBeenCalled())
    expect(watchlistRepository.getAll).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Add API Film to My List' }))
    expect(watchlistRepository.add).not.toHaveBeenCalled()
  })
})
