import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import Catalog from './Catalog'

vi.mock('../services/repositories/tmdbRepository', () => ({
  tmdbRepository: { discover: vi.fn(), genres: vi.fn(), search: vi.fn() },
}))
vi.mock('../components/movie/MovieCard', () => ({
  MovieCard: ({ item }) => <div>{item.title}</div>,
  PosterArt: () => null,
}))
vi.mock('../components/movie/MovieRow', () => ({ MovieRow: () => null }))

describe('dynamic catalog navigation', () => {
  beforeEach(() => {
    tmdbRepository.genres.mockReset().mockResolvedValue({ success: true, data: [{ id: 28, name: 'Action' }, { id: 18, name: 'Drama' }] })
    tmdbRepository.discover.mockReset().mockResolvedValue({ success: true, data: { items: [{ id: 'tmdb-movie-1', title: 'A title' }], totalPages: 2 } })
    tmdbRepository.search.mockReset()
  })
  it.each([['movies', 'movie'], ['tv', 'tv'], ['series', 'tv']])('uses the correct media type for %s', async (kind, type) => {
    render(<Catalog kind={kind} />)
    await waitFor(() => expect(tmdbRepository.discover).toHaveBeenCalledWith(type, expect.objectContaining({ strategy: 'discover' }), expect.anything()))
    expect(tmdbRepository.genres).toHaveBeenCalledWith(type, expect.anything())
  })
  it('filters by the returned genre ID and stops after the final page', async () => {
    render(<Catalog kind="movies" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Action' }))
    await waitFor(() => expect(tmdbRepository.discover).toHaveBeenCalledWith('movie', expect.objectContaining({ genreId: '28' }), expect.anything()))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Load more titles' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Load more titles' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more titles' })).not.toBeInTheDocument())
    expect(document.querySelector('.movie-grid').children).toHaveLength(1)
  })
})

