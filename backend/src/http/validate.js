import { failure } from './response.js'

export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source])
    if (!result.success) {
      return failure(res, 422, 'Some information needs to be corrected.', 'VALIDATION_ERROR',
        result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })))
    }
    if (source === 'query') {
      Object.defineProperty(req, 'query', { configurable: true, enumerable: true, writable: true, value: result.data })
    } else {
      req[source] = result.data
    }
    next()
  }
}
