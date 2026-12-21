import { useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { Navbar } from './Navbar'
import { Footer } from './Footer'
import { useReducedMotion } from '../../hooks/useReducedMotion'

export function MainLayout() {
  const routeRef = useRef(null)
  const { pathname } = useLocation()
  const authPage = ['/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/admin/login'].includes(pathname)
  const reducedMotion = useReducedMotion()
  useGSAP(() => {
    if (!reducedMotion) gsap.fromTo(routeRef.current, { autoAlpha: 0.76, y: 7 }, { autoAlpha: 1, y: 0, duration: 0.42, ease: 'power2.out' })
  }, { scope: routeRef, dependencies: [pathname, reducedMotion], revertOnUpdate: true })
  return <><a className="skip-link" href="#main-content">Skip to content</a>{!authPage && <Navbar />}<main id="main-content" tabIndex={-1}><div ref={routeRef}><Outlet /></div></main>{!authPage && <Footer />}</>
}

