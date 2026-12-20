import axios from 'axios'
import { setTimeout as delay } from 'node:timers/promises'

export class TMDBError extends Error {
  constructor(message, { status = 502, code = 'TMDB_UNAVAILABLE', retryAfter } = {}) {
    super(message)
    this.name = 'TMDBError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

export function createTMDBClient(config, { http = axios.create({ timeout: 6000, maxRedirects: 0 }) } = {}) {
  const baseURL = config.TMDB_API_BASE_URL.replace(/\/$/, '')

  async function get(path, params = {}) {
    if (!config.TMDB_API_READ_ACCESS_TOKEN && !config.TMDB_API_KEY) {
      throw new TMDBError('TMDB access is not configured on this server.', { status: 503, code: 'TMDB_NOT_CONFIGURED' })
    }
    if (!/^\/(search|movie|tv|genre|person|discover|trending)\//.test(path)) throw new TMDBError('TMDB path is not allowed.', { status: 400, code: 'TMDB_PATH_INVALID' })
    let lastError
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const response = await http.get(`${baseURL}${path}`, {
          params: config.TMDB_API_READ_ACCESS_TOKEN ? params : { ...params, api_key: config.TMDB_API_KEY },
          headers: {
            ...(config.TMDB_API_READ_ACCESS_TOKEN ? { Authorization: 'Bearer ' + config.TMDB_API_READ_ACCESS_TOKEN } : {}),
            Accept: 'application/json',
          },
          maxRedirects: 0,
          timeout: 6000,
        })
        return response.data
      } catch (error) {
        lastError = error
        const status = error.response?.status
        const retryable = !status || status === 408 || status === 429 || status >= 500
        if (!retryable || attempt === 3) break
        const retryAfter = Number(error.response?.headers?.['retry-after'])
        const wait = status === 429 && Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 8000)
          : Math.min(400 * (2 ** attempt) + Math.random() * 300, 5000)
        await delay(wait)
      }
    }
    if (lastError?.response?.status === 404) {
      throw new TMDBError('The requested TMDB resource was not found.', { status: 404, code: 'TMDB_NOT_FOUND' })
    }
    const status = lastError?.response?.status === 429 ? 503 : 502
    throw new TMDBError(status === 503 ? 'TMDB is rate limiting requests. Try again shortly.' : 'TMDB could not complete the request.', {
      status,
      code: lastError?.response?.status === 429 ? 'TMDB_RATE_LIMITED' : 'TMDB_UNAVAILABLE',
      retryAfter: lastError?.response?.headers?.['retry-after'],
    })
  }

  return {
    request: get,
    searchMovies: (query, page = 1) => get('/search/movie', { query, page, include_adult: false }),
    searchSeries: (query, page = 1) => get('/search/tv', { query, page, include_adult: false }),
    movie: (id) => get(`/movie/${Number(id)}`, { append_to_response: 'credits,images,videos,recommendations,similar,external_ids' }),
    series: (id) => get(`/tv/${Number(id)}`, { append_to_response: 'credits,images,videos,recommendations,similar,external_ids' }),
    season: (id, seasonNumber) => get(`/tv/${Number(id)}/season/${Number(seasonNumber)}`),
    genres: async () => {
      const [movies, series] = await Promise.all([get('/genre/movie/list'), get('/genre/tv/list')])
      return { movie: movies.genres || [], tv: series.genres || [] }
    },
    popularPeople: (page = 1) => get('/person/popular', { page }),
    recommendations: (id, type = 'movie') => get(`/${type === 'tv' ? 'tv' : 'movie'}/${Number(id)}/recommendations`),
    similar: (id, type = 'movie') => get(`/${type === 'tv' ? 'tv' : 'movie'}/${Number(id)}/similar`),
    search,
  }

  async function search(query, mediaType = 'movie', page = 1) {
    return mediaType === 'tv' ? get('/search/tv', { query, page, include_adult: false }) : get('/search/movie', { query, page, include_adult: false })
  }
}
