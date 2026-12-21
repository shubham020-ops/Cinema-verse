export function safeMediaUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    const url = new URL(value.trim(), origin)
    const localHost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
    if (url.protocol === 'https:' || (url.protocol === 'http:' && (url.origin === origin || localHost))) return url.href
  } catch {}
  return ''
}

export function backdropStyle(item) {
  const url = safeMediaUrl(item?.backdropUrl)
  return url ? { backgroundImage: `linear-gradient(90deg, rgba(8,9,13,.45), transparent 70%), url("${url}")` } : {}
}
