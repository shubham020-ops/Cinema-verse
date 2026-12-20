import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { movieRepository, reviewsRepository, watchlistRepository } = vi.hoisted(() => ({
  movieRepository: { getById: vi.fn(), getAllTitles: vi.fn() },
  reviewsRepository: { getByTitle: vi.fn() },
  watchlistRepository: { getAll: vi.fn() },
}))
vi.mock('../services/repositories/movieRepository.js', () => ({ movieRepository }))
vi.mock('../services/repositories/reviewsRepository.js', () => ({ reviewsRepository }))
vi.mock('../services/repositories/watchlistRepository.js', () => ({ watchlistRepository }))
vi.mock('../components/movie/MovieRow', () => ({ MovieRow: () => null }))

import TitleDetail from './TitleDetail'
import { WatchlistProvider } from '../context/WatchlistContext'

describe('TitleDetail cast and crew tab', () => {
  beforeEach(() => {
    movieRepository.getById.mockReset().mockResolvedValue({ success: true, data: {
      id: 'feature-1', title: 'Feature', type: 'Movie', cast: [{ name: 'Asha Actor' }, null], crew: 'Ravi Crew',
    } })
    movieRepository.getAllTitles.mockReset().mockResolvedValue({ success: true, data: [] })
    reviewsRepository.getByTitle.mockReset().mockResolvedValue({ success: true, data: [] })
    watchlistRepository.getAll.mockReset().mockResolvedValue({ success: true, data: [] })
  })

  it('renders array cast and string crew metadata without crashing', async () => {
    render(<MemoryRouter initialEntries={['/movie/feature-1']}><WatchlistProvider><Routes><Route path="/movie/:id" element={<TitleDetail />} /></Routes></WatchlistProvider></MemoryRouter>)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Feature' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('tab', { name: 'Cast & crew' }))
    expect(screen.getByText('Asha Actor')).toBeInTheDocument()
    expect(screen.getByText('Ravi Crew')).toBeInTheDocument()
  })

  it('renders object genres, category arrays, and object metadata by their display names', async () => {
    movieRepository.getById.mockResolvedValueOnce({ success: true, data: {
      id: 'feature-2', title: 'Metadata Feature', type: 'Movie', year: 2025, duration: 104,
      genre: { id: 'g1', name: 'Drama', slug: 'drama' },
      categories: [{ id: 'g2', name: 'Mystery', slug: 'mystery' }],
      language: { id: 'en', name: 'English', slug: 'en' }, quality: { name: '4K' },
      country: [{ name: 'Canada' }], tags: [{ name: 'Festival selection' }],
      productionCompanies: [{ id: 'studio-1', name: 'Cine Studio' }],
    } })
    movieRepository.getAllTitles.mockResolvedValueOnce({ success: true, data: [
      { id: 'related-1', genre: { id: 'g1', name: 'Drama', slug: 'drama' } },
    ] })
    reviewsRepository.getByTitle.mockResolvedValueOnce({ success: true, data: [
      { id: 'review-1', title: { id: 'review-title', name: 'A thoughtful review' }, authorName: { id: 'viewer-1', name: 'Viewer One' }, body: { text: 'A lovely story.' }, createdAt: '2025-05-10T00:00:00.000Z' },
    ] })

    render(<MemoryRouter initialEntries={['/movie/feature-2']}><WatchlistProvider><Routes><Route path="/movie/:id" element={<TitleDetail />} /></Routes></WatchlistProvider></MemoryRouter>)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Metadata Feature' })).toBeInTheDocument())

    expect(document.querySelector('.detail-subtitle')).toHaveTextContent('Drama, Mystery')
    expect(screen.getByText('Festival selection')).toBeInTheDocument()
    expect(screen.getAllByText('4K')).toHaveLength(2)
    expect(screen.getByText('Canada')).toBeInTheDocument()
    expect(screen.getAllByText('English')).toHaveLength(2)

    fireEvent.click(screen.getByRole('tab', { name: 'Reviews' }))
    expect(screen.getByRole('heading', { name: 'A thoughtful review' })).toBeInTheDocument()
    expect(screen.getByText('A lovely story.')).toBeInTheDocument()
    expect(screen.getByText('Viewer One', { exact: false })).toBeInTheDocument()
  })

  it('renders useful fallbacks when optional movie fields are absent or malformed', async () => {
    movieRepository.getById.mockResolvedValueOnce({ success: true, data: {
      id: 'sparse-feature', title: 'Sparse Feature', genre: { id: 'genre-without-name' },
      tags: [{ id: 'tag-without-label' }], quality: null, language: undefined, country: {},
      cast: null, crew: [{ id: 'crew-without-name', job: { id: 'job-without-name' } }],
    } })
    render(<MemoryRouter initialEntries={['/movie/sparse-feature']}><WatchlistProvider><Routes><Route path="/movie/:id" element={<TitleDetail />} /></Routes></WatchlistProvider></MemoryRouter>)

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Sparse Feature' })).toBeInTheDocument())
    expect(document.querySelector('.detail-subtitle')).toHaveTextContent('Cineverse · Feature · —')
    expect(screen.getByText('No synopsis has been provided yet.')).toBeInTheDocument()
  })
})
