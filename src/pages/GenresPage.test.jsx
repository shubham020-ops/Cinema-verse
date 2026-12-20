import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { movieRepository, tmdbRepository } = vi.hoisted(() => ({
  movieRepository: { getByGenre: vi.fn(), getGenres: vi.fn() },
  tmdbRepository: { genres: vi.fn(), discover: vi.fn() },
}))
vi.mock('../services/repositories/movieRepository', () => ({ movieRepository }))
vi.mock('../services/repositories/tmdbRepository', () => ({ tmdbRepository }))
vi.mock('../components/movie/MovieCard', () => ({ MovieCard: ({ item }) => <div>{item.title}</div> }))
import GenresPage, { matchGenre } from './GenresPage'

describe('genre browsing', () => {
  beforeEach(() => {
    movieRepository.getByGenre.mockReset()
    movieRepository.getGenres.mockReset()
    tmdbRepository.genres.mockReset().mockResolvedValue({ success: false, code: 'TMDB_NOT_CONFIGURED' })
    tmdbRepository.discover.mockReset()
  })

  it('keeps the slug intact and loads subsequent pages', async () => {
    movieRepository.getByGenre
      .mockResolvedValueOnce({ success: true, data: [{ id: '1', title: 'First' }], meta: { pagination: { pages: 2 } } })
      .mockResolvedValueOnce({ success: true, data: [{ id: '2', title: 'Second' }], meta: { pagination: { pages: 2 } } })
    render(<MemoryRouter initialEntries={['/genre/science-fiction']}><Routes>
      <Route path="/genre/:slug" element={<GenresPage detail />} />
    </Routes></MemoryRouter>)
    expect(await screen.findByText('First')).toBeInTheDocument()
    expect(movieRepository.getByGenre).toHaveBeenCalledWith('science-fiction', { page: 1, type: 'movie', sort: 'popular' }, expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Load more titles' }))
    expect(await screen.findByText('Second')).toBeInTheDocument()
    expect(screen.getByText('First')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more titles' })).not.toBeInTheDocument())
  })

  it('shows an empty state when no genres exist', async () => {
    movieRepository.getGenres.mockResolvedValue({ success: true, data: [] })
    render(<MemoryRouter><GenresPage /></MemoryRouter>)
    expect(await screen.findByText('No genres available yet.')).toBeInTheDocument()
  })

  it.each(['animation', 'action', 'comedy', 'drama', 'horror', 'romance', 'thriller', 'science-fiction'])(
    'matches the %s movie genre from provider metadata', (slug) => {
      const name = slug === 'science-fiction' ? 'Science Fiction' : slug
      expect(matchGenre(slug, [{ id: 42, name }])).toEqual({ id: 42, name })
    },
  )

  it('uses the TV genre ID and preserves sorting in the URL', async () => {
    tmdbRepository.genres.mockImplementation(async (type) => ({ success: true, data: type === 'tv'
      ? [{ id: 10759, name: 'Action & Adventure' }] : [{ id: 28, name: 'Action' }] }))
    tmdbRepository.discover.mockResolvedValue({ success: true, data: { items: [{ id: 'tv-1', title: 'Show' }], totalPages: 1 } })
    render(<MemoryRouter initialEntries={['/genre/action?type=tv&sort=rating']}><Routes>
      <Route path="/genre/:slug" element={<GenresPage detail />} />
    </Routes></MemoryRouter>)
    expect(await screen.findByText('Show')).toBeInTheDocument()
    expect(tmdbRepository.discover).toHaveBeenCalledWith('tv', {
      strategy: 'discover', genreId: 10759, sort: 'rating', page: 1,
    }, expect.anything())
  })
})
