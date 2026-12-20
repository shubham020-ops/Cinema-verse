import { Router } from 'express'
import { z } from 'zod'
import { failure, success } from '../http/response.js'
import { validate } from '../http/validate.js'
import { randomUUID } from 'node:crypto'
import { keyedHash } from '../security/crypto.js'
import { adminTitleSchema, importConfirmSchema, importSearchSchema, tmdbIdSchema } from '../validation/catalog.js'
import { catalogQuerySchema } from '../validation/catalog.js'
import { uuidParamSchema } from '../validation/userContent.js'

const statusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).strict()
const uploadSchema = z.object({ category: z.enum(['avatar', 'subtitle', 'poster']), contentType: z.string().max(100), sizeBytes: z.coerce.number().int().positive().max(100 * 1024 * 1024) }).strict()
const pageFields = { page: z.coerce.number().int().min(1).max(10000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }
const usersQuerySchema = z.object({ ...pageFields, status: z.enum(['ACTIVE', 'SUSPENDED', 'active', 'suspended']).optional(), q: z.string().trim().max(120).optional() }).strict()
const importJobsQuerySchema = z.object({ ...pageFields, status: z.enum(['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED']).optional() }).strict()
const auditQuerySchema = z.object({ ...pageFields, limit: pageFields.limit.default(50) }).strict()

function auditContext(req, config) {
  return { actorId: req.user.id, requestId: req.id, ipHash: req.ip ? keyedHash(req.ip, config.JWT_REFRESH_SECRET) : null }
}

export function createAdminRouter({ prisma, catalog, adminCatalog, storage, authMiddleware, rate, config }) {
  const router = Router()
  const admin = authMiddleware.requireRole('ADMIN', 'SUPER_ADMIN')
  router.use(admin, rate.admin)

  router.get('/dashboard', async (_req, res) => {
    const [users, activeUsers, movies, series, drafts, pendingImports, failedImports] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.user.count({ where: { status: 'ACTIVE', deletedAt: null } }),
      prisma.movie.count({ where: { type: 'MOVIE', deletedAt: null } }),
      prisma.movie.count({ where: { type: 'SERIES', deletedAt: null } }),
      prisma.movie.count({ where: { status: 'DRAFT', deletedAt: null } }),
      prisma.tMDBImportJob.count({ where: { status: { in: ['QUEUED', 'RUNNING'] } } }),
      prisma.tMDBImportJob.count({ where: { status: 'FAILED' } }),
    ])
    return success(res, { users, activeUsers, movies, series, drafts, pendingImports, failedImports })
  })

  router.get('/users', validate(usersQuerySchema, 'query'), async (req, res) => {
    const { page, limit } = req.query
    const where = {
      deletedAt: null,
      ...(req.query.status ? { status: String(req.query.status).toUpperCase() } : {}),
      ...(req.query.q ? { OR: [{ email: { contains: String(req.query.q).slice(0, 120), mode: 'insensitive' } }, { name: { contains: String(req.query.q).slice(0, 120), mode: 'insensitive' } }] } : {}),
    }
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({ where, select: { id: true, email: true, name: true, status: true, emailVerifiedAt: true, createdAt: true, userRoles: { include: { role: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.user.count({ where }),
    ])
    return success(res, { items: items.map(({ userRoles, emailVerifiedAt, ...item }) => ({ ...item, verified: Boolean(emailVerifiedAt), roles: userRoles.map(({ role }) => role.name) })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  })
  router.patch('/users/:id/status', validate(uuidParamSchema, 'params'), validate(statusSchema), async (req, res) => {
    if (req.params.id === req.user.id) return failure(res, 400, 'You cannot suspend your own account.', 'SELF_SUSPENSION_NOT_ALLOWED')
    const target = await prisma.user.findFirst({ where: { id: req.params.id, deletedAt: null }, include: { userRoles: { include: { role: true } } } })
    if (!target) return failure(res, 404, 'The requested user could not be found.', 'NOT_FOUND')
    if (req.user.roles.includes('ADMIN') && target.userRoles.some(({ role }) => ['ADMIN', 'SUPER_ADMIN'].includes(role.name))) {
      return failure(res, 403, 'Only a super administrator can change an administrator account.', 'FORBIDDEN')
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: target.id }, data: { status: req.body.status } }),
      ...(req.body.status === 'SUSPENDED' ? [prisma.userSession.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } })] : []),
      prisma.adminAuditLog.create({ data: { ...auditContext(req, config), action: 'user.status', resource: 'user', resourceId: target.id, changes: { from: target.status, to: req.body.status } } }),
    ])
    return success(res, { id: target.id, status: req.body.status }, 'User status updated.')
  })

  router.get(['/titles', '/movies'], validate(catalogQuerySchema, 'query'), async (req, res) => {
    const page = req.query.page || 1
    const limit = req.query.limit || 24
    const where = {
      deletedAt: null,
      ...(req.query.type ? { type: String(req.query.type).toUpperCase() === 'SERIES' ? 'SERIES' : 'MOVIE' } : {}),
      ...(req.query.status ? { status: req.query.status } : {}),
      ...(req.query.q ? { title: { contains: req.query.q, mode: 'insensitive' } } : {}),
    }
    const include = { genres: { include: { genre: true } }, categories: { include: { genre: true } }, tvShow: { include: { seasons: { include: { episodes: true } } } } }
    const [items, total] = await prisma.$transaction([
      prisma.movie.findMany({ where, include, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.movie.count({ where }),
    ])
    const { serializeTitle } = await import('../services/catalog.service.js')
    return success(res, { items: items.map((movie) => serializeTitle(movie, { includePrivateMedia: true })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  })
  router.post(['/titles', '/movies'], validate(adminTitleSchema), async (req, res) => {
    const movie = await adminCatalog.save(req.body, auditContext(req, config))
    return success(res, movie, 'Title created.', 201)
  })
  router.put('/titles/:id', validate(uuidParamSchema, 'params'), validate(adminTitleSchema), async (req, res) => {
    const movie = await adminCatalog.save(req.body, { ...auditContext(req, config), id: req.params.id })
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    return success(res, movie, 'Title updated.')
  })
  router.patch('/movies/:id', validate(uuidParamSchema, 'params'), validate(adminTitleSchema), async (req, res) => {
    const movie = await adminCatalog.save(req.body, { ...auditContext(req, config), id: req.params.id })
    if (!movie) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    return success(res, movie, 'Title updated.')
  })
  router.delete(['/titles/:id', '/movies/:id'], validate(uuidParamSchema, 'params'), async (req, res) => {
    const removed = await adminCatalog.delete(req.params.id, auditContext(req, config))
    if (!removed) return failure(res, 404, 'The requested title could not be found.', 'NOT_FOUND')
    return success(res, null, 'Title archived.')
  })

  router.post('/import/search', rate.search, validate(importSearchSchema), async (req, res) => success(res, await adminCatalog.searchTMDB(req.body.query, req.body.mediaType)))
  router.get('/categories', async (_req, res) => success(res, await catalog.genres()))
  router.get('/import/preview/:mediaType/:tmdbId', async (req, res) => {
    const mediaType = req.params.mediaType
    const tmdbId = tmdbIdSchema.safeParse(req.params.tmdbId)
    if (!['movie', 'tv'].includes(mediaType) || !tmdbId.success) return failure(res, 422, 'Select a valid TMDB title.', 'VALIDATION_ERROR')
    return success(res, await adminCatalog.previewTMDB(tmdbId.data, mediaType))
  })
  router.post(['/import', '/movies/import'], rate.import, validate(importConfirmSchema), async (req, res) => {
    const job = await adminCatalog.queueImport(req.body.tmdbId, req.body.mediaType, req.user.id, req.body.categoryIds)
    return success(res, { id: job.id, status: job.status, tmdbId: job.tmdbId, mediaType: job.mediaType }, 'Import queued.', 202)
  })
  router.get('/import-jobs', validate(importJobsQuerySchema, 'query'), async (req, res) => success(res, await adminCatalog.listImportJobs(req.query)))
  router.get('/import-jobs/:id', validate(uuidParamSchema, 'params'), async (req, res) => {
    const job = await prisma.tMDBImportJob.findUnique({ where: { id: req.params.id } })
    if (!job) return failure(res, 404, 'The import job could not be found.', 'NOT_FOUND')
    return success(res, job)
  })
  router.get('/audit-logs', validate(auditQuerySchema, 'query'), async (req, res) => {
    const { page, limit } = req.query
    const [items, total] = await prisma.$transaction([
      prisma.adminAuditLog.findMany({ include: { actor: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.adminAuditLog.count(),
    ])
    return success(res, { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  })
  router.post('/media/upload-url', validate(uploadSchema), async (req, res) => success(res, await storage.createUpload({ ...req.body, userId: req.user.id }), 'Upload URL created.', 201))

  return router
}
