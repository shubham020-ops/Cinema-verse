import { useEffect } from 'react'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Toaster } from 'react-hot-toast'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { WatchlistProvider } from '../context/WatchlistContext'
import { AuthProvider } from '../context/AuthContext'
import { PlayerProvider } from '../context/PlayerContext'

gsap.registerPlugin(ScrollTrigger)

function SmoothScroll() {
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    if (reducedMotion) return undefined
    const lenis = new Lenis({ duration: 1.05, smoothWheel: true, syncTouch: false, anchors: true })
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (time) => lenis.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => { gsap.ticker.remove(tick); lenis.destroy() }
  }, [reducedMotion])
  return null
}

export function AppProviders({ children }) {
  return <AuthProvider><WatchlistProvider><PlayerProvider><SmoothScroll />{children}<Toaster position="top-center" toastOptions={{ duration: 2800, style: { background: '#20232c', color: '#fff', border: '1px solid rgba(255,255,255,.1)' } }} /></PlayerProvider></WatchlistProvider></AuthProvider>
}
