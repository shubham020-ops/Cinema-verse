function isLocalAddress(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0'
    || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)
    || /^169\.254\./.test(host) || /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)
}

export function isSecureAdminMediaUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return true
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password && !isLocalAddress(url.hostname)
  } catch {
    return false
  }
}
