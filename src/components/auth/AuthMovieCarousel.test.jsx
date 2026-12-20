import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthMovieCarousel } from './AuthMovieCarousel'

vi.mock('../../services/api/request', () => ({ apiRequest: vi.fn(async () => ({
  success: true, data: [
    { id: '1', title: 'First film', backdropUrl: 'https://image.tmdb.org/1.jpg', rating: 8 },
    { id: '2', title: 'Second film', posterUrl: 'https://image.tmdb.org/2.jpg', rating: 7 },
  ],
})) }))
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

afterEach(() => vi.useRealTimers())
describe('authentication carousel', () => {
  it('rotates live results after two seconds', async () => {
    vi.useFakeTimers()
    await act(async () => { render(<AuthMovieCarousel />) })
    expect(screen.getByText('First film')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByText('Second film')).toBeInTheDocument()
  })
})
