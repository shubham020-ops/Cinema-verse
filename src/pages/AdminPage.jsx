import { useCallback, useEffect, useMemo, useState } from 'react'
import { Film, Pencil, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'
import { adminRepository } from '../services/repositories/adminRepository'
import { Loader } from '../components/common/Loader'
import { safeMediaUrl } from '../utils/safeMediaUrl'
import { isSecureAdminMediaUrl } from '../utils/adminMediaUrl'
import '../styles/admin.css'

const blankTitle = () => ({
  title: '', type: 'Movie', year: '', duration: '', rating: '', genre: '', description: '',
  director: '', cast: '', crew: '', language: '', country: '', certification: '', quality: '',
  posterUrl: '', backdropUrl: '', streamUrl: '', status: 'published', original: false, featured: false, seasons: '',
})

function personLabel(value) {
  if (typeof value === 'string') return value
  return value?.name || value?.fullName || ''
}

function textValue(value) {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map((entry) => typeof entry === 'string' ? entry : entry?.name || '').filter(Boolean).join(', ')
  return value?.name || ''
}

function titleToForm(title) {
  return {
    ...blankTitle(), ...title,
    title: textValue(title.title),
    type: String(title.type || 'Movie').toLowerCase() === 'series' ? 'Series' : 'Movie',
    year: title.year ?? '', duration: title.duration ?? '', rating: title.rating ?? '',
    genre: textValue(title.genre), description: textValue(title.description), director: textValue(title.director),
    language: textValue(title.language), country: textValue(title.country), certification: textValue(title.certification),
    quality: textValue(title.quality), posterUrl: textValue(title.posterUrl), backdropUrl: textValue(title.backdropUrl),
    streamUrl: textValue(title.streamUrl), original: Boolean(title.original), featured: Boolean(title.featured),
    status: title.status === 'draft' ? 'draft' : 'published',
    cast: Array.isArray(title.cast) ? title.cast.map(personLabel).filter(Boolean).join('\n') : typeof title.cast === 'string' ? title.cast : '',
    crew: Array.isArray(title.crew) ? title.crew.map((person) => `${personLabel(person)}${person?.job || person?.role ? ` | ${person.job || person.role}` : ''}`).filter(Boolean).join('\n') : typeof title.crew === 'string' ? title.crew : '',
    seasons: Array.isArray(title.seasons) ? JSON.stringify(title.seasons, null, 2) : '',
  }
}

function toPayload(form) {
  let seasons = []
  if (form.seasons.trim()) {
    seasons = JSON.parse(form.seasons)
    if (!Array.isArray(seasons)) throw new Error('Seasons must be a JSON array.')
  }
  const cast = form.cast.split(/[\n,;]/).map((name) => name.trim()).filter(Boolean)
  const crew = form.crew.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [name, ...jobParts] = line.split('|')
    return { name: name.trim(), ...(jobParts.length ? { job: jobParts.join('|').trim() } : {}) }
  })
  return {
    title: form.title.trim(), type: form.type, year: form.year ? Number(form.year) : null,
    duration: form.duration ? Number(form.duration) : null, rating: form.rating ? Number(form.rating) : null,
    genre: form.genre.trim(), description: form.description.trim(), director: form.director.trim(),
    cast, crew, language: form.language.trim(), country: form.country.trim(),
    certification: form.certification.trim(), quality: form.quality.trim(),
    posterUrl: form.posterUrl.trim(), backdropUrl: form.backdropUrl.trim(), streamUrl: form.streamUrl.trim(),
    status: form.status, original: form.original, featured: form.featured, seasons,
  }
}

function apiRows(response) {
  if (Array.isArray(response?.data)) return response.data
  return Array.isArray(response?.data?.items) ? response.data.items : []
}

export default function AdminPage() {
  const { user, loading: authLoading } = useAuth()
  const [titles, setTitles] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(blankTitle)
  const [tmdbQuery, setTmdbQuery] = useState('')
  const [tmdbType, setTmdbType] = useState('movie')
  const [tmdbResults, setTmdbResults] = useState([])
  const [tmdbError, setTmdbError] = useState('')
  const [tmdbSearching, setTmdbSearching] = useState(false)
  const [selectedTMDB, setSelectedTMDB] = useState(null)
  const [tmdbPreview, setTmdbPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [readyToPublish, setReadyToPublish] = useState(false)
  const [tmdbJob, setTmdbJob] = useState(null)
  const [tmdbImporting, setTmdbImporting] = useState(false)
  const [categories, setCategories] = useState([])
  const [selectedCategories, setSelectedCategories] = useState([])
  const [categoryError, setCategoryError] = useState('')
  const isAdmin = user?.isAdmin === true || [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])].some((role) => ['admin', 'super_admin'].includes(String(role?.name || role || '').toLowerCase()))

  const loadTitles = useCallback(async () => {
    setLoading(true)
    const response = await adminRepository.getTitles()
    if (response.success) { setTitles(apiRows(response)); setError('') }
    else setError(response.message)
    setLoading(false)
  }, [])

  useEffect(() => { if (isAdmin) loadTitles() }, [isAdmin, loadTitles])
  useEffect(() => {
    if (!isAdmin) return undefined
    let alive = true
    adminRepository.getCategories().then((response) => {
      if (!alive) return
      if (response.success) { setCategories(apiRows(response)); setCategoryError('') }
      else setCategoryError(response.message || 'Categories could not be loaded.')
    })
    return () => { alive = false }
  }, [isAdmin])

  useEffect(() => {
    if (!tmdbJob?.id || !['QUEUED', 'RUNNING'].includes(tmdbJob.status)) return undefined
    let alive = true
    const poll = async () => {
      const response = await adminRepository.getImportJob(tmdbJob.id)
      if (!alive || !response.success) return
      setTmdbJob(response.data)
      if (response.data.status === 'COMPLETED') {
        toast.success('TMDB metadata was added to Cineverse.')
        await loadTitles()
      } else if (response.data.status === 'FAILED') {
        toast.error(response.data.errorMessage || 'The TMDB import failed.')
      }
    }
    poll()
    const timer = window.setInterval(poll, 2000)
    return () => { alive = false; window.clearInterval(timer) }
  }, [tmdbJob?.id, tmdbJob?.status, loadTitles])

  const searchTMDB = async (event) => {
    event.preventDefault()
    const query = tmdbQuery.trim()
    if (!query) return
    setTmdbSearching(true)
    setTmdbError('')
    setTmdbResults([])
    setSelectedTMDB(null)
    setTmdbPreview(null)
    setReadyToPublish(false)
    setTmdbJob(null)
    const response = await adminRepository.searchTMDB(query, tmdbType)
    if (response.success) setTmdbResults(apiRows(response))
    else setTmdbError(response.message || 'TMDB search is unavailable.')
    setTmdbSearching(false)
  }

  const selectTMDBResult = async (item) => {
    setSelectedTMDB(item)
    setTmdbPreview(null)
    setReadyToPublish(false)
    setTmdbJob(null)
    setSelectedCategories([])
    setPreviewLoading(true)
    const response = await adminRepository.previewTMDB(item.tmdbId, tmdbType)
    if (response.success) setTmdbPreview(response.data)
    else toast.error(response.message || 'Unable to load the full TMDB preview.')
    setPreviewLoading(false)
  }

  const importTMDB = async () => {
    if (!tmdbPreview || !readyToPublish || tmdbImporting || !selectedCategories.length) return
    setTmdbImporting(true)
    const response = await adminRepository.importTMDB(tmdbPreview.tmdbId, tmdbType, selectedCategories)
    if (!response.success) {
      toast.error(response.message || 'Unable to add this title.')
      setTmdbImporting(false)
      return
    }
    setTmdbJob(response.data)
    toast.success('Import queued. The title will appear after the database save completes.')
    setTmdbImporting(false)
  }

  const update = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setSaveError('')
    setForm((current) => ({ ...current, [key]: value }))
  }

  const resetForm = () => { setForm(blankTitle()); setEditingId(null); setSaveError('') }
  const editTitle = (title) => { setForm(titleToForm(title)); setEditingId(title.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  const saveTitle = async (event) => {
    event.preventDefault()
    setSaveError('')
    if (!form.title.trim()) { toast.error('Enter a title name.'); return }
    if (!isSecureAdminMediaUrl(form.posterUrl)) { const message = 'Poster URL must use HTTPS and cannot point to a local address.'; setSaveError(message); toast.error(message); return }
    if (!isSecureAdminMediaUrl(form.backdropUrl)) { const message = 'Backdrop URL must use HTTPS and cannot point to a local address.'; setSaveError(message); toast.error(message); return }
    if (!isSecureAdminMediaUrl(form.streamUrl)) { const message = 'Stream URL must use HTTPS and cannot point to a local address.'; setSaveError(message); toast.error(message); return }
    try {
      const payload = toPayload(form)
      setSaving(true)
      const response = editingId ? await adminRepository.updateTitle(editingId, payload) : await adminRepository.createTitle(payload)
      if (!response.success) { setSaveError(response.message); toast.error(response.message); return }
      toast.success(editingId ? 'Title updated.' : 'Title added.')
      resetForm()
      await loadTitles()
    } catch (saveError) {
      const message = saveError.message || 'Check that the seasons field contains valid JSON.'
      setSaveError(message)
      toast.error(message)
    } finally { setSaving(false) }
  }

  const deleteTitle = async (title) => {
    if (!window.confirm(`Delete “${title.title}” from the catalog?`)) return
    const response = await adminRepository.deleteTitle(title.id)
    if (!response.success) { toast.error(response.message); return }
    setTitles((current) => current.filter((entry) => entry.id !== title.id))
    if (editingId === title.id) resetForm()
    toast.success('Title deleted.')
  }

  const counts = useMemo(() => ({ movies: titles.filter((item) => item.type !== 'Series').length, series: titles.filter((item) => item.type === 'Series').length }), [titles])

  if (authLoading) return <Loader full label="Checking your account…" />
  if (!user) return <div className="page-top section-shell admin-page"><div className="state-page"><span className="eyebrow">Cineverse Admin</span><h1>Sign in to manage the catalog.</h1><p>Catalog editing requires an administrator account.</p></div></div>
  if (!isAdmin) return <div className="page-top section-shell admin-page"><div className="state-page"><span className="eyebrow">Cineverse Admin</span><h1>Administrator access required.</h1><p>Your account does not have permission to manage titles.</p></div></div>

  return <div className="page-top section-shell admin-page">
    <div className="admin-heading"><div><span className="eyebrow">Catalog management</span><h1>Admin<span className="accent-dot">.</span></h1><p>Manage title metadata and playback URLs through your backend API.</p></div><button className="button button-secondary" onClick={loadTitles} disabled={loading}><RefreshCw size={15} /> Refresh</button></div>
    <div className="admin-stats"><span><strong>{titles.length}</strong> total titles</span><span><strong>{counts.movies}</strong> movies</span><span><strong>{counts.series}</strong> series</span></div>

    <section className="tmdb-import-panel admin-form" aria-labelledby="tmdb-import-title">
      <div className="admin-form-heading"><div><span className="eyebrow">Metadata from TMDB</span><h2 id="tmdb-import-title">Search and import</h2><p>Preview complete title details, mark them ready, then add the published record to Cineverse.</p></div></div>
      <form className="tmdb-search" onSubmit={searchTMDB}>
        <label>Title<input value={tmdbQuery} onChange={(event) => setTmdbQuery(event.target.value)} maxLength={120} placeholder="Search movies or TV shows" /></label>
        <label>Type<select value={tmdbType} onChange={(event) => { setTmdbType(event.target.value); setSelectedTMDB(null); setTmdbPreview(null); setReadyToPublish(false) }}><option value="movie">Movie</option><option value="tv">TV show</option></select></label>
        <button className="button button-primary" type="submit" disabled={tmdbSearching || !tmdbQuery.trim()}><Search size={15} />{tmdbSearching ? 'Searching…' : 'Search TMDB'}</button>
      </form>
      {tmdbError && <p className="inline-error" role="alert">{tmdbError}</p>}
      {tmdbResults.length > 0 && <div className="tmdb-results" aria-label="TMDB search results">{tmdbResults.map((item) => <button type="button" className={selectedTMDB?.tmdbId === item.tmdbId ? 'tmdb-result selected' : 'tmdb-result'} key={item.mediaType + '-' + item.tmdbId} onClick={() => selectTMDBResult(item)}>
        {safeMediaUrl(item.posterUrl) ? <img src={safeMediaUrl(item.posterUrl)} alt="" loading="lazy" /> : <span className="tmdb-poster-placeholder"><Film size={20} /></span>}
        <span className="tmdb-result-copy"><strong>{item.title}</strong><small>{item.releaseDate || 'Release date unavailable'} · {item.originalLanguage || 'Language unknown'} · ★ {Number(item.rating || 0).toFixed(1)}</small><small>{item.description || 'No overview available.'}</small></span>
      </button>)}</div>}
      {previewLoading && <Loader label="Loading full title details…" />}
      {tmdbPreview && <article className="tmdb-preview">
        <div className="tmdb-preview-art">{safeMediaUrl(tmdbPreview.backdropUrl) ? <img src={safeMediaUrl(tmdbPreview.backdropUrl)} alt="" loading="lazy" /> : null}</div>
        <div className="tmdb-preview-content">
          <span className="eyebrow">{tmdbPreview.type === 'SERIES' ? 'TV SHOW PREVIEW' : 'MOVIE PREVIEW'} · TMDB {tmdbPreview.tmdbId}</span>
          <h3>{tmdbPreview.title}</h3>
          <p>{tmdbPreview.description || 'No overview available.'}</p>
          <dl><div><dt>Release</dt><dd>{tmdbPreview.releaseDate ? String(tmdbPreview.releaseDate).slice(0, 10) : '—'}</dd></div><div><dt>Runtime</dt><dd>{tmdbPreview.duration ? tmdbPreview.duration + ' min' : '—'}</dd></div><div><dt>Rating</dt><dd>★ {Number(tmdbPreview.rating || 0).toFixed(1)} ({tmdbPreview.voteCount || 0} votes)</dd></div><div><dt>Language</dt><dd>{tmdbPreview.language || '—'}</dd></div></dl>
          <p><strong>Genres:</strong> {Array.isArray(tmdbPreview.genres) ? tmdbPreview.genres.join(', ') || '—' : '—'}</p>
          <fieldset className="category-picker" disabled={Boolean(tmdbJob && ['QUEUED', 'RUNNING', 'COMPLETED'].includes(tmdbJob.status))}>
            <legend>Cineverse categories</legend>
            <p>Select one or more categories for the homepage. Original TMDB genres are preserved.</p>
            {categoryError ? <p role="alert">{categoryError}</p> : !categories.length ? <p>Loading categories…</p> :
              <div className="category-chips">{categories.map((category) => <button type="button" key={category.id}
                aria-pressed={selectedCategories.includes(category.id)}
                onClick={() => setSelectedCategories((current) => current.includes(category.id) ? current.filter((id) => id !== category.id) : [...current, category.id])}>{category.name}</button>)}</div>}
          </fieldset>
          <p><strong>Director:</strong> {tmdbPreview.director || '—'} · <strong>Cast:</strong> {(tmdbPreview.cast || []).slice(0, 8).map((person) => person.name).join(', ') || '—'}</p>
          <p><strong>Writers and crew:</strong> {(tmdbPreview.crew || []).map((person) => person.name + ' (' + person.job + ')').join(', ') || '—'}</p>
          <p><strong>External IDs:</strong> {Object.entries(tmdbPreview.metadata?.externalIds || {}).filter(([, value]) => typeof value === 'string' && value).map(([key, value]) => key + ': ' + value).join(' · ') || '—'}</p>
          <p><strong>Similar titles:</strong> {(tmdbPreview.metadata?.similar || []).map((item) => item.title).join(', ') || '—'}</p>
          <p><strong>Recommended:</strong> {(tmdbPreview.metadata?.recommendations || []).map((item) => item.title).join(', ') || '—'}</p>
          <p><strong>Production:</strong> {(tmdbPreview.metadata?.productionCompanies || []).map((company) => company.name).filter(Boolean).join(', ') || '—'}</p>
          {tmdbPreview.metadata?.trailerKeys?.[0] && <a href={'https://www.youtube.com/watch?v=' + tmdbPreview.metadata.trailerKeys[0]} target="_blank" rel="noreferrer">View trailer</a>}
          {tmdbJob && <p className="tmdb-import-status" role="status">Import {tmdbJob.status.toLowerCase()}{tmdbJob.status === 'COMPLETED' ? ' ✓' : ''}</p>}
          <div className="tmdb-preview-actions">
            {!readyToPublish && !tmdbJob && <button className="button button-secondary" type="button" onClick={() => setReadyToPublish(true)}>Mark ready to publish</button>}
            {readyToPublish && !tmdbJob && <span className="tmdb-ready-status" role="status">Ready to publish</span>}
            {readyToPublish && <button className="button button-primary" type="button" onClick={importTMDB} disabled={tmdbImporting || !selectedCategories.length || Boolean(tmdbJob && ['QUEUED', 'RUNNING', 'COMPLETED'].includes(tmdbJob.status))}>{tmdbImporting ? 'Adding…' : 'Add to Cineverse'}</button>}
          </div>
        </div>
      </article>}
    </section>

    <form className="admin-form" onSubmit={saveTitle}>
      <div className="admin-form-heading"><div><span className="eyebrow">{editingId ? 'Edit catalog record' : 'New catalog record'}</span><h2>{editingId ? 'Update a title' : 'Add a title'}</h2></div>{editingId && <button type="button" className="text-button" onClick={resetForm}><X size={14} /> Cancel edit</button>}</div>
      <div className="admin-fields">
        <label>Title *<input required maxLength={180} value={form.title} onChange={update('title')} /></label>
        <label>Type<select value={form.type} onChange={update('type')}><option>Movie</option><option>Series</option></select></label>
        <label>Year<input type="number" min="1888" max="2200" value={form.year} onChange={update('year')} /></label>
        <label>Duration (minutes)<input type="number" min="1" value={form.duration} onChange={update('duration')} /></label>
        <label>Rating (0–10)<input type="number" min="0" max="10" step="0.1" value={form.rating} onChange={update('rating')} /></label>
        <label>Genre<input value={form.genre} onChange={update('genre')} placeholder="Drama, Sci-Fi" /></label>
        <label>Language<input value={form.language} onChange={update('language')} /></label>
        <label>Country<input value={form.country} onChange={update('country')} /></label>
        <label>Certification<input value={form.certification} onChange={update('certification')} placeholder="PG-13" /></label>
        <label>Quality<input value={form.quality} onChange={update('quality')} placeholder="4K UHD" /></label>
        <label>Director<input value={form.director} onChange={update('director')} /></label>
        <label>Status<select value={form.status} onChange={update('status')}><option value="published">Published</option><option value="draft">Draft</option></select></label>
        <label className="admin-wide">Description<textarea rows="4" value={form.description} onChange={update('description')} /></label>
        <label>Cast <small>One name per line</small><textarea rows="5" value={form.cast} onChange={update('cast')} /></label>
        <label>Crew <small>One person per line: Name | Role</small><textarea rows="5" value={form.crew} onChange={update('crew')} /></label>
        <label>Poster image URL<input type="url" value={form.posterUrl} onChange={update('posterUrl')} placeholder="https://…" /><small>HTTPS only. TMDB images or an image host allowed by the backend.</small></label>
        <label>Backdrop image URL<input type="url" value={form.backdropUrl} onChange={update('backdropUrl')} placeholder="https://…" /><small>HTTPS only. TMDB images or an image host allowed by the backend.</small></label>
        <label className="admin-wide">Streaming URL<input type="url" value={form.streamUrl} onChange={update('streamUrl')} placeholder="https://…" /><small>Use an HTTPS stream URL on your licensed media host. Add its hostname to backend <code>MEDIA_ALLOWED_HOSTS</code>, then restart the API.</small></label>
        <label className="admin-wide">Seasons / episodes JSON <small>Optional. Must be a JSON array; each episode can include a streamUrl.</small><textarea rows="5" value={form.seasons} onChange={update('seasons')} placeholder={'[{"number":1,"name":"Season 1","episodes":[]}]'} /></label>
        <div className="admin-checks"><label><input type="checkbox" checked={form.original} onChange={update('original')} /> Cineverse original</label><label><input type="checkbox" checked={form.featured} onChange={update('featured')} /> Featured title</label></div>
      </div>
      {saveError && <p className="inline-error admin-wide" role="alert">{saveError}</p>}
      <div className="admin-form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : <>{editingId ? <Save size={15} /> : <Plus size={16} />}{editingId ? 'Save changes' : 'Add title'}</>}</button></div>
    </form>

    <section className="admin-list"><div className="admin-list-heading"><div><span className="eyebrow">Backend catalog</span><h2>Titles</h2></div><span>{titles.length} records</span></div>
      {loading ? <Loader label="Loading titles…" /> : error ? <div className="inline-error" role="alert">{error} <button onClick={loadTitles}>Retry</button></div> : titles.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Title</th><th>Type</th><th>Year</th><th>Stream</th><th>Actions</th></tr></thead><tbody>{titles.map((title) => <tr key={title.id}><td><span className="admin-title-cell"><Film size={15} /><span><strong>{title.title}</strong><small>{title.genre || 'Genre not set'} · {title.status || 'published'}</small></span></span></td><td>{title.type || 'Movie'}</td><td>{title.year || '—'}</td><td>{safeMediaUrl(title.streamUrl) ? 'Configured' : 'Missing'}</td><td><div className="admin-row-actions"><button type="button" aria-label={`Edit ${title.title}`} onClick={() => editTitle(title)}><Pencil size={15} /></button><button type="button" aria-label={`Delete ${title.title}`} onClick={() => deleteTitle(title)}><Trash2 size={15} /></button></div></td></tr>)}</tbody></table></div> : <div className="empty-state"><h2>No titles in the backend yet</h2><p>Add a title above or import TMDB data in your backend, then refresh.</p></div>}
    </section>
  </div>
}
