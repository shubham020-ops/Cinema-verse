import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import TitleDetail from './TitleDetail'
import { tmdbRepository } from '../services/repositories/tmdbRepository'

vi.mock('../services/repositories/tmdbRepository', () => ({ tmdbRepository: { detail: vi.fn() } }))
vi.mock('../context/WatchlistContext', () => ({ useWatchlist: () => ({ has: () => false, toggle: vi.fn() }) }))
vi.mock('../components/movie/FavoriteButton', () => ({ FavoriteButton: () => null }))
vi.mock('../components/movie/MovieRow', () => ({ MovieRow: ({ title }) => <h2>{title}</h2> }))

describe('TMDB title details', () => {
  it('renders TV facts and distinct related shelves, using the local playback ID', async () => {
    tmdbRepository.detail.mockResolvedValue({ success: true, data: {
      id: 'tmdb-tv-42', tmdbId: 42, mediaType: 'tv', source: 'tmdb', type: 'Series', title: 'A series',
      seasonCount: 3, episodeCount: 20, networks: [{ name: 'Network' }], genres: [{ name: 'Drama' }],
      localTitle: { id: 'local-42', hasStream: true }, credits: { cast: [{ name: 'Actor' }] },
      similar: [{ id: 'tmdb-tv-43', title: 'Similar' }], recommendations: [{ id: 'tmdb-tv-44', title: 'Recommendation' }],
    } })
    render(<MemoryRouter initialEntries={['/catalog/tv/42']}><Routes><Route path="/catalog/:mediaType/:id" element={<TitleDetail />} /></Routes></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'A series' })).toBeInTheDocument()
    expect(screen.getByText('Network')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Play now' })).toHaveAttribute('href', '/watch/local-42')
    expect(screen.getByRole('button', { name: 'Watch Trailer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Similar titles' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recommended titles' })).toBeInTheDocument()
  })
})
