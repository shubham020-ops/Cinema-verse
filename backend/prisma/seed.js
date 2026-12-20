import 'dotenv/config'
import { prisma } from '../src/db/prisma.js'
import { ensureBootstrapAdmin } from '../src/services/adminBootstrap.service.js'
import { rolePermissions } from '../src/security/rolePermissions.js'

const genres = [
  [28, 'Action'], [12, 'Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'], [99, 'Documentary'],
  [18, 'Drama'], [10751, 'Family'], [14, 'Fantasy'], [36, 'History'], [27, 'Horror'], [10402, 'Music'],
  [9648, 'Mystery'], [10749, 'Romance'], [878, 'Science Fiction'], [53, 'Thriller'], [10752, 'War'], [37, 'Western'],
]

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

async function main() {
  for (const roleName of Object.keys(rolePermissions)) await prisma.role.upsert({ where: { name: roleName }, update: {}, create: { name: roleName } })
  const permissions = [...new Set(Object.values(rolePermissions).flat())]
  for (const key of permissions) await prisma.permission.upsert({ where: { key }, update: {}, create: { key } })
  for (const [roleName, keys] of Object.entries(rolePermissions)) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } })
    for (const key of keys) {
      const permission = await prisma.permission.findUniqueOrThrow({ where: { key } })
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {}, create: { roleId: role.id, permissionId: permission.id },
      })
    }
  }
  for (const [tmdbId, name] of genres) {
    await prisma.genre.upsert({ where: { name }, update: { tmdbId }, create: { tmdbId, name, slug: slug(name) } })
  }

  const email = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase()
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD || ''
  await ensureBootstrapAdmin(prisma, { email, password })
  console.info(`Seeded ${Object.keys(rolePermissions).length} roles, ${permissions.length} permissions, and ${genres.length} genres.`)
  if (!email || !password) console.info('No bootstrap admin was created; set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD before seeding to create one.')
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 }).finally(() => prisma.$disconnect())
