import { useEffect, useRef, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import LocalCatalog from './LocalCatalog'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import { MovieCard, PosterArt } from '../components/movie/MovieCard'
import { MovieRow } from '../components/movie/MovieRow'
import { useDebounce } from '../hooks/useDebounce'
import { usePagedCatalog, useLoadSentinel } from '../hooks/usePagedCatalog'
import '../styles/catalogDiscovery.css'

const movieGenres = ['Action', 'Comedy', 'Drama', 'Thriller', 'Horror', 'Romance', 'Science Fiction', 'Animation']
const tvGenres = ['Drama', 'Crime', 'Mystery', 'Sci-Fi & Fantasy', 'Animation', 'Documentary', 'Family', 'Reality', 'Talk']
const initial = { genre: '', sort: 'popular', query: '', year: '', language: '', country: '', rating: '', origin: 'IN' }
const movieShelves = [['Trending Indian Movies', 'trending'], ['Popular Indian Movies', 'popular'], ['Top Rated Indian Movies', 'top'], ['Now Playing Indian Movies', 'now'], ['Upcoming Indian Movies', 'upcoming']]
const regional = [['Hindi Movies', 'hi'], ['Telugu Movies', 'te'], ['Tamil Movies', 'ta'], ['Malayalam Movies', 'ml'], ['Kannada Movies', 'kn']]
const tvShelves = [['Trending TV', 'trending'], ['Popular TV', 'popular'], ['Top Rated TV', 'top'], ['Airing Today', 'airing'], ['On The Air', 'onair']]
const seriesShelves = [['Trending Series', 'trending'], ['Popular Series', 'popular'], ['Top Rated Series', 'top'], ['Currently Airing', 'onair'], ['Recently Released', 'recent']]

function Shelf({ title, type, strategy, genreId, genres, language, india, series }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (typeof window.IntersectionObserver === 'undefined') { setVisible(true); return undefined }
    const observer = new window.IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '350px' })
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return undefined
    const controller = new window.AbortController()
    tmdbRepository.discover(type, { ...(strategy === 'recent' ? { strategy: 'discover', sort: 'recent' } : { strategy, ...(genreId ? { genreId } : {}) }), ...(india ? { origin: 'IN' } : {}), ...(series ? { series: true } : {}), ...(language ? { language } : {}) }, controller.signal)
      .then((response) => { if (!controller.signal.aborted) { setLoaded(true); if (response.success) setItems(response.data?.items || []) } })
    return () => controller.abort()
  }, [visible, type, strategy, genreId, language, india, series])
  return <div ref={ref} className={!loaded && !items.length ? 'discovery-shelf-placeholder' : ''}>
    {items.length > 0 && <MovieRow title={title} items={items.map((item) => ({ ...item, genres: (item.genres || []).map((g) => g.name ? g : genres.find((known) => known.id === g.id) || g) }))} ranked={strategy === 'top'} />}
  </div>
}

export default function Catalog({ kind = 'movies' }) {
  const type = kind === 'movies' ? 'movie' : 'tv'
  const label = kind === 'movies' ? 'Movies' : kind === 'tv' ? 'TV shows' : 'Series'
  const [filters, setFilters] = useState(initial)
  const [genres, setGenres] = useState([])
  const [advanced, setAdvanced] = useState(false)
  const query = useDebounce(filters.query.trim())
  useEffect(() => { setFilters(initial) }, [kind])
  useEffect(() => {
    const controller = new window.AbortController()
    setGenres([])
    tmdbRepository.genres(type, controller.signal).then((response) => {
      if (!controller.signal.aborted && response.success && Array.isArray(response.data)) setGenres(response.data)
    })
    return () => controller.abort()
  }, [type])
  const key = JSON.stringify([kind, type, query, filters.genre, filters.sort, filters.year, filters.language, filters.country, filters.rating, filters.origin])
  const page = usePagedCatalog((number, signal) => {
    if (query) return tmdbRepository.search(query, type, number, signal)
    const params = { strategy: 'discover', sort: filters.sort, page: number, ...(kind === 'movies' && filters.origin ? { origin: filters.origin } : kind === 'series' ? { series: true } : {}) }
    for (const [field, value] of Object.entries({ genreId: filters.genre, year: filters.year, language: filters.language, country: filters.country, rating: filters.rating })) {
      if (value) params[field] = value
    }
    return tmdbRepository.discover(type, params, signal)
  }, key, { randomize: !query && filters.sort === 'popular' })
  const sentinel = useLoadSentinel(page.load, page.hasMore && !page.loading && !page.error)
  const update = (field) => (event) => setFilters((old) => ({ ...old, [field]: event.target.value }))
  const reset = () => setFilters(initial)
  const active = Boolean(query || filters.genre || filters.year || filters.language || filters.country || filters.rating || filters.sort !== 'popular' || kind === 'movies' && !filters.origin)
  const orderedGenres = (type === 'movie' ? movieGenres : tvGenres).map((name) => genres.find((g) => g.name === name)).filter(Boolean)
  const shelves = kind === 'movies' ? movieShelves : kind === 'tv' ? tvShelves : seriesShelves
  const top = page.items[0]
  if (page.errorCode === 'TMDB_NOT_CONFIGURED') return <LocalCatalog kind={kind} />
  return <div className="catalog-page page-top">
    <section className="catalog-intro section-shell"><div className="catalog-intro-copy"><span className="eyebrow">A collection for your next mood</span><h1>{label}<span className="accent-dot">.</span></h1><p>Stories picked with care, from the edge of the universe to the corner of your street.</p></div>
      {top && <div className="catalog-feature"><div className="catalog-feature-art"><PosterArt item={top} /></div><div><span className="eyebrow">Featured pick</span><strong>{top.title}</strong><small>{top.year} · ★ {top.rating}</small></div></div>}
    </section>
    <section className="section-shell browse-content">
      <div className="browse-toolbar"><div className="browse-search"><Search size={17} /><input value={filters.query} onChange={update('query')} placeholder={'Search ' + label.toLowerCase() + '...'} aria-label={'Search ' + label} /></div>
        {kind === 'movies' && <label className="sort-select"><span>Region</span><select value={filters.origin} onChange={update('origin')} disabled={Boolean(query)}><option value="IN">India</option><option value="">Worldwide</option></select></label>}
        <label className="sort-select"><span>Sort by</span><select value={filters.sort} onChange={update('sort')} disabled={Boolean(query)}><option value="popular">Popularity</option><option value="recent">Release date</option><option value="rating">Highest rated</option></select></label>
        <button className={'filter-toggle ' + (advanced ? 'active' : '')} onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}><SlidersHorizontal size={16} /> Filters</button>
      </div>
      <div className="quick-filters"><button className={!filters.genre ? 'chip active' : 'chip'} onClick={() => setFilters((old) => ({ ...old, genre: '' }))}>All titles</button>
        {orderedGenres.map((genre) => <button key={genre.id} disabled={Boolean(query)} className={String(filters.genre) === String(genre.id) ? 'chip active' : 'chip'} onClick={() => setFilters((old) => ({ ...old, genre: String(old.genre) === String(genre.id) ? '' : String(genre.id) }))}>{genre.name}</button>)}
      </div>
      {advanced && <div className="advanced-filters">
        <label>Year<input type="number" min="1870" max="2100" placeholder="Any year" value={filters.year} onChange={update('year')} /></label>
        <label>Language<input placeholder="ISO code, e.g. en" maxLength={2} value={filters.language} onChange={update('language')} /></label>
        <label>Country<input placeholder="ISO code, e.g. US" maxLength={2} value={kind === 'movies' && filters.origin ? 'IN' : filters.country} disabled={kind === 'movies' && Boolean(filters.origin)} onChange={update('country')} /></label>
        <label>Minimum rating<input type="number" min="0" max="10" placeholder="Any rating" value={filters.rating} onChange={update('rating')} /></label>
        <button className="text-button" onClick={reset}><X size={14} /> Clear filters</button>
      </div>}
    </section>
    {!active && <div className="discovery-shelves">{[...shelves.map(([title, strategy]) => ({ title, strategy })), ...(kind === 'movies' ? regional.map(([title, language]) => ({ title, strategy: 'discover', language })) : []), ...orderedGenres.map((genre) => ({ title: genre.name, strategy: 'discover', genreId: genre.id }))].map((shelf) =>
      <Shelf key={type + shelf.title} {...shelf} type={type} genres={genres} india={kind === 'movies'} series={kind === 'series'} />)}</div>}
    <section className="section-shell browse-content">
      <div className="results-heading"><span>{page.loading && !page.items.length ? 'Finding your next watch…' : (active ? '' : 'Discover · ') + page.items.length + ' titles'}</span>{active && <button onClick={reset}>Clear all</button>}</div>
      {page.error && <div className="inline-error" role="alert">{page.error} <button onClick={page.load}>Retry</button></div>}
      <div className="movie-grid">{page.items.map((item) => <MovieCard item={{ ...item, genres: (item.genres || []).map((g) => g.name ? g : genres.find((known) => known.id === g.id) || g) }} key={item.id} />)}
        {page.loading && Array.from({ length: 6 }, (_, i) => <div key={'skeleton-' + i} className="discovery-card-skeleton" aria-label="Loading titles" />)}
      </div>
      {!page.loading && !page.error && !page.items.length && <div className="empty-state"><div className="empty-icon"><Search size={22} /></div><h2>No titles found</h2><p>Try a different search or remove a filter.</p><button className="button button-secondary" onClick={reset}>Reset discovery</button></div>}
      {page.hasMore && !page.error && <div ref={sentinel} className="load-more-wrap"><button className="button button-secondary" disabled={page.loading} onClick={page.load}>Load more titles</button></div>}
    </section>
  </div>
}






