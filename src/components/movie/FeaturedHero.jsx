import { useEffect, useRef, useState } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { A11y, Autoplay, EffectFade, Keyboard, Pagination } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'
import { BookmarkPlus, ChevronLeft, ChevronRight, Info, Play, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { titlePath } from '../../services/repositories/tmdbRepository'
import { TrailerModal } from './TrailerModal'
import { useWatchlist } from '../../context/WatchlistContext'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { safeMediaUrl } from '../../utils/safeMediaUrl'
import { displayLabels, displayText } from '../../utils/movieMetadata'
import { trackActivity } from '../../services/repositories/activityRepository'

function HeroImage({ item, eager }) {
  const backdrop = safeMediaUrl(item.backdropUrl)
  const poster = safeMediaUrl(item.posterUrl)
  const [failed, setFailed] = useState([])
  const [loaded, setLoaded] = useState('')
  const src = backdrop && !failed.includes(backdrop) ? backdrop : poster && !failed.includes(poster) ? poster : ''
  return <div className={`hero-backdrop ${src === poster && poster ? 'hero-poster-fallback' : ''} ${src && loaded !== src ? 'hero-image-loading' : ''}`}>
    {src && <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} fetchpriority={eager ? 'high' : 'auto'} onLoad={() => setLoaded(src)} onError={() => setFailed((previous) => [...previous, src])} />}
  </div>
}

function HeroCopy({ item, active }) {
  const { toggle, has } = useWatchlist()
  const [trailer, setTrailer] = useState(false)
  const saved = has(item.id)
  const title = displayText(item.title) || 'Untitled story'
  const duration = displayText(item.duration)
  const seasons = displayText(item.seasonCount)
  const runtime = item.type === 'Series' ? seasons && `${seasons} seasons` : duration && `${duration} min`
  const tags = [...new Set([...displayLabels(item.genres || item.genre), ...displayLabels(item.language), ...displayLabels(item.quality)])]
  return <div className="hero-copy">
    <span className="hero-kicker"><i /> CINEVERSE {item.original ? 'ORIGINAL' : 'FEATURED'}</span>
    <h1>{title}</h1>
    <div className="hero-metadata">
      {Number(item.rating) > 0 && <span className="hero-rating"><Star size={14} fill="currentColor" /> {Number(item.rating).toFixed(1)}</span>}
      {[displayText(item.year), displayText(item.type), runtime, displayText(item.certification)].filter(Boolean).map((value) => <span key={value}>{value}</span>)}
    </div>
    <p className="hero-description">{displayText(item.description)}</p>
    <div className="hero-tags">{tags.slice(0, 5).map((tag) => <span key={tag}>{tag}</span>)}</div>
    <div className="hero-actions">
      {item.source !== 'tmdb' && (item.hasStream === false ? <button className="button button-secondary" disabled><Play size={17} /> Playback unavailable</button> :
        <Link tabIndex={active ? undefined : -1} to={`/watch/${item.id}`} onClick={() => trackActivity(item.id, 'play_click')} className="button button-primary"><Play size={17} fill="currentColor" /> Play now</Link>)}
      <button tabIndex={active ? undefined : -1} className="button button-glass" onClick={() => setTrailer(true)}><Play size={17} /> Watch Trailer</button>
      <Link tabIndex={active ? undefined : -1} to={titlePath(item)} className="button button-glass"><Info size={17} /> More Details</Link>
      {item.source !== 'tmdb' && <button tabIndex={active ? undefined : -1} className={`hero-save ${saved ? 'saved' : ''}`} onClick={() => toggle(item)} aria-label={saved ? `Remove ${title} from My List` : `Add ${title} to My List`}><BookmarkPlus size={18} /> <span>{saved ? 'In My List' : 'My List'}</span></button>}
      {trailer && <TrailerModal item={item} onClose={() => setTrailer(false)} />}
    </div>
  </div>
}

export function FeaturedHero({ items = [] }) {
  const ref = useRef(null)
  const swiper = useRef(null)
  const hovered = useRef(false)
  const focused = useRef(false)
  const [active, setActive] = useState(0)
  const reduced = useReducedMotion()
  const { contextSafe } = useGSAP(() => {
    if (!reduced) gsap.fromTo('.swiper-slide-active .hero-copy > *', { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, stagger: 0.05 })
  }, { scope: ref, dependencies: [reduced, items.length] })
  useEffect(() => {
    const next = items[(active + 1) % items.length]
    const url = safeMediaUrl(next?.backdropUrl) || safeMediaUrl(next?.posterUrl)
    if (url) { const image = new window.Image(); image.src = url }
  }, [active, items])
  const animate = contextSafe(() => {
    if (!reduced) gsap.fromTo('.swiper-slide-active .hero-copy > *', { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, stagger: 0.05, ease: 'power2.out', overwrite: true })
  })
  const updateAutoplay = () => {
    if (hovered.current || focused.current || reduced || items.length < 2) swiper.current?.autoplay?.stop()
    else swiper.current?.autoplay?.start()
  }
  if (!items.length) return null
  return <section className="featured-hero" ref={ref} aria-label="Featured titles"
    onMouseEnter={() => { hovered.current = true; updateAutoplay() }} onMouseLeave={() => { hovered.current = false; updateAutoplay() }}
    onFocusCapture={() => { focused.current = true; updateAutoplay() }}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { focused.current = false; updateAutoplay() } }}>
    <Swiper modules={[Autoplay, EffectFade, Pagination, Keyboard, A11y]} effect="fade" fadeEffect={{ crossFade: true }}
      autoplay={!reduced && items.length > 1 ? { delay: 7500, disableOnInteraction: false } : false}
      speed={reduced ? 0 : 700} rewind keyboard={{ enabled: true, onlyInViewport: true }} allowTouchMove={items.length > 1}
      pagination={items.length > 1 ? { clickable: true } : false} onSwiper={(instance) => { swiper.current = instance }}
      onSlideChange={(instance) => setActive(instance.realIndex)} onSlideChangeTransitionStart={animate}>
      {items.map((item, index) => <SwiperSlide key={item.id} aria-hidden={index !== active}>
        <HeroImage key={item.id} item={item} eager={index === 0} />
        <div className="hero-scrim" /><div className="hero-content section-shell"><HeroCopy item={item} active={index === active} /></div>
      </SwiperSlide>)}
    </Swiper>
    {items.length > 1 && <div className="hero-controls">
      <button type="button" aria-label="Previous featured title" onClick={() => swiper.current?.slidePrev()}><ChevronLeft size={19} /></button>
      <span aria-live="off">{String(active + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span>
      <button type="button" aria-label="Next featured title" onClick={() => swiper.current?.slideNext()}><ChevronRight size={19} /></button>
    </div>}
    <div className="hero-bottom-gradient" />
  </section>
}

