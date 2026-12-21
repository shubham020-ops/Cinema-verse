import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play, X } from 'lucide-react'
import '../../styles/catalogDiscovery.css'
import { tmdbRepository } from '../../services/repositories/tmdbRepository'

export function TrailerModal({ item, onClose }) {
  const [status, setStatus] = useState('loading')
  const [video, setVideo] = useState(null)
  const closeRef = useRef(null)
  const closeCallback = useRef(onClose)
  closeCallback.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event) => {
      if (event.key === 'Escape') closeCallback.current()
      if (event.key === 'Tab') {
        const elements = [...document.querySelectorAll('.trailer-dialog button, .trailer-dialog iframe')]
        if (!elements.length) return
        if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements.at(-1).focus() }
        else if (!event.shiftKey && document.activeElement === elements.at(-1)) { event.preventDefault(); elements[0].focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previousOverflow; previous?.focus?.() }
  }, [])
  useEffect(() => {
    const controller = new window.AbortController()
    const type = item.mediaType || (item.type === 'Series' ? 'tv' : 'movie')
    const id = item.tmdbId || item.id
    tmdbRepository.videos(type, id, controller.signal).then((response) => {
      if (controller.signal.aborted) return
      const found = response.success && Array.isArray(response.data) ? response.data.find((v) => /^[A-Za-z0-9_-]{11}$/.test(v?.key || '')) : null
      setVideo(found || null); setStatus(found ? 'ready' : 'unavailable')
    }).catch(() => { if (!controller.signal.aborted) setStatus('unavailable') })
    return () => controller.abort()
  }, [item])
  return createPortal(<div className="trailer-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="trailer-dialog" role="dialog" aria-modal="true" aria-label={'Trailer for ' + (item.title || 'title')}>
      <div className="trailer-heading"><strong>{video?.name || 'Watch trailer'}</strong><button ref={closeRef} className="icon-button" onClick={onClose} aria-label="Close trailer"><X size={20} /></button></div>
      {status === 'ready' ? <iframe title={video.name || 'YouTube trailer'} src={'https://www.youtube-nocookie.com/embed/' + video.key + '?autoplay=1'} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> :
        <div className="trailer-message" role="status"><Play size={24} />{status === 'loading' ? 'Loading trailer…' : 'No trailer is available for this title.'}</div>}
    </section>
  </div>, document.body)
}

