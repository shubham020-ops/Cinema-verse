import { randomBytes } from 'node:crypto'
import { TMDBError } from './tmdb.client.js'
import { mapTMDBTitle, mapTMDBSearchResult } from './tmdb.mapper.js'
import { serializeTitle } from './catalog.service.js'
import { titleSlug } from '../utils/slugify.js'
import { assertSafeMediaUrl } from '../security/mediaUrl.js'

function stringsFrom(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',')
  return [...new Set(list.map((item) => String(item).trim()).filter(Boolean))].slice(0, 20)
}

function crewItems(input) {
  const list = [...(input.crew || [])]
  if (input.director && !list.some((person) => person.job.toLowerCase() === 'director' && person.name.toLowerCase() === input.director.toLowerCase())) {
    list.unshift({ name: input.director, job: 'Director' })
  }
  return list
}

function normalizeCast(input) {
  return input.map((person) => typeof person === 'string' ? { name: person, character: '', profileUrl: null } : {
    name: person.name,
    tmdbId: person.tmdbId,
    character: person.character || '',
    profileUrl: person.profileUrl || null,
  })
}

function normalizeSeasons(seasons = [], config) {
  return seasons.slice(0, 100).map((season) => ({
    seasonNumber: season.seasonNumber ?? season.number ?? 0,
    name: String(season.name || `Season ${season.seasonNumber ?? season.number ?? 0}`).slice(0, 180),
    overview: String(season.overview || '').slice(0, 2000) || null,
    posterUrl: season.posterUrl ? assertSafeMediaUrl(season.posterUrl, config, 'image') : null,
    episodes: {
      create: (season.episodes || []).slice(0, 500).map((episode, index) => ({
        tmdbId: Number.isInteger(episode.tmdbId) ? episode.tmdbId : undefined,
        episodeNumber: Number(episode.episodeNumber ?? episode.number ?? index + 1),
        name: String(episode.name || `Episode ${index + 1}`).slice(0, 240),
        overview: String(episode.overview || '').slice(0, 2000) || null,
        runtime: Number(episode.runtime ?? episode.duration) || null,
        stillUrl: episode.stillUrl ? assertSafeMediaUrl(String(episode.stillUrl), config, 'image') : null,
        streamUrl: episode.streamUrl ? assertSafeMediaUrl(String(episode.streamUrl), config) : null,
        metadata: {},
      })),
    },
  }))
}

function toScalar(input, config, suffix) {
  const isSeries = ['Series', 'SERIES'].includes(input.type)
  const cast = normalizeCast(input.cast || [])
  const crew = crewItems(input)
  const quality = input.quality || null
  return {
    tmdbId: input.tmdbId || null,
    type: isSeries ? 'SERIES' : 'MOVIE',
    slug: titleSlug(input.title, suffix || randomBytes(8).toString('hex')),
    title: input.title,
    tagline: input.tagline || null,
    description: input.description || '',
    year: input.year || null,
    releaseDate: input.releaseDate ? new Date(input.releaseDate) : input.year ? new Date(`${input.year}-01-01T00:00:00.000Z`) : null,
    duration: input.duration || null,
    rating: input.rating || 0,
    voteCount: input.voteCount || 0,
    popularity: input.popularity || 0,
    language: input.language || null,
    country: input.country || null,
    certification: input.certification || null,
    quality,
    posterUrl: input.posterUrl ? assertSafeMediaUrl(input.posterUrl, config, 'image') : null,
    backdropUrl: input.backdropUrl ? assertSafeMediaUrl(input.backdropUrl, config, 'image') : null,
    streamUrl: input.streamUrl ? assertSafeMediaUrl(input.streamUrl, config) : null,
    streamVariants: (input.streamVariants || []).map((variant) => ({ ...variant, url: assertSafeMediaUrl(variant.url, config) })),
    subtitleTracks: (input.subtitleTracks || []).map((track) => ({ ...track, url: assertSafeMediaUrl(track.url, config) })),
    audioTracks: input.audioTracks || [],
    cast,
    crew,
    original: Boolean(input.original),
    featured: Boolean(input.featured),
    status: String(input.status || 'PUBLISHED').toUpperCase(),
    metadata: input.metadata || {},
    importedAt: input.tmdbId ? new Date() : null,
  }
}

async function syncPeople(tx, movieId, cast, crew) {
  await tx.movieCast.deleteMany({ where: { movieId } })
  await tx.movieCrew.deleteMany({ where: { movieId } })
  const personKey = (person) => titleSlug(person.name, person.tmdbId || slugName(person.name))
  const unique = new Map()
  for (const person of [...cast, ...crew]) {
    const key = personKey(person)
    const prior = unique.get(key) || {}
    unique.set(key, { ...prior, ...person, profileUrl: person.profileUrl || prior.profileUrl })
  }
  const slugs = [...unique.keys()]
  const existing = await tx.person.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } })
  const knownSlugs = new Set(existing.map(({ slug }) => slug))
  const missing = [...unique.entries()].filter(([slug]) => !knownSlugs.has(slug)).map(([slug, person]) => ({
    slug, name: person.name, tmdbId: person.tmdbId || null, profilePath: person.profileUrl || null,
  }))
  if (missing.length) await tx.person.createMany({ data: missing, skipDuplicates: true })
  const people = await tx.person.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } })
  const ids = new Map(people.map(({ slug, id }) => [slug, id]))
  const castRows = cast.flatMap((person, index) => ids.has(personKey(person)) ? [{
    movieId, personId: ids.get(personKey(person)), character: person.character || null, castOrder: index,
  }] : [])
  const crewRows = crew.flatMap((person) => ids.has(personKey(person)) ? [{
    movieId, personId: ids.get(personKey(person)), job: person.job || 'Crew',
  }] : [])
  if (castRows.length) await tx.movieCast.createMany({ data: castRows, skipDuplicates: true })
  if (crewRows.length) await tx.movieCrew.createMany({ data: crewRows, skipDuplicates: true })
}

export class AdminCatalogService {
  constructor({ prisma, redis, tmdb, queues, config, logger }) {
    this.prisma = prisma
    this.redis = redis
    this.tmdb = tmdb
    this.queues = queues
    this.config = config
    this.logger = logger
  }

  async validateCategories(ids) {
    if (!ids?.length) return
    const count = await this.prisma.genre.count({ where: { id: { in: ids } } })
    if (count !== ids.length) throw Object.assign(new Error('Select valid Cineverse categories.'), { statusCode: 422, code: 'INVALID_CATEGORIES' })
  }

  async save(input, { id, actorId, requestId, ipHash, restoreArchived = false, importJobId, categoryIds } = {}) {
    const selectedCategories = categoryIds ?? input.categoryIds
    await this.validateCategories(selectedCategories)
    const genreNames = stringsFrom(input.genres || input.genre)
    const cast = normalizeCast(input.cast || [])
    const crew = crewItems(input)
    const genreConnections = genreNames.map((name) => ({
      genre: {
        connectOrCreate: {
          where: { slug: slugName(name) },
          create: { name, slug: slugName(name) },
        },
      },
    }))
    const categoryConnections = selectedCategories?.map((genreId) => ({ genre: { connect: { id: genreId } } }))
    const scalar = toScalar(input, this.config, id ? id.slice(0, 6) : undefined)
    delete scalar.cast
    delete scalar.crew
    const include = { genres: { include: { genre: true } }, categories: { include: { genre: true } }, tvShow: { include: { seasons: { include: { episodes: true } } } } }
    const saved = await this.prisma.$transaction(async (tx) => {
      let movie
      if (id) {
        const prior = await tx.movie.findFirst({ where: { id, ...(restoreArchived ? {} : { deletedAt: null }) } })
        if (!prior) return null
        if (input.tmdbId === undefined) { scalar.tmdbId = prior.tmdbId; scalar.importedAt = prior.importedAt }
        if (input.releaseDate === undefined) scalar.releaseDate = prior.releaseDate
        if (input.tagline === undefined) scalar.tagline = prior.tagline
        if (input.voteCount === undefined) scalar.voteCount = prior.voteCount
        if (input.popularity === undefined) scalar.popularity = prior.popularity
        if (input.metadata === undefined) scalar.metadata = prior.metadata
        if (input.streamVariants === undefined) scalar.streamVariants = prior.streamVariants
        if (input.subtitleTracks === undefined) scalar.subtitleTracks = prior.subtitleTracks
        if (input.audioTracks === undefined) scalar.audioTracks = prior.audioTracks
        movie = await tx.movie.update({
          where: { id },
          data: {
            ...scalar,
            ...(restoreArchived ? { deletedAt: null } : {}),
            genres: { deleteMany: {}, create: genreConnections },
            ...(categoryConnections ? { categories: { deleteMany: {}, create: categoryConnections } } : {}),
          },
        })
      } else {
        movie = await tx.movie.create({
          data: {
            ...scalar,
            genres: { create: genreConnections },
            ...(categoryConnections ? { categories: { create: categoryConnections } } : {}),
          },
        })
        if (!categoryConnections && !importJobId && genreConnections.length) {
          const legacyGenres = await tx.movieGenre.findMany({ where: { movieId: movie.id }, select: { genreId: true } })
          await tx.movieCategory.createMany({ data: legacyGenres.map(({ genreId }) => ({ movieId: movie.id, genreId })), skipDuplicates: true })
        }
      }

      await syncPeople(tx, movie.id, cast, crew)
      if (movie.type === 'SERIES') {
        const seasons = normalizeSeasons(input.seasons || [], this.config)
        await tx.tVShow.upsert({
          where: { movieId: movie.id },
          create: { movieId: movie.id, tmdbId: input.tmdbId || null, seasons: { create: seasons } },
          update: { tmdbId: input.tmdbId || null, seasons: { deleteMany: {}, create: seasons } },
        })
      } else {
        await tx.tVShow.deleteMany({ where: { movieId: movie.id } })
      }

      await tx.adminAuditLog.create({ data: {
        actorId: actorId || null,
        action: id ? 'movie.update' : 'movie.create', resource: 'movie', resourceId: movie.id,
        requestId: requestId || null, ipHash: ipHash || null,
        changes: { title: movie.title, type: movie.type, status: movie.status },
      } })
      if (importJobId) {
        await tx.tMDBImportJob.update({ where: { id: importJobId }, data: { status: 'COMPLETED', movieId: movie.id, finishedAt: new Date() } })
        await tx.tMDBSyncHistory.create({ data: { tmdbId: input.tmdbId, mediaType: movie.type, movieId: movie.id, action: 'IMPORT', changes: { title: movie.title } } })
      }
      return tx.movie.findUnique({ where: { id: movie.id }, include })
    })
    await this.invalidatePublicCache()
    return serializeTitle(saved, { includePrivateMedia: true })
  }

  async delete(id, audit) {
    const existing = await this.prisma.movie.findFirst({ where: { id, deletedAt: null } })
    if (!existing) return false
    await this.prisma.$transaction([
      this.prisma.movie.update({ where: { id }, data: { status: 'ARCHIVED', deletedAt: new Date() } }),
      this.prisma.adminAuditLog.create({ data: { actorId: audit.actorId, action: 'movie.archive', resource: 'movie', resourceId: id, requestId: audit.requestId, ipHash: audit.ipHash, changes: { title: existing.title } } }),
    ])
    await this.invalidatePublicCache()
    return true
  }

  async invalidatePublicCache() {
    if (!this.redis || this.redis.status !== 'ready') return
    try {
      let cursor = '0'
      do {
        const [next, keys] = await this.redis.scan(cursor, 'MATCH', 'cineverse:public:*', 'COUNT', 100)
        cursor = next
        if (keys.length) await this.redis.del(...keys)
      } while (cursor !== '0')
    } catch (error) {
      this.logger?.warn({ code: error.code }, 'Catalog cache invalidation failed')
    }
  }

  async searchTMDB(query, mediaType, page = 1) {
    const response = mediaType === 'tv' ? await this.tmdb.searchSeries(query, page) : await this.tmdb.searchMovies(query, page)
    return { items: (response.results || []).map((item) => mapTMDBSearchResult(item, mediaType, this.config.TMDB_IMAGE_BASE_URL)), page: response.page || page, totalPages: response.total_pages || 0 }
  }

  async previewTMDB(tmdbId, mediaType) {
    const details = mediaType === 'tv' ? await this.tmdb.series(tmdbId) : await this.tmdb.movie(tmdbId)
    const title = mapTMDBTitle(details, mediaType, this.config.TMDB_IMAGE_BASE_URL)
    if (mediaType === 'tv' && title.seasons.length) {
      let cursor = 0
      const workers = Array.from({ length: Math.min(3, title.seasons.length) }, async () => {
        while (cursor < title.seasons.length) {
          const index = cursor++
          const result = await this.tmdb.season(tmdbId, title.seasons[index].number)
          title.seasons[index].episodes = (result.episodes || []).slice(0, 500).map((episode) => ({
            tmdbId: episode.id,
            episodeNumber: episode.episode_number,
            name: String(episode.name || '').slice(0, 240),
            overview: String(episode.overview || '').slice(0, 2000),
            runtime: Number(episode.runtime) || null,
            stillUrl: episode.still_path ? `${this.config.TMDB_IMAGE_BASE_URL}/w500${episode.still_path}` : null,
          }))
        }
      })
      await Promise.all(workers)
    }
    return title
  }

  async queueImport(tmdbId, mediaType, actorId, categoryIds = []) {
    await this.validateCategories(categoryIds)
    if (!this.queues?.['tmdb-imports']) throw Object.assign(new Error('The import worker is not available.'), { statusCode: 503, code: 'IMPORT_QUEUE_UNAVAILABLE' })
    const type = mediaType === 'tv' ? 'SERIES' : 'MOVIE'
    const running = await this.prisma.tMDBImportJob.findFirst({ where: { tmdbId, mediaType: type, status: { in: ['QUEUED', 'RUNNING'] } }, orderBy: { createdAt: 'desc' } })
    if (running && [...(running.categoryIds || [])].sort().join(',') !== [...categoryIds].sort().join(',')) {
      throw Object.assign(new Error('An import with different categories is already pending.'), { statusCode: 409, code: 'IMPORT_ALREADY_QUEUED' })
    }
    if (running?.status === 'RUNNING') return running
    if (!running) {
      const existing = await this.prisma.movie.findUnique({ where: { tmdbId } })
      if (existing) throw Object.assign(new Error('This TMDB title already exists in the catalog.'), { statusCode: 409, code: 'TMDB_DUPLICATE' })
    }
    const importJob = running || await this.prisma.tMDBImportJob.create({ data: { tmdbId, mediaType: type, requestedBy: actorId, categoryIds } })
    try {
      // BullMQ deduplicates by jobId. Re-add queued jobs to recover a crash between the database insert and enqueue.
      await this.queues['tmdb-imports'].add('import-title', { importJobId: importJob.id, tmdbId, mediaType }, { jobId: importJob.id, timeout: 120_000 })
    } catch {
      if (!running) await this.prisma.tMDBImportJob.update({ where: { id: importJob.id }, data: { status: 'FAILED', errorCode: 'QUEUE_FAILED', errorMessage: 'Queue rejected the import.', finishedAt: new Date() } })
      throw Object.assign(new Error('The import queue is temporarily unavailable.'), { statusCode: 503, code: 'IMPORT_QUEUE_UNAVAILABLE' })
    }
    return importJob
  }

  async importJob(importJobId, tmdbId, mediaType) {
    const job = await this.prisma.tMDBImportJob.findUnique({ where: { id: importJobId } })
    if (!job || job.tmdbId !== tmdbId || job.mediaType !== (mediaType === 'tv' ? 'SERIES' : 'MOVIE')) {
      throw Object.assign(new Error('The import job could not be found or does not match.'), { code: 'IMPORT_JOB_INVALID' })
    }
    if (job.status === 'COMPLETED') {
      const movie = job.movieId && await this.prisma.movie.findUnique({ where: { id: job.movieId }, select: { id: true, title: true } })
      if (!movie) throw new Error('The completed import title could not be found.')
      return movie
    }
    await this.prisma.tMDBImportJob.update({ where: { id: importJobId }, data: { status: 'RUNNING', errorCode: null, errorMessage: null } })
    try {
      const mapped = await this.previewTMDB(tmdbId, mediaType)
      const existing = await this.prisma.movie.findUnique({ where: { tmdbId } })
      if (existing) throw Object.assign(new Error('This TMDB title already exists in the catalog.'), { code: 'TMDB_DUPLICATE' })
      const result = await this.save(mapped, { importJobId, categoryIds: job.categoryIds || [], actorId: null, requestId: `tmdb-${importJobId}` })
      if (!result) throw new Error('The imported title could not be saved.')
      return { id: result.id, title: result.title }
    } catch (error) {
      const safeCode = error instanceof TMDBError ? error.code : ['P2002', 'TMDB_DUPLICATE'].includes(error.code) ? 'TMDB_DUPLICATE' : 'IMPORT_FAILED'
      const safeMessage = error instanceof TMDBError ? error.message : safeCode === 'TMDB_DUPLICATE' ? 'This TMDB title has already been imported.' : 'The metadata import could not be completed.'
      await this.prisma.tMDBImportJob.update({ where: { id: importJobId }, data: { status: 'FAILED', errorCode: safeCode, errorMessage: safeMessage, finishedAt: new Date() } })
      throw error
    }
  }

  async listImportJobs(query = {}) {
    const page = query.page || 1
    const limit = query.limit || 25
    const where = query.status ? { status: String(query.status).toUpperCase() } : {}
    const [items, total] = await this.prisma.$transaction([
      this.prisma.tMDBImportJob.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.tMDBImportJob.count({ where }),
    ])
    return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }
  }
}

function slugName(name) {
  return String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 96) || `genre-${randomBytes(3).toString('hex')}`
}

