import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import pinoHttp from 'pino-http'
import swaggerUi from 'swagger-ui-express'
import { randomUUID } from 'node:crypto'
import { loadConfig } from './config/env.js'
import { logger as defaultLogger } from './config/logger.js'
import { prisma as defaultPrisma } from './db/prisma.js'
import { redis as defaultRedis } from './db/redis.js'
import { createQueues } from './jobs/queues.js'
import { createTMDBClient } from './services/tmdb.client.js'
import { TMDBCatalogService } from './services/tmdbCatalog.service.js'
import { createTMDBCatalogRouter } from './routes/tmdbCatalog.routes.js'
import { CatalogService } from './services/catalog.service.js'
import { AdminCatalogService } from './services/adminCatalog.service.js'
import { AuthService } from './services/auth.service.js'
import { createEmailSender } from './services/email.service.js'
import { createWelcomeEmailQueue } from './services/welcomeEmail.service.js'
import { StorageService } from './services/storage.service.js'
import { createVideoProvider } from './services/videoProvider.js'
import { createAuthMiddleware } from './middleware/authenticate.js'
import { createCsrfController } from './middleware/csrf.js'
import { createRateLimiter, ratePolicies } from './security/rateLimit.js'
import { publicResponseCache } from './middleware/cache.js'
import { errorHandler, notFound } from './http/errorHandler.js'
import { failure, success } from './http/response.js'
import { createAuthRouter } from './routes/auth.routes.js'
import { createUsersRouter } from './routes/users.routes.js'
import { createCatalogRouter } from './routes/catalog.routes.js'
import { createAccountRouter } from './routes/account.routes.js'
import { createHomeRouter } from './routes/home.routes.js'
import { createAdminRouter } from './routes/admin.routes.js'
import { contactSchema } from './validation/userContent.js'
import { validate } from './http/validate.js'
import { openapi } from './openapi.js'
import { createHealthRouter } from './routes/health.routes.js'

export function createApp(overrides = {}) {
  const config = overrides.config || loadConfig()
  const prisma = overrides.prisma || defaultPrisma
  const redis = overrides.redis || defaultRedis
  const logger = overrides.logger || defaultLogger
  const queues = overrides.queues || createQueues(config.REDIS_URL)
  const tmdb = overrides.tmdb || createTMDBClient(config)
  const storage = overrides.storage || new StorageService(config)
  const auth = overrides.auth || new AuthService({
    prisma, config, logger,
    enqueueEmail: (message) => queues.emails.add('send-email', message),
  })
  const catalog = overrides.catalog || new CatalogService({ prisma, redis, tmdb, config })
  const adminCatalog = overrides.adminCatalog || new AdminCatalogService({ prisma, redis, tmdb, queues, config, logger })
  const authMiddleware = overrides.authMiddleware || createAuthMiddleware({ prisma, config })
  const csrf = overrides.csrf || createCsrfController(config)
  const policies = ratePolicies(config)
  const limit = (policy) => overrides.rateLimit?.[policy] || createRateLimiter({ redis, config, logger, policy: policies[policy] })
  const cache = publicResponseCache({ redis, logger, ttlSeconds: 30 })

  const app = express()
  app.locals.queues = queues
  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY)
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"], fontSrc: ["'self'", 'data:'], baseUri: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }))
  const origins = config.FRONTEND_URL.split(',').map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean)
  app.use(cors({
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-XSRF-TOKEN', 'X-Request-Id', 'Authorization'],
    exposedHeaders: ['Retry-After', 'X-RateLimit-Policy', 'X-RateLimit-Scope'],
    origin(origin, callback) {
      if (!origin || origins.includes(origin)) return callback(null, true)
      const error = new Error('Origin is not allowed by CORS.')
      error.statusCode = 403
      error.code = 'CORS_ORIGIN_DENIED'
      return callback(error)
    },
  }))
  app.use(express.json({ limit: '256kb', strict: true, type: ['application/json', 'application/*+json'] }))
  app.use(express.urlencoded({ extended: false, limit: '32kb', parameterLimit: 100 }))
  app.use(cookieParser())
  app.use(pinoHttp({
    logger,
    genReqId(req, res) {
      const supplied = req.headers['x-request-id']
      const id = typeof supplied === 'string' && /^[a-zA-Z0-9._:-]{1,80}$/.test(supplied) ? supplied : randomUUID()
      res.setHeader('X-Request-Id', id)
      return id
    },
    customLogLevel(_req, res, error) {
      if (error || res.statusCode >= 500) return 'error'
      if (res.statusCode >= 400) return 'warn'
      return 'info'
    },
    customProps(req) { return { requestId: req.id } },
    autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/health/ready' },
  }))

  app.use(createHealthRouter({ prisma, redis, logger }))
  app.get('/openapi.json', (_req, res) => res.json(openapi))
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { explorer: true, customSiteTitle: 'Cineverse API' }))

  app.use('/api/v1', limit('general'), csrf.protect)
  const enqueueWelcome = createWelcomeEmailQueue({ queue: queues.emails, logger })
  app.use('/api/v1/auth', createAuthRouter({ auth, csrf, rate: { login: limit('login'), signup: limit('signup'), passwordReset: limit('passwordReset'), passwordResetConfirm: limit('passwordResetConfirm'), verification: limit('verification'), refresh: limit('refresh'), recovery: limit('recovery') }, authMiddleware, config, enqueueWelcome }))
  app.use('/api/v1/users', createUsersRouter({ prisma, auth, authMiddleware, config, storage }))
  const playbackProvider = overrides.playbackProvider || createVideoProvider(config)
  app.use('/api/v1', (req, res, next) => /^(?:\/(?:home|catalog|movies|titles|series|tv|people|genres|search|recommendations|favorites|activity))(?:\/|$)/.test(req.path) ? authMiddleware.required(req, res, next) : next())
  app.use('/api/v1', createHomeRouter({ prisma, redis, config, logger, authMiddleware, activityRate: limit('activity') }))
  app.use('/api/v1', createTMDBCatalogRouter({ service: new TMDBCatalogService({ tmdb, redis, config }), prisma, rate: limit('search') }))
  app.use('/api/v1', createCatalogRouter({ catalog, prisma, auth, authMiddleware, rate: { search: limit('search'), playback: limit('playback') }, cache, playbackProvider, config }))
  app.use('/api/v1', createAccountRouter({ prisma, catalog, authMiddleware }))
  app.use('/api/v1/admin', createAdminRouter({ prisma, catalog, adminCatalog, storage, authMiddleware, rate: { admin: limit('admin'), search: limit('search'), import: limit('import') }, config }))
  app.post('/api/v1/contact', limit('contact'), validate(contactSchema), async (req, res) => {
    if (!auth.emailEnabled() || !queues.emails) return failure(res, 503, 'Contact delivery is not configured for this deployment.', 'CONTACT_DELIVERY_UNAVAILABLE')
    await queues.emails.add('send-email', { type: 'contact', to: config.EMAIL_USER, replyTo: req.body.email, name: req.body.name, subject: `Cineverse contact: ${req.body.subject}`, text: req.body.message })
    return success(res, null, 'Your message has been sent.', 202)
  })

  app.use(notFound)
  app.use(errorHandler(logger))
  return app
}

