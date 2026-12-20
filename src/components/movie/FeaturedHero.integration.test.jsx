import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../context/WatchlistContext', () => ({ useWatchlist: () => ({ has: () => false, toggle: vi.fn() }) }))
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
vi.mock('@gsap/react', () => ({ useGSAP: () => ({ contextSafe: (fn) => fn }) }))
vi.mock('gsap', () => ({ default: { fromTo: vi.fn() } }))
import { FeaturedHero } from './FeaturedHero'

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

describe('featured carousel with Swiper', () => {
  it('changes the active slide and its image together using the navigation controls', () => {
    vi.spyOn(window.Element.prototype, 'clientWidth', 'get').mockReturnValue(1024)
    vi.spyOn(window.Element.prototype, 'clientHeight', 'get').mockReturnValue(700)
    const items = [
      { id: 'one', title: 'First story', backdropUrl: 'https://example.com/one.jpg' },
      { id: 'two', title: 'Second story', backdropUrl: 'https://example.com/two.jpg' },
    ]
    render(<MemoryRouter><FeaturedHero items={items} /></MemoryRouter>)
    const active = () => document.querySelector('.swiper-slide-active')
    expect(active().querySelector('h1')).toHaveTextContent('First story')
    fireEvent.click(screen.getByRole('button', { name: 'Next featured title' }))
    expect(active().querySelector('h1')).toHaveTextContent('Second story')
    expect(active().querySelector('img')).toHaveAttribute('src', items[1].backdropUrl)
    fireEvent.click(screen.getByRole('button', { name: 'Previous featured title' }))
    expect(active().querySelector('h1')).toHaveTextContent('First story')
  })
})
