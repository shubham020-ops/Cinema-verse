const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const text = (value) => String(value ?? '').replace(/<[^>]*>/g, '').slice(0, 2000)

export function createContentDiscovery(request = fetch) {
  const cache = new Map()
  async function json(url) {
    const key = String(url)
    const cached = cache.get(key)
    if (cached && cached.expires > Date.now()) return cached.value
    let value
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let response
      try {
        response = await request(key, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Cineverse-ContentDiscovery/1.0' } })
      } catch {
        if (attempt === 2) throw new Error('Content provider unavailable')
        await pause(250 * 2 ** attempt)
        continue
      }
      if (response.ok) {
        value = await response.json()
        if (!value.error) break
        const code = String(value.error.code || '')
        if (attempt === 2 || !/busy|lag|ratelimit|readonly/i.test(code)) {
          throw new Error('Content provider returned an API error')
        }
        await pause(250 * 2 ** attempt)
        continue
      }
      if (response.status !== 429 && response.status < 500 || attempt === 2) {
        throw new Error('Content provider returned HTTP ' + response.status)
      }
      await pause(250 * 2 ** attempt)
    }
    if (cache.size >= 200) cache.delete(cache.keys().next().value)
    cache.set(key, { value, expires: Date.now() + 5 * 60_000 })
    return value
  }
  const archive = {
    async search(query, page = 1) {
      const url = new URL('https://archive.org/advancedsearch.php')
      url.searchParams.set('q', 'mediatype:movies AND (' + JSON.stringify(String(query).slice(0, 120)) + ')')
      for (const field of ['identifier', 'title', 'creator', 'licenseurl']) url.searchParams.append('fl[]', field)
      url.searchParams.set('rows', '20'); url.searchParams.set('page', String(page)); url.searchParams.set('output', 'json')
      const data = await json(url)
      return { total: data.response?.numFound || 0, items: (data.response?.docs || []).map((item) => ({
        provider: 'internet-archive', externalId: item.identifier, title: text(item.title),
        originalUrl: 'https://archive.org/details/' + encodeURIComponent(item.identifier),
        licenseUrl: text(item.licenseurl), creator: text(item.creator), rightsStatus: 'pending',
      })) }
    },
    async metadata(id) {
      const data = await json('https://archive.org/metadata/' + encodeURIComponent(id))
      return { provider: 'internet-archive', externalId: id, title: text(data.metadata?.title),
        originalUrl: 'https://archive.org/details/' + encodeURIComponent(id), licenseUrl: text(data.metadata?.licenseurl),
        creator: text(data.metadata?.creator), rightsStatus: 'pending',
        available: Array.isArray(data.files) && data.files.length > 0 }
    },
  }
  const commons = {
    async search(query, page = 1) {
      const url = new URL('https://commons.wikimedia.org/w/api.php')
      url.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2',
        generator: 'search', gsrnamespace: '6', gsrsearch: String(query).slice(0, 120) + ' filetype:video',
        gsrlimit: '20', gsroffset: String((page - 1) * 20), prop: 'imageinfo', iiprop: 'url|mime|extmetadata' }).toString()
      const data = await json(url)
      return { items: (data.query?.pages || []).map((item) => {
        const info = item.imageinfo?.[0] || {}
        return { provider: 'wikimedia-commons', externalId: item.title, title: text(item.title),
          originalUrl: info.descriptionurl || '', licenseUrl: text(info.extmetadata?.LicenseUrl?.value),
          creator: text(info.extmetadata?.Artist?.value), rightsStatus: 'pending' }
      }), hasMore: Boolean(data.continue) }
    },
    async metadata(id) {
      const url = new URL('https://commons.wikimedia.org/w/api.php')
      url.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', titles: id,
        prop: 'imageinfo', iiprop: 'url|mime|extmetadata' }).toString()
      const data = await json(url)
      const item = data.query?.pages?.[0]
      const info = item?.imageinfo?.[0] || {}
      return { provider: 'wikimedia-commons', externalId: id, title: text(item?.title),
        originalUrl: info.descriptionurl || '', licenseUrl: text(info.extmetadata?.LicenseUrl?.value),
        creator: text(info.extmetadata?.Artist?.value), rightsStatus: 'pending', available: Boolean(info.url) }
    },
  }
  const providers = { 'internet-archive': archive, 'wikimedia-commons': commons }
  return {
    provider(name) {
      if (!Object.hasOwn(providers, name)) throw new Error('Unknown content provider')
      return providers[name]
    },
  }
}
