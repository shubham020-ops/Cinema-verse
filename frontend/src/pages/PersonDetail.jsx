import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import { MovieRow } from '../components/movie/MovieRow'
import { Loader } from '../components/common/Loader'

export default function PersonDetail() {
  const { id } = useParams()
  const [person, setPerson] = useState(undefined)
  const [credits, setCredits] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new window.AbortController()
    setPerson(undefined); setCredits(null); setError('')
    Promise.all([tmdbRepository.person(id, '', controller.signal), tmdbRepository.person(id, '/credits', controller.signal)])
      .then(([detail, roles]) => {
        if (controller.signal.aborted) return
        if (!detail.success) { setError(detail.message || 'Person could not be loaded.'); setPerson(null); return }
        setPerson(detail.data); setCredits(roles.success ? roles.data : { cast: [], crew: [] })
      })
    return () => controller.abort()
  }, [id])
  if (person === undefined) return <Loader full label="Opening profile…" />
  if (!person) return <div className="state-page"><h1>{error || 'Profile unavailable'}</h1><Link to="/home">Back home</Link></div>
  const unique = (items) => [...new Map(items.map((item) => [item.id, item])).values()]
  const cast = credits?.cast || [], crew = credits?.crew || []
  const rows = [['Acting credits', cast], ['Directing credits', crew.filter((c) => /director/i.test(c.job))],
    ['Production credits', crew.filter((c) => /producer/i.test(c.job))], ['Movie appearances', cast.filter((c) => c.mediaType === 'movie')],
    ['TV appearances', cast.filter((c) => c.mediaType === 'tv')], ['Known for', [...cast, ...crew].sort((a, b) => b.popularity - a.popularity)]]
  return <div className="page-top section-shell detail-body">
    <Link className="back-link" to="/home">← Back home</Link>
    <div className="detail-main"><div className="detail-poster">{person.profileUrl && <img src={person.profileUrl} alt={person.name} />}</div>
      <div className="detail-copy"><span className="eyebrow">{person.known_for_department || 'Cinema'}</span><h1>{person.name}</h1>
        <p className="detail-description">{person.biography || 'Biography unavailable.'}</p>
        <div className="title-facts"><div><small>Birthday</small><strong>{person.birthday || '—'}</strong></div>
          <div><small>Place of birth</small><strong>{person.place_of_birth || '—'}</strong></div></div>
      </div></div>
    {rows.map(([title, entries]) => entries.length > 0 && <MovieRow key={title} title={title} items={unique(entries).slice(0, 20)} />)}
    {!cast.length && !crew.length && <p>No credits are available yet.</p>}
  </div>
}
