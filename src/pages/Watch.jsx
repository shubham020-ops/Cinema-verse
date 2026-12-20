import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Captions, ChevronDown, Maximize, Pause, Play, Settings2, Volume2, VolumeX } from 'lucide-react'
import { movieRepository } from '../services/repositories/movieRepository'
import { historyRepository } from '../services/repositories/historyRepository'
import { trackActivity } from '../services/repositories/activityRepository'
import { usePlayer } from '../context/PlayerContext'
import { Loader } from '../components/common/Loader'
import { backdropStyle, safeMediaUrl } from '../utils/safeMediaUrl'
import { isHlsSource, useHlsPlayback } from '../hooks/useHlsPlayback'

const formatTime = (value = 0) => {
  const seconds = Number.isFinite(value) ? Math.max(0, value) : 0
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
const rows = (response) => Array.isArray(response?.data) ? response.data : Array.isArray(response?.data?.items) ? response.data.items : []
const labelOf = (value) => typeof value === 'string' ? value : value?.label || value?.name || ''

export default function Watch() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const requestedEpisode = searchParams.get('episode')
  const navigate = useNavigate()
  const videoRef = useRef(null)
  const shellRef = useRef(null)
  const lastProgressSync = useRef(0)
  const playbackRequest = useRef(0)
  const autoplayNext = useRef(false)
  const savedProgress = useRef([])
  const selectedEpisode = useRef(null)
  const [item, setItem] = useState(undefined)
  const [error, setError] = useState('')
  const [playbackError, setPlaybackError] = useState('')
  const [playbackData, setPlaybackData] = useState(null)
  const [catalog, setCatalog] = useState([])
  const [episode, setEpisode] = useState(null)
  const [season, setSeason] = useState(null)
  const [source, setSource] = useState('')
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.8)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [unavailable, setUnavailable] = useState(false)
  const [menu, setMenu] = useState('')
  const { preferences, updatePreference } = usePlayer()
  const handleHlsFailure = useCallback(() => {
    setUnavailable(true)
    setPlaybackError('The stream could not be loaded. Request a fresh playback link and retry.')
  }, [])
  const { levels, selectLevel } = useHlsPlayback(videoRef, source, unavailable, handleHlsFailure)
  selectedEpisode.current = episode?.id || null

  const resumePlayback = useCallback(() => {
    const video = videoRef.current
    if (!video || video.readyState < 1 || !video.paused || video.currentTime > 0) return
    const entry = savedProgress.current.find((record) => !record.completed && (record.episode?.id || null) === selectedEpisode.current)
    if (entry && Number.isFinite(video.duration) && entry.progressSeconds > 0 && entry.progressSeconds < video.duration) {
      video.currentTime = entry.progressSeconds
      setTime(entry.progressSeconds)
    }
  }, [])

  useEffect(() => {
    let alive = true
    const request = ++playbackRequest.current
    setItem(undefined)
    setError('')
    setCatalog([])
    setSource('')
    setPlaybackData(null)
    setPlaybackError('')
    autoplayNext.current = false
    setUnavailable(true)
    setPlaying(false)
    setTime(0)
    setDuration(0)
    lastProgressSync.current = 0
    savedProgress.current = []
    historyRepository.getAll({ limit: 100 }).then((history) => {
      if (!alive || !history.success) return
      savedProgress.current = rows(history).filter((entry) => entry.id === id)
      resumePlayback()
    }).catch(() => {})
    movieRepository.getAllTitles().then((all) => {
      if (alive && all.success) setCatalog(rows(all))
    }).catch(() => {})
    movieRepository.getById(id).then(async (detail) => {
      if (!alive) return
      if (!detail.success || !detail.data) { setError(detail.message); setItem(null); return }
      setItem(detail.data)
      const seasons = Array.isArray(detail.data.seasons) ? detail.data.seasons : []
      const firstSeason = seasons.find((entry) => entry.episodes?.some((episode) => episode.id === requestedEpisode)) || seasons[0] || null
      const requested = firstSeason?.episodes?.find((episode) => episode.id === requestedEpisode)
      const firstEpisode = requested || (Array.isArray(firstSeason?.episodes) ? firstSeason.episodes[0] : null)
      setSeason(firstSeason)
      setEpisode(firstEpisode)
      const playback = await movieRepository.getPlayback(id, firstEpisode?.id)
        .catch(() => ({ success: false, message: 'Playback is unavailable.' }))
      if (!alive || playbackRequest.current !== request) return
      const data = playback.success ? playback.data : null
      const stream = safeMediaUrl(data?.url || data?.sourceUrl)
      setPlaybackData(data)
      setPlaybackError(playback.success ? '' : playback.message || 'Playback is unavailable.')
      setSource(stream)
      setUnavailable(!stream)
    }).catch(() => { if (alive) { setItem(null); setError('The title data could not be loaded.') } })
    return () => { alive = false; playbackRequest.current += 1 }
  }, [id, requestedEpisode, resumePlayback])

  useEffect(() => {
    if (!videoRef.current || unavailable) return
    videoRef.current.volume = muted ? 0 : volume
    videoRef.current.playbackRate = Number(preferences.speed || 1)
  }, [item, source, unavailable, muted, volume, preferences.speed])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video || unavailable) return
    if (video.paused) {
      trackActivity(item?.id, 'play_click')
      video.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    }
    else { video.pause(); setPlaying(false) }
  }, [unavailable, item?.id])

  useEffect(() => {
    const onKey = (event) => {
      const target = event.target
      if (target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName)) return
      if (event.code === 'Space') { event.preventDefault(); togglePlay() }
      else if (['ArrowRight', 'ArrowLeft'].includes(event.code) && videoRef.current) {
        event.preventDefault()
        const video = videoRef.current
        video.currentTime = Math.max(0, Math.min(Number.isFinite(video.duration) ? video.duration : Infinity, video.currentTime + (event.code === 'ArrowRight' ? 10 : -10)))
      }
      else if (event.key.toLowerCase() === 'm') setMuted((value) => !value)
      else if (event.key.toLowerCase() === 'f') shellRef.current?.requestFullscreen?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay])

  if (item === undefined) return <Loader full label="Preparing the player…" />
  if (!item) return <div className="state-page"><span className="eyebrow">Player</span><h1>{error || 'We couldn’t find this title.'}</h1><Link className="button button-secondary" to="/movies">Browse movies</Link></div>

  const episodes = Array.isArray(season?.episodes) ? season.episodes : []
  const seasons = Array.isArray(item.seasons) ? item.seasons : []
  const variants = Array.isArray(playbackData?.streamVariants) ? playbackData.streamVariants.filter((variant) => safeMediaUrl(variant.url)) : []
  const subtitleTracks = Array.isArray(playbackData?.subtitleTracks) ? playbackData.subtitleTracks.filter((track) => typeof track === 'object' && safeMediaUrl(track.url)) : []
  const progress = duration ? (time / duration) * 100 : 0
  const similar = catalog.filter((title) => title.id !== item.id && title.genre === item.genre)
  const seek = (event) => {
    const next = (Number(event.target.value) / 100) * duration
    if (videoRef.current) videoRef.current.currentTime = next
    setTime(next)
  }
  const toggleFullscreen = () => { if (!document.fullscreenElement) shellRef.current?.requestFullscreen?.(); else document.exitFullscreen?.() }
  const setPlayback = (value) => { updatePreference('speed', Number(value)); if (videoRef.current) videoRef.current.playbackRate = Number(value); setMenu('') }
  const requestPlayback = async (episodeId) => {
    const request = ++playbackRequest.current
    setUnavailable(true)
    setSource('')
    setPlaybackError('Checking playback access…')
    const response = await movieRepository.getPlayback(id, episodeId)
      .catch(() => ({ success: false, message: 'Playback is unavailable.' }))
    if (request !== playbackRequest.current) return response
    const data = response.success ? response.data : null
    const nextSource = safeMediaUrl(data?.url || data?.sourceUrl)
    setPlaybackData(data)
    setPlaybackError(response.success ? '' : response.message || 'Playback is unavailable.')
    setSource(nextSource)
    setUnavailable(!nextSource)
    if (!nextSource) autoplayNext.current = false
    setTime(0)
    setDuration(0)
    lastProgressSync.current = 0
    setPlaying(false)
    return response
  }
  const changeEpisode = (selectedId, autoplay = false) => {
    const next = episodes.find((entry) => String(entry.id) === String(selectedId))
    if (!next) return
    autoplayNext.current = autoplay
    setEpisode(next)
    void requestPlayback(next.id)
  }
  const changeSeason = (selectedId) => { const next = seasons.find((entry) => String(entry.id) === String(selectedId)); if (!next) return; setSeason(next); const firstEpisode = Array.isArray(next.episodes) ? next.episodes[0] : null; setEpisode(firstEpisode); void requestPlayback(firstEpisode?.id) }
  const retry = async () => requestPlayback(episode?.id)
  const syncProgress = (currentTime, totalDuration, force = false) => {
    if (!force && Date.now() - lastProgressSync.current < 15000) return
    lastProgressSync.current = Date.now()
    if (Number.isFinite(currentTime)) trackActivity(item.id, 'progress', Math.min(86400, Math.max(0, Math.floor(currentTime))))
    void historyRepository.saveProgress({ movieId: item.id, episodeId: episode?.id || null, progressSeconds: Math.floor(currentTime), durationSeconds: Math.max(1, Math.floor(totalDuration || 0)), completed: totalDuration > 0 && currentTime / totalDuration >= 0.95 })
  }
  const selectSubtitle = (index) => {
    const tracks = videoRef.current?.textTracks
    if (tracks) Array.from(tracks).forEach((track, trackIndex) => { track.mode = index === trackIndex ? 'showing' : 'disabled' })
    updatePreference('subtitles', index < 0 ? 'Off' : labelOf(subtitleTracks[index]))
    setMenu('')
  }

  return <div className="watch-page">
    <div className="watch-top"><button className="watch-back" onClick={() => navigate(-1)}><ArrowLeft size={18} /><span>Back</span></button><div><strong>{item.title}</strong><span>{episode ? `${season?.name || `Season ${season?.number || 1}`} · ${episode.name || `Episode ${episode.number || ''}`}` : `${item.year || ''} · ${item.genre || ''}`}</span></div>{seasons.length > 0 && <div className="episode-selects"><label className="episode-select"><span>Season</span><select aria-label="Choose season" value={season?.id || ''} onChange={(event) => changeSeason(event.target.value)}>{seasons.map((entry) => <option value={entry.id} key={entry.id}>{entry.name || `Season ${entry.number}`}</option>)}</select></label>{episodes.length > 0 && <label className="episode-select"><span>Episode</span><select aria-label="Choose episode" value={episode?.id || ''} onChange={(event) => changeEpisode(event.target.value)}>{episodes.map((entry) => <option value={entry.id} key={entry.id}>{entry.name || `Episode ${entry.number}`}</option>)}</select></label>}</div>}</div>

    <div className="player-shell" ref={shellRef} style={backdropStyle(item)}>
      {source && !unavailable && <video key={source} ref={videoRef} className="cineverse-video" src={isHlsSource(source) ? undefined : source} playsInline preload="metadata" onTimeUpdate={(event) => { const current = event.currentTarget; setTime(current.currentTime); syncProgress(current.currentTime, current.duration) }} onLoadedMetadata={(event) => { setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0); resumePlayback() }} onPlay={() => { setPlaying(true); trackActivity(item.id, 'playback_start') }} onPause={() => setPlaying(false)} onCanPlay={(event) => { if (autoplayNext.current) { autoplayNext.current = false; event.currentTarget.play().catch(() => setPlaying(false)) } }} onEnded={(event) => { setPlaying(false); trackActivity(item.id, 'completed'); syncProgress(event.currentTarget.currentTime, event.currentTarget.duration, true); const index = episodes.findIndex((entry) => entry.id === episode?.id); if (preferences.autoplay && index >= 0 && index < episodes.length - 1) changeEpisode(episodes[index + 1].id, true) }} onError={() => { setUnavailable(true); setPlaybackError('The signed stream expired or could not be loaded. Request a fresh playback link and retry.') }} onClick={togglePlay} aria-label={`${item.title} player`}>{subtitleTracks.map((track, index) => <track key={track.id || `${track.language}-${index}`} kind="subtitles" src={safeMediaUrl(track.url)} srcLang={track.language || 'en'} label={labelOf(track)} />)}</video>}
      {(unavailable || !playing) && <div className="player-preview"><div className="preview-vignette" /><div className="preview-mark"><span className="preview-orbit" /><span className="preview-title">{item.title}</span><small>{unavailable ? 'STREAM UNAVAILABLE' : item.quality || 'CINEVERSE'}</small></div></div>}
      {unavailable && <div className="player-message"><strong>{playbackError || 'Playback is unavailable.'}</strong><span>Playback links are issued by the licensed streaming provider after access is checked.</span>{/sign in/i.test(playbackError) && <Link className="button button-secondary" to="/login">Sign in</Link>}<button className="button button-glass" onClick={retry}>Retry playback</button></div>}
      {!unavailable && (
        <>
          <button className="player-center-play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" />}
          </button>
          <div className="player-gradient" />
          <div className="player-controls">
            <div className="seek-row">
              <span>{formatTime(time)}</span>
              <input type="range" min="0" max="100" value={progress} onChange={seek} aria-label="Seek through video" />
              <span>{formatTime(duration)}</span>
            </div>
            <div className="controls-row">
              <div className="controls-left">
                <button onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={19} /> : <Play size={19} fill="currentColor" />}</button>
                <button onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
                <input className="volume-range" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={(event) => { const value = Number(event.target.value); setVolume(value); setMuted(value === 0) }} aria-label="Volume" />
                <span className="now-playing-title">{item.title}</span>
              </div>
              <div className="controls-right">
                <div className="player-menu-wrap">
                  <button onClick={() => setMenu(menu === 'subtitles' ? '' : 'subtitles')} aria-label="Subtitle settings"><Captions size={19} /></button>
                  {menu === 'subtitles' && <div className="player-popover"><b>Subtitles</b><button onClick={() => selectSubtitle(-1)}>{preferences.subtitles === 'Off' ? '✓ ' : ''}Off</button>{subtitleTracks.map((track, index) => <button onClick={() => selectSubtitle(index)} key={track.id || `${track.language}-${index}`}>{preferences.subtitles === labelOf(track) ? '✓ ' : ''}{labelOf(track)}</button>)}{subtitleTracks.length === 0 && <small>No subtitle tracks are attached to this stream.</small>}</div>}
                </div>
                <div className="player-menu-wrap">
                  <button onClick={() => setMenu(menu === 'settings' ? '' : 'settings')} aria-label="Player settings"><Settings2 size={19} /></button>
                  {menu === 'settings' && <div className="player-popover"><b>Playback speed</b>{[0.75, 1, 1.25, 1.5].map((value) => <button onClick={() => setPlayback(value)} key={value}>{preferences.speed === value ? '✓ ' : ''}{value === 1 ? 'Normal' : `${value}×`}</button>)}<b>Quality</b>{levels.length ? <><button onClick={() => { selectLevel(-1); setMenu('') }}>Auto</button>{levels.map((level) => <button key={level.index} onClick={() => { selectLevel(level.index); setMenu('') }}>{level.height ? level.height + 'p' : Math.round(level.bitrate / 1000) + ' kbps'}</button>)}</> : variants.length ? variants.map((variant) => <button onClick={() => { setSource(safeMediaUrl(variant.url)); setUnavailable(false); setTime(0); setPlaying(false); setMenu('') }} key={variant.quality}>{source === safeMediaUrl(variant.url) ? '✓ ' : ''}{variant.quality}</button>) : <small>Quality is managed by the backend stream.</small>}</div>}
                </div>
                <div className="player-menu-wrap">
                  <button onClick={() => setMenu(menu === 'audio' ? '' : 'audio')} aria-label="Audio settings"><Volume2 size={18} /><ChevronDown size={12} /></button>
                  {menu === 'audio' && <div className="player-popover"><b>Audio tracks</b>{(Array.isArray(item.audioTracks) ? item.audioTracks : []).map((track, index) => <span className="player-track-label" key={track.id || `${labelOf(track)}-${index}`}>{labelOf(track)}</span>)}{!item.audioTracks?.length && <small>Audio tracks are provided by the backend stream.</small>}</div>}
                </div>
                <button onClick={toggleFullscreen} aria-label="Fullscreen"><Maximize size={18} /></button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>

    <div className="watch-info section-shell"><div><span className="eyebrow">A little context</span><h1>{item.title}</h1><p>{item.description || 'No synopsis has been provided yet.'}</p><span>{item.year || '—'} <i>·</i> {item.genre || '—'} <i>·</i> {item.quality || '—'}</span></div><div className="keyboard-hints"><span>SPACE <small>Play / pause</small></span><span>← → <small>Skip 10 seconds</small></span><span>F <small>Fullscreen</small></span></div></div>
    <div className="next-up section-shell"><div><span className="eyebrow">Stay in the story</span><h2>{episodes.length ? 'Episode selection' : 'Keep watching'}</h2></div>{episodes.length ? <><button className="button button-secondary" disabled={episodes[0]?.id === episode?.id} onClick={() => { const index = episodes.findIndex((entry) => entry.id === episode?.id); if (index > 0) changeEpisode(episodes[index - 1].id) }}>Previous episode</button><button className="button button-primary" disabled={episodes.at(-1)?.id === episode?.id} onClick={() => { const index = episodes.findIndex((entry) => entry.id === episode?.id); if (index < episodes.length - 1) changeEpisode(episodes[index + 1].id) }}>Next episode <ChevronDown size={15} /></button></> : <><button className="button button-secondary" disabled={!similar.at(-1)} onClick={() => similar.at(-1) && navigate(`/watch/${similar.at(-1).id}`)}>Previous title</button><button className="button button-primary" onClick={() => navigate(similar[0] ? `/watch/${similar[0].id}` : `/movie/${item.id}`)}>{similar[0] ? `Next up · ${similar[0].title}` : 'More like this'} <ChevronDown size={15} /></button></>}</div>
  </div>
}
