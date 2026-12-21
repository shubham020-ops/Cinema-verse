import { useEffect, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { movieRepository } from '../services/repositories/movieRepository'
import { MovieCard, PosterArt } from '../components/movie/MovieCard'
import { MovieRow } from '../components/movie/MovieRow'
import { Loader } from '../components/common/Loader'
import { useDebounce } from '../hooks/useDebounce'

const initial = { genre: '', year: '', language: '', country: '', rating: '', quality: '', sort: 'popular', query: '' }

export default function LocalCatalog({ kind }) {
  const label = kind === 'movies' ? 'Movies' : kind === 'tv' ? 'TV shows' : 'Series'
  const [filters, setFilters] = useState(initial)
  const [titles, setTitles] = useState([])
  const [options, setOptions] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [visible, setVisible] = useState(12)
  const query = useDebounce(filters.query)
  useEffect(() => {
    let alive = true
    setLoading(true)
    const load = kind === 'movies' ? movieRepository.getAll : movieRepository.getSeries
    load({ ...filters, query }).then((response) => {
      if (!alive) return
      setTitles(response.success ? (Array.isArray(response.data) ? response.data : response.data?.items || []) : [])
      setError(response.success ? '' : response.message || 'Unable to load titles.')
      setLoading(false)
    })
    return () => { alive = false }
  }, [kind, filters.genre, filters.year, filters.language, filters.country, filters.rating, filters.quality, filters.sort, query])
  useEffect(() => {
    let alive = true
    movieRepository.getFilterOptions(kind === 'movies' ? 'movie' : 'series').then((response) => {
      if (alive && response.success) setOptions(response.data?.filters || response.data || {})
    })
    return () => { alive = false }
  }, [kind])
  useEffect(() => setVisible(12), [filters, kind])
  const update = (key) => (event) => setFilters((old) => ({ ...old, [key]: event.target.value }))
  const top = titles[0]
  return <div className="catalog-page page-top">
    <section className="catalog-intro section-shell"><div className="catalog-intro-copy"><span className="eyebrow">A collection for your next mood</span><h1>{label}<span className="accent-dot">.</span></h1><p>Stories picked with care, from the edge of the universe to the corner of your street.</p></div>
      {top && <div className="catalog-feature"><div className="catalog-feature-art"><PosterArt item={top} /></div><div><span className="eyebrow">Featured pick</span><strong>{top.title}</strong><small>{top.year} · ★ {top.rating}</small></div></div>}
    </section>
    <section className="section-shell browse-content">
      <p className="empty-inline">Live discovery is unavailable. Showing the Cineverse collection.</p>
      <div className="browse-toolbar"><div className="browse-search"><Search size={17} /><input value={filters.query} onChange={update('query')} placeholder={'Search ' + label.toLowerCase() + '...'} aria-label={'Search ' + label} /></div>
        <label className="sort-select"><span>Sort by</span><select value={filters.sort} onChange={update('sort')}><option value="popular">Popularity</option><option value="newest">Latest</option><option value="rating">Highest rated</option><option value="title">A–Z</option><option value="title-desc">Z–A</option></select></label>
        <button className="filter-toggle" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}><SlidersHorizontal size={16} /> Filters</button>
      </div>
      <div className="quick-filters"><button className={!filters.genre ? 'chip active' : 'chip'} onClick={() => setFilters((old) => ({ ...old, genre: '' }))}>All titles</button>
        {(options.genres || []).slice(0, 7).map((genre) => <button key={genre} className={filters.genre === genre ? 'chip active' : 'chip'} onClick={() => setFilters((old) => ({ ...old, genre: old.genre === genre ? '' : genre }))}>{genre}</button>)}
      </div>
      {advanced && <div className="advanced-filters">{[['year', 'Year', 'years'], ['language', 'Language', 'languages'], ['country', 'Country', 'countries'], ['rating', 'Rating', 'ratings'], ['quality', 'Quality', 'qualities']].map(([key, label, source]) =>
        <label key={key}>{label}<select value={filters[key]} onChange={update(key)}><option value="">Any</option>{(options[source] || []).map((value) => <option key={value}>{value}</option>)}</select></label>)}
        <button className="text-button" onClick={() => setFilters(initial)}><X size={14} /> Clear filters</button>
      </div>}
      {kind !== 'movies' && !loading && titles.length > 0 && <div className="series-shelves"><MovieRow title="Featured series" items={titles.slice(0, 3)} /></div>}
      <div className="results-heading"><span>{titles.length} titles</span></div>
      {loading ? <Loader label="Gathering the collection…" /> : error ? <div className="inline-error">{error}</div> : titles.length ? <>
        <div className="movie-grid">{titles.slice(0, visible).map((item) => <MovieCard item={item} key={item.id} />)}</div>
        {visible < titles.length && <div className="load-more-wrap"><button className="button button-secondary" onClick={() => setVisible((n) => n + 12)}>Load more titles</button></div>}
      </> : <div className="empty-state"><h2>No titles found</h2><button className="button button-secondary" onClick={() => setFilters(initial)}>Reset discovery</button></div>}
    </section>
  </div>
}
