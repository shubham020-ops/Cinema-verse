import { useEffect, useState } from 'react'
import { apiRequest } from '../../services/api/request'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import './authCarousel.css'

let pending
let cached
let expires = 0
function featured() {
  if (cached && Date.now() < expires) return Promise.resolve(cached)
  if (!pending) pending = apiRequest('get', '/auth/featured-movies', { timeout: 60000 }).then((response) => {
    if (response.success && Array.isArray(response.data)) { cached = response.data; expires = Date.now() + 300000 }
    return cached || []
  }).finally(() => { pending = null })
  return pending
}

export function AuthMovieCarousel() {
  const [items, setItems] = useState([])
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState([])
  const [hidden, setHidden] = useState(document.hidden)
  const reduced = useReducedMotion()
  useEffect(() => {
    let active = true
    featured().then((data) => { if (active) setItems(data.filter((item) => item.backdropUrl || item.posterUrl)) })
    const onVisibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { active = false; document.removeEventListener('visibilitychange', onVisibility) }
  }, [])
  const imageFor = (item) => [item?.backdropUrl, item?.posterUrl].find((url) => url && !failed.includes(url))
  const usable = items.filter(imageFor)
  const current = usable[index % (usable.length || 1)]
  useEffect(() => {
    if (reduced || hidden || usable.length < 2) return undefined
    const timer = window.setInterval(() => setIndex((n) => (n + 1) % usable.length), 2000)
    return () => window.clearInterval(timer)
  }, [reduced, hidden, usable.length])
  useEffect(() => {
    if (hidden || usable.length < 2) return
    const next = usable[(index + 1) % usable.length]
    const image = new window.Image()
    image.src = imageFor(next)
  }, [index, hidden, usable.length, items, failed])
  return <div className="auth-art auth-carousel" aria-label="Indian cinema highlights">
    {usable.filter((_, i) => [index % usable.length, (index + 1) % usable.length, (index + usable.length - 1) % usable.length].includes(i)).map((item) => <img key={item.id} className={current?.id === item.id ? 'auth-slide active' : 'auth-slide'} src={imageFor(item)}
      alt="" decoding="async" onError={() => setFailed((old) => [...old, imageFor(item)])} />)}
    <div className="auth-carousel-shade" />
    <div className="auth-carousel-copy"><span className="eyebrow">INDIAN CINEMA</span>
      <strong>{current?.title || <>Every story<br />opens a door.</>}</strong>
      <span className="auth-art-caption">{current ? [current.year, current.originalLanguage?.toUpperCase(), current.rating > 0 ? '★ ' + current.rating.toFixed(1) : ''].filter(Boolean).join(' · ') : 'ENTER THE WORLD OF CINEMA'}</span>
    </div>
  </div>
}
