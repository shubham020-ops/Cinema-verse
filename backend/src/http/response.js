export function success(res, data, message = 'Request completed.', status = 200, meta) {
  return res.status(status).json({ success: true, data, message, ...(meta ? { meta } : {}) })
}

export function failure(res, status, message, code, details) {
  return res.status(status).json({
    success: false,
    message,
    ...(code ? { code } : {}),
    ...(details ? { details } : {}),
  })
}
