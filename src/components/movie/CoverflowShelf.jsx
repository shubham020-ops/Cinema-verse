import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Play } from 'lucide-react'
import CoverflowDrag from './CoverflowDrag'
import { MovieCard } from './MovieCard'
import { MovieRow } from './MovieRow'
import { titlePath } from '../../services/repositories/tmdbRepository'
import { safeMediaUrl } from '../../utils/safeMediaUrl'
import { displayText } from '../../utils/movieMetadata'

export function CoverflowShelf({ title, items, to }) {
  const [active, setActive] = useState(0)
  const portraits = useMemo(() => items.slice(3).map((item) => ({
    image: safeMediaUrl(item.posterUrl),
    alt: displayText(item.title) || 'Movie poster',
  })), [items])
  const selected = items[3 + Math.min(active, Math.max(0, portraits.length - 1))]

  // Keep the original shelf when there is too little artwork for a useful coverflow.
  if (portraits.length < 2 || portraits.some((portrait) => !portrait.image)) {
    return <MovieRow title={title} items={items} to={to} />
  }

  return <section className="content-row section-shell coverflow-shelf">
    <div className="row-heading">
      <div><h2>{title}</h2></div>
      {to && <Link className="see-all" to={to}>Explore all <ArrowRight size={15} /></Link>}
    </div>
    <div className="coverflow-first-cards">
      {items.slice(0, 3).map((item) => <MovieCard key={item.id} item={item} />)}
    </div>
    <div className="coverflow-stage">
      <CoverflowDrag key={items[3].id} items={portraits} onActiveChange={setActive} />
    </div>
    <div className="coverflow-caption" aria-live="polite">
      <div>
        <h3>{displayText(selected.title)}</h3>
        <p>{[displayText(selected.year), displayText(selected.genre)].filter(Boolean).join(' · ')}</p>
        {displayText(selected.description) && <p className="coverflow-description">{displayText(selected.description)}</p>}
      </div>
      <div className="coverflow-actions">
        <Link className="button button-secondary" to={titlePath(selected)}>View details <ArrowRight size={15} /></Link>
        {selected.source !== 'tmdb' && selected.hasStream && <Link className="button button-primary" to={'/watch/' + encodeURIComponent(selected.id)}><Play size={15} /> Play</Link>}
      </div>
    </div>
  </section>
}
