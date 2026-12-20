import { createContext, useCallback, useContext, useMemo, useState } from 'react'
const PlayerContext = createContext(null)
export function PlayerProvider({ children }) {
  const [preferences, setPreferences] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('cineverse.player.v1') || '{}')
      return { autoplay: typeof saved.autoplay === 'boolean' ? saved.autoplay : true, quality: ['Auto', '1080p', '720p'].includes(saved.quality) ? saved.quality : 'Auto', subtitles: ['Off', 'English'].includes(saved.subtitles) ? saved.subtitles : 'Off', audioTrack: ['Original', 'English'].includes(saved.audioTrack) ? saved.audioTrack : 'Original', speed: [0.75, 1, 1.25, 1.5].includes(Number(saved.speed)) ? Number(saved.speed) : 1 }
    } catch { return { autoplay: true, quality: 'Auto', subtitles: 'Off', audioTrack: 'Original', speed: 1 } }
  })
  const updatePreference = useCallback((key, value) => setPreferences((current) => { const next = { ...current, [key]: value }; try { localStorage.setItem('cineverse.player.v1', JSON.stringify(next)) } catch {}; return next }), [])
  const value = useMemo(() => ({ preferences, updatePreference }), [preferences, updatePreference])
  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
}
export const usePlayer = () => useContext(PlayerContext)
