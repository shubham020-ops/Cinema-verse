import { randomUUID } from 'node:crypto'
import { createDatabase } from './runtime.mjs'

const { prisma, pool } = createDatabase()
try {
  const names = ['Action', 'Drama', 'Comedy', 'Animation', 'Thriller']
  await prisma.genre.createMany({ data: names.map((name) => ({ name, slug: name.toLowerCase() })), skipDuplicates: true })
  const genres = await prisma.genre.findMany({ where: { slug: { in: names.map((name) => name.toLowerCase()) } } })
  for (let start = 1; start <= 5000; start += 500) {
    const movies = Array.from({ length: 500 }, (_, offset) => {
      const index = start + offset
      return { id: randomUUID(), slug: 'synthetic-title-' + index, title: 'Synthetic Title ' + index,
        description: 'Synthetic catalog entry for local performance testing.', status: 'PUBLISHED', type: 'MOVIE',
        year: 2000 + index % 25, popularity: index % 1000, rating: (index % 90) / 10, voteCount: index % 500,
        language: ['en', 'hi', 'ta'][index % 3], country: ['India', 'US'][index % 2], updatedAt: new Date() }
    })
    await prisma.movie.createMany({ data: movies })
    const links = movies.map((movie, index) => ({ movieId: movie.id, genreId: genres[(start + index) % genres.length].id }))
    await prisma.movieCategory.createMany({ data: links })
    await prisma.movieGenre.createMany({ data: links })
  }
  console.log('Seeded 5000 synthetic titles in the disposable database.')
} finally {
  await prisma.$disconnect()
  await pool.end()
}
