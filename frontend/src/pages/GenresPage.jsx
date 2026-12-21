import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { movieRepository } from '../services/repositories/movieRepository'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import { MovieCard } from '../components/movie/MovieCard'
import { Loader } from '../components/common/Loader'
import { usePagedCatalog } from '../hooks/usePagedCatalog'

function rows(response) {
  return Array.isArray(response?.data) ? response.data : Array.isArray(response?.data?.items) ? response.data.items : []
}

const genreAliases = {
  action: ['action', 'action-adventure'],
  adventure: ['adventure', 'action-adventure'],
  'science-fiction': ['science-fiction', 'sci-fi-fantasy'],
  'sci-fi': ['science-fiction', 'sci-fi-fantasy'],
  fantasy: ['fantasy', 'sci-fi-fantasy'],
  war: ['war', 'war-politics'],
}

function genreKey(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function matchGenre(slug, genres) {
  const key = genreKey(slug)
  const names = genreAliases[key] || [key]
  return genres.find((genre) => names.includes(genreKey(genre.name)))
}

function GenreResults({ slug }) {
  const [params, setParams] = useSearchParams()
  const type = params.get('type') === 'tv' ? 'tv' : 'movie'
  const sort = ['popular', 'rating', 'recent'].includes(params.get('sort')) ? params.get('sort') : 'popular'
  const [metadata, setMetadata] = useState(null)
  useEffect(() => {
    const controller = new window.AbortController()
    Promise.all([tmdbRepository.genres('movie', controller.signal), tmdbRepository.genres('tv', controller.signal)])
      .then(([movies, tv]) => {
        if (controller.signal.aborted) return
        setMetadata({ movie: movies, tv })
      }).catch(() => {
        if (!controller.signal.aborted) setMetadata({ movie: { success: false }, tv: { success: false } })
      })
    return () => controller.abort()
  }, [])
  const source = metadata?.[type]
  const local = source?.code === 'TMDB_NOT_CONFIGURED'
  const matched = source?.success ? matchGenre(slug, rows(source)) : null
  const page = usePagedCatalog(async (number, signal) => {
    if (!local) return tmdbRepository.discover(type, { strategy: 'discover', genreId: matched.id, sort, page: number }, signal)
    const response = await movieRepository.getByGenre(slug, { page: number, type: type === 'tv' ? 'series' : 'movie', sort: sort === 'recent' ? 'newest' : sort }, signal)
    if (!response.success) return response
    const items = rows(response)
    return { ...response, data: { items, totalPages: response.meta?.pagination?.pages ?? (items.length ? 1 : 0) } }
  }, JSON.stringify([slug, type, sort, matched?.id, local]), { enabled: Boolean(source?.success && matched || local) })
  const update = (key, value) => {
    const next = new window.URLSearchParams(params)
    next.set(key, value)
    setParams(next)
  }
  return <>
    <div className="browse-toolbar">
      <label className="sort-select"><span>Media type</span><select value={type} onChange={(event) => update('type', event.target.value)}>
        <option value="movie">Movies</option><option value="tv">TV shows</option>
      </select></label>
      <label className="sort-select"><span>Sort by</span><select value={sort} onChange={(event) => update('sort', event.target.value)}>
        <option value="popular">Popularity</option><option value="rating">Highest rated</option><option value="recent">Release date</option>
      </select></label>
    </div>
    {!source || page.loading && !page.items.length ? <Loader label="Loading titles…" /> : null}
    {source && !source.success && !local && <div className="inline-error" role="alert">{source.message || 'Unable to load genre information.'}</div>}
    {source?.success && !matched && <div className="empty-state"><h2>This genre is unavailable for this media type.</h2></div>}
    {page.error && <div className="inline-error" role="alert">{page.error} <button onClick={page.load}>Retry</button></div>}
    {page.items.length > 0 && <div className="movie-grid">{page.items.map((item) => <MovieCard key={item.id} item={item} />)}</div>}
    {(matched || local) && !page.loading && !page.error && !page.items.length && <div className="empty-state">
      <h2>No titles in this shelf yet.</h2><Link to="/movies" className="button button-secondary">Browse all movies</Link>
    </div>}
    {page.hasMore && !page.error && <div className="load-more-wrap">
      <button className="button button-secondary" disabled={page.loading} onClick={page.load}>Load more titles</button>
    </div>}
  </>
}

export default function GenresPage({ detail = false }) {
  const { slug } = useParams()
  const genre = (slug || '').replace(/-/g, ' ')
  const [genres, setGenres] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (detail) return undefined
    let alive = true
    setGenres(null)
    setError('')
    movieRepository.getGenres().then((response) => {
      if (!alive) return
      setGenres(rows(response))
      if (!response.success) setError(response.message || 'Unable to load genres.')
    }).catch(() => {
      if (alive) { setGenres([]); setError('Unable to load genres.') }
    })
    return () => { alive = false }
  }, [detail])

  if (!detail && genres === null) return <Loader full />
  return <div className="page-top section-shell genres-page">
    <div className="page-heading">
      <span className="eyebrow">Choose a feeling</span>
      <h1>{detail ? <>{genre}<span className="accent-dot">.</span></> : <>Explore<br /><em>by genre.</em></>}</h1>
      <p>{detail ? `Stories with a little more ${genre.toLowerCase()} in them.` : 'Every mood has a story. Find yours.'}</p>
    </div>
    {detail ? <GenreResults slug={slug} /> : error ? <div className="inline-error" role="alert">{error}</div> :
      genres.length ? <div className="genre-page-grid">{genres.map((item, index) => {
        const label = typeof item === 'string' ? item : item.name
        const slugValue = typeof item === 'string' ? item : item.slug || item.name
        return <Link to={`/genre/${encodeURIComponent(slugValue.toLowerCase())}`} className={`genre-tile genre-large genre-${index % 4}`} key={typeof item === 'string' ? item : item.id || slugValue}>
          <span className="genre-no">{String(index + 1).padStart(2, '0')}</span><strong>{label}</strong><span className="genre-arrow"><ArrowRight size={18} /></span><small>Explore stories</small>
        </Link>
      })}</div> : <div className="empty-state"><h2>No genres available yet.</h2></div>}
  </div>
}
