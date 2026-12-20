import { Prisma } from '../generated/prisma/client.js'
import { failure } from './response.js'

export function notFound(_req, res) {
  return failure(res, 404, 'The requested resource could not be found.', 'NOT_FOUND')
}

export function errorHandler(logger) {
  return (error, req, res, _next) => {
    if (res.headersSent) return
    const requestId = req.id || 'unknown'
    let status = Number(error.statusCode || error.status || 500)
    let code = error.code || 'INTERNAL_ERROR'
    let message = status >= 500 ? 'The request could not be completed. Please try again.' : error.message

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        const target = error.meta?.target
        const emailConflict = Array.isArray(target) ? target.includes('email') : String(target || '').toLowerCase().includes('email')
        status = 409
        code = emailConflict ? 'EMAIL_ALREADY_REGISTERED' : 'CONFLICT'
        message = emailConflict ? 'An account with this email already exists.' : 'A record with these details already exists.'
      }
      else if (error.code === 'P2025') { status = 404; code = 'NOT_FOUND'; message = 'The requested record could not be found.' }
      else { status = 500; code = 'DATABASE_ERROR'; message = 'The request could not be completed. Please try again.' }
    }
    logger.error({ err: error, requestId, code }, 'Request failed')
    return failure(res, status, message, code)
  }
}
