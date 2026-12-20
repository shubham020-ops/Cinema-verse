import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { movieRepository } = vi.hoisted(() => ({
  movieRepository: { getById: vi.fn(), getAllTitles: vi.fn(), getPlayback: vi.fn() },
}))
vi.mock('../services/repositories/movieRepository', () => ({ movieRepository }))
vi.mock('../services/repositories/historyRepository', () => ({ historyRepository: {
  saveProgress: vi.fn(), getAll: vi.fn(async () => ({ success: true, data: { items: [] } })),
} }))
vi.mock('../services/repositories/activityRepository', () => ({ trackActivity: vi.fn() }))
vi.mock('../context/PlayerContext', () => ({
  usePlayer: () => ({ preferences: { speed: 1 }, updatePreference: vi.fn() }),
}))
import Watch from './Watch'

describe('episode playback', () => {
  beforeEach(() => {
    movieRepository.getById.mockReset().mockResolvedValue({ success: true, data: {
      id: 'series', title: 'Series', type: 'Series',
      seasons: [{ id: 'season', episodes: [{ id: 'one' }, { id: 'two' }, { id: 'three' }] }],
    } })
    movieRepository.getAllTitles.mockReset().mockResolvedValue({ success: true, data: [] })
    movieRepository.getPlayback.mockReset()
  })

  it('keeps the latest selected episode when responses arrive out of order', async () => {
    let resolveSecond
    movieRepository.getPlayback.mockImplementation((_id, episode) => {
      if (episode === 'two') return new Promise((resolve) => { resolveSecond = resolve })
      return Promise.resolve({ success: true, data: { url: `https://example.com/${episode}.mp4` } })
    })
    const { container } = render(<MemoryRouter initialEntries={['/watch/series']}><Routes>
      <Route path="/watch/:id" element={<Watch />} />
    </Routes></MemoryRouter>)
    const select = await screen.findByRole('combobox', { name: 'Choose episode' })
    await waitFor(() => expect(container.querySelector('video')).toHaveAttribute('src', 'https://example.com/one.mp4'))
    fireEvent.change(select, { target: { value: 'two' } })
    fireEvent.change(select, { target: { value: 'three' } })
    await waitFor(() => expect(container.querySelector('video')).toHaveAttribute('src', 'https://example.com/three.mp4'))
    await act(async () => resolveSecond({ success: true, data: { url: 'https://example.com/two.mp4' } }))
    expect(container.querySelector('video')).toHaveAttribute('src', 'https://example.com/three.mp4')
  })
})
