import { Loader } from '../components/common/Loader'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BookmarkPlus, Check, Download, Play, Share2, Star } from 'lucide-react'
import toast from 'react-hot-toast'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import { TrailerModal } from '../components/movie/TrailerModal'
import { movieRepository } from '../services/repositories/movieRepository'
import { reviewsRepository } from '../services/repositories/reviewsRepository'
import { useWatchlist } from '../context/WatchlistContext'
import { MovieRow } from '../components/movie/MovieRow'
import { PosterArt } from '../components/movie/MovieCard'
import { FavoriteButton } from '../components/movie/FavoriteButton'
import { trackActivity } from '../services/repositories/activityRepository'
import { backdropStyle } from '../utils/safeMediaUrl'
import { displayLabels, displayText, genreLabels } from '../utils/movieMetadata'

function personName(person) {
  if (typeof person === 'string') return person.trim()
  if (person && typeof person === 'object') return displayText(person.name) || displayText(person.fullName)
  return ''
}

function listPeople(value) {
  const source = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,;]/) : []
  return source.map(personName).filter(Boolean)
}

function crewPeople(value) {
  const source = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,;]/) : []
  return source.map((member) => typeof member === 'string' ? { name: member.trim(), job: '' } : member).filter((member) => member && personName(member))
}

function initials(name) { return name.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() }
function rowsFrom(response) { return Array.isArray(response?.data) ? response.data : Array.isArray(response?.data?.items) ? response.data.items : [] }
function dateLabel(value) {
  const text = displayText(value)
  if (!text) return ''
  const date = new Date(text)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString()
}

export default function TitleDetail() {
  const { id, mediaType } = useParams()
  const [trailer, setTrailer] = useState(false)
  const [item, setItem] = useState(undefined)
  const [error, setError] = useState('')
  const [related, setRelated] = useState([])
  const [recommendations, setRecommendations] = useState([])
  const [reviews, setReviews] = useState([])
  const [tab, setTab] = useState('overview')
  const { toggle, has } = useWatchlist()
  const navigate = useNavigate()

  useEffect(() => {
    let alive = true
    setItem(undefined)
    setError('')
    setTab('overview')
    setRecommendations([])
    setTrailer(false)
    const controller = new window.AbortController()
    const request = mediaType
      ? tmdbRepository.detail(mediaType, id, controller.signal).then((detail) => [detail, { data: detail.data?.similar || [], recommendations: detail.data?.recommendations || [] }, { data: detail.data?.reviews || [] }])
      : Promise.all([movieRepository.getById(id), movieRepository.getAllTitles(), reviewsRepository.getByTitle(id)])
    request.then(([detail, all, reviewResult]) => {
      if (!alive) return
      if (!detail.success || !detail.data || typeof detail.data !== 'object' || Array.isArray(detail.data)) { setError(detail.message || 'This title could not be loaded.'); setItem(null); return }
      setItem(detail.data)
      if (!mediaType) trackActivity(detail.data.id, 'detail_view')
      const targetGenres = new Set(genreLabels(detail.data).map((genre) => genre.toLocaleLowerCase()))
      const candidates = rowsFrom(all).filter((title) => title && typeof title === 'object' && title.id !== detail.data.id && (mediaType || genreLabels(title).some((genre) => targetGenres.has(genre.toLocaleLowerCase()))))
      setRelated([...new Map(candidates.map((title) => [title.id, title])).values()].slice(0, 12))
      if (mediaType) {
        const seen = new Set([detail.data.id, ...candidates.map((title) => title.id)])
        setRecommendations((all.recommendations || []).filter((title) => {
          if (!title?.id || seen.has(title.id)) return false
          seen.add(title.id)
          return true
        }).slice(0, 12))
      }
      setReviews(rowsFrom(reviewResult).filter((review) => review && typeof review === 'object'))
    }).catch(() => { if (alive) { setError('The title details could not be loaded.'); setItem(null) } })
    return () => { alive = false; controller.abort() }
  }, [id, mediaType])

  if (item === undefined) return <Loader full label="Opening the story…" />
  if (!item) return <div className="state-page"><span className="eyebrow">Unable to open this title</span><h1>{error || 'This title is unavailable.'}</h1><p>Check the backend connection or return to the catalog.</p><Link className="button button-secondary" to="/movies">Browse movies</Link></div>

  const cast = listPeople(item.cast ?? item.credits?.cast)
  const crew = crewPeople(item.crew ?? item.credits?.crew)
  const director = personName(item.director) || personName(crew.find((member) => /director/i.test(displayText(member.job) || displayText(member.role)))) || 'Not provided'
  const title = displayText(item.title) || 'Untitled story'
  const genre = genreLabels(item).join(', ') || 'Cineverse'
  const year = displayText(item.year) || '—'
  const language = displayText(item.language ?? item.originalLanguage) || '—'
  const quality = displayText(item.quality) || '—'
  const certification = displayText(item.certification) || 'NR'
  const description = displayText(item.description) || 'More story details will appear here.'
  const duration = displayText(item.duration)
  const seasons = displayText(item.seasonCount) || displayText(item.seasons) || '—'
  const runtime = item.type === 'Series' ? `${seasons} seasons` : duration ? `${duration} min` : 'Feature'
  const tags = [...new Set([
    ...displayLabels(item.tags),
    ...displayLabels(item.quality),
    ...displayLabels(item.language ?? item.originalLanguage),
    ...displayLabels(item.country),
  ])]
  const localId = mediaType ? item.localTitle?.id : item.id
  const saved = localId ? has(localId) : false
  const share = async () => { try { if (navigator.share) await navigator.share({ title: item.title, url: window.location.href }); else { await navigator.clipboard.writeText(window.location.href); toast.success('Link copied to clipboard') } } catch { toast('Share cancelled') } }
  return <div className="detail-page">
    <section className="detail-backdrop" style={backdropStyle(item)}><div className="detail-ambient" /><div className="detail-shade" /></section>
    <div className="detail-top section-shell"><button className="back-link" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Back</button><div className="detail-main"><div className="detail-poster"><PosterArt item={item} /></div><div className="detail-copy"><span className="eyebrow">{item.original ? 'A CINEVERSE ORIGINAL' : 'A CINEVERSE STORY'}</span><h1>{title}</h1><p className="detail-subtitle">{genre} <span>·</span> {runtime} <span>·</span> {year}</p><div className="detail-rating">{Number.isFinite(Number(item.rating)) && <><Star size={16} fill="currentColor" /> <strong>{Number(item.rating).toFixed(1)}</strong><span>audience score</span></>}<i /> <span className="hero-cert">{certification}</span></div><p className="detail-description">{description}</p><div className="detail-tags">{tags.map((tag, index) => <span key={`${tag}-${index}`}>{tag}</span>)}</div><div className="hero-actions">{localId && (!mediaType || item.localTitle?.hasStream) && <Link className="button button-primary" onClick={() => trackActivity(localId, 'play_click')} to={`/watch/${localId}`}><Play size={17} fill="currentColor" /> Play now</Link>}
      <button className="button button-glass" onClick={() => setTrailer(true)}><Play size={17} /> Watch Trailer</button>
      {localId && <><button className="button button-glass" onClick={() => toggle({ ...item, id: localId })}>{saved ? <Check size={17} /> : <BookmarkPlus size={17} />}{saved ? 'In My List' : 'Add to My List'}</button><FavoriteButton id={localId} /></>}<button className="icon-button detail-icon" onClick={share} aria-label="Share this title"><Share2 size={18} /></button><button className="icon-button detail-icon" onClick={() => toast('Downloads are managed by the streaming service.')} aria-label="Download options"><Download size={18} /></button></div></div></div></div>
    <section className="section-shell detail-body"><div className="detail-tabs" role="tablist">{[['overview', 'Overview'], ['cast', 'Cast & crew'], ['reviews', 'Reviews']].map(([key, label]) => <button role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)} key={key}>{label}</button>)}</div>
      {tab === 'overview' && <div className="overview-grid"><div><span className="eyebrow">The story</span><p>{displayText(item.description) || 'No synopsis has been provided yet.'} {director !== 'Not provided' ? `Directed by ${director}.` : ''}</p></div><div className="title-facts"><div><small>Director</small><strong>{director}</strong></div><div><small>Release year</small><strong>{year}</strong></div><div><small>Original language</small><strong>{language}</strong></div><div><small>Quality</small><strong>{quality}</strong></div>
        {mediaType && <><div><small>{mediaType === 'tv' ? 'First air date' : 'Release date'}</small><strong>{dateLabel(item.releaseDate) || '—'}</strong></div>
        {mediaType === 'tv' && <><div><small>Last air date</small><strong>{dateLabel(item.lastAirDate) || '—'}</strong></div><div><small>Episodes</small><strong>{item.episodeCount || '—'}</strong></div><div><small>Networks</small><strong>{displayLabels(item.networks).join(', ') || '—'}</strong></div></>}
        {mediaType === 'movie' && <><div><small>Runtime</small><strong>{duration ? duration + ' min' : '—'}</strong></div><div><small>Watch providers</small><strong>{displayLabels(Object.values(item.providers || {}).flatMap((region) => [...(region.flatrate || []), ...(region.rent || []), ...(region.buy || [])])).filter((v, i, all) => all.indexOf(v) === i).slice(0, 8).join(', ') || '—'}</strong></div></>}</>}
      </div></div>}
      {tab === 'overview' && mediaType === 'tv' && Array.isArray(item.seasons) && <div className="title-facts">
        <span className="eyebrow">Seasons</span>{item.seasons.map((season) => <Link key={season.id || season.season_number} to={'/tv/' + item.tmdbId + '/seasons/' + season.season_number}>{season.name || 'Season ' + season.season_number}</Link>)}
      </div>}
      {tab === 'cast' && <div className="detail-cast-grid">{cast.map((name, index) => <div className="cast-person" key={`${name}-${index}`}><div className={`cast-avatar cast-${index % 4}`}>{initials(name)}</div><strong>{name}</strong><span>{index === 0 ? 'Cast' : 'Performer'}</span></div>)}{crew.map((member, index) => { const name = personName(member); if (!name) return null; const job = displayText(member.job) || displayText(member.role) || 'Crew'; return <div className="cast-person" key={`${name}-${job}-${index}`}><div className={`cast-avatar cast-${index % 4}`}>{initials(name)}</div><strong>{name}</strong><span>{job}</span></div>})}{director !== 'Not provided' && !crew.some((member) => personName(member) === director) && <div className="cast-person"><div className="cast-avatar cast-crew">{initials(director)}</div><strong>{director}</strong><span>Director</span></div>}{cast.length === 0 && crew.length === 0 && director === 'Not provided' && <p className="empty-inline">Cast and crew details haven’t been added yet.</p>}</div>}
      {tab === 'reviews' && (reviews.length ? <div className="reviews-list">{reviews.map((review, index) => { const author = displayText(review.authorName) || displayText(review.author) || 'CINEVERSE VIEWER'; const heading = displayText(review.title) || author; const body = displayText(review.body) || displayText(review.text) || displayText(review.content); const created = dateLabel(review.createdAt); return <article className="review-card" key={review.id || `review-${index}`}><div className="review-stars">{'★'.repeat(Math.max(0, Math.min(5, Number(review.rating) || 0)))}</div><h3>{heading}</h3><p>{body}</p><small>{author}{created ? ` · ${created}` : ''}</small></article>})}</div> : <div className="empty-state"><h2>No reviews yet</h2><p>Reviews will appear here once they are available.</p></div>)}
    </section>{related.length > 0 && <MovieRow title="Similar titles" eyebrow="Keep the feeling going" items={related} />}
    {recommendations.length > 0 && <MovieRow title="Recommended titles" eyebrow="Explore more stories" items={recommendations} />}
    {trailer && <TrailerModal item={item} onClose={() => setTrailer(false)} />}
  </div>
}




