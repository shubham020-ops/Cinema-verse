import { Link, useLocation } from 'react-router-dom'
import '../styles/developmentPreview.css'

const titles = [
  { id: 'glass-harbor', title: 'Glass Harbor', type: 'Movie', year: 2024, genre: 'Mystery', description: 'A lighthouse keeper finds a message washed ashore.' },
  { id: 'orbital-garden', title: 'Orbital Garden', type: 'Series', year: 2025, genre: 'Sci-Fi', description: 'A team of botanists tends a garden above Earth.' },
  { id: 'paper-mountains', title: 'Paper Mountains', type: 'Movie', year: 2023, genre: 'Drama', description: 'Two siblings reunite to complete an unfinished map.' },
  { id: 'midnight-circuit', title: 'Midnight Circuit', type: 'Series', year: 2025, genre: 'Adventure', description: 'A racing crew follows a mysterious night-time route.' },
]

export default function DevelopmentPreview() {
  const { pathname } = useLocation()
  const selected = titles.find(title => pathname === '/movie/' + title.id)
  return <main className="development-preview">
    <p className="preview-label">Development preview · Synthetic catalog</p>
    <h1>{selected ? selected.title : 'Cineverse catalog preview'}</h1>
    <p>The backend is unavailable. These fictional titles are for interface development only.</p>
    {selected ? <section className="preview-detail"><p>{selected.type} · {selected.year} · {selected.genre}</p><p>{selected.description}</p>
      <Link to="/home">Back to preview</Link><p>Playback is unavailable in the preview.</p></section> :
      <div className="preview-grid">{titles.map((title, index) => <Link key={title.id} to={'/movie/' + title.id} className={'preview-card preview-color-' + index}>
        <strong>{title.title}</strong><span>{title.type} · {title.year} · {title.genre}</span><p>{title.description}</p>
      </Link>)}</div>}
    <Link to="/signin">Go to sign in</Link>
  </main>
}
