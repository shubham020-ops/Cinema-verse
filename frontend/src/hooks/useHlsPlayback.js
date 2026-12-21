import { useCallback, useEffect, useRef, useState } from 'react'

export function isHlsSource(source) {
  return typeof source === 'string' && /\.m3u8(?:$|[?#])/i.test(source)
}

export function useHlsPlayback(videoRef, source, unavailable, onFatal) {
  const instance = useRef(null)
  const fatalCallback = useRef(onFatal)
  fatalCallback.current = onFatal
  const [levels, setLevels] = useState([])

  useEffect(() => {
    setLevels([])
    const video = videoRef.current
    if (!video || unavailable || !isHlsSource(source)) return undefined
    let active = true
    let hls
    let retryTimer
    let networkRetries = 0
    let mediaRetries = 0
    const fail = () => { if (active) fatalCallback.current?.() }
    const native = video.canPlayType('application/vnd.apple.mpegurl')
    if (native === 'probably') {
      video.src = source
    } else {
      import('hls.js').then(({ default: Hls }) => {
        if (!active) return
        if (!Hls.isSupported()) {
          if (native) video.src = source
          else fail()
          return
        }
        hls = new Hls()
        instance.current = hls
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (active) setLevels(hls.levels.map((level, index) => ({ index, height: level.height, bitrate: level.bitrate })))
        })
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!active || !data.fatal) return
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries++ < 1) {
            retryTimer = window.setTimeout(() => hls?.startLoad(), 1000)
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries++ < 1) {
            hls.recoverMediaError()
          } else {
            fail()
          }
        })
        hls.loadSource(source)
        hls.attachMedia(video)
      }).catch(fail)
    }
    return () => {
      active = false
      window.clearTimeout(retryTimer)
      hls?.destroy()
      if (instance.current === hls) instance.current = null
      if (!hls) video.removeAttribute('src')
    }
  }, [videoRef, source, unavailable])

  const selectLevel = useCallback((index) => {
    if (instance.current) instance.current.currentLevel = index
  }, [])
  return { levels, selectLevel }
}
