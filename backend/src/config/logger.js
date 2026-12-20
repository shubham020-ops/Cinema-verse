import pino from 'pino'

export function createLogger(level = process.env.LOG_LEVEL || 'info') {
  return pino({
    level,
    redact: {
      paths: [
        'req.headers.authorization', 'req.headers.cookie', 'req.headers.x-xsrf-token',
        'res.headers.set-cookie', 'password', 'passwordHash', 'refreshToken', 'accessToken',
        'token', 'secret', 'apiKey', 'headers.Authorization',
      ],
      censor: '[REDACTED]',
    },
    base: { service: 'cineverse-api' },
    serializers: { err: pino.stdSerializers.err },
  })
}

export const logger = createLogger()
