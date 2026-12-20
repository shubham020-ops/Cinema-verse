import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, Camera, Clapperboard, Globe2, LogOut, Play, Settings2, Trash2, UserRound } from 'lucide-react'
import toast from 'react-hot-toast'
import { avatarImageUrl } from '../components/common/UserAvatar'
import { useAuth } from '../context/AuthContext'
import { usePlayer } from '../context/PlayerContext'
import { usersRepository } from '../services/repositories/usersRepository'
import { replayIntro } from '../components/intro/CinematicIntro'
import { movieRepository } from '../services/repositories/movieRepository'
import { historyRepository } from '../services/repositories/historyRepository'

const PREFS_KEY = 'cineverse.profile.v1'
const defaults = { language: 'English', autoplay: true, notifications: false, captions: 'Off', displayName: '' }
const avatarTypes = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
}

function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
    return {
      language: ['English', 'French', 'Hindi', 'Spanish'].includes(saved.language) ? saved.language : defaults.language,
      autoplay: typeof saved.autoplay === 'boolean' ? saved.autoplay : defaults.autoplay,
      notifications: typeof saved.notifications === 'boolean' ? saved.notifications : defaults.notifications,
      captions: ['Off', 'English'].includes(saved.captions) ? saved.captions : defaults.captions,
      displayName: typeof saved.displayName === 'string' ? saved.displayName.slice(0, 40) : defaults.displayName,
    }
  } catch { return defaults }
}

export default function ProfilePage() {
  const { user, logout, refreshSession } = useAuth()
  const { preferences, updatePreference } = usePlayer()
  const navigate = useNavigate()
  const [prefs, setPrefs] = useState(readPrefs)
  const [account, setAccount] = useState(null)
  const [accountLoading, setAccountLoading] = useState(true)
  const [accountError, setAccountError] = useState('')
  const [editing, setEditing] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPreference, setSavingPreference] = useState(false)
  const [name, setName] = useState(user?.name || '')
  const [bio, setBio] = useState('')
  const [country, setCountry] = useState('')
  const [preferredLanguage, setPreferredLanguage] = useState('English')
  const [preferredGenres, setPreferredGenres] = useState([])
  const [genres, setGenres] = useState([])
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState('')
  const [avatarPreview, setAvatarPreview] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', password: '', confirm: '' })
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [showDelete, setShowDelete] = useState(false)

  const loadAccount = useCallback(async () => {
    if (!user?.id) return
    setAccountLoading(true)
    const response = await usersRepository.getMe()
    if (response.success) {
      const data = response.data
      setAccount(data)
      setName(data.name || '')
      setBio(data.profile?.bio || '')
      setCountry(data.profile?.country || '')
      setPreferredLanguage(['English', 'French', 'Hindi', 'Spanish'].includes(data.profile?.preferredLanguage) ? data.profile.preferredLanguage : 'English')
      setPreferredGenres(Array.isArray(data.profile?.preferredGenres) ? data.profile.preferredGenres.filter((value) => typeof value === 'string') : [])
      setAccountError('')
    } else {
      setAccountError(response.message || 'Unable to load account details.')
    }
    setAccountLoading(false)
  }, [user?.id])

  useEffect(() => { loadAccount() }, [loadAccount])
  useEffect(() => {
    let alive = true
    if (!user?.id) return undefined
    movieRepository.getGenres().then((response) => {
      if (alive && response.success && Array.isArray(response.data)) setGenres(response.data)
    })
    historyRepository.getAll({ limit: 6 }).then((response) => {
      if (!alive) return
      if (response.success) setHistory(Array.isArray(response.data?.items) ? response.data.items : [])
      else { setHistory([]); setHistoryError(response.message || 'Unable to load watch history.') }
    })
    return () => { alive = false }
  }, [user?.id])
  useEffect(() => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) } catch {} }, [prefs])
  useEffect(() => {
    if (!account) return
    const saved = account?.profile?.viewingPreferences
    setPrefs((current) => ({ ...current, notifications: saved?.notifications === true }))
    if (!saved) return
    setPrefs((current) => ({ ...current, ...(typeof saved.autoplay === 'boolean' ? { autoplay: saved.autoplay } : {}),
      ...(typeof saved.notifications === 'boolean' ? { notifications: saved.notifications } : {}) }))
    if (typeof saved.autoplay === 'boolean') updatePreference('autoplay', saved.autoplay)
    if (['Off', 'English'].includes(saved.subtitles)) updatePreference('subtitles', saved.subtitles)
  }, [account, updatePreference])
  useEffect(() => () => { if (avatarPreview) URL.revokeObjectURL(avatarPreview) }, [avatarPreview])

  const updatePref = (key, value) => setPrefs((old) => ({ ...old, [key]: value }))
  const saveViewingPreference = async (key, value) => {
    if (!account || savingPreference) return
    setSavingPreference(true)
    try {
      const profile = { ...account.profile }
      if (key === 'preferredLanguage') profile.preferredLanguage = value
      else profile.viewingPreferences = { ...profile.viewingPreferences, [key]: value }
      const response = await usersRepository.updateMe({ profile })
      if (!response.success) { toast.error(response.message); return }
      setAccount((current) => ({ ...current, ...response.data }))
      if (key === 'preferredLanguage') { setPreferredLanguage(value); updatePref('language', value) }
      if (key === 'autoplay' || key === 'subtitles') updatePreference(key, value)
      if (key === 'autoplay' || key === 'notifications') updatePref(key, value)
    } finally { setSavingPreference(false) }
  }
  const displayName = account?.name || user?.name || 'Cineverse member'
  const avatarUrl = avatarPreview || avatarImageUrl(account || user)
  const completion = account ? Math.round([account.name, account.avatarKey, account.profile?.bio, account.profile?.country, account.profile?.preferredLanguage].filter(Boolean).length / 5 * 100) : 0

  const saveProfile = async (event) => {
    event.preventDefault()
    if (name.trim().length < 2) { toast.error('Enter a name with at least 2 characters.'); return }
    setSavingProfile(true)
    try {
      const profile = { ...(account?.profile || {}), bio: bio.trim(), country: country.trim(), preferredLanguage, preferredGenres }
      const response = await usersRepository.updateMe({ name: name.trim(), profile })
      if (!response.success) { toast.error(response.message); return }
      setAccount((current) => ({ ...current, ...response.data }))
      updatePref('language', preferredLanguage)
      await refreshSession()
      setEditing(false)
      toast.success('Profile updated.')
    } finally {
      setSavingProfile(false)
    }
  }

  const uploadAvatar = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const extensions = avatarTypes[file.type]
    const filename = file.name.toLowerCase()
    if (!extensions || !extensions.some((extension) => filename.endsWith(extension))) {
      toast.error('Choose a JPEG, PNG, WebP, or AVIF image with a matching file extension.')
      return
    }
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      toast.error('Profile images must be 5 MB or smaller.')
      return
    }
    setAvatarPreview(URL.createObjectURL(file))
    setAvatarBusy(true)
    try {
      const saved = await usersRepository.uploadAvatar(file)
      if (!saved.success) { toast.error(saved.message); setAvatarPreview(''); return }
      setAccount((current) => ({ ...current, avatarKey: saved.data.avatarKey }))
      setAvatarPreview('')
      await refreshSession()
      await loadAccount()
      toast.success('Profile picture updated.')
    } catch {
      toast.error('Profile storage could not complete the upload.')
      setAvatarPreview('')
    } finally {
      setAvatarBusy(false)
    }
  }

  const removeAvatar = async () => {
    setAvatarBusy(true)
    const response = await usersRepository.removeAvatar()
    if (response.success) {
      setAccount((current) => current ? { ...current, avatarKey: null, avatarUrl: null } : current)
      setAvatarPreview('')
      await refreshSession()
      toast.success('Profile picture removed.')
    } else toast.error(response.message)
    setAvatarBusy(false)
  }

  const changePassword = async (event) => {
    event.preventDefault()
    if (passwordForm.password.length < 12) { toast.error('Use at least 12 characters for the new password.'); return }
    if (passwordForm.password !== passwordForm.confirm) { toast.error('The new passwords do not match.'); return }
    setPasswordBusy(true)
    const response = await usersRepository.changePassword({ currentPassword: passwordForm.currentPassword, password: passwordForm.password })
    setPasswordBusy(false)
    if (!response.success) { toast.error(response.message); return }
    setPasswordForm({ currentPassword: '', password: '', confirm: '' })
    toast.success('Password changed. Sign in again to continue.')
    await logout()
    navigate('/signin', { replace: true })
  }

  const deleteAccount = async (event) => {
    event.preventDefault()
    if (!window.confirm('This permanently deletes your Cineverse account and saved activity. Continue?')) return
    setDeleteBusy(true)
    const response = await usersRepository.deleteMe(deletePassword)
    setDeleteBusy(false)
    if (!response.success) { toast.error(response.message); return }
    toast.success('Account deleted.')
    await logout()
    navigate('/signin', { replace: true })
  }

  if (!user) return <div className="page-top section-shell profile-locked"><div className="empty-state"><div className="empty-icon"><UserRound size={22} /></div><span className="eyebrow">Your account</span><h2>Sign in to set your scene.</h2><p>Your account and playback session are handled by the configured backend.</p><Link to="/signin" className="button button-primary">Sign in</Link></div></div>

  return <div className="page-top section-shell profile-page">
    <div className="page-heading"><span className="eyebrow">Make it yours</span><h1>Your<br /><em>space.</em></h1></div>
    {accountError && <div className="inline-error" role="alert">{accountError} <button onClick={loadAccount}>Retry</button></div>}
    <div className="profile-layout">
      <aside className="profile-sidebar">
        <div className="profile-identity">
          <div className="profile-avatar">{avatarUrl ? <img src={avatarUrl} alt={displayName + ' profile'} /> : displayName.slice(0, 1).toUpperCase()}</div>
          <h2>{displayName}</h2><span>{user.email}</span>
          <label className="profile-avatar-upload"><Camera size={15} />{avatarBusy ? 'Uploading…' : 'Change picture'}<input type="file" accept=".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif" onChange={uploadAvatar} disabled={avatarBusy} /></label>
          {(account?.avatarKey || avatarPreview) && <button className="text-button" type="button" onClick={removeAvatar} disabled={avatarBusy}><Trash2 size={14} /> Remove picture</button>}
          <button className="text-button" type="button" onClick={() => { setName(displayName); setEditing((value) => !value) }}>{editing ? 'Cancel edit' : 'Edit profile'}</button>
        </div>
        {editing && <form className="edit-profile-form profile-edit-grid" onSubmit={saveProfile}>
          <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></label>
          <label>Country<input value={country} onChange={(event) => setCountry(event.target.value)} maxLength={100} /></label>
          <label>Preferred language<select value={preferredLanguage} onChange={(event) => setPreferredLanguage(event.target.value)}><option>English</option><option>French</option><option>Hindi</option><option>Spanish</option></select></label>
          <label className="profile-edit-wide">Bio<textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={500} rows={4} /></label>
          <fieldset className="profile-edit-wide"><legend>Preferred genres</legend>
            {genres.map((genre) => <label key={genre.id}><input type="checkbox" checked={preferredGenres.includes(genre.slug)}
              onChange={(event) => setPreferredGenres((current) => event.target.checked ? [...current, genre.slug] : current.filter((value) => value !== genre.slug))} /> {genre.name}</label>)}
          </fieldset>
          <button className="button button-secondary profile-edit-wide" type="submit" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save profile'}</button>
        </form>}
        <div className="membership-card"><span>CINEVERSE</span><strong>{user.plan || 'Your membership'}</strong><small>{user.planDescription || 'Manage your account and viewing preferences.'}</small><Link to="/movies">Browse collection →</Link></div>
        <section className="profile-account-details"><h2>Account details</h2><p><span>Profile completion</span><strong>{accountLoading ? 'Loading…' : completion + '%'}</strong></p><p><span>Status</span><strong>{account?.status || user.status || 'Active'}</strong></p><p><span>Member since</span><strong>{account?.createdAt ? new Date(account.createdAt).toLocaleDateString() : accountLoading ? 'Loading…' : '—'}</strong></p><p><span>Email</span><strong>{account?.email || user.email}</strong></p><p><span>Email verified</span><strong>{account?.isEmailVerified ? 'Yes' : 'Pending'}</strong></p></section>
        <section className="profile-account-details"><h2>Viewing activity</h2>
          <Link to="/my-list">Open My List →</Link>
          {historyError ? <p role="alert">{historyError}</p> : history === null ? <p>Loading history…</p> :
            history.length ? history.map((entry) => <p key={entry.id}>
              <Link to={entry.completed ? `/movie/${entry.id}` : `/watch/${entry.id}${entry.episode?.id ? '?episode=' + encodeURIComponent(entry.episode.id) : ''}`}>{entry.title}</Link>
              <strong>{entry.completed ? 'Completed' : entry.durationSeconds ? Math.min(100, Math.round(entry.progressSeconds / entry.durationSeconds * 100)) + '%' : 'In progress'}</strong>
            </p>) : <p>No watch history yet.</p>}
        </section>
      </aside>

      <section className="settings-panel">
        <div className="settings-heading"><div><span className="eyebrow">A few thoughtful details</span><h2>Preferences</h2></div><Settings2 size={20} /></div>
        <label className="setting-row"><span className="setting-icon"><Globe2 size={17} /></span><span><strong>Preferred language</strong><small>Save your language preference to your profile.</small></span><select value={preferredLanguage} disabled={savingPreference || accountLoading} onChange={(event) => saveViewingPreference('preferredLanguage', event.target.value)}><option>English</option><option>French</option><option>Hindi</option><option>Spanish</option></select></label>
        <label className="setting-row"><span className="setting-icon"><Play size={17} /></span><span><strong>Autoplay next episode</strong><small>Keep the story moving after each episode.</small></span><input className="switch-input" type="checkbox" checked={prefs.autoplay} disabled={savingPreference || accountLoading} onChange={(event) => saveViewingPreference('autoplay', event.target.checked)} /></label>
        <label className="setting-row"><span className="setting-icon"><Bell size={17} /></span><span><strong>Release updates</strong><small>Hear when a saved story is ready.</small></span><input className="switch-input" type="checkbox" checked={prefs.notifications} disabled={savingPreference || accountLoading} onChange={(event) => saveViewingPreference('notifications', event.target.checked)} /></label>
        <label className="setting-row"><span className="setting-icon"><Clapperboard size={17} /></span><span><strong>Subtitle preference</strong><small>Choose a default for supported streams.</small></span><select value={preferences.subtitles} disabled={savingPreference || accountLoading} onChange={(event) => saveViewingPreference('subtitles', event.target.value)}><option>Off</option><option>English</option></select></label>
        <div className="replay-row"><div><strong>Replay the cinematic intro</strong><small>Take another moment before the next story.</small></div><button className="button button-secondary" type="button" onClick={replayIntro}><Play size={15} /> Replay intro</button></div>
        <div className="profile-security-card"><div><span className="eyebrow">Account security</span><h2>Change password</h2></div><form onSubmit={changePassword}>
          <label>Current password<input type="password" autoComplete="current-password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))} required /></label>
          <label>New password<input type="password" autoComplete="new-password" minLength={12} value={passwordForm.password} onChange={(event) => setPasswordForm((current) => ({ ...current, password: event.target.value }))} required /></label>
          <label>Confirm new password<input type="password" autoComplete="new-password" minLength={12} value={passwordForm.confirm} onChange={(event) => setPasswordForm((current) => ({ ...current, confirm: event.target.value }))} required /></label>
          <button className="button button-secondary" type="submit" disabled={passwordBusy}>{passwordBusy ? 'Updating…' : 'Update password'}</button>
        </form></div>
        <div className="profile-danger-zone"><div><span className="eyebrow">Account controls</span><h2>Delete account</h2><p>This removes your account access and saved activity. You must confirm with your current password.</p></div>
          {!showDelete ? <button className="text-button" type="button" onClick={() => setShowDelete(true)}>Continue to deletion</button> : <form onSubmit={deleteAccount}><label>Current password<input type="password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} required /></label><button className="button button-secondary" type="submit" disabled={deleteBusy}>{deleteBusy ? 'Deleting…' : 'Confirm account deletion'}</button></form>}
        </div>
        <div className="profile-disclaimer">Your account and viewing preferences are handled by the Cineverse backend.</div>
        <button className="logout-button" type="button" onClick={async () => { const response = await logout(); if (response.success) { toast.success('Signed out successfully.'); navigate('/signin', { replace: true }) } else toast.error(response.message) }}><LogOut size={16} /> Sign out</button>
      </section>
    </div>
  </div>
}

