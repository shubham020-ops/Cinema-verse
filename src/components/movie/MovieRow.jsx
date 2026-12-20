import { useRef } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { A11y, Keyboard, Navigation } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'
import { MovieCard } from './MovieCard'

gsap.registerPlugin(ScrollTrigger)

export function MovieRow({ title, eyebrow, items = [], progress = false, ranked = false, to }) {
  const sectionRef = useRef(null)
  const reducedMotion = useReducedMotion()
  useGSAP(() => {
    if (reducedMotion) return undefined
    const cards = gsap.utils.toArray('.movie-card', sectionRef.current)
    gsap.from(cards, { y: 16, autoAlpha: 0, duration: 0.48, stagger: 0.045, ease: 'power2.out', scrollTrigger: { trigger: sectionRef.current, start: 'top 88%', once: true } })
    return undefined
  }, { scope: sectionRef, dependencies: [items.length, reducedMotion], revertOnUpdate: true })
  if (!items.length) return null
  return <section className="content-row section-shell" ref={sectionRef}>
    <div className="row-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>{to && <Link className="see-all" to={to}>Explore all <ArrowRight size={15} /></Link>}</div>
    <Swiper className="movie-swiper" modules={[Navigation, Keyboard, A11y]} navigation keyboard={{ enabled: true }} slidesPerView={2.15} spaceBetween={13} breakpoints={{ 480: { slidesPerView: 2.65, spaceBetween: 16 }, 640: { slidesPerView: 3.55, spaceBetween: 18 }, 900: { slidesPerView: 4.7, spaceBetween: 20 }, 1200: { slidesPerView: 5.7, spaceBetween: 22 }, 1540: { slidesPerView: 6.6, spaceBetween: 24 } }}>
      {items.map((item, index) => <SwiperSlide key={item.id}><MovieCard item={item} progress={progress} rank={ranked ? String(index + 1) : null} /></SwiperSlide>)}
    </Swiper>
  </section>
}
