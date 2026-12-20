import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../context/WatchlistContext', () => ({ useWatchlist: () => ({ has: () => false, toggle: vi.fn() }) }))
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))
vi.mock('@gsap/react', () => ({ useGSAP: () => ({ contextSafe: (fn) => fn }) }))
vi.mock('gsap', () => ({ default: { fromTo: vi.fn() } }))
vi.mock('swiper/react', async () => {
  const React = await import('react')
  function Swiper({ children, onSwiper, onSlideChange, autoplay }) {
    const [index, setIndex] = React.useState(0)
    const current = React.useRef(0)
    const timer = React.useRef(null)
    const touch = React.useRef(0)
    React.useEffect(() => {
      const move = (delta) => {
        current.current = (current.current + delta + React.Children.count(children)) % React.Children.count(children)
        setIndex(current.current)
        onSlideChange?.({ realIndex: current.current })
      }
      const stop = () => { if (timer.current) window.clearInterval(timer.current); timer.current = null }
      const start = () => { stop(); if (autoplay) timer.current = window.setInterval(() => move(1), autoplay.delay) }
      onSwiper({ slideNext: () => move(1), slidePrev: () => move(-1), autoplay: { start, stop } })
      start()
      return stop
    }, [])
    return <div onTouchStart={(event) => { touch.current = event.touches[0].clientX }}
      onTouchEnd={(event) => {
        const delta = touch.current - event.changedTouches[0].clientX
        if (Math.abs(delta) > 30) {
          const button = document.querySelector(delta > 0 ? '[aria-label="Next featured title"]' : '[aria-label="Previous featured title"]')
          button?.click()
        }
      }}>{React.Children.toArray(children)[index]}</div>
  }
  return { Swiper, SwiperSlide: ({ children }) => <div>{children}</div> }
})
import { FeaturedHero } from './FeaturedHero'

const items = [
  { id: 'one', title: 'First story', backdropUrl: 'https://example.com/one.jpg', posterUrl: 'https://example.com/poster.jpg', genre: { name: 'Drama' }, type: 'Movie' },
  { id: 'two', title: 'Second story', backdropUrl: 'https://example.com/two.jpg', type: 'Series', seasonCount: 3 },
]
afterEach(() => vi.useRealTimers())
describe('featured carousel', () => {
  it('keeps the image and copy together through automatic, manual and swipe transitions', () => {
    vi.useFakeTimers()
    render(<MemoryRouter><FeaturedHero items={items} /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'First story' })).toBeInTheDocument()
    expect(document.querySelector('.hero-backdrop img')).toHaveAttribute('src', items[0].backdropUrl)
    act(() => vi.advanceTimersByTime(7500))
    expect(screen.getByRole('heading', { name: 'Second story' })).toBeInTheDocument()
    expect(document.querySelector('.hero-backdrop img')).toHaveAttribute('src', items[1].backdropUrl)
    fireEvent.click(screen.getByRole('button', { name: 'Previous featured title' }))
    expect(screen.getByRole('heading', { name: 'First story' })).toBeInTheDocument()
    const surface = document.querySelector('.hero-backdrop').parentElement.parentElement
    fireEvent.touchStart(surface, { touches: [{ clientX: 100 }] })
    fireEvent.touchEnd(surface, { changedTouches: [{ clientX: 20 }] })
    expect(screen.getByRole('heading', { name: 'Second story' })).toBeInTheDocument()
  })
  it('pauses on hover and falls back to the poster if a backdrop fails', () => {
    vi.useFakeTimers()
    render(<MemoryRouter><FeaturedHero items={items} /></MemoryRouter>)
    fireEvent.error(document.querySelector('.hero-backdrop img'))
    expect(document.querySelector('.hero-backdrop img')).toHaveAttribute('src', items[0].posterUrl)
    fireEvent.error(document.querySelector('.hero-backdrop img'))
    expect(document.querySelector('.hero-backdrop img')).toBeNull()
    const hero = screen.getByRole('region', { name: 'Featured titles' })
    fireEvent.mouseEnter(hero)
    act(() => vi.advanceTimersByTime(8000))
    expect(screen.getByRole('heading', { name: 'First story' })).toBeInTheDocument()
    fireEvent.mouseLeave(hero)
    act(() => vi.advanceTimersByTime(7500))
    expect(screen.getByRole('heading', { name: 'Second story' })).toBeInTheDocument()
  })
})
