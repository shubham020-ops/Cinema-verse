import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader } from '../components/common/Loader'
import { tmdbRepository } from '../services/repositories/tmdbRepository'

export default function SeasonDetail() {
  const { id, seasonNumber } = useParams()
  const [season, setSeason] = useState(undefined)
  const [episode, setEpisode] = useState(null)
  useEffect(() => {
    const controller = new window.AbortController()
    setSeason(undefined); setEpisode(null)
    tmdbRepository.season(id, seasonNumber, undefined, controller.signal).then((r) => {
      if (!controller.signal.aborted) setSeason(r.success ? r.data : null)
    })
    return () => controller.abort()
  }, [id, seasonNumber])
  const openEpisode = async (number) => {
    const response = await tmdbRepository.season(id, seasonNumber, number)
    setEpisode(response.success ? response.data : { name: 'Episode unavailable' })
  }
  if (season === undefined) return <Loader full label="Loading season…" />
  if (!season) return <div className="state-page"><h1>Season unavailable</h1><Link to={'/catalog/tv/' + id}>Back to series</Link></div>
  return <div className="page-top section-shell detail-body"><Link className="back-link" to={'/catalog/tv/' + id}>← Back to series</Link>
    <h1>{season.name || 'Season ' + seasonNumber}</h1><p>{season.overview}</p>
    {episode && <div className="title-facts"><h2>{episode.name}</h2><p>{episode.overview || 'No overview available.'}</p><button onClick={() => setEpisode(null)}>Close episode details</button></div>}
    <div className="episode-list">{(season.episodes || []).map((entry) => <article className="episode-card" key={entry.id || entry.episode_number}>
      {entry.stillUrl && <img src={entry.stillUrl} alt="" loading="lazy" />}
      <div><h2>{entry.episode_number}. {entry.name}</h2><small>{entry.air_date || 'Air date unavailable'} {entry.vote_average ? ' · ★ ' + entry.vote_average : ''}</small>
        <p>{entry.overview}</p><button className="text-button" onClick={() => openEpisode(entry.episode_number)}>Episode details</button></div>
    </article>)}</div>
  </div>
}
