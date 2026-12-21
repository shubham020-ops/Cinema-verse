import { Loader } from '../components/common/Loader'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { movieRepository } from '../services/repositories/movieRepository'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import { MovieCard } from '../components/movie/MovieCard'
import { useDebounce } from '../hooks/useDebounce'
import { usePagedCatalog } from '../hooks/usePagedCatalog'

const KEY = 'cineverse.recentSearches.v1'
function getRecent() {
  try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(value) ? value.filter((v) => typeof v === 'string').slice(0, 5) : [] } catch { return [] }
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const [input, setInput] = useState(params.get('q') || '')
  const [type, setType] = useState(['movie', 'tv', 'multi'].includes(params.get('type')) ? params.get('type') : 'multi')
  const [trending, setTrending] = useState([])
  const written = useRef(null)
  const query = useDebounce(input.trim(), 280)
  const page = usePagedCatalog((number, signal) => tmdbRepository.search(query, type, number, signal), JSON.stringify([query, type]), { enabled: Boolean(query) })
  useEffect(() => {
    let alive = true
    movieRepository.getTrendingSearches().then((response) => {
      if (alive && response.success) setTrending(Array.isArray(response.data) ? response.data : response.data?.items || [])
    })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (written.current === params.toString()) { written.current = null; return }
    setInput(params.get('q') || '')
    const next = params.get('type')
    setType(['movie', 'tv', 'multi'].includes(next) ? next : 'multi')
  }, [params])
  useEffect(() => {
    if (!query || input.trim() !== query) return
    const next = { q: query, ...(type !== 'multi' ? { type } : {}) }
    written.current = new window.URLSearchParams(next).toString()
    setParams(next, { replace: true })
    const recent = getRecent().filter((term) => term.toLowerCase() !== query.toLowerCase())
    try { localStorage.setItem(KEY, JSON.stringify([query, ...recent].slice(0, 5))) } catch {}
    // Updating the URL must not overwrite text typed after the debounce.
  }, [query, type])
  const choose = (term) => { setInput(term); setParams({ q: term, ...(type !== 'multi' ? { type } : {}) }) }
  const clear = () => { setInput(''); setParams({}) }
  const recent = getRecent()
  return <div className="page-top search-page section-shell">
    <div className="page-heading"><span className="eyebrow">Find the story</span><h1>What are you<br /><em>in the mood for?</em></h1></div>
    <div className="search-page-input"><Search size={21} /><input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search movies and TV shows..." aria-label="Search movies and TV shows" />{input && <button onClick={clear} aria-label="Clear search"><X size={18} /></button>}</div>
    <label className="sort-select search-type"><span>Search in</span><select value={type} onChange={(e) => setType(e.target.value)}><option value="multi">Movies and TV</option><option value="movie">Movies</option><option value="tv">TV shows</option></select></label>
    {!input && <div className="search-suggestions">
      {trending.length > 0 && <div><span className="eyebrow">Trending searches</span><div className="suggestion-chips">{trending.map((entry, index) => {
        const term = typeof entry === 'string' ? entry : entry.term || entry.title
        return term ? <button key={entry.id || term || index} onClick={() => choose(term)}>{term}</button> : null
      })}</div></div>}
      {recent.length > 0 && <div><span className="eyebrow">Recent searches</span><div className="suggestion-chips">{recent.map((term) => <button key={term} onClick={() => choose(term)}>{term}</button>)}</div></div>}
    </div>}
    {input && <div className="search-results"><div className="results-heading"><span>{page.loading ? 'Searching…' : page.items.length + ' results for “' + query + '”'}</span></div>
      {page.error ? <div className="inline-error" role="alert">{page.error} <button onClick={page.load}>Retry</button></div> : page.loading && !page.items.length ? <Loader label="Looking through the collection…" /> : page.items.length ?
        <div className="movie-grid">{page.items.map((item) => <MovieCard key={item.id} item={item} />)}</div> :
        <div className="empty-state"><div className="empty-icon"><Search size={22} /></div><h2>No stories matched that search.</h2><p>Check the spelling or try another title.</p></div>}
      {page.hasMore && !page.error && <div className="load-more-wrap"><button className="button button-secondary" disabled={page.loading} onClick={page.load}>Load more results</button></div>}
    </div>}
    <div className="search-note"><span>Search across movies and TV shows.</span><Link to="/genres">Browse genres</Link></div>
  </div>
}

