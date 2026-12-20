import { useEffect, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { Clapperboard } from 'lucide-react'

const KEY = 'cineverse.introSeen.v1'
const REPLAY = 'cineverse:replay-intro'

export function CinematicIntro() {
  const root = useRef(null)
  const [visible, setVisible] = useState(() => { try { return !sessionStorage.getItem(KEY) } catch { return true } })
  useEffect(() => {
    const replay = () => setVisible(true)
    window.addEventListener(REPLAY, replay)
    return () => window.removeEventListener(REPLAY, replay)
  }, [])
  useGSAP(() => {
    if (!visible) return undefined
    const rootNode = root.current
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.inOut' }, onComplete: () => {
        try { sessionStorage.setItem(KEY, '1'); sessionStorage.removeItem('cineverse.replayIntro') } catch {}
        setVisible(false)
      } })
      if (reduced) {
        tl.fromTo('.intro-brand', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }).to('.intro-progress span', { scaleX: 1, duration: 0.35 }).to(rootNode, { autoAlpha: 0, duration: 0.2 })
      } else {
        tl.fromTo('.intro-glow', { scale: 0.2, opacity: 0 }, { scale: 1.4, opacity: 0.78, duration: 1.05 })
          .fromTo('.film-frame', { xPercent: 130, rotationY: 30, opacity: 0 }, { xPercent: -12, rotationY: -8, opacity: 0.56, duration: 1.05, stagger: 0.08 }, '-=0.42')
          .fromTo('.intro-brand', { y: 18, autoAlpha: 0, scale: 0.92 }, { y: 0, autoAlpha: 1, scale: 1, duration: 0.55 }, '-=0.35')
          .fromTo('.intro-tagline', { y: 9, autoAlpha: 0, letterSpacing: '0.42em' }, { y: 0, autoAlpha: 1, letterSpacing: '0.28em', duration: 0.42 }, '-=0.22')
          .to('.intro-progress span', { scaleX: 1, duration: 1.1, ease: 'power1.inOut' }, '-=0.15')
          .to('.intro-brand', { scale: 1.08, autoAlpha: 0, duration: 0.38 }, '+=0.06')
          .to(rootNode, { autoAlpha: 0, duration: 0.45 }, '-=0.16')
      }
    }, rootNode)
    return () => ctx.revert()
  }, { scope: root, dependencies: [visible], revertOnUpdate: true })
  if (!visible) return null
  return <div className="cinematic-intro" ref={root} aria-label="Cineverse intro"><div className="intro-grain" /><div className="intro-glow" /><div className="film-rail film-rail-top">{Array.from({ length: 8 }, (_, i) => <span key={i} />)}</div><div className="film-strip">{Array.from({ length: 5 }, (_, i) => <span className={`film-frame frame-${i}`} key={i}><i /><b /><i /></span>)}</div><div className="intro-brand"><span className="intro-icon"><Clapperboard size={29} /></span><span>CINE<span>VERSE</span></span></div><p className="intro-tagline">ENTER THE WORLD OF CINEMA</p><div className="intro-progress"><span /></div><div className="film-rail film-rail-bottom">{Array.from({ length: 8 }, (_, i) => <span key={i} />)}</div></div>
}

export const replayIntro = () => { try { sessionStorage.removeItem(KEY); sessionStorage.setItem('cineverse.replayIntro', '1') } catch {}; window.dispatchEvent(new Event(REPLAY)); window.scrollTo({ top: 0, behavior: 'smooth' }) }
