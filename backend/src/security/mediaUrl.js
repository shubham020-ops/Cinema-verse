import { isIP } from 'node:net'

const publicImageHosts = new Set(['image.tmdb.org'])

function isPrivateAddress(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
  const ipVersion = isIP(host)
  if (ipVersion === 4) {
    const [a, b, c] = host.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || (b === 0 && [0, 2].includes(c))))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113)
  }
  if (ipVersion === 6) {
    return host === '::' || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || /^fe[89ab]/.test(host)
      || host.startsWith('::ffff:') || host.startsWith('ff') || host.startsWith('2001:db8:')
  }
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.intranet') || host.endsWith('.arpa')
}

export function assertSafeMediaUrl(value, config, kind = 'media') {
  if (!value) return value || null
  const url = new URL(value)
  const host = url.hostname.replace(/\.$/, '').toLowerCase()
  const allowlist = new Set((config.MEDIA_ALLOWED_HOSTS || '').split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean))
  if (url.protocol !== 'https:' || url.username || url.password || isPrivateAddress(host) || !host.includes('.')) {
    throw Object.assign(new Error('Media URLs must use HTTPS and cannot contain local network addresses or embedded credentials.'), { statusCode: 422, code: 'UNSAFE_MEDIA_URL' })
  }
  const permitted = kind === 'image' ? new Set([...publicImageHosts, ...allowlist]).has(host) : allowlist.has(host)
  if (!permitted) throw Object.assign(new Error(`This ${kind} host is not allowed. Configure MEDIA_ALLOWED_HOSTS for licensed media domains.`), { statusCode: 422, code: 'MEDIA_HOST_NOT_ALLOWED' })
  return url.href
}
