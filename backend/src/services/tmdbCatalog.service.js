import { createHash, randomUUID } from 'node:crypto'

const TYPES = new Set(['movie', 'tv'])
const strategies = {
  movie: { trending: '/trending/movie/week', popular: '/movie/popular', top: '/movie/top_rated', now: '/movie/now_playing', upcoming: '/movie/upcoming' },
  tv: { trending: '/trending/tv/week', popular: '/tv/popular', top: '/tv/top_rated', airing: '/tv/airing_today', onair: '/tv/on_the_air' },
}
const sorts = { popular: 'popularity.desc', rating: 'vote_average.desc', recent: 'primary_release_date.desc' }

export function normalizeVideos(data) {
  const videos = Array.isArray(data?.results) ? data.results : []
  const priority = (v) => v.type === 'Trailer' ? (v.official ? 0 : 1) : v.type === 'Teaser' ? 2 : v.type === 'Clip' && v.official ? 3 : 9
  return videos.filter((v) => v?.site === 'YouTube' && /^[A-Za-z0-9_-]{11}$/.test(v.key || '') && priority(v) < 9)
    .sort((a, b) => priority(a) - priority(b) || String(b.published_at || '').localeCompare(String(a.published_at || '')))
    .map((v) => ({ key: v.key, name: typeof v.name === 'string' ? v.name : '', type: v.type, official: v.official === true, publishedAt: v.published_at || null }))
}

function invalid() {
  return Object.assign(new Error('Invalid catalog request.'), { status: 400, code: 'INVALID_CATALOG_REQUEST' })
}

export class TMDBCatalogService {
  constructor({ tmdb, redis, config }) {
    this.tmdb = tmdb
    this.redis = redis
    this.config = config
    this.pending = new Map()
  }

  async cached(key, ttl, load) {
    const digest = createHash('sha256').update(JSON.stringify(key)).digest('hex')
    const cacheKey = 'cineverse:tmdb:v1:' + digest
    if (this.pending.has(cacheKey)) return this.pending.get(cacheKey)
    const task = (async () => {
      const redisCall = async (operation) => {
        let timer
        try {
          return await Promise.race([operation(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Cache timeout')), 300) })])
        } finally { clearTimeout(timer) }
      }
      const read = async () => {
        try { const value = await redisCall(() => this.redis.get(cacheKey)); return value ? JSON.parse(value) : undefined } catch { return undefined }
      }
      const hit = await read()
      if (hit !== undefined) return hit
      const token = randomUUID()
      let locked = false
      let contended = false
      try {
        const result = await redisCall(() => this.redis.set(cacheKey + ':lock', token, 'EX', 60, 'NX'))
        locked = result === 'OK'
        contended = result === null
      } catch { /* Redis is optional for public TMDB data */ }
      if (contended) {
        for (let i = 0; i < 32; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 250))
          const shared = await read()
          if (shared !== undefined) return shared
        }
        throw Object.assign(new Error('Catalog is being refreshed. Please try again shortly.'), { status: 503, code: 'TMDB_CACHE_BUSY' })
      }
      try {
        const data = await load()
        try { await redisCall(() => this.redis.set(cacheKey, JSON.stringify(data), 'EX', ttl)) } catch { /* Cache outage must not block catalog */ }
        return data
      } finally {
        if (locked) {
          try { await redisCall(() => this.redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, cacheKey + ':lock', token)) } catch { /* Lock expires */ }
        }
      }
    })()
    this.pending.set(cacheKey, task)
    try { return await task } finally { this.pending.delete(cacheKey) }
  }

  ttl(kind) { return this.config['TMDB_CACHE_' + kind + '_SECONDS'] || ({ CATALOG: 300, DETAIL: 3600, VIDEO: 21600, GENRE: 86400, SEARCH: 120 })[kind] }

  image(path, size) {
    return typeof path === 'string' && /^\/[A-Za-z0-9._-]+$/.test(path)
      ? this.config.TMDB_IMAGE_BASE_URL.replace(/\/$/, '') + '/' + size + path : ''
  }

  title(raw, type) {
    if (!raw || !TYPES.has(type) || !Number.isInteger(raw.id) || raw.id <= 0) return null
    const date = type === 'movie' ? raw.release_date : raw.first_air_date
    const genres = Array.isArray(raw.genres) ? raw.genres.filter((g) => g && typeof g.name === 'string').map(({ id, name }) => ({ id, name }))
      : Array.isArray(raw.genre_ids) ? raw.genre_ids.map((id) => ({ id })) : []
    return {
      id: 'tmdb-' + type + '-' + raw.id, tmdbId: raw.id, mediaType: type, source: 'tmdb',
      type: type === 'movie' ? 'Movie' : 'Series', title: raw.title || raw.name || '',
      description: raw.overview || '', posterUrl: this.image(raw.poster_path, 'w500'), backdropUrl: this.image(raw.backdrop_path, 'w1280'),
      rating: Number(raw.vote_average) || 0, year: date ? String(date).slice(0, 4) : '', releaseDate: date || '',
      popularity: Number(raw.popularity) || 0, originalLanguage: raw.original_language || '', genres,
    }
  }

  page(raw, type) {
    const items = (Array.isArray(raw?.results) ? raw.results : []).map((r) => this.title(r, type || r.media_type)).filter(Boolean)
    return { items, page: Number(raw?.page) || 1, totalPages: Math.min(500, Math.max(0, Number(raw?.total_pages) || 0)), totalResults: Number(raw?.total_results) || 0 }
  }

  async discover(type, { strategy = 'discover', page = 1, genreId, sort = 'popular', year, language, country, rating, origin, series = false } = {}) {
    if (!TYPES.has(type) || !Number.isInteger(page) || page < 1 || page > 500 || !Object.hasOwn(sorts, sort)) throw invalid()
    if (strategy !== 'discover' && !Object.hasOwn(strategies[type], strategy)) throw invalid()
    if (origin && origin !== 'IN') throw invalid()
    if (series && type !== 'tv') throw invalid()
    const params = { page, include_adult: false }
    let path = strategies[type][strategy]
    if (origin) {
      path = '/discover/' + type
      const today = new Date().toISOString().slice(0, 10)
      const offset = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
      Object.assign(params, { with_origin_country: 'IN', sort_by: strategy === 'top' ? 'vote_average.desc' : 'popularity.desc' })
      if (type === 'movie') params.region = 'IN'
      const releaseDate = type === 'movie' ? 'primary_release_date' : 'first_air_date'
      if (strategy === 'top') params['vote_count.gte'] = 50
      if (strategy === 'trending') { params[releaseDate + '.gte'] = offset(-30); params[releaseDate + '.lte'] = today }
      if (strategy === 'now') { params[releaseDate + '.gte'] = offset(-60); params[releaseDate + '.lte'] = today }
      if (strategy === 'upcoming') params[releaseDate + '.gte'] = today
      if (type === 'tv' && strategy === 'airing') {
        params['air_date.gte'] = today
        params['air_date.lte'] = today
      }
      if (type === 'tv' && strategy === 'onair') {
        params.with_status = '0|2'
        params['air_date.gte'] = today
        params['air_date.lte'] = offset(7)
      }
    }
    if (series) {
      path = '/discover/tv'
      params.with_type = '2|4'
      params.sort_by = strategy === 'top' ? 'vote_average.desc' : 'popularity.desc'
      if (strategy === 'top') params['vote_count.gte'] = 50
      const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
      if (strategy === 'trending') { params['air_date.gte'] = date(-7); params['air_date.lte'] = date(0) }
      if (strategy === 'onair') { params.with_status = '0|2'; params['air_date.gte'] = date(0); params['air_date.lte'] = date(7) }
    }
    if (strategy === 'discover' || origin) {
      path = '/discover/' + type
      if (!origin || strategy === 'discover') params.sort_by = type === 'tv' && sort === 'recent' ? 'first_air_date.desc' : sorts[sort]
      if (strategy === 'discover' && sort === 'rating') params['vote_count.gte'] = 100
      if (strategy === 'discover' && sort === 'recent') params[type === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte'] = new Date().toISOString().slice(0, 10)
      if (genreId) params.with_genres = genreId
      if (year) params[type === 'movie' ? 'primary_release_year' : 'first_air_date_year'] = year
      if (language) params.with_original_language = language
      if (country && !origin) params.with_origin_country = country
      if (rating) params['vote_average.gte'] = rating
    }
    return this.cached(['discover', type, path, params], this.ttl('CATALOG'), async () => this.page(await this.tmdb.request(path, params), type))
  }

  genres(type) {
    if (!TYPES.has(type)) throw invalid()
    return this.cached(['genres', type], this.ttl('GENRE'), async () => (await this.tmdb.request('/genre/' + type + '/list')).genres || [])
  }

  search(query, type, page) {
    if (!['movie', 'tv', 'multi'].includes(type) || !query || query.length > 120 || !Number.isInteger(page) || page < 1 || page > 500) throw invalid()
    return this.cached(['search', query, type, page], this.ttl('SEARCH'), async () =>
      this.page(await this.tmdb.request('/search/' + type, { query, page, include_adult: false }), type === 'multi' ? undefined : type))
  }

  videos(type, id) {
    if (!TYPES.has(type) || !Number.isSafeInteger(id) || id < 1) throw invalid()
    return this.cached(['videos', type, id], this.ttl('VIDEO'), async () => normalizeVideos(await this.tmdb.request('/' + type + '/' + id + '/videos')))
  }

  featuredIndian() {
    return this.cached(['featured-indian', 'IN'], this.ttl('CATALOG'), async () => {
      const languages = [undefined, 'hi', 'te', 'ta', 'ml', 'kn', 'bn', 'mr', 'pa', 'gu']
      const pages = [], errors = []
      // Limit upstream concurrency while covering regional industries.
      for (let i = 0; i < languages.length; i += 3) {
        pages.push(...await Promise.all(languages.slice(i, i + 3).map((language) =>
          this.discover('movie', { origin: 'IN', language, strategy: 'trending' }).catch((error) => { errors.push(error); return { items: [] } }))))
      }
      if (errors.length === languages.length) throw errors[0]
      const seen = new Set(), items = []
      for (let index = 0; index < 5; index += 1) for (const page of pages) {
        const item = page.items[index]
        if (item && !seen.has(item.id) && (item.backdropUrl || item.posterUrl)) { seen.add(item.id); items.push(item) }
      }
      return items
    })
  }

  recommended(type, series = false) {
    if (!TYPES.has(type)) throw invalid()
    return this.cached(['recommended', type, series], this.ttl('CATALOG'), async () => {
      const trending = await this.discover(type, { strategy: 'trending', ...(series ? { series: true } : {}) })
      if (!trending.items.length) return { items: [] }
      const raw = await this.tmdb.request('/' + type + '/' + trending.items[0].tmdbId + '/recommendations')
      const page = this.page(raw, type)
      if (series) {
        const matches = []
        for (let i = 0; i < page.items.length; i += 4) {
          const batch = page.items.slice(i, i + 4)
          const types = await Promise.all(batch.map((item) => this.cached(['tv-type', item.tmdbId], this.ttl('DETAIL'), () => this.tmdb.request('/tv/' + item.tmdbId)).catch(() => null)))
          matches.push(...batch.filter((_, index) => ['Scripted', 'Miniseries'].includes(types[index]?.type)))
        }
        page.items = matches
      }
      return page
    })
  }

  person(id, part = 'detail') {
    if (!Number.isSafeInteger(id) || id < 1 || !['detail', 'credits', 'external-ids'].includes(part)) throw invalid()
    return this.cached(['person', id, part], this.ttl('DETAIL'), async () => {
      const raw = await this.tmdb.request('/person/' + id + (part === 'detail' ? '' : '/' + (part === 'credits' ? 'combined_credits' : 'external_ids')))
      if (part === 'detail') return { ...raw, profileUrl: this.image(raw.profile_path, 'w342') }
      if (part === 'credits') {
        const map = (entries) => (Array.isArray(entries) ? entries : []).map((entry) => {
          const title = this.title(entry, entry.media_type)
          return title && { ...title, job: entry.job || '', character: entry.character || '' }
        }).filter(Boolean)
        return { cast: map(raw.cast), crew: map(raw.crew) }
      }
      return raw
    })
  }

  indianPeople() {
    return this.cached(['indian-people'], this.ttl('CATALOG'), async () => {
      const movies = await this.featuredIndian()
      const people = new Map()
      for (let i = 0; i < Math.min(movies.length, 12); i += 3) {
        const batch = movies.slice(i, i + 3)
        const results = await Promise.all(batch.map((movie) => this.cached(['movie-credits', movie.tmdbId], this.ttl('DETAIL'), () => this.tmdb.request('/movie/' + movie.tmdbId + '/credits')).catch(() => null)))
        results.forEach((credits, index) => {
          for (const person of [...(credits?.cast || []).slice(0, 4), ...(credits?.crew || []).filter((p) => ['Director', 'Producer'].includes(p.job)).slice(0, 2)]) {
            if (!person.id || !person.profile_path || people.has(person.id)) continue
            people.set(person.id, { id: person.id, name: person.name, profileUrl: this.image(person.profile_path, 'w342'), department: person.known_for_department || (person.job === 'Director' ? 'Directing' : person.job === 'Producer' ? 'Production' : 'Acting'), profession: person.job || 'Actor', knownFor: batch[index].title })
          }
        })
      }
      const featured = [...people.values()]
      for (let i = 0; i < Math.min(featured.length, 6); i += 3) {
        const batch = featured.slice(i, i + 3)
        const details = await Promise.all(batch.map((person) => this.person(person.id).catch(() => null)))
        details.forEach((detail, index) => {
          if (!detail) return
          const person = batch[index]
          person.department = detail.known_for_department || person.department
          person.biography = typeof detail.biography === 'string' ? detail.biography.split(/(?<=[.!?])\s/)[0].slice(0, 160) : ''
        })
      }
      return featured
    })
  }

  season(id, number, episode) {
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(number) || number < 0 || (episode !== undefined && (!Number.isInteger(episode) || episode < 1))) throw invalid()
    const path = '/tv/' + id + '/season/' + number + (episode === undefined ? '' : '/episode/' + episode)
    return this.cached(['tv-season', id, number, episode ?? null], this.ttl('DETAIL'), async () => {
      const raw = await this.tmdb.request(path)
      const image = (entry) => ({ ...entry, stillUrl: this.image(entry.still_path, 'w780') })
      return episode === undefined ? { ...raw, episodes: (raw.episodes || []).map(image) } : image(raw)
    })
  }

  detail(type, id) {
    if (!TYPES.has(type) || !Number.isSafeInteger(id) || id < 1) throw invalid()
    return this.cached(['detail', type, id], this.ttl('DETAIL'), async () => {
      const raw = await this.tmdb.request('/' + type + '/' + id, { append_to_response: 'credits,videos,recommendations,similar,reviews,watch/providers' })
      const title = this.title(raw, type)
      if (!title) throw invalid()
      return { ...title, duration: raw.runtime || raw.episode_run_time?.[0] || null, seasonCount: raw.number_of_seasons || null,
        episodeCount: raw.number_of_episodes || null, seasons: raw.seasons || [], lastAirDate: raw.last_air_date || null, networks: raw.networks || [],
        credits: raw.credits || {}, videos: normalizeVideos(raw.videos), reviews: raw.reviews?.results || [],
        providers: raw['watch/providers']?.results || {}, similar: this.page(raw.similar, type).items,
        recommendations: this.page(raw.recommendations, type).items }
    })
  }
}






