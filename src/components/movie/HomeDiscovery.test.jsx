import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HomeDiscovery } from './HomeDiscovery'

vi.mock('./MovieRow', () => ({ MovieRow: ({ title }) => <div>Row: {title}</div> }))
vi.mock('./CoverflowShelf', () => ({ CoverflowShelf: ({ title }) => <div>Coverflow: {title}</div> }))
vi.mock('../../services/repositories/tmdbRepository', () => ({
  tmdbRepository: {
    genres: async () => ({ success: true, data: [] }),
    recommended: async (type) => ({ success: true, data: { items: [{ id: 'recommended-' + type }] } }),
    discover: async (type, params) => ({ success: true, data: { items: [{ id: JSON.stringify([type, params]) }] } }),
  },
}))

afterEach(() => vi.unstubAllGlobals())

describe('HomeDiscovery placement', () => {
  it('uses coverflow only for Recommended Movies', async () => {
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback) { this.callback = callback }
      observe() { this.callback([{ isIntersecting: true }]) }
      disconnect() {}
    })
    render(<HomeDiscovery />)
    expect(await screen.findByText('Coverflow: Recommended Movies')).toBeInTheDocument()
    expect(await screen.findByText('Row: Trending in India')).toBeInTheDocument()
    expect(screen.getAllByText(/^Coverflow:/)).toHaveLength(1)
    expect(await screen.findByText('Row: Recommended TV Shows')).toBeInTheDocument()
  })
})
