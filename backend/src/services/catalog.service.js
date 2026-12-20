import { slugify } from '../utils/slugify.js'

const relations = {
  genres: { include: { genre: true } },
  categories: { include: { genre: true } },
  tvShow: { include: { seasons: { include: { episodes: { orderBy: { episodeNumber: 'asc' } } }, orderBy: { seasonNumber: 'asc' } } } },
}

function genreNames(movie) {
  return movie.genres?.map(({ genre }) => genre.name) || []
}

export function serializeTitle(movie, { includePrivateMedia = false } = {}) {
  if (!movie) return null
  const genres = genreNames(movie)
  const { cast = [], crew = [], streamVariants = [], subtitleTracks = [], audioTracks = [], ...record } = movie
  return {
    id: movie.id,
    tmdbId: movie.tmdbId,
    title: movie.title,
    type: movie.type === 'SERIES' ? 'Series' : 'Movie',
    year: movie.year,
    releaseDate: movie.releaseDate,
    duration: movie.duration,
    rating: movie.rating,
    voteCount: movie.voteCount,
    popularity: movie.popularity,
    genre: includePrivateMedia ? genres.join(', ') : genres[0] || '',
    genres,
    categories: movie.categories?.map(({ genre }) => ({ id: genre.id, name: genre.name, slug: genre.slug })) || [],
    description: movie.description,
    tagline: movie.tagline,
    director: crew.find((person) => ['Director', 'Creator'].includes(person.job))?.name || '',
    cast,
    crew,
    language: movie.language,
    country: movie.country,
    certification: movie.certification,
    quality: movie.quality,
    posterUrl: movie.posterUrl,
    backdropUrl: movie.backdropUrl,
    streamUrl: includePrivateMedia ? movie.streamUrl : undefined,
    streamVariants: includePrivateMedia ? streamVariants : undefined,
    subtitleTracks: includePrivateMedia ? subtitleTracks : undefined,
    audioTracks: includePrivateMedia ? audioTracks : undefined,
    hasStream: Boolean(movie.streamUrl || streamVariants.length),
    original: movie.original,
    featured: movie.featured,
    status: movie.status.toLowerCase(),
    seasons: movie.tvShow?.seasons?.map((season) => ({
      id: season.id, number: season.seasonNumber, name: season.name, overview: season.overview, posterUrl: season.posterUrl,
      episodes: season.episodes.map((episode) => ({
        id: episode.id, number: episode.episodeNumber, name: episode.name, overview: episode.overview,
        duration: episode.runtime, stillUrl: episode.stillUrl,
        ...(includePrivateMedia ? { streamUrl: episode.streamUrl } : {}),
      })),
    })) || [],
    createdAt: movie.createdAt,
    updatedAt: movie.updatedAt,
    ...(record.metadata?.homepage ? { homepage: record.metadata.homepage } : {}),
  }
}

function buildWhere(query, type) {
  const where = { status: 'PUBLISHED', deletedAt: null }
  if (type) where.type = type
  if (query.q || query.query) {
    const text = query.q || query.query
    where.OR = [
      { title: { contains: text, mode: 'insensitive' } },
      { description: { contains: text, mode: 'insensitive' } },
    ]
  }
  if (query.genre) where.categories = { some: { genre: { slug: slugify(query.genre) } } }
  if (query.year) where.year = query.year
  if (query.language) where.language = { equals: query.language, mode: 'insensitive' }
  if (query.country) where.country = { contains: query.country, mode: 'insensitive' }
  if (query.rating !== undefined) where.rating = { gte: query.rating }
  if (query.quality) where.quality = { equals: query.quality, mode: 'insensitive' }
  return where
}

function orderBy(sort) {
  if (sort === 'rating') return [{ rating: 'desc' }, { voteCount: 'desc' }]
  if (sort === 'newest' || sort === 'release') return [{ releaseDate: 'desc' }, { createdAt: 'desc' }]
  if (sort === 'oldest') return [{ releaseDate: 'asc' }, { createdAt: 'asc' }]
  if (sort === 'title') return [{ title: 'asc' }]
  if (sort === 'title-desc') return [{ title: 'desc' }]
  return [{ popularity: 'desc' }, { createdAt: 'desc' }]
}

export class CatalogService {
  constructor({ prisma, redis, tmdb, config }) {
    this.prisma = prisma
    this.redis = redis
    this.tmdb = tmdb
    this.config = config
  }

  async list(query, type) {
    const page = query.page || 1
    const limit = query.limit || 24
    const requestedType = query.type ? String(query.type).toUpperCase() : undefined
    const where = buildWhere(query, type || requestedType)
    const [items, total] = await this.prisma.$transaction([
      this.prisma.movie.findMany({ where, include: relations, orderBy: orderBy(query.sort), skip: (page - 1) * limit, take: limit }),
      this.prisma.movie.count({ where }),
    ])
    return { items: items.map((item) => serializeTitle(item)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } }
  }

  async findById(id, { includePrivateMedia = false, admin = false } = {}) {
    const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    const movie = await this.prisma.movie.findFirst({
      where: { ...(validUuid ? { id } : { slug: id }), deletedAt: null, ...(admin ? {} : { status: 'PUBLISHED' }) },
      include: relations,
    })
    return serializeTitle(movie, { includePrivateMedia })
  }

  async shelf(name, limit = 24) {
    const where = { status: 'PUBLISHED', deletedAt: null, type: 'MOVIE' }
    const findMany = (extra, orderByValue) => this.prisma.movie.findMany({ where: { ...where, ...extra }, include: relations, orderBy: orderByValue, take: limit })
    let rows
    if (name === 'featured') rows = await findMany({ featured: true }, [{ popularity: 'desc' }])
    else if (name === 'upcoming') rows = await findMany({ releaseDate: { gt: new Date() } }, [{ releaseDate: 'asc' }])
    else if (name === 'top-rated') rows = await findMany({ voteCount: { gte: 10 } }, [{ rating: 'desc' }, { voteCount: 'desc' }])
    else if (name === 'popular') rows = await findMany({}, [{ popularity: 'desc' }, { voteCount: 'desc' }])
    else rows = await findMany({ releaseDate: { lte: new Date() } }, [{ popularity: 'desc' }, { updatedAt: 'desc' }])
    return rows.map((movie) => serializeTitle(movie))
  }

  async genres() {
    return this.prisma.genre.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } })
  }

  async genreTitles(slug, query) {
    return this.list({ ...query, genre: slug })
  }

  async filters(type) {
    const where = { status: 'PUBLISHED', deletedAt: null, ...(type ? { type: String(type).toUpperCase() === 'MOVIE' ? 'MOVIE' : 'SERIES' } : {}) }
    const [years, languages, countries, qualities, genres] = await Promise.all([
      this.prisma.movie.findMany({ where, distinct: ['year'], select: { year: true }, orderBy: { year: 'desc' } }),
      this.prisma.movie.findMany({ where, distinct: ['language'], select: { language: true }, orderBy: { language: 'asc' } }),
      this.prisma.movie.findMany({ where, distinct: ['country'], select: { country: true }, orderBy: { country: 'asc' } }),
      this.prisma.movie.findMany({ where, distinct: ['quality'], select: { quality: true }, orderBy: { quality: 'asc' } }),
      this.genres(),
    ])
    return { genres, years: years.map(({ year }) => year).filter(Boolean), languages: languages.map(({ language }) => language).filter(Boolean), countries: countries.map(({ country }) => country).filter(Boolean), qualities: qualities.map(({ quality }) => quality).filter(Boolean), ratings: [5, 6, 7, 8, 9] }
  }

  async popularPeople() {
    if (this.config.TMDB_API_READ_ACCESS_TOKEN || this.config.TMDB_API_KEY) {
      const cached = await this.cacheRead('tmdb:popular-people')
      if (cached) return cached
      const result = await this.tmdb.popularPeople()
      const people = (result.results || []).slice(0, 20).map((person) => ({
        id: `tmdb-${person.id}`, name: person.name,
        role: (person.known_for_department || 'Cast & crew'),
        imageUrl: person.profile_path ? `${this.config.TMDB_IMAGE_BASE_URL}/w185${person.profile_path}` : null,
      }))
      await this.cacheWrite('tmdb:popular-people', people, 3600)
      return people
    }
    const people = await this.prisma.person.findMany({ take: 20, orderBy: { castIn: { _count: 'desc' } }, select: { id: true, name: true, profilePath: true } })
    return people.map((person) => ({ ...person, role: 'Cast & crew', imageUrl: person.profilePath }))
  }

  async recommended(userId) {
    if (!userId) return this.shelf('popular', 12)
    const favoriteGenres = await this.prisma.watchHistory.findMany({
      where: { userId }, include: { movie: { include: { genres: true } } }, orderBy: { lastWatchedAt: 'desc' }, take: 30,
    })
    const genreIds = [...new Set(favoriteGenres.flatMap(({ movie }) => movie.genres.map(({ genreId }) => genreId)))].slice(0, 4)
    const where = { status: 'PUBLISHED', deletedAt: null, ...(genreIds.length ? { genres: { some: { genreId: { in: genreIds } } } } : {}) }
    const rows = await this.prisma.movie.findMany({ where, include: relations, orderBy: [{ popularity: 'desc' }], take: 12 })
    return rows.map((movie) => serializeTitle(movie))
  }

  async addSearchTerm(query) {
    if (!this.redis) return
    await this.redis.zincrby('cineverse:search:terms', 1, query.slice(0, 120))
    await this.redis.expire('cineverse:search:terms', 60 * 60 * 24 * 14)
  }

  async trendingSearches() {
    if (!this.redis) return []
    const result = await this.redis.zrevrange('cineverse:search:terms', 0, 9, 'WITHSCORES')
    return result.filter((_, index) => index % 2 === 0)
  }

  async cacheRead(key) {
    try { return JSON.parse(await this.redis?.get(key) || 'null') } catch { return null }
  }

  async cacheWrite(key, value, ttl) {
    try { await this.redis?.set(key, JSON.stringify(value), 'EX', ttl) } catch { /* cache outages do not fail public reads */ }
  }
}

export function prismaSearchFilter(query, type) {
  return buildWhere(query, type)
}
