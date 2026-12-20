import { useEffect, useRef, useState } from 'react'
import { MovieRow } from './MovieRow'
import { CoverflowShelf } from './CoverflowShelf'
import { tmdbRepository } from '../../services/repositories/tmdbRepository'

const shelves = [
  ['Trending Movies', 'movie', 'trending', '/movies'], ['Popular Movies', 'movie', 'popular', '/movies'],
  ['Top Rated Movies', 'movie', 'top', '/movies'], ['Recently Released Movies', 'movie', 'recent', '/movies'],
  ['Recommended Movies', 'movie', 'recommended', '/movies'],
  ['Trending TV Shows', 'tv', 'trending', '/tv-shows'], ['Popular TV Shows', 'tv', 'popular', '/tv-shows'],
  ['Top Rated TV Shows', 'tv', 'top', '/tv-shows'], ['Airing Today', 'tv', 'airing', '/tv-shows'],
  ['On The Air', 'tv', 'onair', '/tv-shows'], ['Recommended TV Shows', 'tv', 'recommended', '/tv-shows'],
  ['Trending Series', 'tv', 'trending', '/series'], ['Popular Series', 'tv', 'popular', '/series'],
  ['Top Rated Series', 'tv', 'top', '/series'], ['Ongoing Series', 'tv', 'onair', '/series'],
  ['Recently Released Series', 'tv', 'recent', '/series'], ['Recommended Series', 'tv', 'recommended', '/series'],
]

const indianShelves = [
  ['Trending in India', 'movie', 'trending', '/movies'],
  ['Popular Indian Movies', 'movie', 'popular', '/movies'],
  ['Indian Web Series', 'tv', 'trending', '/series'],
  ['Indian TV Shows', 'tv', 'popular', '/tv-shows'],
  ['Hindi Movies', 'movie', 'discover', '/movies', 'hi'],
  ['Tamil Movies', 'movie', 'discover', '/movies', 'ta'],
  ['Telugu Movies', 'movie', 'discover', '/movies', 'te'],
  ['Malayalam Movies', 'movie', 'discover', '/movies', 'ml'],
  ['Kannada Movies', 'movie', 'discover', '/movies', 'kn'],
  ['Bengali Movies', 'movie', 'discover', '/movies', 'bn'],
  ['Marathi Movies', 'movie', 'discover', '/movies', 'mr'],
  ['Punjabi Movies', 'movie', 'discover', '/movies', 'pa'],
  ['Gujarati Movies', 'movie', 'discover', '/movies', 'gu'],
]

function HomeShelf({ title, type, strategy, to, genreId, origin, language, seen }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (!window.IntersectionObserver) { setVisible(true); return undefined }
    const observer = new window.IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '300px' })
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return undefined
    const controller = new window.AbortController()
    const request = strategy === 'recommended' ? tmdbRepository.recommended(type, controller.signal, to === '/series') :
      tmdbRepository.discover(type, {
        ...(strategy === 'recent' ? { strategy: 'discover', sort: 'recent' } : { strategy }),
        ...(genreId ? { genreId } : {}), ...(to === '/series' ? { series: true } : {}),
        ...(origin ? { origin } : {}), ...(language ? { language } : {}),
      }, controller.signal)
    request.then((response) => {
      if (controller.signal.aborted) return
      setLoaded(true)
      if (!response.success) return
      const unique = (response.data?.items || []).filter((item) => {
        if (!item?.id || seen.current.has(item.id)) return false
        seen.current.add(item.id)
        return true
      })
      setItems(unique)
    })
    return () => controller.abort()
  }, [visible, type, strategy, genreId, to, origin, language, seen])
  return <div ref={ref} style={{ minHeight: !loaded ? 100 : undefined }}>
    {items.length > 0 && (title === 'Recommended Movies'
      ? <CoverflowShelf title={title} items={items} to={to} />
      : <MovieRow title={title} items={items} ranked={strategy === 'top'} to={to} />)}
  </div>
}

export function HomeDiscovery() {
  const [genres, setGenres] = useState([])
  const seen = useRef(new Set())
  useEffect(() => {
    const controller = new window.AbortController()
    tmdbRepository.genres('movie', controller.signal).then((response) => {
      if (!controller.signal.aborted && response.success) setGenres((response.data || []).slice(0, 6))
    })
    return () => controller.abort()
  }, [])
  return <>
    {indianShelves.map(([title, type, strategy, to, language]) => <HomeShelf key={title} {...{ title, type, strategy, to, language, seen }} origin="IN" />)}
    {genres.filter((genre) => ['Animation', 'Documentary'].includes(genre.name)).map((genre) =>
      <HomeShelf key={'india-' + genre.id} title={'Indian ' + genre.name} type="movie" strategy="discover" genreId={genre.id} to="/movies" origin="IN" seen={seen} />)}
    {shelves.map(([title, type, strategy, to]) => <HomeShelf key={title} {...{ title, type, strategy, to, seen }} />)}
    {genres.map((genre) => <HomeShelf key={genre.id} title={genre.name + ' Movies'} type="movie" strategy="discover" genreId={genre.id} to="/movies" seen={seen} />)}
  </>
}


