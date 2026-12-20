import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { tmdbRepository } from '../../services/repositories/tmdbRepository'
import { TrailerModal } from './TrailerModal'

vi.mock('../../services/repositories/tmdbRepository', () => ({ tmdbRepository: { videos: vi.fn() } }))

describe('trailer dialog', () => {
  it('plays a validated trailer on opening and closes with Escape', async () => {
    tmdbRepository.videos.mockResolvedValue({ success: true, data: [{ key: 'abcdefghijk', name: 'Official trailer' }] })
    const close = vi.fn()
    const { unmount } = render(<TrailerModal item={{ title: 'Show', mediaType: 'tv', tmdbId: 42 }} onClose={close} />)
    const frame = await screen.findByTitle('Official trailer')
    expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1')
    expect(tmdbRepository.videos).toHaveBeenCalledWith('tv', 42, expect.anything())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(close).toHaveBeenCalledOnce()
    unmount()
    expect(screen.queryByTitle('Official trailer')).not.toBeInTheDocument()
  })
  it('shows an unavailable state for missing or invalid keys', async () => {
    tmdbRepository.videos.mockResolvedValue({ success: true, data: [{ key: 'invalid' }] })
    render(<TrailerModal item={{ title: 'Movie', tmdbId: 1 }} onClose={() => {}} />)
    expect(await screen.findByText('No trailer is available for this title.')).toBeInTheDocument()
    expect(document.querySelector('iframe')).toBeNull()
  })
})
