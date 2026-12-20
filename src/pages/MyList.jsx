import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark, Search } from 'lucide-react'
import { MovieCard } from '../components/movie/MovieCard'
import { useWatchlist } from '../context/WatchlistContext'
import { Loader } from '../components/common/Loader'

export default function MyList() {
  const { items, loading } = useWatchlist()
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const shown = useMemo(() => items.filter((item) => (filter === 'all' || (filter === 'movies' ? item.type !== 'Series' : item.type === 'Series')) && item.title.toLowerCase().includes(query.trim().toLowerCase())), [items, filter, query])
  if (loading) return <Loader full label="Loading your list…" />
  return <div className="page-top section-shell list-page"><div className="page-heading"><span className="eyebrow">Kept for later</span><h1>Your<br /><em>list.</em></h1><p>A little shelf of stories for whenever you’re ready.</p></div><div className="list-toolbar"><div className="filter-tabs" role="tablist">{[['all', 'Everything'], ['movies', 'Movies'], ['series', 'Series']].map(([key, label]) => <button key={key} onClick={() => setFilter(key)} className={filter === key ? 'active' : ''} role="tab" aria-selected={filter === key}>{label}</button>)}</div>{items.length > 0 && <label className="list-search"><Search size={15} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find in your list" aria-label="Search your list" /></label>}</div>{shown.length ? <div className="movie-grid">{shown.map((item) => <MovieCard item={item} key={item.id} />)}</div> : <div className="empty-state"><div className="empty-icon"><Bookmark size={22} /></div><h2>{items.length ? 'Nothing in this shelf.' : 'Your list is waiting for a story.'}</h2><p>{items.length ? 'Try another category or clear your search.' : 'Tap the plus on any movie or series to save it here.'}</p><Link className="button button-secondary" to="/movies">Explore movies</Link></div>}</div>
}
