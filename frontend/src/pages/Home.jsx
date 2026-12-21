import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Sparkles } from 'lucide-react'
import { tmdbRepository } from '../services/repositories/tmdbRepository'
import { movieRepository } from '../services/repositories/movieRepository'
import { HomeDiscovery } from '../components/movie/HomeDiscovery'
import { FeaturedHero } from '../components/movie/FeaturedHero'
import { MovieRow } from '../components/movie/MovieRow'
import { useAuth } from '../context/AuthContext'
import '../styles/home.css'

function rows(response) { return Array.isArray(response?.data) ? response.data : Array.isArray(response?.data?.items) ? response.data.items : [] }

function GenreTiles({ genres }) {
  if (!genres.length) return null
  return <section className="section-shell genre-section"><div className="row-heading"><div><span className="eyebrow">Find your next world</span><h2>Explore by mood</h2></div><Link className="see-all" to="/genres">All genres <ArrowRight size={15} /></Link></div><div className="genre-tiles">{genres.slice(0, 8).map((item, index) => { const label = typeof item === 'string' ? item : item.name; const slug = typeof item === 'string' ? item : item.slug || item.name; return <Link to={`/genre/${encodeURIComponent(slug.toLowerCase())}`} key={typeof item === 'string' ? item : item.id || slug} className={`genre-tile genre-${index % 4}`}><span className="genre-no">{String(index + 1).padStart(2, '0')}</span><strong>{label}</strong><span className="genre-arrow"><ArrowRight size={16} /></span></Link> })}</div></section>
}

function PeopleSection({ people }) {
  if (!people.length) return null
  return <section className="section-shell people-section"><div className="row-heading"><div><span className="eyebrow">Stories are made by people</span><h2>Faces you know</h2></div></div><div className="people-row">{people.slice(0, 6).map((person, index) => { const name = typeof person === 'string' ? person : person.name; return <Link className="person-card" key={person.id || name} to={'/people/' + person.id}><div className={`person-avatar person-${index}`}>{person.profileUrl ? <img src={person.profileUrl} alt="" loading="lazy" /> : <span>{name.split(' ').map((part) => part[0]).join('')}</span>}</div><span>{name}</span><small>{[person.department, person.profession].filter(Boolean).join(' · ') || 'Cast & crew'}</small><small>{person.biography || (person.profession && person.knownFor ? person.profession + ' known for ' + person.knownFor + '.' : '')}</small><small>{person.knownFor || ''}</small></Link> })}</div></section>
}

function Upcoming({ items }) {
  if (!items.length) return null
  return <section className="section-shell upcoming-section"><div className="upcoming-copy"><span className="eyebrow">On the horizon</span><h2>Good things<br /><em>are coming.</em></h2><p>Get a first look at the stories we can't wait to share with you.</p><Link to="/notifications" className="text-link">Get release updates <ArrowRight size={16} /></Link></div><div className="upcoming-stack">{items.slice(0, 2).map((item, index) => <div className={`upcoming-card ${index === 1 ? 'up-two' : 'up-one'}`} key={item.id}><span>{item.releaseDate ? new Date(item.releaseDate).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }).toUpperCase() : 'COMING SOON'}</span><strong>{item.title}</strong><small>{item.description || item.genre || ''}</small></div>)}</div></section>
}

export default function Home() {
  const auth = useAuth()
  const authLoading = auth?.loading ?? false
  const userId = auth?.user?.id
  const [liveHero, setLiveHero] = useState([])
  const [catalog, setCatalog] = useState(null)
  const [extras, setExtras] = useState({ people: [], upcoming: [] })
  const [error, setError] = useState('')
  useEffect(() => {
    if (authLoading) return undefined
    let alive = true
    setError('')
    setCatalog(null)
    movieRepository.getHome(userId).then((home) => {
      if (!alive) return
      if (!home.success) { setError(home.message || 'The homepage could not be loaded.'); return }
      setCatalog({
        hero: Array.isArray(home.data?.hero) ? home.data.hero : [],
        sections: Array.isArray(home.data?.sections) ? home.data.sections : [],
        genres: Array.isArray(home.data?.genres) ? home.data.genres : [],
      })
    }).catch(() => { if (alive) setError('The Cineverse API could not be reached.') })
    return () => { alive = false }
  }, [authLoading, userId])
  useEffect(() => {
    let alive = true
    tmdbRepository.people().then((people) => {
      if (alive) setExtras((old) => ({ ...old, people: rows(people) }))
    })
    movieRepository.getUpcoming().then((upcoming) => {
      if (alive) setExtras((old) => ({ ...old, upcoming: rows(upcoming) }))
    })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    const controller = new window.AbortController()
    async function loadFeatured() {
      const response = await tmdbRepository.featuredIndian(controller.signal)
      if (controller.signal.aborted) return
      const indian = response.success ? rows(response).filter((item) => item.backdropUrl || item.posterUrl) : []
      if (indian.length) { setLiveHero(indian.slice(0, 6)); return }
      const global = await tmdbRepository.discover('movie', { strategy: 'trending' }, controller.signal)
      if (!controller.signal.aborted && global.success && Array.isArray(global.data?.items)) {
        setLiveHero(global.data.items.filter((item) => item.backdropUrl || item.posterUrl).slice(0, 6))
      }
    }
    void loadFeatured()
    return () => controller.abort()
  }, [])
  if (error) return <div className="state-page"><span className="eyebrow">Backend connection</span><h1>We couldn't load Cineverse.</h1><p>{error} Set VITE_API_BASE_URL to your backend API and try again.</p><button className="button button-secondary" onClick={() => window.location.reload()}>Try again</button></div>
  if (!catalog) return <div className="home-skeleton" role="status" aria-label="Loading homepage"><div className="skeleton-hero" /><div className="section-shell skeleton-cards">{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</div></div>
  return <div className="home-page">
    {liveHero.length || catalog.hero.length ? <FeaturedHero items={liveHero.length ? liveHero : catalog.hero} /> : <section className="home-empty-hero section-shell">
      <span className="eyebrow">CINEVERSE</span><h1>Explore the collection</h1>
      <p>Featured titles will appear here when playable stories are available.</p>
      <Link to="/movies" className="button button-primary">Browse movies <ArrowRight size={16} /></Link>
    </section>}
    <div className="home-rows">
      {catalog.sections.filter((section) => section.id === 'continue').map((section) => <MovieRow key={section.id} title={section.title} items={section.items || []} progress />)}
      <HomeDiscovery />
      {catalog.sections.filter((section) => section.id === 'new').map((section) => <MovieRow key={section.id} title={section.title} items={section.items || []} />)}
      <GenreTiles genres={catalog.genres} />
      <Upcoming items={extras.upcoming} />
      <PeopleSection people={extras.people} />
      <div className="home-final-cta section-shell"><div><Sparkles size={18} /><span>YOUR NEXT FAVORITE IS OUT THERE</span></div><h2>Stay for the story.</h2><Link to="/movies" className="button button-primary">Explore the collection <ArrowRight size={16} /></Link></div>
    </div>
  </div>
}



