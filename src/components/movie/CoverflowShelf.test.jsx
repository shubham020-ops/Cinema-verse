import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { CoverflowShelf } from './CoverflowShelf'

vi.mock('../../context/WatchlistContext', () => ({ useWatchlist: () => ({ has: () => false, toggle: vi.fn() }) }))
vi.mock('./MovieRow', () => ({ MovieRow: ({ title }) => <div>{title} fallback</div> }))

const items = Array.from({ length: 7 }, (_, i) => ({
  id: 'film-' + i, title: 'Film ' + i, posterUrl: '/poster-' + i + '.jpg', hasStream: true,
}))

function renderShelf(data) {
  return render(<MemoryRouter><CoverflowShelf title="Recommended Movies" items={data} to="/movies" /></MemoryRouter>)
}

describe('CoverflowShelf', () => {
  it('keeps three cards before the coverflow and updates the selected title with keys', () => {
    renderShelf(items)
    expect(document.querySelectorAll('.coverflow-first-cards .movie-card')).toHaveLength(3)
    expect(screen.getByRole('heading', { name: 'Film 3' })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('region', { name: 'Movie coverflow' }), { key: 'ArrowRight' })
    expect(screen.getByRole('heading', { name: 'Film 4' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/movie/film-4')
  })

  it('keeps the original row when artwork is incomplete', () => {
    renderShelf([...items.slice(0, 6), { ...items[6], posterUrl: '' }])
    expect(screen.getByText('Recommended Movies fallback')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Movie coverflow' })).not.toBeInTheDocument()
  })
})
