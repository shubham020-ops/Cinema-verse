import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Play, Plus, Star } from 'lucide-react'
import { titlePath } from '../../services/repositories/tmdbRepository'
import { useWatchlist } from '../../context/WatchlistContext'
import { safeMediaUrl } from '../../utils/safeMediaUrl'
import { displayText, genreText } from '../../utils/movieMetadata'

export function PosterArt({ item, className = '' }) {
  const [failedUrl, setFailedUrl] = useState('')
  const url = safeMediaUrl(item.posterUrl)
  const showImage = Boolean(url && failedUrl !== url)
  const colors = Array.isArray(item.posterColors) ? item.posterColors : ['#20232a', '#754b59']
  const title = displayText(item.title) || 'Untitled story'
  return <div className={`poster-art ${showImage ? 'poster-has-image' : ''} ${className}`} style={{ '--poster-a': colors[0], '--poster-b': colors[1] }} aria-hidden="true">
    {showImage ? <img className="poster-cover-image" src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} /> : <>
      <span className="poster-orbit" /><span className="poster-orbit poster-orbit-two" />
      <span className="poster-silhouette" />
      <span className="poster-title">{title}</span>
    </>}
  </div>
}

export function MovieCard({ item, progress = false, rank, compact = false }) {
  const { toggle, has } = useWatchlist()
  const saved = has(item.id)
  const title = displayText(item.title) || 'Untitled story'
  const year = displayText(item.year) || '—'
  const genre = genreText(item) || '—'
  const duration = displayText(item.duration)
  const seasons = displayText(item.seasonCount) || (Array.isArray(item.seasons) ? String(item.seasons.length || '') : displayText(item.seasons))
  const runtime = item.type === 'Series' ? seasons ? `${seasons} seasons` : 'Series' : duration ? `${duration} min` : 'Feature'
  const detailPath = titlePath(item)
  const playbackPath = `/watch/${encodeURIComponent(item.id)}${item.resumeEpisodeId ? '?episode=' + encodeURIComponent(item.resumeEpisodeId) : ''}`
  return <article className={`movie-card ${compact ? 'movie-card-compact' : ''}`}>
    <div className="poster-wrap">
      <Link to={progress ? playbackPath : detailPath} className="poster-link" aria-label={progress ? `Continue watching ${title}` : `View ${title}`}>
        {rank && <span className="top-rank">{rank}</span>}
        <PosterArt item={item} />
        <span className="poster-hover"><Play size={20} fill="currentColor" /> <span>{progress ? 'Continue watching' : 'View title'}</span></span>
      </Link>
      {item.source !== 'tmdb' && <button className={`save-button ${saved ? 'is-saved' : ''}`} onClick={() => toggle(item)} aria-label={saved ? `Remove ${title} from My List` : `Add ${title} to My List`}>
        {saved ? <Check size={16} /> : <Plus size={17} />}
      </button>}
    </div>
    {progress && item.progress && <div className="progress-track" aria-label={`${item.progress.current}% watched`}><span style={{ width: `${item.progress.current}%` }} /></div>}
    <div className="card-copy">
      <div className="card-title-line"><Link to={detailPath} className="card-title">{title}</Link>{Number.isFinite(Number(item.rating)) && <span className="card-rating"><Star size={12} fill="currentColor" />{Number(item.rating).toFixed(1)}</span>}</div>
      <p>{year} <span>·</span> {genre} <span>·</span> {runtime}</p>
    </div>
  </article>
}

