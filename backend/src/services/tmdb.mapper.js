function image(base, path, size) {
  if (!path) return null
  return `${base.replace(/\/$/, '')}/${size}${path.startsWith('/') ? path : `/${path}`}`
}

function safeText(value, max = 10000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function mapTMDBTitle(details, mediaType, imageBaseUrl) {
  const isSeries = mediaType === 'tv'
  const date = isSeries ? details.first_air_date : details.release_date
  const cast = (details.credits?.cast || []).slice(0, 40).map((person) => ({
    tmdbId: person.id,
    name: safeText(person.name, 180),
    character: safeText(person.character, 180),
    profileUrl: image(imageBaseUrl, person.profile_path, 'w185'),
  })).filter((person) => person.name)
  const crew = (details.credits?.crew || []).filter((person) => ['Director', 'Writer', 'Screenplay', 'Creator'].includes(person.job)).slice(0, 40).map((person) => ({
    tmdbId: person.id, name: safeText(person.name, 180), job: safeText(person.job, 120),
  })).filter((person) => person.name)
  const director = crew.find((person) => ['Director', 'Creator'].includes(person.job))?.name || ''
  const title = safeText(isSeries ? details.name : details.title, 240)
  const videos = (details.videos?.results || []).filter((video) => video.site === 'YouTube' && ['Trailer', 'Teaser'].includes(video.type)).slice(0, 10)

  return {
    tmdbId: details.id,
    type: isSeries ? 'SERIES' : 'MOVIE',
    title,
    slug: `${title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${details.id}`.slice(0, 180),
    description: safeText(details.overview),
    tagline: safeText(details.tagline, 500),
    year: date ? Number(date.slice(0, 4)) || null : null,
    releaseDate: date ? new Date(date) : null,
    duration: isSeries ? null : Number(details.runtime) || null,
    rating: Number.isFinite(Number(details.vote_average)) ? Number(details.vote_average) : 0,
    voteCount: Number(details.vote_count) || 0,
    popularity: Number(details.popularity) || 0,
    language: safeText(details.original_language, 80),
    country: safeText(((isSeries ? details.origin_country : details.production_countries?.map(({ iso_3166_1: code }) => code)) || []).filter(Boolean).join(', '), 100),
    posterUrl: image(imageBaseUrl, details.poster_path, 'w500'),
    backdropUrl: image(imageBaseUrl, details.backdrop_path, 'w1280'),
    cast,
    crew,
    director,
    genres: (details.genres || []).map(({ name }) => safeText(name, 80)).filter(Boolean),
    seasons: isSeries ? (details.seasons || []).filter((season) => season.season_number > 0).map((season) => ({
      number: season.season_number,
      name: safeText(season.name, 180),
      overview: safeText(season.overview, 2000),
      posterUrl: image(imageBaseUrl, season.poster_path, 'w500'),
      episodes: (season.episodes || []).slice(0, 500).map((episode) => ({
        tmdbId: episode.id,
        episodeNumber: episode.episode_number,
        name: safeText(episode.name, 240),
        overview: safeText(episode.overview, 2000),
        runtime: Number(episode.runtime) || null,
        stillUrl: image(imageBaseUrl, episode.still_path, 'w500'),
      })),
    })) : [],
    metadata: {
      originalTitle: safeText(isSeries ? details.original_name : details.original_title, 240),
      originalLanguage: safeText(details.original_language, 20),
      status: safeText(details.status, 80),
      homepage: details.homepage || null,
      trailerKeys: videos.map(({ key }) => key),
      productionCompanies: (details.production_companies || []).slice(0, 30).map(({ id, name, origin_country: originCountry }) => ({ id, name, originCountry })),
      productionCountries: (details.production_countries || []).map(({ iso_3166_1: code, name }) => ({ code, name })),
      externalIds: details.external_ids || {},
      similar: (details.similar?.results || []).slice(0, 10).map((item) => ({
        tmdbId: item.id,
        title: safeText(isSeries ? item.name : item.title, 240),
        releaseDate: isSeries ? item.first_air_date || null : item.release_date || null,
        posterUrl: image(imageBaseUrl, item.poster_path, 'w185'),
        rating: Number(item.vote_average) || 0,
      })),
      recommendations: (details.recommendations?.results || []).slice(0, 10).map((item) => ({
        tmdbId: item.id,
        title: safeText(isSeries ? item.name : item.title, 240),
        releaseDate: isSeries ? item.first_air_date || null : item.release_date || null,
        posterUrl: image(imageBaseUrl, item.poster_path, 'w185'),
        rating: Number(item.vote_average) || 0,
      })),
    },
    status: 'PUBLISHED',
  }
}

export function mapTMDBSearchResult(result, mediaType, imageBaseUrl) {
  const isSeries = mediaType === 'tv'
  return {
    tmdbId: result.id,
    mediaType,
    originalLanguage: safeText(result.original_language, 20),
    title: safeText(isSeries ? result.name : result.title, 240),
    description: safeText(result.overview, 2500),
    releaseDate: isSeries ? result.first_air_date || null : result.release_date || null,
    rating: Number(result.vote_average) || 0,
    popularity: Number(result.popularity) || 0,
    posterUrl: image(imageBaseUrl, result.poster_path, 'w500'),
    backdropUrl: image(imageBaseUrl, result.backdrop_path, 'w1280'),
  }
}
